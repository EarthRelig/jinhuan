-- 飞升狱印按发放批次限制次数。升级前仍有效的狱印沿用原有到期时间。
ALTER TABLE abyss_roulette_grants ADD COLUMN remaining INTEGER NOT NULL DEFAULT 5 CHECK(remaining>=0);
CREATE INDEX abyss_roulette_grants_user ON abyss_roulette_grants(user_id,expires_at DESC,group_id);

-- 旧连胜按不同对手计数，无法用于困难守门人挑战。
DELETE FROM abyss_roulette_opponents;
UPDATE abyss_roulette_rewards SET streak=0,streak_until=0 WHERE streak<>0 OR streak_until<>0;

-- 飞升单独进入群消息流，其余轮盘播报仍由游戏动态收录。
DROP TRIGGER chat_game_notice_redirect;
CREATE TRIGGER chat_game_notice_redirect BEFORE INSERT ON chat_messages
WHEN NEW.system_kind GLOB 'roulette_*' AND NEW.system_kind<>'roulette_ascension' BEGIN
  INSERT INTO chat_game_notices(group_id,system_kind,system_ref,body,created_at)
    VALUES(NEW.group_id,NEW.system_kind,NEW.system_ref,NEW.body,NEW.created_at)
    ON CONFLICT(group_id,system_ref,system_kind) DO NOTHING;
  DELETE FROM chat_game_notices WHERE group_id=NEW.group_id AND id<=(
    SELECT id FROM chat_game_notices WHERE group_id=NEW.group_id ORDER BY id DESC LIMIT 1 OFFSET 40);
  SELECT RAISE(IGNORE);
END;

CREATE UNIQUE INDEX abyss_roulette_ascension_notice ON chat_messages(system_ref) WHERE system_kind='roulette_ascension';
-- 发放狱印与离开地狱是两件事。保留原有手动离开的入口。
DROP TRIGGER abyss_roulette_leave;
CREATE TRIGGER abyss_roulette_leave AFTER UPDATE OF choice ON abyss_roulette_rewards
WHEN NEW.choice='leave' AND OLD.choice IS NULL BEGIN
  UPDATE abyss_roulette_rewards SET in_hell=0,streak=0,streak_until=0 WHERE user_id=NEW.user_id;
  DELETE FROM chat_members WHERE user_id=NEW.user_id AND group_id IN (SELECT group_id FROM abyss_chat);
  INSERT OR IGNORE INTO chat_bans(group_id,user_id,created_at,kind)
    SELECT group_id,NEW.user_id,unixepoch(),'left' FROM abyss_chat;
  DELETE FROM chat_join_reqs WHERE user_id=NEW.user_id AND group_id IN (SELECT group_id FROM abyss_chat);
END;

CREATE TRIGGER abyss_roulette_ascend AFTER UPDATE OF departure_tier ON abyss_roulette_rewards
WHEN NEW.departure_tier=3 AND OLD.departure_tier<>3 BEGIN
  INSERT INTO abyss_roulette_grants(group_id,user_id,match_id,expires_at,remaining)
    SELECT NEW.origin,NEW.user_id,NEW.match_id,unixepoch()+600,5
    ON CONFLICT(group_id,user_id) DO UPDATE SET match_id=excluded.match_id,expires_at=excluded.expires_at,remaining=excluded.remaining;
  INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at,system_kind,system_ref)
    SELECT NEW.origin,NEW.user_id,'三狱尽断｜冥钟三响，狱门尽碎。'||NEW.departure_label||
      ' 连克困难守门人三场，执五道狱印还朝！每道狱印可在本群免投票直接放逐一人，追加十分钟禁言。无视保护，同一人可重复放逐。有效期内再胜困难守门人一场，加赐一道。狱印有效至 '||
      strftime('%Y-%m-%d %H:%M:%S',unixepoch()+600,'unixepoch','+8 hours')||'（UTC+8）。',
      unixepoch(),unixepoch(),'roulette_ascension',NEW.match_id;
  UPDATE abyss_roulette_rewards SET streak=0,streak_until=0 WHERE user_id=NEW.user_id;
END;

DROP TRIGGER abyss_roulette_crown_delivery;
CREATE TRIGGER abyss_roulette_crown_delivery AFTER INSERT ON chat_messages WHEN NEW.system_kind='roulette_ascension' BEGIN
  INSERT INTO abyss_roulette_crowns(user_id,message_id)
    SELECT cm.user_id,NEW.id FROM chat_members cm JOIN users u ON u.id=cm.user_id
    WHERE cm.group_id=NEW.group_id AND u.kind='user' AND u.disabled=0 AND u.last_seen>NEW.created_at-300
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=cm.group_id AND b.user_id=cm.user_id);
END;

-- 只在成功插入唯一放逐记录后扣次数。请求重放与写入失败均不扣除。
CREATE TRIGGER abyss_roulette_spend_grant AFTER INSERT ON abyss_roulette_exiles BEGIN
  UPDATE abyss_roulette_grants SET remaining=remaining-1
    WHERE group_id=NEW.group_id AND user_id=NEW.actor_id AND expires_at>NEW.created_at AND remaining>0;
  SELECT CASE WHEN changes()=0 THEN RAISE(ABORT,'roulette_grant_unavailable') END;
  INSERT INTO chat_realtime_user_events(user_id,group_id,kind) VALUES(NEW.actor_id,NEW.group_id,'group');
END;

DROP TRIGGER abyss_roulette_direct_exile;
CREATE TRIGGER abyss_roulette_direct_exile AFTER INSERT ON abyss_roulette_exiles BEGIN
  INSERT INTO chat_exile_mutes(group_id,user_id,until_at) VALUES(NEW.group_id,NEW.target_id,NEW.created_at+600)
    ON CONFLICT(group_id,user_id) DO UPDATE SET until_at=max(until_at,NEW.created_at)+600;
  UPDATE chat_messages SET updated_at=NEW.created_at WHERE system_kind='chat_exile' AND deleted=0
    AND system_ref IN (SELECT id FROM chat_exile_proposals WHERE group_id=NEW.group_id AND target_id=NEW.target_id AND state='open');
  INSERT INTO chat_realtime_events(group_id,message_id,kind)
    SELECT group_id,id,'update' FROM chat_messages WHERE system_kind='chat_exile' AND deleted=0
      AND system_ref IN (SELECT id FROM chat_exile_proposals WHERE group_id=NEW.group_id AND target_id=NEW.target_id AND state='open');
  UPDATE chat_exile_proposals SET state='expired' WHERE group_id=NEW.group_id AND target_id=NEW.target_id AND state='open';
  INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at,system_kind,system_ref)
    VALUES(NEW.group_id,NEW.actor_id,'狱印落下！'||NEW.target_label||' 被直接放逐，本群禁言追加十分钟。',NEW.created_at,NEW.created_at,'roulette_exile',NEW.id);
END;

DROP TRIGGER abyss_roulette_accept;
CREATE TRIGGER abyss_roulette_accept AFTER UPDATE OF status ON abyss_roulette_matches
WHEN OLD.status='waiting' AND NEW.status='playing' BEGIN
  UPDATE abyss_roulette_matches SET status='closed',version=version+1
    WHERE day=NEW.day AND status IN ('waiting','playing') AND id<>NEW.id AND (host=NEW.guest OR guest=NEW.guest);
  UPDATE abyss_roulette_rewards SET streak=0,streak_until=0 WHERE user_id IN (NEW.host,NEW.guest)
    AND (active_match IS NOT NULL OR streak_until<=unixepoch() OR NEW.mode<>'pc'
      OR json_extract(NEW.board,'$.aiLevel') IS NOT 'death' OR NOT EXISTS(SELECT 1 FROM abyss_chat WHERE group_id=NEW.group_id));
  UPDATE abyss_roulette_rewards SET active_match=NEW.id,
    choice=CASE WHEN in_hell=1 AND choice IS NULL THEN 'stay' ELSE choice END
    WHERE user_id IN (NEW.host,NEW.guest);
  INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at,system_kind,system_ref)
  SELECT NEW.group_id,NEW.host,NEW.guest_name||' 接下了 '||NEW.host_name||' 的赌局，围观席的瓜子可以端上来了！',
    unixepoch(),unixepoch(),'roulette_join',NEW.id WHERE NEW.revenge_root IS NULL;
END;

DROP TRIGGER abyss_roulette_finish;
CREATE TRIGGER abyss_roulette_finish AFTER UPDATE OF status ON abyss_roulette_matches
WHEN OLD.status='playing' AND NEW.status='finished' AND NEW.winner IS NOT NULL BEGIN
  INSERT INTO abyss_roulette_scores(group_id,user_id,label,wins,losses)
    SELECT NEW.group_id,NEW.host,NEW.host_name,NEW.winner=0,NEW.winner=1
    UNION ALL SELECT NEW.group_id,NEW.guest,NEW.guest_name,NEW.winner=1,NEW.winner=0 WHERE NEW.guest IS NOT NULL
    ON CONFLICT(group_id,user_id) DO UPDATE SET
      wins=wins+excluded.wins,losses=losses+excluded.losses,label=excluded.label;

  UPDATE abyss_roulette_rewards SET active_match=NULL,streak=0,streak_until=0 WHERE user_id=NEW.loser_id;

  INSERT INTO abyss_roulette_rewards(user_id,match_id,match_group,day,protected_until,origin,in_hell,choice,streak,streak_until)
    SELECT NEW.winner_id,NEW.id,NEW.group_id,NEW.day,NEW.finished_at+300,
      COALESCE(CASE NEW.winner WHEN 0 THEN NEW.host_origin ELSE NEW.guest_origin END,
        (SELECT group_id FROM chat_exile_mutes WHERE user_id=NEW.winner_id AND until_at>NEW.finished_at ORDER BY until_at DESC,group_id LIMIT 1),
        (SELECT origin FROM abyss_roulette_rewards WHERE user_id=NEW.winner_id AND in_hell=1 AND choice IS NOT 'leave' AND (day=NEW.day OR streak_until>NEW.finished_at))),
      (EXISTS(SELECT 1 FROM abyss_chat WHERE group_id=NEW.group_id) OR EXISTS(
        SELECT 1 FROM abyss_roulette_entries e JOIN abyss_chat r USING(group_id) WHERE e.user_id=NEW.winner_id)),NULL,
      CASE WHEN hard_win THEN 1+COALESCE((SELECT streak FROM abyss_roulette_rewards WHERE user_id=NEW.winner_id
        AND streak_until>NEW.finished_at),0) ELSE 0 END,
      CASE WHEN hard_win THEN NEW.finished_at+3600 ELSE 0 END
    FROM (SELECT NEW.mode='pc' AND json_extract(NEW.board,'$.aiLevel')='death'
      AND EXISTS(SELECT 1 FROM abyss_chat WHERE group_id=NEW.group_id)
      AND NOT EXISTS(SELECT 1 FROM abyss_roulette_grants WHERE user_id=NEW.winner_id AND expires_at>NEW.finished_at) AS hard_win)
    WHERE NEW.winner_id IS NOT NULL
    ON CONFLICT(user_id) DO UPDATE SET match_id=excluded.match_id,match_group=excluded.match_group,
      day=excluded.day,protected_until=excluded.protected_until,origin=excluded.origin,in_hell=excluded.in_hell,
      active_match=NULL,choice=NULL,departure_tier=0,departure_label=NULL,streak=excluded.streak,streak_until=excluded.streak_until;
  UPDATE chat_exile_mutes SET until_at=NEW.finished_at WHERE user_id=NEW.winner_id AND until_at>NEW.finished_at;
  UPDATE chat_messages SET updated_at=NEW.finished_at WHERE system_kind='chat_exile' AND deleted=0
    AND system_ref IN (SELECT id FROM chat_exile_proposals WHERE state='open' AND target_id=NEW.winner_id);
  INSERT INTO chat_realtime_events(group_id,message_id,kind)
    SELECT group_id,id,'update' FROM chat_messages WHERE system_kind='chat_exile' AND deleted=0
      AND system_ref IN (SELECT id FROM chat_exile_proposals WHERE state='open' AND target_id=NEW.winner_id);
  UPDATE chat_exile_proposals SET state='expired' WHERE state='open' AND target_id=NEW.winner_id;

  INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at,system_kind,system_ref)
    SELECT group_id,user_id,label||' 翻盘成功！已取消下地狱处罚，原群发言照常。',
      NEW.finished_at,NEW.finished_at,'roulette_probation_saved',NEW.id
    FROM abyss_roulette_probation WHERE user_id=NEW.winner_id;
  DELETE FROM abyss_roulette_probation WHERE user_id=NEW.winner_id;
  UPDATE abyss_roulette_probation SET active_match=NULL,deadline=max(deadline,NEW.finished_at)
    WHERE user_id=NEW.loser_id AND active_match=NEW.id;
  INSERT INTO abyss_roulette_probation(group_id,user_id,match_id,label,deadline,penalty_seconds,attempts)
    SELECT NEW.group_id,NEW.loser_id,NEW.id,
      CASE NEW.winner WHEN 0 THEN NEW.guest_name ELSE NEW.host_name END,
      NEW.finished_at+180,600,0 WHERE NEW.loser_id IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM abyss_chat WHERE group_id=NEW.group_id)
      AND NOT EXISTS(SELECT 1 FROM abyss_roulette_rewards WHERE user_id=NEW.loser_id AND protected_until>NEW.finished_at)
    ON CONFLICT(group_id,user_id) DO UPDATE SET label=excluded.label;
  INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at,system_kind,system_ref)
    SELECT NEW.group_id,NEW.host,l||' 在与 '||w||' 的恶魔轮盘对赌中失败了，失去了自己的唧唧，让我们用欢笑声庆祝又一个乌鸡的诞生！同时，让我们为 '||w||' 喝彩，他赢得了 '||l||' 的唧唧！',
      NEW.finished_at,NEW.finished_at,'roulette_result',NEW.id FROM (
      SELECT CASE NEW.winner WHEN 0 THEN NEW.host_name ELSE NEW.guest_name END AS w,
             CASE NEW.winner WHEN 0 THEN NEW.guest_name ELSE NEW.host_name END AS l);

  -- 同一有效期内的困难胜局只补一道狱印，零余额也可以补。
  UPDATE abyss_roulette_grants SET remaining=remaining+1
  WHERE user_id=NEW.winner_id AND NEW.mode='pc' AND json_extract(NEW.board,'$.aiLevel')='death'
    AND EXISTS(SELECT 1 FROM abyss_chat WHERE group_id=NEW.group_id)
    AND group_id=(SELECT group_id FROM abyss_roulette_grants WHERE user_id=NEW.winner_id AND expires_at>NEW.finished_at
      ORDER BY expires_at DESC,group_id LIMIT 1);
  INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at,system_kind,system_ref)
    SELECT r.group_id,r.user_id,'狱火再燃｜'||CASE WHEN r.group_id=NEW.host_origin THEN NEW.host_name ELSE '本群飞升者' END||
      ' 再克困难守门人，追加一道狱印！剩余 '||r.remaining||' 道，有效至 '||
      strftime('%H:%M:%S',r.expires_at,'unixepoch','+8 hours')||'（UTC+8）。',
      unixepoch(),unixepoch(),'roulette_seal_bonus',NEW.id FROM abyss_roulette_grants r
    WHERE changes()>0 AND r.user_id=NEW.winner_id
      AND r.group_id=(SELECT group_id FROM abyss_roulette_grants WHERE user_id=NEW.winner_id AND expires_at>NEW.finished_at
        ORDER BY expires_at DESC,group_id LIMIT 1);
  INSERT INTO chat_realtime_user_events(user_id,group_id,kind)
    SELECT NEW.winner_id,group_id,'group' FROM chat_game_notices
    WHERE system_kind='roulette_seal_bonus' AND system_ref=NEW.id
      AND group_id=(SELECT group_id FROM abyss_roulette_grants WHERE user_id=NEW.winner_id AND expires_at>NEW.finished_at
        ORDER BY expires_at DESC,group_id LIMIT 1);

  -- 第三场有效胜局发狱印。仅客户端切回原群，保留地狱成员与入桌资格。
  UPDATE abyss_roulette_rewards SET choice='stay',departure_tier=3,
    departure_label=CASE NEW.winner WHEN 0 THEN NEW.host_name ELSE NEW.guest_name END
  WHERE user_id=NEW.winner_id AND match_id=NEW.id AND in_hell=1 AND streak>=3 AND streak_until>unixepoch()
    AND EXISTS(SELECT 1 FROM abyss_chat WHERE group_id=NEW.group_id)
    AND origin=CASE NEW.winner WHEN 0 THEN NEW.host_origin ELSE NEW.guest_origin END
    AND EXISTS(SELECT 1 FROM chat_members m WHERE m.group_id=origin AND m.user_id=NEW.winner_id
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id)
      AND NOT EXISTS(SELECT 1 FROM chat_group_policy p WHERE p.group_id=m.group_id));
END;
