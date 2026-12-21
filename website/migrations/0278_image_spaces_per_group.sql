-- 每个群独立启停。群 ID 仍为主键，相同的可见范围可用于多个群。
DROP INDEX image_spaces_policy;
CREATE INDEX image_spaces_policy ON image_spaces(policy,enabled);
CREATE INDEX image_jobs_group_created ON image_jobs(group_id,created_at);

-- 只记录地狱空间到期后还未清除的对象键，便于存储故障恢复后重试。
CREATE TABLE image_abyss_cleanup (object_key TEXT PRIMARY KEY NOT NULL) WITHOUT ROWID;
