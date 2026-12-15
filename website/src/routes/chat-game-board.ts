import {Hono} from 'hono'
import type {Ctx} from '../types'
import {boundedJson,fail,sameOrigin} from '../lib/http'
import {needUser} from '../services/auth'
import {assertCurrentAccess,needMember} from '../services/chat-access'
import {publicChatName} from '../services/anon-identity'
import {activityMessageId,activityRequestId} from '../services/chat-polls'

export const gameBoard=new Hono<Ctx>()
const path='/api/chat/groups/:gid/game-board'

gameBoard.post(path,async c=>{
  sameOrigin(c)
  const gid=activityMessageId(c.req.param('gid')),user=needUser(c),db=c.env.DB
  const b=await boundedJson(c,384)
  if(b.game!==undefined&&b.game!=='ascent'&&b.game!=='dodge52')return fail(400,'未知游戏')
  // 老客户端的高塔标签为裸 UUID，新游戏按名称隔离心跳和退出序号。
  const tab=(b.game==='dodge52'?'dodge52:':'')+activityRequestId(b.tab)
  const rev=b.revision
  if(typeof rev!=='number'||!Number.isSafeInteger(rev)||rev<1||typeof b.playing!=='boolean'||b.viewer!==user.id)
    return fail(400,'游戏状态无效')
  await assertCurrentAccess(c,user.id,gid)
  await db.batch([
    db.prepare('DELETE FROM chat_ascent_presence WHERE expires_at<=unixepoch()'),
    db.prepare(`INSERT INTO chat_ascent_presence(group_id,user_id,tab,revision,playing,expires_at)
      VALUES(?,?,?,?,?,unixepoch()+45)
      ON CONFLICT(group_id,user_id,tab) DO UPDATE SET revision=excluded.revision,
        playing=excluded.playing,expires_at=excluded.expires_at
      WHERE excluded.revision>chat_ascent_presence.revision`).bind(gid,user.id,tab,rev,Number(b.playing)),
    db.prepare(`DELETE FROM chat_ascent_presence WHERE group_id=?1 AND user_id=?2 AND tab IN
      (SELECT tab FROM chat_ascent_presence WHERE group_id=?1 AND user_id=?2
       ORDER BY playing DESC,expires_at DESC LIMIT -1 OFFSET 8)`).bind(gid,user.id)
  ])
  return c.json({ok:true})
})

gameBoard.get(path,async c=>{
  const gid=activityMessageId(c.req.param('gid')),db=c.env.DB
  const {u,g}=await needMember(c,gid)
  await assertCurrentAccess(c,u.id,gid)
  // 轮盘取服务器上的真人席位和开局时的公开名，不显示观众、等待席、AI 或账号编号。
  const [tables,players,feed,personal]=await db.batch([
    db.prepare(`SELECT host_name,guest_name,guest FROM abyss_roulette_live
      WHERE group_id=? AND status='playing' AND turn_deadline>unixepoch()
      ORDER BY created_at,id`).bind(gid),
    db.prepare(`SELECT DISTINCT p.tab LIKE 'dodge52:%' AS dodge,u.id,u.username,coalesce(nullif(u.nick,''),u.name) AS name
      FROM chat_ascent_presence p JOIN users u ON u.id=p.user_id
      JOIN chat_members cm ON cm.group_id=p.group_id AND cm.user_id=p.user_id
      WHERE p.group_id=? AND p.playing=1 AND p.expires_at>unixepoch() AND u.disabled=0 AND u.kind='user'
      AND NOT EXISTS(SELECT 1 FROM chat_group_policy a WHERE a.group_id=p.group_id AND a.kind='abyss'
        AND (cm.joined_at+28800)/86400<>(unixepoch()+28800)/86400)
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=p.group_id AND b.user_id=p.user_id)
      ORDER BY name,u.username`).bind(gid),
    db.prepare(`SELECT id,system_kind AS kind,body,created_at AS at,
      CASE WHEN system_kind IN ('roulette_open','roulette_join','roulette_result') THEN system_ref END AS table_id
      FROM chat_game_notices WHERE group_id=? AND created_at>=? AND created_at>unixepoch()-300
      ORDER BY id DESC LIMIT 16`).bind(gid,g.joined_at),
    db.prepare('SELECT deadline FROM abyss_roulette_probation WHERE group_id=? AND user_id=?').bind(gid,u.id)
  ])
  const playing=await Promise.all(players.results.map(async value=>{
    const row=value as {id:number;username:string;name:string|null;dodge:number}
    return {
      name:await publicChatName(db,gid,row),game:row.dodge?'躲避52D':'草饲高塔'
    }
  }))
  for(const row of tables.results as {host_name:string;guest:number|null;guest_name:string|null}[]){
    playing.push({name:String(row.host_name),game:'恶魔轮盘'})
    if(row.guest!=null)playing.push({name:String(row.guest_name),game:'恶魔轮盘'})
  }
  return c.json({playing,notices:feed.results,probationDeadline:(personal.results[0] as {deadline:number}|undefined)?.deadline??null},200,{'Cache-Control':'private, no-store'})
})
