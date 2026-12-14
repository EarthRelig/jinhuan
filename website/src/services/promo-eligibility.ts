import { activityRequirements, baseActivity } from './site-activity'

// 与 requireActivity(3) 一致。站内 3–5 级共用登录天数和发言数门槛，无需统计更高等级的投稿和互动。
export async function canAutoPublish(db: D1Database, uid: number): Promise<boolean> {
  const member = await db.prepare(`SELECT 1 FROM chat_members m WHERE m.group_id=8 AND m.user_id=?
    AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id)`).bind(uid).first()
  if (member) return true
  const counts = await baseActivity(db, uid), minimum = activityRequirements[2]
  return counts.login_days >= minimum.login_days && counts.messages >= minimum.messages
}
