-- Sidebars display approved links and active OAuth clients. No application
-- secrets, callback URLs, or grants are copied to promotional rows.
CREATE TABLE community_promos (
 id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
 owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('friend','oauth')),
 app_id TEXT UNIQUE REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
 title TEXT NOT NULL DEFAULT '',
 url TEXT NOT NULL DEFAULT '',
 description TEXT NOT NULL DEFAULT '',
 theme TEXT NOT NULL DEFAULT 'cloud' CHECK(theme IN ('friend','video','locker','cloud','custom')),
 poster TEXT CHECK(poster IN ('video','locker','cloud')),
 status TEXT NOT NULL CHECK(status IN ('pending','active','hidden','rejected','disabled')),
 note TEXT NOT NULL DEFAULT '',
 clicks INTEGER NOT NULL DEFAULT 0,
 revision TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
 updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
 CHECK((kind='friend' AND app_id IS NULL) OR (kind='oauth' AND app_id IS NOT NULL))
);
CREATE INDEX community_promo_mine ON community_promos(owner_id,kind);
CREATE INDEX community_promo_feed ON community_promos(status,updated_at);
CREATE TABLE community_promo_images (
 promo_id TEXT PRIMARY KEY REFERENCES community_promos(id) ON DELETE CASCADE,
 image BLOB NOT NULL CHECK(length(image) BETWEEN 1 AND 512000)
) WITHOUT ROWID;
CREATE TABLE community_promo_hits (
 promo_id TEXT NOT NULL REFERENCES community_promos(id) ON DELETE CASCADE,
 uid INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 hit_at INTEGER NOT NULL,
 PRIMARY KEY(promo_id,uid)
) WITHOUT ROWID;
CREATE INDEX community_promo_hits_time ON community_promo_hits(hit_at);
CREATE TRIGGER community_promo_first_hit AFTER INSERT ON community_promo_hits
BEGIN
 UPDATE community_promos SET clicks=clicks+1 WHERE id=NEW.promo_id;
END;
CREATE TRIGGER community_promo_next_hit AFTER UPDATE OF hit_at ON community_promo_hits
BEGIN
 UPDATE community_promos SET clicks=clicks+1 WHERE id=NEW.promo_id;
END;

INSERT INTO community_promos(owner_id,kind,app_id,status)
SELECT owner_id,'oauth',client_id,'active' FROM oauth_clients WHERE status='active';

CREATE TRIGGER community_promo_app_new AFTER INSERT ON oauth_clients WHEN NEW.status='active'
BEGIN
 INSERT INTO community_promos(owner_id,kind,app_id,status)
 VALUES(NEW.owner_id,'oauth',NEW.client_id,'active');
END;
CREATE TRIGGER community_promo_app_update AFTER UPDATE OF status,homepage,name,description ON oauth_clients
BEGIN
 INSERT INTO community_promos(owner_id,kind,app_id,status)
 SELECT NEW.owner_id,'oauth',NEW.client_id,'active' WHERE NEW.status='active'
 ON CONFLICT(app_id) DO NOTHING;
 UPDATE community_promos SET revision=lower(hex(randomblob(16))),updated_at=unixepoch()
 WHERE app_id=NEW.client_id AND (OLD.homepage<>NEW.homepage OR OLD.name<>NEW.name OR OLD.status<>NEW.status OR OLD.description<>NEW.description);
END;
