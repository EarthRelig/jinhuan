// 群聊回应提醒：别人给我的群消息点表情或挂短语（表见迁移 0279）。
// 铃铛、群列表的回应数、图标角标和设备推送都从这里取，口径一致：自己给自己的、机器人的不算；
// 已撤回、入群之前、BOT 空间里的消息和被禁言的群不提醒；提醒设置「有人回应我的群消息」关掉后哪里都不算。
// 完全静音的群：群列表照样给出数字（显示成灰色），角标和推送不算。
import { CHAT_HISTORY_FLOOR } from './chat-access'
import { mainStreamSql } from './chat-bot-space'

type Db = D1Database

// 提醒设置里的开关，默认打开
export function rxEnabled(user: { notif_prefs?: string | null }) {
  try { return JSON.parse(user.notif_prefs || '{}').chat_rx !== false } catch { return true }
}
export const rxPrefSql = (uid: string) => `NOT EXISTS (SELECT 1 FROM users pu WHERE pu.id = ${uid}
  AND json_valid(pu.notif_prefs) AND json_extract(pu.notif_prefs, '$.chat_rx') = 0)`

// `q` 是 chat_rx，`cm` 是作者在那个群的成员记录，`x` 是被回应的消息。
export const RX_JOIN = `JOIN chat_members cm ON cm.group_id = q.group_id AND cm.user_id = q.user_id
  CROSS JOIN chat_messages x ON x.id = q.message_id`
export const rxVisible = ({ since = 'cm.joined_at', muted = false } = {}) => `x.deleted = 0 AND x.created_at >= ${since}
  AND x.id >= ${CHAT_HISTORY_FLOOR} AND ${mainStreamSql('x')}${muted ? '' : ' AND cm.notify_level < 2'}
  AND NOT EXISTS (SELECT 1 FROM chat_bans b WHERE b.group_id = cm.group_id AND b.user_id = cm.user_id)`

// 点表情、挂短语、撤掉之后调用，和写入放在同一批里。只检查本次操作的那种表情或短语，避免误算同秒撤销。新增时前进 at、
// 计入 fresh、等待推送；撤掉只重算人数和摘要，最近回应的人把自己的都撤掉了才换成剩下最近的那个。摘要 val：最多 6 种表情（多的在前）、最近 3 句短语。
export function rxRefresh(db: Db, mid: number, actor: number, t: number, emoji?: string) {
  const owner = '(SELECT user_id FROM chat_messages WHERE id = ?1)'
  const others = `SELECT a.user_id, a.created_at FROM (
      SELECT user_id, created_at FROM chat_reactions WHERE message_id = ?1
      UNION ALL SELECT user_id, created_at FROM chat_boosts WHERE message_id = ?1) a
    JOIN users u ON u.id = a.user_id AND u.kind = 'user' WHERE a.user_id <> ${owner}`
  return [
    db.prepare(`INSERT INTO chat_rx (message_id, user_id, group_id, actor_id, at, fresh)
      SELECT x.id, x.user_id, x.group_id, ?2, ?3, 1 FROM chat_messages x
      JOIN users au ON au.id = x.user_id AND au.kind = 'user' JOIN users a ON a.id = ?2 AND a.kind = 'user'
      WHERE x.id = ?1 AND x.user_id <> ?2 AND x.deleted = 0
        AND ((?4 IS NOT NULL AND EXISTS (SELECT 1 FROM chat_reactions WHERE message_id = ?1 AND user_id = ?2 AND created_at = ?3 AND emoji = ?4))
          OR (?4 IS NULL AND EXISTS (SELECT 1 FROM chat_boosts WHERE message_id = ?1 AND user_id = ?2 AND created_at = ?3)))
      ON CONFLICT (message_id) DO UPDATE SET actor_id = excluded.actor_id, at = MAX(chat_rx.at, excluded.at),
        seen_at = MIN(chat_rx.seen_at, excluded.at-1), fresh = chat_rx.fresh + 1, pushed_at = NULL`).bind(mid, actor, t, emoji ?? null),
    db.prepare(`UPDATE chat_rx SET
      people = (SELECT COUNT(DISTINCT user_id) FROM (${others})),
      actor_id = CASE WHEN EXISTS (SELECT 1 FROM (${others}) WHERE user_id = chat_rx.actor_id) THEN actor_id
        ELSE COALESCE((SELECT user_id FROM (${others}) ORDER BY created_at DESC LIMIT 1), actor_id) END,
      val = json_object(
        'e', json((SELECT json_group_array(emoji) FROM (SELECT r.emoji FROM chat_reactions r JOIN users u ON u.id = r.user_id AND u.kind = 'user'
          WHERE r.message_id = ?1 AND r.user_id <> ${owner} GROUP BY r.emoji ORDER BY COUNT(*) DESC, MIN(r.created_at) LIMIT 6))),
        'b', json((SELECT json_group_array(text) FROM (SELECT b.text FROM chat_boosts b JOIN users u ON u.id = b.user_id AND u.kind = 'user'
          WHERE b.message_id = ?1 AND b.user_id <> ${owner} ORDER BY b.created_at DESC LIMIT 3))))
      WHERE message_id = ?1`).bind(mid),
    db.prepare('DELETE FROM chat_rx WHERE message_id = ?1 AND people = 0').bind(mid),
  ]
}

// 进了那个群（页面在看）、在铃铛里点开、铃铛全部已读：记为看过，还没推的也不用再推了。
export const markRxSeen = (db: Db, uid: number, gid: number, t: number) =>
  db.prepare('UPDATE chat_rx SET seen_at = ?3, fresh = 0 WHERE user_id = ?1 AND group_id = ?2 AND at > seen_at').bind(uid, gid, t)
export const markRxRead = (db: Db, uid: number, mid: number, at: number) =>
  db.prepare('UPDATE chat_rx SET seen_at = MAX(seen_at, ?3), fresh = CASE WHEN at <= ?3 THEN 0 ELSE fresh END WHERE user_id = ?1 AND message_id = ?2').bind(uid, mid, at)
export const markAllRxSeen = (db: Db, uid: number, t: number) =>
  db.prepare('UPDATE chat_rx SET seen_at = ?2, fresh = 0 WHERE user_id = ?1 AND at > seen_at AND at <= ?2').bind(uid, t)

// 某人没看过的回应条数（一条消息算一条），角标用。`extra` 追加条件，比如匿名群的保留期。
export const rxUnseenCount = (uid: string, extra = '') => `(SELECT COUNT(*) FROM chat_rx q INDEXED BY idx_chat_rx_notice_unseen ${RX_JOIN}
  WHERE q.user_id = ${uid} AND q.at > q.seen_at AND ${rxVisible()}${extra} AND ${rxPrefSql(uid)})`
