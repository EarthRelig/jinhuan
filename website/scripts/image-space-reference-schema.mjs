export function imageReferenceStatements(db) {
  return [
    db.prepare(`CREATE TABLE image_job_references (
      job_id TEXT NOT NULL REFERENCES image_jobs(id) ON DELETE CASCADE,
      position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 3),
      object_key TEXT NOT NULL UNIQUE CHECK (object_key GLOB 'd/image-space/?*'),
      mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png','image/jpeg','image/webp')),
      PRIMARY KEY (job_id,position)
    ) WITHOUT ROWID`),
    db.prepare('CREATE INDEX image_job_references_job ON image_job_references(job_id,position)'),
  ]
}
