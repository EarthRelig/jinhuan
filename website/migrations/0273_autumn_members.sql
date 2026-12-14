CREATE TABLE autumn_admissions(
 group_id INTEGER NOT NULL, member INTEGER NOT NULL, actor INTEGER,
 source TEXT NOT NULL, at INTEGER, PRIMARY KEY(group_id,member)
);
INSERT OR IGNORE INTO autumn_admissions
 SELECT group_id,user_id,NULL,'legacy',NULL FROM chat_members JOIN chat_groups ON id=group_id WHERE name='天上人间'
 UNION ALL SELECT group_id,user_id,NULL,'legacy',NULL FROM chat_bans JOIN chat_groups ON id=group_id WHERE name='天上人间';

CREATE TABLE autumn_moderation(
 id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL, member INTEGER NOT NULL, actor INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('kick','mute','disable')), at INTEGER NOT NULL
);
CREATE TRIGGER autumn_moderate AFTER INSERT ON autumn_moderation BEGIN
 INSERT OR REPLACE INTO chat_bans(group_id,user_id,created_at,kind)
 SELECT NEW.group_id,NEW.member,NEW.at,'kick' WHERE NEW.action='kick';
 DELETE FROM chat_members WHERE NEW.action='kick' AND group_id=NEW.group_id AND user_id=NEW.member;
 DELETE FROM chat_join_reqs WHERE NEW.action='kick' AND group_id=NEW.group_id AND user_id=NEW.member;
 INSERT INTO user_limits(user_id,kind,until,reason,by_id,created_at)
 SELECT NEW.member,value,0,'天上人间移出后全站禁言',NEW.actor,NEW.at
 FROM json_each('["chat","post","comment"]') WHERE NEW.action='mute'
 ON CONFLICT(user_id,kind) DO UPDATE SET until=0,reason=excluded.reason,by_id=excluded.by_id,created_at=excluded.created_at;
 UPDATE users SET disabled=1,updated_at=NEW.at WHERE NEW.action='disable' AND id=NEW.member;
 DELETE FROM sessions WHERE NEW.action='disable' AND user_id=NEW.member;
 UPDATE api_tokens SET revoked_at=NEW.at WHERE NEW.action='disable' AND user_id=NEW.member AND revoked_at IS NULL;
END;
