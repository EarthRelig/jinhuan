-- 群生图空间。旧群、账号和机器人安装只保存逻辑引用，不阻塞旧路径删除；使用时须复查其当前状态。
-- 每个群一份空间，按策略（仅成员 / 公开媒体）各绑定一个群。默认关闭，由站长开启。
CREATE TABLE image_spaces (
  group_id INTEGER PRIMARY KEY,
  policy TEXT NOT NULL CHECK (policy IN ('members_only','public_media')),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX image_spaces_policy ON image_spaces(policy);

-- 生图服务：API 直连（加密保存密钥）或已登记的群机器人回调。sizes 为空数组表示不限尺寸。
CREATE TABLE image_providers (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('direct','bot')),
  sizes TEXT NOT NULL CHECK (json_valid(sizes) AND json_type(sizes)='array'),
  max_concurrency INTEGER NOT NULL DEFAULT 1 CHECK (max_concurrency IN (1,2,3,4)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  endpoint TEXT,
  model TEXT,
  credential_box TEXT,
  bot_installation_id TEXT,
  -- 只有声明支持 /images/edits 的直连服务才接收参考图任务。
  supports_image_edits INTEGER NOT NULL DEFAULT 0 CHECK (supports_image_edits IN (0,1)),
  paused INTEGER NOT NULL DEFAULT 1 CHECK (paused IN (0,1)),
  deleted_at INTEGER,
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  cooldown_until INTEGER,
  cooldown_seconds INTEGER NOT NULL DEFAULT 0 CHECK (cooldown_seconds BETWEEN 0 AND 3600),
  probe_token TEXT,
  dispatch_day TEXT,
  dispatch_count INTEGER NOT NULL DEFAULT 0 CHECK (dispatch_count >= 0),
  last_dispatched_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((kind='direct' AND bot_installation_id IS NULL)
    OR (kind='bot' AND bot_installation_id IS NOT NULL AND endpoint IS NULL AND model IS NULL AND credential_box IS NULL)),
  CHECK (deleted_at IS NULL OR credential_box IS NULL)
);
CREATE UNIQUE INDEX image_providers_bot_installation ON image_providers(bot_installation_id) WHERE bot_installation_id IS NOT NULL;
CREATE INDEX image_providers_owner ON image_providers(owner_id,id);

CREATE TABLE image_provider_groups (
  provider_id TEXT NOT NULL REFERENCES image_providers(id),
  group_id INTEGER NOT NULL REFERENCES image_spaces(group_id),
  consented_at INTEGER NOT NULL,
  member_joined_at INTEGER NOT NULL,
  member_epoch TEXT, -- 0231 前已在群的成员可能没有代际；用 IS 与当前 realtime_epoch 比较。
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  revoked_at INTEGER,
  disabled_at INTEGER,
  disabled_by INTEGER,
  -- 群管理员维护：渠道备注名与派单优先级（2 优先、1 普通、0 备用）。改这两项不升 version，不影响在途任务。
  label TEXT CHECK (label IS NULL OR length(label) BETWEEN 1 AND 40),
  priority INTEGER NOT NULL DEFAULT 1 CHECK (priority IN (0,1,2)),
  managed_by INTEGER,
  managed_at INTEGER,
  PRIMARY KEY (provider_id,group_id),
  CHECK ((disabled_at IS NULL) = (disabled_by IS NULL))
) WITHOUT ROWID;
CREATE INDEX image_provider_groups_group ON image_provider_groups(group_id,provider_id) WHERE revoked_at IS NULL AND disabled_at IS NULL;

-- 生图任务与作品同表：成功的创作任务即一件作品。size 为空串表示不指定尺寸。
CREATE TABLE image_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  group_id INTEGER NOT NULL REFERENCES image_spaces(group_id),
  requester_id INTEGER NOT NULL,
  requester_joined_at INTEGER NOT NULL,
  requester_epoch TEXT,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  prompt TEXT NOT NULL,
  -- 生图时附加的人物说明，只发给上游，不出现在作品墙的提示词里。
  persona_context TEXT NOT NULL DEFAULT '' CHECK (length(persona_context) <= 6000),
  size TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'creation' CHECK (purpose IN ('creation','test')),
  requested_provider_id TEXT REFERENCES image_providers(id),
  space_version INTEGER NOT NULL CHECK (space_version > 0),
  policy_snapshot TEXT NOT NULL CHECK (policy_snapshot IN ('members_only','public_media')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','succeeded','failed','cancelled','expired')),
  -- 每人最多两个运行位；第二个运行位由站长显式开启。
  running_slot INTEGER NOT NULL DEFAULT 1 CHECK (running_slot IN (1,2)),
  -- 带参考图的任务须等对象与索引都写入后才可认领。
  references_ready INTEGER NOT NULL DEFAULT 1 CHECK (references_ready IN (0,1)),
  provider_id TEXT REFERENCES image_providers(id),
  provider_version INTEGER,
  grant_version INTEGER,
  lease_token TEXT,
  lease_until INTEGER,
  event_id TEXT,
  sent_at INTEGER,
  reassign_count INTEGER NOT NULL DEFAULT 0 CHECK (reassign_count IN (0,1,2)),
  holds_provider_slot INTEGER NOT NULL DEFAULT 0 CHECK (holds_provider_slot IN (0,1)),
  failure_code TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  finished_at INTEGER,
  work_id TEXT,
  published_at INTEGER,
  image_key TEXT CHECK (image_key GLOB 'd/image-space/?*'),
  thumb_key TEXT CHECK (thumb_key GLOB 'd/image-space/?*'),
  -- 上游不一定按请求尺寸出图；另记成品实际像素。
  image_width INTEGER CHECK (image_width IS NULL OR image_width BETWEEN 1 AND 4096),
  image_height INTEGER CHECK (image_height IS NULL OR image_height BETWEEN 1 AND 4096),
  favorite_count INTEGER NOT NULL DEFAULT 0 CHECK (favorite_count >= 0),
  like_count INTEGER NOT NULL DEFAULT 0 CHECK (like_count >= 0),
  moderation_state TEXT CHECK (moderation_state IN ('visible','removed')),
  moderated_by INTEGER,
  moderated_at INTEGER,
  deleted_at INTEGER,
  CHECK (status<>'running' OR (provider_id IS NOT NULL AND provider_version IS NOT NULL AND lease_token IS NOT NULL AND lease_until IS NOT NULL)),
  CHECK (holds_provider_slot=0 OR (status='failed' AND provider_id IS NOT NULL AND sent_at IS NOT NULL)),
  CHECK ((status='succeeded' AND purpose='creation') = (work_id IS NOT NULL)),
  CHECK ((work_id IS NULL) = (published_at IS NULL) AND (work_id IS NULL) = (moderation_state IS NULL)),
  CHECK ((work_id IS NOT NULL AND deleted_at IS NULL AND image_key IS NOT NULL)
    OR ((work_id IS NULL OR deleted_at IS NOT NULL) AND image_key IS NULL AND thumb_key IS NULL))
);
CREATE UNIQUE INDEX image_jobs_idempotency ON image_jobs(requester_id,group_id,idempotency_key);
CREATE UNIQUE INDEX image_jobs_event ON image_jobs(event_id) WHERE event_id IS NOT NULL;
CREATE UNIQUE INDEX image_jobs_lease ON image_jobs(lease_token) WHERE lease_token IS NOT NULL;
CREATE UNIQUE INDEX image_jobs_work ON image_jobs(work_id) WHERE work_id IS NOT NULL;
CREATE UNIQUE INDEX image_jobs_work_group ON image_jobs(work_id,group_id);
CREATE UNIQUE INDEX image_jobs_requester_queued ON image_jobs(requester_id) WHERE status='queued';
CREATE UNIQUE INDEX image_jobs_requester_running ON image_jobs(requester_id,running_slot) WHERE status='running';
CREATE INDEX image_jobs_queue ON image_jobs(created_at,id) WHERE status='queued';
CREATE INDEX image_jobs_queue_expiry ON image_jobs(expires_at,id) WHERE status='queued';
CREATE INDEX image_jobs_running_group ON image_jobs(group_id,id) WHERE status='running';
CREATE INDEX image_jobs_provider_slots ON image_jobs(provider_id,id) WHERE status='running' OR holds_provider_slot=1;
CREATE INDEX image_jobs_lease_expiry ON image_jobs(lease_until,id) WHERE status='running';
CREATE INDEX image_jobs_wall ON image_jobs(group_id,published_at DESC,work_id DESC)
  WHERE status='succeeded' AND work_id IS NOT NULL AND deleted_at IS NULL AND moderation_state<>'removed';
CREATE INDEX image_jobs_wall_favorites ON image_jobs(group_id,favorite_count DESC,published_at DESC,work_id DESC)
  WHERE status='succeeded' AND work_id IS NOT NULL AND deleted_at IS NULL AND moderation_state<>'removed';
CREATE INDEX image_jobs_wall_likes ON image_jobs(group_id,like_count DESC,published_at DESC,work_id DESC)
  WHERE status='succeeded' AND work_id IS NOT NULL AND deleted_at IS NULL AND moderation_state<>'removed';

-- 临时参考图只在所属任务处理期间保留；成功、失败或过期后清理。
CREATE TABLE image_job_references (
  job_id TEXT NOT NULL REFERENCES image_jobs(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 3),
  object_key TEXT NOT NULL UNIQUE CHECK (object_key GLOB 'd/image-space/?*'),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png','image/jpeg','image/webp')),
  PRIMARY KEY (job_id,position)
) WITHOUT ROWID;
CREATE INDEX image_job_references_job ON image_job_references(job_id,position);

-- 每次实际派给渠道的尝试各记一条，含改派和测试，用于判断哪个渠道出问题。
-- 只记结果分类、HTTP 状态与安全错误码，不记提示词、密钥或上游原文。保留 90 天。
CREATE TABLE image_job_attempts (
  id INTEGER PRIMARY KEY,
  job_id TEXT NOT NULL,
  group_id INTEGER NOT NULL,
  provider_id TEXT NOT NULL,
  provider_version INTEGER,
  provider_kind TEXT CHECK (provider_kind IS NULL OR provider_kind IN ('direct','bot')),
  model TEXT CHECK (model IS NULL OR length(model) <= 100),
  purpose TEXT NOT NULL CHECK (purpose IN ('creation','test')),
  sent_at INTEGER,
  finished_at INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded','refused','uncertain','not_sent','lost')),
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 40),
  detail TEXT CHECK (detail IS NULL OR length(detail) <= 120)
);
CREATE INDEX image_job_attempts_provider ON image_job_attempts(provider_id,finished_at DESC,id DESC);
CREATE INDEX image_job_attempts_group ON image_job_attempts(group_id,finished_at DESC,id DESC);
CREATE INDEX image_job_attempts_job ON image_job_attempts(job_id,id);

-- 作品的收藏与爱心。收藏进个人收藏室，爱心只计数；每人每作品每种最多一次。
CREATE TABLE image_work_reactions (
  work_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('favorite','like')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (work_id,user_id,kind)
) WITHOUT ROWID;
CREATE INDEX image_work_reactions_user ON image_work_reactions(user_id,kind,created_at DESC,work_id);

-- 群成员人物画像：每群每人一条，只有本人能编辑，群友生图时都用这一份。
-- 本人没填时使用公共默认画像（昵称 + 头像），默认画像不入库。
-- 参考图为空时使用成员当前头像；reference_key 指向本人上传的专用形象图。
CREATE TABLE image_member_personas (
  group_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(aliases) AND json_type(aliases)='array'),
  look TEXT NOT NULL DEFAULT '' CHECK (length(look) <= 500),
  memory TEXT NOT NULL DEFAULT '' CHECK (length(memory) <= 1000),
  reference_key TEXT CHECK (reference_key IS NULL OR reference_key GLOB 'd/image-space/?*'),
  reference_mime TEXT CHECK (reference_mime IS NULL OR reference_mime IN ('image/png','image/jpeg','image/webp')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (group_id,user_id),
  CHECK ((reference_key IS NULL) = (reference_mime IS NULL))
) WITHOUT ROWID;
