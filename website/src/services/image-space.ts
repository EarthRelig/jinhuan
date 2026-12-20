import type { C, User } from '../types.ts'
import { checkImageSpaceReadiness } from './image-space-readiness.ts'

const isOwner = (c: C, user: Pick<User, 'id'>) => (c.env.ADMIN_USER_IDS ?? '').split(',').some(raw => /^-?\d+$/.test(raw.trim()) && Number(raw.trim()) === user.id)
const isChatAdmin = (user: User) => !!user.is_admin || user.role === 'gadmin'

export type ImageSpacePolicy = 'members_only' | 'public_media'
export type ImageSpaceRow = { group_id: number; policy: ImageSpacePolicy; enabled: number; version: number }
export type ImageSpaceCapabilities = {
  enabled: boolean
  policy: ImageSpacePolicy | null
  can_create: boolean
  can_reference: boolean
  /** 本群当前启用服务支持的尺寸并集；参考图任务只看支持图片编辑的直连服务。 */
  sizes: string[] | null
  reference_sizes: string[] | null
  can_read_details: boolean
  can_read_prompt: boolean
  can_read_media: boolean
  media_public: boolean
  can_manage: boolean
}

export async function findImageSpace(db: D1Database, groupId: number) {
  return db.prepare('SELECT group_id,policy,enabled,version FROM image_spaces WHERE group_id=?').bind(groupId).first<ImageSpaceRow>()
}

/** 绑定必须以群 ID 为准；匿名群及 BOT 空间所属的站长内部群不接受绑定。 */
export async function validateImageSpaceGroup(db: D1Database, groupId: number) {
  // chat/1 is the site's fixed anonymous group; reject it independently of display name.
  if (!Number.isSafeInteger(groupId) || groupId <= 0 || groupId === 1) return false
  const group = await db.prepare('SELECT id FROM chat_groups WHERE id=?').bind(groupId).first()
  const internal = await db.prepare('SELECT 1 FROM chat_group_policy WHERE group_id=?').bind(groupId).first()
  return !!group && !internal
}

export async function imageSpaceSetupIsComplete(db: D1Database) {
  const rows = (await db.prepare('SELECT group_id,policy FROM image_spaces').all<ImageSpaceRow>()).results ?? []
  if (rows.length !== 2 || rows[0].group_id === rows[1].group_id ||
      !rows.some(row => row.policy === 'members_only') || !rows.some(row => row.policy === 'public_media')) return false
  for (const row of rows) if (!await validateImageSpaceGroup(db, row.group_id)) return false
  return true
}

/** 管理员只能管理公开媒体空间；members_only 专属分支不继承 gadmin 权限。 */
export async function canManageImageSpace(c: C, user: User, groupId: number, policy: ImageSpacePolicy) {
  if (isOwner(c, user)) return true
  if (policy === 'members_only') return user.is_admin === 1 || user.role === 'admin'
  if (!isChatAdmin(user) || groupId === 1) return false
  return !(await c.env.DB.prepare('SELECT 1 FROM chat_group_policy WHERE group_id=?').bind(groupId).first())
}

export function canDeleteOwnImageWork(user: User | null | undefined, authorId: number) {
  return !!user && !user.disabled && user.kind !== 'bot' && user.id === authorId
}

type ImageWorkReadInput = { groupId: number; snapshot: ImageSpacePolicy; publishedAt: number }
type ImageWorkMemberHistory = { joinedAt: number; fullHistoryRead?: boolean }

async function readableImageWorkPolicy(c: C, work: ImageWorkReadInput): Promise<ImageSpacePolicy | null> {
  const ready = await checkImageSpaceReadiness(c.env)
  if (!ready.ready) return null
  const current = await findImageSpace(c.env.DB, work.groupId)
  if (!current || current.enabled !== 1 || current.policy !== work.snapshot ||
      !(await imageSpaceSetupIsComplete(c.env.DB))) return null
  return current.policy
}

function isWithinImageWorkHistory(work: ImageWorkReadInput, history?: ImageWorkMemberHistory) {
  // 秒级时间不能区分入群当秒的先后；只有完整历史授权可以跳过时间边界。
  return !!history && (history.fullHistoryRead === true || work.publishedAt > history.joinedAt)
}

/**
 * 作品墙、详情、提示词和复用使用此判定，两种策略都受入群历史约束。
 * work 必须来自服务端已发布且未删除或下架的作品；history 只能来自服务端验证的本群当前有效成员
 * 及本次入群历史授权，不能使用请求参数或以管理权限代替。
 */
export async function canReadImageWorkDetails(c: C, work: ImageWorkReadInput, history: ImageWorkMemberHistory): Promise<boolean> {
  return isWithinImageWorkHistory(work, history) && (await readableImageWorkPolicy(c, work)) !== null
}

/**
 * 仅供原图、缩略图等媒体入口使用，不授予作品详情或提示词权限。work 同样须从服务端读取并检查作品状态。
 * public_media 无需登录或成员历史；members_only 必须传入经服务端验证的本群当前成员历史。
 */
export async function canReadImageWorkMedia(c: C, work: ImageWorkReadInput, history?: ImageWorkMemberHistory): Promise<boolean> {
  const policy = await readableImageWorkPolicy(c, work)
  return policy === 'public_media' || (policy === 'members_only' && isWithinImageWorkHistory(work, history))
}

/** 当前成员的空间级能力，仅供入口展示；具体作品仍须单独判断读取权限。 */
export async function imageSpaceCapabilities(c: C, user: User, groupId: number): Promise<ImageSpaceCapabilities> {
  const noAccess: ImageSpaceCapabilities = {
    enabled: false, policy: null, can_create: false, can_reference: false, sizes: [], reference_sizes: [], can_read_details: false,
    can_read_prompt: false, can_read_media: false, media_public: false, can_manage: false,
  }
  const ready = await checkImageSpaceReadiness(c.env)
  if (!ready.ready || !(await imageSpaceSetupIsComplete(c.env.DB))) return noAccess
  const space = await findImageSpace(c.env.DB, groupId)
  if (!space || space.enabled !== 1) return noAccess
  // 只看本群当前可派单的服务；结果仅用于界面提示，派单时调度器仍按尺寸逐单复核。
  const { results: active } = await c.env.DB.prepare(`SELECT p.kind,p.sizes,p.supports_image_edits FROM image_provider_groups g JOIN image_providers p ON p.id=g.provider_id
    JOIN chat_members m ON m.group_id=g.group_id AND m.user_id=p.owner_id JOIN users u ON u.id=m.user_id
    WHERE g.group_id=? AND p.paused=0 AND p.deleted_at IS NULL AND g.revoked_at IS NULL AND g.disabled_at IS NULL
      AND m.joined_at=g.member_joined_at AND m.realtime_epoch IS g.member_epoch AND u.disabled=0 AND u.kind='user'
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id)`).bind(groupId).all<{ kind: string; sizes: string; supports_image_edits: number }>()
  // 有任一服务未配置尺寸（不限）时返回 null：界面不禁用任何组合，也允许不指定尺寸。
  const sizesOf = (rows: typeof active): string[] | null => {
    const lists = rows.map(row => { try { return JSON.parse(row.sizes) as string[] } catch { return [] } })
    return lists.some(list => !list.length) ? null : [...new Set(lists.flat())]
  }
  const editors = active.filter(row => row.kind === 'direct' && row.supports_image_edits === 1)
  return {
    enabled: true,
    policy: space.policy,
    can_create: true,
    can_reference: editors.length > 0,
    sizes: sizesOf(active),
    reference_sizes: sizesOf(editors),
    can_read_details: true,
    can_read_prompt: true,
    can_read_media: true,
    media_public: space.policy === 'public_media',
    can_manage: await canManageImageSpace(c, user, groupId, space.policy),
  }
}
