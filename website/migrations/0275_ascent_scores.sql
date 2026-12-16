-- 每个群、玩家、职业保留一条普通最佳纪录，每日挑战保留当日最高分。
CREATE TABLE ascent_scores (
  gid INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  player INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  job INTEGER NOT NULL,
  level INTEGER NOT NULL,
  floor INTEGER NOT NULL,
  won INTEGER NOT NULL,
  inverse INTEGER NOT NULL,
  moves INTEGER NOT NULL,
  score INTEGER NOT NULL,
  finished INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(gid,player,day,job)
) WITHOUT ROWID;
CREATE INDEX ascent_top ON ascent_scores(gid,day,score DESC,finished);
CREATE INDEX ascent_old ON ascent_scores(day) WHERE day>0;
CREATE INDEX ascent_champions ON ascent_scores(player,gid) WHERE level=10 AND won=1 AND day=0;
CREATE TRIGGER ascent_crown AFTER UPDATE OF level,won ON ascent_scores
WHEN NEW.level=10 AND NEW.won=1 AND NEW.day=0 AND (OLD.level<10 OR OLD.won=0)
BEGIN
  INSERT OR IGNORE INTO chat_game_notices(group_id,system_kind,system_ref,body,created_at)
  VALUES(NEW.gid,'ascent_crown',NEW.player||':'||NEW.job,
  '✦ 绝望之巅，命运臣服！' || CASE WHEN NEW.gid IN (SELECT group_id FROM anon_members WHERE user_id=NEW.player AND anon=1) THEN '一位登塔者' ELSE (SELECT coalesce(nullif(nick,''),name,username) FROM users WHERE id=NEW.player) END || ' 以' || json_extract('["赌徒","狂战士","铁卫","炼金术士","契约者","魔术师","送葬者"]','$['||NEW.job||']') || '之身登顶升格十，荣获「高塔征服者」！',unixepoch());
END;
