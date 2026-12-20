import type { C } from '../types.ts'
import { fail } from '../lib/http.ts'
import { sanitizeDirectImage, type DirectImageMime } from './image-space-image.ts'

export const IMAGE_REFERENCE_MAX_COUNT = 4
export const IMAGE_REFERENCE_MAX_BYTES = 20 * 1024 * 1024
export type CleanImageReference = { bytes: Uint8Array; mime: DirectImageMime }
export type StoredImageReference = { position: number; bytes: Uint8Array; mime: DirectImageMime }

const TYPES = new Set<DirectImageMime>(['image/png','image/jpeg','image/webp'])

export async function cleanImageReferences(files: File[]): Promise<CleanImageReference[]> {
  if (files.length > IMAGE_REFERENCE_MAX_COUNT) fail(400,'最多添加 4 张参考图')
  const result: CleanImageReference[] = []
  for (const file of files) {
    if (!file.size || file.size > IMAGE_REFERENCE_MAX_BYTES || !TYPES.has(file.type as DirectImageMime))
      fail(400,'参考图只支持 PNG、JPEG 或 WebP，每张不超过 20 MiB')
    const cleaned = await sanitizeDirectImage(new Uint8Array(await file.arrayBuffer()))
    if (!cleaned) fail(400,'参考图无法解码或尺寸超出限制')
    result.push(cleaned as CleanImageReference)
  }
  return result
}

export async function storeImageReferences(c:C,jobId:string,files:CleanImageReference[]) {
  const saved: string[] = []
  try {
    const rows=[]
    for(let position=0;position<files.length;position++) {
      const file=files[position], key=`d/image-space/${crypto.randomUUID()}`
      if(!await c.env.BUCKET.put(key,file.bytes,{httpMetadata:{contentType:file.mime,cacheControl:'private, no-store'}})) throw new Error('参考图存储失败')
      saved.push(key)
      rows.push(c.env.DB.prepare('INSERT INTO image_job_references(job_id,position,object_key,mime_type) VALUES(?,?,?,?)').bind(jobId,position,key,file.mime))
    }
    if(rows.length) await c.env.DB.batch(rows)
  } catch {
    await Promise.all(saved.map(key=>c.env.BUCKET.delete(key))).catch(()=>console.warn('image_reference_cleanup_pending'))
    throw new Error('参考图保存失败')
  }
}

export async function readImageReferences(db:D1Database,bucket:R2Bucket,jobId:string):Promise<StoredImageReference[]> {
  const rows=await db.prepare('SELECT position,object_key,mime_type FROM image_job_references WHERE job_id=? ORDER BY position').bind(jobId)
    .all<{position:number;object_key:string;mime_type:DirectImageMime}>()
  const files:StoredImageReference[]=[]
  for(const row of rows.results??[]) {
    if(!/^d\/image-space\/[a-f0-9-]{36}$/.test(row.object_key)||!TYPES.has(row.mime_type)) fail(409,'参考图暂不可用')
    const object=await bucket.get(row.object_key), parts:Uint8Array[]=[]
    if(!object?.body) fail(409,'参考图暂不可用')
    const reader=object!.body!.getReader();let size=0
    try {
      while(true) {
        const {done,value}=await reader.read();if(done)break
        size+=value.byteLength
        if(size>IMAGE_REFERENCE_MAX_BYTES){await reader.cancel();fail(413,'参考图过大')}
        parts.push(value)
      }
    } finally {reader.releaseLock()}
    const bytes=new Uint8Array(size);let offset=0
    for(const part of parts){bytes.set(part,offset);offset+=part.byteLength}
    const cleaned=await sanitizeDirectImage(bytes,row.mime_type)
    if(!cleaned) fail(409,'参考图无法解码')
    files.push({position:row.position,bytes:cleaned as Uint8Array,mime:row.mime_type})
  }
  return files
}

export async function deleteImageReferences(db:D1Database,bucket:R2Bucket,jobId:string) {
  const rows=await db.prepare('SELECT object_key FROM image_job_references WHERE job_id=?').bind(jobId).all<{object_key:string}>()
  if(rows.results?.length) {
    try {
      await Promise.all(rows.results.map(row=>bucket.delete(row.object_key)))
      await db.prepare('DELETE FROM image_job_references WHERE job_id=?').bind(jobId).run()
    } catch { console.warn('image_reference_cleanup_pending') }
  }
}

export async function cleanupFinishedImageReferences(db:D1Database,bucket:R2Bucket) {
  const rows=await db.prepare(`SELECT r.job_id,r.object_key FROM image_job_references r JOIN image_jobs j ON j.id=r.job_id
    WHERE j.status NOT IN ('queued','running') ORDER BY r.job_id,r.position LIMIT 64`).all<{job_id:string;object_key:string}>()
  if(!rows.results?.length)return
  const jobs=[...new Set(rows.results.map(row=>row.job_id))]
  try {
    await Promise.all(rows.results.map(row=>bucket.delete(row.object_key)))
    await db.batch(jobs.map(id=>db.prepare(`DELETE FROM image_job_references WHERE job_id=? AND EXISTS(
      SELECT 1 FROM image_jobs WHERE id=? AND status NOT IN ('queued','running'))`).bind(id,id)))
  } catch { console.warn('image_reference_cleanup_pending') }
}
