import type { Env } from '../env'

const tables = [
  ['image_abyss_cleanup', 'object_key', ''],
  ['image_spaces', 'group_id', 'policy enabled version updated_by created_at updated_at'],
  ['image_providers', 'id', 'owner_id kind sizes max_concurrency version endpoint model credential_box bot_installation_id supports_image_edits paused deleted_at consecutive_failures cooldown_until cooldown_seconds probe_token dispatch_day dispatch_count last_dispatched_at created_at updated_at'],
  ['image_provider_groups', 'provider_id group_id', 'consented_at member_joined_at member_epoch version revoked_at disabled_at disabled_by label priority managed_by managed_at'],
  ['image_jobs', 'id', 'group_id requester_id requester_joined_at requester_epoch running_slot references_ready idempotency_key request_hash prompt persona_context size purpose requested_provider_id space_version policy_snapshot status provider_id provider_version grant_version lease_token lease_until event_id sent_at reassign_count holds_provider_slot failure_code created_at expires_at finished_at work_id published_at image_key thumb_key image_width image_height favorite_count like_count moderation_state moderated_by moderated_at deleted_at'],
  ['image_job_references', 'job_id position', 'object_key mime_type'],
  ['image_job_attempts', 'id', 'job_id group_id provider_id provider_version provider_kind model purpose sent_at finished_at outcome reason detail'],
  ['image_work_reactions', 'work_id user_id kind', 'created_at'],
  ['image_member_personas', 'group_id user_id', 'aliases look memory reference_key reference_mime created_at updated_at'],
] as const

// 核对定义而非只看名字，避免同名普通索引或错误的部分索引放行派发。
const indexes = [
  'CREATE INDEX image_spaces_policy ON image_spaces(policy,enabled)',
  'CREATE INDEX image_jobs_group_created ON image_jobs(group_id,created_at)',
  'CREATE UNIQUE INDEX image_providers_bot_installation ON image_providers(bot_installation_id) WHERE bot_installation_id IS NOT NULL',
  'CREATE INDEX image_providers_owner ON image_providers(owner_id,id)',
  'CREATE INDEX image_provider_groups_group ON image_provider_groups(group_id,provider_id) WHERE revoked_at IS NULL AND disabled_at IS NULL',
  'CREATE UNIQUE INDEX image_jobs_idempotency ON image_jobs(requester_id,group_id,idempotency_key)',
  'CREATE UNIQUE INDEX image_jobs_event ON image_jobs(event_id) WHERE event_id IS NOT NULL',
  'CREATE UNIQUE INDEX image_jobs_lease ON image_jobs(lease_token) WHERE lease_token IS NOT NULL',
  'CREATE UNIQUE INDEX image_jobs_work ON image_jobs(work_id) WHERE work_id IS NOT NULL',
  'CREATE UNIQUE INDEX image_jobs_work_group ON image_jobs(work_id,group_id)',
  "CREATE UNIQUE INDEX image_jobs_requester_queued ON image_jobs(requester_id) WHERE status='queued'",
  "CREATE UNIQUE INDEX image_jobs_requester_running ON image_jobs(requester_id,running_slot) WHERE status='running'",
  "CREATE INDEX image_jobs_queue ON image_jobs(created_at,id) WHERE status='queued'",
  "CREATE INDEX image_jobs_queue_expiry ON image_jobs(expires_at,id) WHERE status='queued'",
  "CREATE INDEX image_jobs_running_group ON image_jobs(group_id,id) WHERE status='running'",
  "CREATE INDEX image_jobs_provider_slots ON image_jobs(provider_id,id) WHERE status='running' OR holds_provider_slot=1",
  "CREATE INDEX image_jobs_lease_expiry ON image_jobs(lease_until,id) WHERE status='running'",
  "CREATE INDEX image_jobs_wall ON image_jobs(group_id,published_at DESC,work_id DESC) WHERE status='succeeded' AND work_id IS NOT NULL AND deleted_at IS NULL AND moderation_state<>'removed'",
  "CREATE INDEX image_jobs_wall_favorites ON image_jobs(group_id,favorite_count DESC,published_at DESC,work_id DESC) WHERE status='succeeded' AND work_id IS NOT NULL AND deleted_at IS NULL AND moderation_state<>'removed'",
  "CREATE INDEX image_jobs_wall_likes ON image_jobs(group_id,like_count DESC,published_at DESC,work_id DESC) WHERE status='succeeded' AND work_id IS NOT NULL AND deleted_at IS NULL AND moderation_state<>'removed'",
  'CREATE INDEX image_job_references_job ON image_job_references(job_id,position)',
  'CREATE INDEX image_job_attempts_provider ON image_job_attempts(provider_id,finished_at DESC,id DESC)',
  'CREATE INDEX image_job_attempts_group ON image_job_attempts(group_id,finished_at DESC,id DESC)',
  'CREATE INDEX image_job_attempts_job ON image_job_attempts(job_id,id)',
  'CREATE INDEX image_work_reactions_user ON image_work_reactions(user_id,kind,created_at DESC,work_id)',
]

const tableNames = tables.map(([name]) => `'${name}'`).join(',')
const schemaProbe = `SELECT type,name,tbl_name,sql,0 AS pk FROM sqlite_master
  WHERE type IN ('table','index') AND tbl_name IN (${tableNames})
  UNION ALL
  SELECT 'column', c.name, m.name, NULL, c.pk
  FROM sqlite_master AS m CROSS JOIN pragma_table_info(m.name) AS c
  WHERE m.type='table' AND m.name IN (${tableNames})`
type SchemaRow = { type: 'table' | 'index' | 'column'; name: string; tbl_name: string; sql: string | null; pk: number }

function hasRequiredSchema(rows: SchemaRow[]): boolean {
  const names = new Set(rows.filter(row => row.type === 'table').map(row => row.name))
  const definitions = new Set(rows.filter(row => row.type === 'index' && row.sql).map(row => row.sql!.replace(/\s+/g, ' ')))
  return indexes.every(sql => definitions.has(sql)) && tables.every(([name, keySpec, columnSpec]) => {
    if (!names.has(name)) return false
    const columns = rows.filter(row => row.type === 'column' && row.tbl_name === name)
    const primaryKey = columns.filter(row => row.pk > 0).sort((a, b) => a.pk - b.pk).map(row => row.name).join(' ')
    return primaryKey === keySpec && columnSpec.split(' ').filter(Boolean).every(column => columns.some(row => row.name === column))
  })
}

export type ImageSpaceReadiness = { ready: true } | {
  ready: false
  reason: 'schema_incomplete' | 'database_unavailable' | 'storage_unavailable'
}

/** 只读、不缓存。就绪不代表群已开通、调用方已授权或任何生成通道可用。 */
export async function checkImageSpaceReadiness(env: Partial<Pick<Env, 'DB' | 'BUCKET'>>): Promise<ImageSpaceReadiness> {
  const bucket = env.BUCKET
  if (!bucket || typeof bucket.head !== 'function' || typeof bucket.get !== 'function' ||
      typeof bucket.put !== 'function' || typeof bucket.delete !== 'function') {
    return { ready: false, reason: 'storage_unavailable' }
  }
  try {
    if (!env.DB) return { ready: false, reason: 'database_unavailable' }
    const { success, results } = await env.DB.prepare(schemaProbe).all<SchemaRow>()
    if (!success || !results) return { ready: false, reason: 'database_unavailable' }
    if (!hasRequiredSchema(results)) return { ready: false, reason: 'schema_incomplete' }
  } catch {
    return { ready: false, reason: 'database_unavailable' }
  }
  try {
    // 自托管 head 会吞掉磁盘错误，必须使用适配层的严格只读检查。
    const storage = bucket as R2Bucket & { checkImageSpaceReadiness?: () => Promise<void> }
    if (typeof storage.checkImageSpaceReadiness === 'function') await storage.checkImageSpaceReadiness()
    // Cloudflare R2 的 head 会抛出访问错误；对象不存在（null）正常。
    else await bucket.head('d/image-space/.readiness')
  } catch {
    return { ready: false, reason: 'storage_unavailable' }
  }
  return { ready: true }
}
