import type { Env } from '../env.ts'

// 与地狱群的入群有效期共用 UTC+8 自然日。使用 SQLite 当前时间，
// 即使缩略图生成或回调跨过午夜，最终写入也会重新判断。
const today = '(unixepoch()+28800)/86400'
const inToday = (column: string) => `(${column}+28800)/86400=${today}`

export const currentImageMember = (alias: 'm') =>
  `NOT EXISTS(SELECT 1 FROM chat_group_policy d WHERE d.group_id=${alias}.group_id AND d.kind='abyss'
    AND NOT (${inToday(alias+'.joined_at')}))`

export const currentImageDay = (alias: 'image_jobs' | 'j') =>
  `NOT EXISTS(SELECT 1 FROM chat_group_policy d WHERE d.group_id=${alias}.group_id AND d.kind='abyss'
    AND NOT (${inToday(alias+'.created_at')} AND ${inToday(alias+'.requester_joined_at')}
      AND EXISTS(SELECT 1 FROM chat_members cm WHERE cm.group_id=${alias}.group_id AND cm.user_id=${alias}.requester_id
        AND cm.joined_at=${alias}.requester_joined_at AND cm.realtime_epoch IS ${alias}.requester_epoch)))`

const abyss = "group_id IN (SELECT group_id FROM chat_group_policy WHERE kind='abyss')"
const oldJob = `${abyss} AND created_at<?`
const oldPersona = `${abyss} AND updated_at<?`
const privateObject = /^d\/image-space\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

// 清除可读内容与登记待删文件在同一事务内。对象存储暂不可用时，下次巡检再删。
export async function cleanupAbyssImageSpace({DB,BUCKET}: Pick<Env, 'DB'|'BUCKET'>) {
  const start = await DB.prepare(`SELECT ${today}*86400-28800 AS start FROM sqlite_master
    WHERE type='table' AND name='image_abyss_cleanup'`).first<number>('start')
  if (start === null) return
  const stale = await DB.prepare(`SELECT 1 FROM image_jobs WHERE ${oldJob}
    UNION ALL SELECT 1 FROM image_member_personas WHERE ${oldPersona} LIMIT 1`).bind(start,start).first()
  if (stale) {
    const jobIds = `SELECT id FROM image_jobs WHERE ${oldJob}`
    await DB.batch([
      DB.prepare(`INSERT OR IGNORE INTO image_abyss_cleanup(object_key)
        SELECT image_key FROM image_jobs WHERE ${oldJob} AND image_key IS NOT NULL
        UNION ALL SELECT thumb_key FROM image_jobs WHERE ${oldJob} AND thumb_key IS NOT NULL
        UNION ALL SELECT object_key FROM image_job_references WHERE job_id IN (${jobIds})
        UNION ALL SELECT reference_key FROM image_member_personas WHERE ${oldPersona} AND reference_key IS NOT NULL`)
        .bind(start,start,start,start),
      DB.prepare(`DELETE FROM image_work_reactions WHERE work_id IN (SELECT work_id FROM image_jobs WHERE ${oldJob})`).bind(start),
      DB.prepare(`DELETE FROM image_job_attempts WHERE ${abyss} AND job_id IN (${jobIds})`).bind(start),
      DB.prepare(`DELETE FROM image_job_references WHERE job_id IN (${jobIds})`).bind(start),
      DB.prepare(`DELETE FROM image_jobs WHERE ${oldJob}`).bind(start),
      DB.prepare(`DELETE FROM image_member_personas WHERE ${oldPersona}`).bind(start),
    ])
  }

  const pending = await DB.prepare('SELECT object_key FROM image_abyss_cleanup ORDER BY object_key LIMIT 256')
    .all<{object_key:string}>()
  const keys = pending.results.map(row=>row.object_key)
  if (!keys.length) return
  // 原图、缩略图、临时图与个人形象图均使用随机 UUID。异常路径和仍在使用的对象一律保留。
  const used = await DB.prepare(`WITH pending AS (SELECT value AS k FROM json_each(?))
    SELECT image_key AS k FROM image_jobs WHERE image_key IN pending
    UNION ALL SELECT thumb_key FROM image_jobs WHERE thumb_key IN pending
    UNION ALL SELECT reference_key FROM image_member_personas WHERE reference_key IN pending
    UNION ALL SELECT object_key FROM image_job_references WHERE object_key IN pending`)
    .bind(JSON.stringify(keys)).all<{k:string}>()
  const live = new Set(used.results.map(row=>row.k))
  const done: string[] = []
  for (let i=0; i<keys.length; i+=8) {
    await Promise.all(keys.slice(i,i+8).map(async key=>{
      if (privateObject.test(key) && !live.has(key)) {
        try { await BUCKET.delete(key) } catch { return }
      }
      done.push(key)
    }))
  }
  if (done.length) await DB.prepare('DELETE FROM image_abyss_cleanup WHERE object_key IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(done)).run()
}
