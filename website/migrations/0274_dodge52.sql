CREATE TABLE dodge52_runs(
 id TEXT PRIMARY KEY, gid INTEGER NOT NULL, player INTEGER NOT NULL,
 mode TEXT NOT NULL, day INTEGER NOT NULL, seed INTEGER NOT NULL,
 room TEXT NOT NULL, seen INTEGER NOT NULL, start INTEGER NOT NULL, progress INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'waiting', finish INTEGER, rival TEXT,
 CHECK(mode IN ('daily','race'))
);
CREATE INDEX dodge52_recent ON dodge52_runs(day,gid,mode,state,player);
CREATE UNIQUE INDEX dodge52_daily ON dodge52_runs(day,player) WHERE mode='daily';
CREATE UNIQUE INDEX dodge52_racing ON dodge52_runs(player) WHERE mode='race' AND state IN ('playing','waiting');
CREATE TRIGGER dodge52_finish AFTER UPDATE OF state ON dodge52_runs
WHEN OLD.state='playing' AND NEW.mode='race' AND NEW.state IN ('won','lost') BEGIN
 UPDATE dodge52_runs SET state=CASE NEW.state WHEN 'won' THEN 'lost' ELSE 'won' END,
 finish=NEW.finish WHERE id=NEW.rival AND rival=NEW.id AND state='playing';
END;
ALTER TABLE chat_ascent_presence ADD COLUMN summary TEXT;
