-- 群游戏播报只进独立短列表，不产生聊天楼层、未读、推送或全屏公告。
-- 在写入边界分流，保留结算、放逐、授予权限等现有触发器的原子性。
CREATE TABLE chat_game_notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  system_kind TEXT NOT NULL, system_ref TEXT NOT NULL,
  body TEXT NOT NULL, created_at INTEGER NOT NULL,
  UNIQUE(group_id,system_ref,system_kind)
);
CREATE INDEX chat_game_notices_recent ON chat_game_notices(group_id,id DESC);
CREATE TRIGGER chat_game_notice_redirect BEFORE INSERT ON chat_messages
WHEN NEW.system_kind GLOB 'roulette_*' BEGIN
  INSERT INTO chat_game_notices(group_id,system_kind,system_ref,body,created_at)
    VALUES(NEW.group_id,NEW.system_kind,NEW.system_ref,NEW.body,NEW.created_at)
    ON CONFLICT(group_id,system_ref,system_kind) DO NOTHING;
  DELETE FROM chat_game_notices WHERE group_id=NEW.group_id AND id<=(
    SELECT id FROM chat_game_notices WHERE group_id=NEW.group_id ORDER BY id DESC LIMIT 1 OFFSET 40);
  SELECT RAISE(IGNORE);
END;

-- 草饲高塔进度留在本机，只同步短时在线状态。退出后的序号挡住迟到的心跳。
CREATE TABLE chat_ascent_presence (
  group_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
  tab TEXT NOT NULL, revision INTEGER NOT NULL, playing INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(group_id,user_id,tab),
  FOREIGN KEY(group_id,user_id) REFERENCES chat_members(group_id,user_id) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE INDEX chat_ascent_expiry ON chat_ascent_presence(expires_at);
