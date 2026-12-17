import { Hono } from 'hono'
import type { C, Ctx } from '../types'
import { randHex } from '../lib/crypto'
import { boundedJson, fail, sameOrigin } from '../lib/http'
import { isChatAdmin, isOwner, needUser } from '../services/auth'
import { assertChatHistory, assertCurrentAccess, needMember } from '../services/chat-access'
import { activityMessageId } from '../services/chat-polls'
import { chatExileViews, requireGroupSpeaking } from '../services/chat-exile'
import { anonRoster, exileAuthorLabel, isAnonGroup, publicChatName } from '../services/anon-identity'
import { seesAnonGroup } from '../services/identity-mask'

export const chatExile = new Hono<Ctx>()
const groupBase='/api/chat/groups/:id/exile'
const currentMember=(gid:string,uid:string)=>`EXISTS(
  SELECT 1 FROM chat_members m JOIN users u ON u.id=m.user_id
  WHERE m.group_id=${gid} AND m.user_id=${uid} AND u.kind='user' AND u.disabled=0
    AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id))`
async function exileRoom(c:C,gid:number) {
  const {u,g}=await needMember(c,gid)
  await assertCurrentAccess(c,u.id,gid)
  if(g.is_abyss) fail(400,'地狱修罗内不开放驱逐投票')
  c.header('cache-control','private, no-store')
  return {u,g}
}

async function rosterTarget(c:C,gid:number,ref:number) {
  let uid=ref
  let label:string|null=null
  if(isAnonGroup(gid)&&!seesAnonGroup(c.env,needUser(c))) {
    const visible=(await anonRoster(c,gid)).find(person=>person.id===ref)
    if(!visible) return fail(404,'成员不在名单中')
    label=visible.name||visible.username
    if(visible.anon&&!visible.anon.self) {
      const alias=await c.env.DB.prepare('SELECT user_id FROM anon_identities WHERE group_id=? AND alias_id=?')
        .bind(gid,ref).first<{user_id:number}>()
      if(!alias) return fail(404,'成员不在名单中')
      uid=alias.user_id
    }
  }
  const user=await c.env.DB.prepare(`SELECT id,name,username FROM users WHERE id=?2 AND ${currentMember('?1','?2')}`)
    .bind(gid,uid).first<{id:number;name:string|null;username:string}>()
  if(!user) return fail(404,'成员不在名单中')
  return {id:user.id,label:label??await publicChatName(c.env.DB,gid,user)}
}

async function messageTarget(c:C,gid:number,g:Awaited<ReturnType<typeof needMember>>['g'],mid:number) {
  const target=await c.env.DB.prepare(`SELECT m.id,m.user_id,m.created_at,u.name,u.username
    FROM chat_messages m JOIN users u ON u.id=m.user_id
    WHERE m.id=? AND m.group_id=? AND m.deleted=0 AND m.system_kind IS NULL AND u.kind='user' AND u.disabled=0`)
    .bind(mid,gid).first<{id:number;user_id:number;created_at:number;name:string|null;username:string}>()
  if(!target) return fail(404,'这位成员的消息不存在')
  assertChatHistory(g,target.id,target.created_at)
  return {id:target.user_id,label:isAnonGroup(gid)?await exileAuthorLabel(c.env.DB,gid,target):target.name||target.username}
}

function exileTargetIds(body:Record<string,unknown>,direct:boolean) {
  if(!direct||body.member_id===undefined) return {mid:activityMessageId(String(body.message_id??'')),ref:null}
  const ref=body.member_id
  if(typeof ref!=='number'||!Number.isSafeInteger(ref)||!ref||body.message_id!==undefined) return fail(400,'请选择一位群成员')
  return {mid:null,ref}
}

chatExile.post(groupBase, async c=>{
  sameOrigin(c)
  const gid=activityMessageId(c.req.param('id')),db=c.env.DB,{u,g}=await exileRoom(c,gid)
  const body=await boundedJson(c,512),direct=body.direct===true
  if(!direct&&!isChatAdmin(u)&&!isOwner(c,u)) fail(403,'只有管理员可以发起驱逐投票')
  const {mid,ref}=exileTargetIds(body,direct)
  const replay=()=>db.prepare(`SELECT 1 FROM abyss_roulette_exiles WHERE id=? AND actor_id=?
    AND group_id=? AND message_id IS ? AND member_ref IS ?`).bind(body.command_id,u.id,gid,mid,ref).first()
  const activeGrant=()=>db.prepare(`SELECT remaining FROM abyss_roulette_grants WHERE group_id=? AND user_id=? AND match_id=?
    AND expires_at>unixepoch() AND remaining>0`).bind(gid,u.id,body.grant).first()
  if(direct) {
    if(typeof body.command_id!=='string'||!/^[a-f0-9]{32}$/.test(body.command_id)
      ||typeof body.grant!=='string'||!/^[a-f0-9]{32}$/.test(body.grant)) return fail(400,'放逐令无效')
    if(await replay()) return c.json({ok:true,direct:true})
    if(!await activeGrant()) return fail(403,'本群的狱印已用完或已过期')
  }
  await requireGroupSpeaking(c,gid,u.id)
  const target=mid===null?await rosterTarget(c,gid,ref):await messageTarget(c,gid,g,mid)
  if(target.id===u.id) fail(400,'不能驱逐自己')
  if(direct) {
    const result=await db.prepare(`INSERT OR IGNORE INTO abyss_roulette_exiles(id,group_id,actor_id,target_id,message_id,member_ref,target_label,created_at)
      SELECT ?1,?2,?3,?4,?5,?8,?6,unixepoch() WHERE EXISTS(SELECT 1 FROM abyss_roulette_grants
        WHERE group_id=?2 AND user_id=?3 AND match_id=?7 AND expires_at>unixepoch() AND remaining>0)
        AND ${currentMember('?2','?3')} AND ${currentMember('?2','?4')}
        AND EXISTS(SELECT 1 FROM users WHERE id=?3 AND silenced=0)
        AND (?5 IS NULL OR EXISTS(SELECT 1 FROM chat_messages WHERE id=?5 AND group_id=?2 AND user_id=?4 AND deleted=0 AND system_kind IS NULL))
        AND (?8 IS NULL OR ?8=?4 OR EXISTS(SELECT 1 FROM anon_identities WHERE group_id=?2 AND user_id=?4 AND alias_id=?8))
        AND NOT EXISTS(SELECT 1 FROM chat_exile_mutes WHERE group_id=?2 AND user_id IN (?3,?4) AND until_at>unixepoch())`)
      .bind(body.command_id,gid,u.id,target.id,mid,target.label,body.grant,ref).run()
    if(!result.meta.changes&&!await replay()) {
      if(!await activeGrant()) return fail(403,'本群的狱印已用完或已过期')
      return fail(409,'该成员已离开，或有人正处于放逐禁言中')
    }
    return c.json({ok:true,direct:true})
  }
  const id=randHex(16)
  const [,insert]=await db.batch([
    db.prepare(`UPDATE chat_exile_proposals SET state='expired'
      WHERE group_id=?1 AND target_id=?2 AND state='open' AND expires_at<=unixepoch()`).bind(gid,target.id),
    db.prepare(`INSERT OR IGNORE INTO chat_exile_proposals(id,group_id,target_id,creator_id,target_label,created_at,expires_at)
      SELECT ?1,?2,?3,?4,?5,unixepoch(),unixepoch()+600
      WHERE ${currentMember('?2','?3')} AND ${currentMember('?2','?4')}
        AND NOT EXISTS(SELECT 1 FROM chat_exile_mutes WHERE group_id=?2 AND user_id IN (?3,?4) AND until_at>unixepoch())
        AND EXISTS(SELECT 1 FROM chat_messages WHERE id=?6 AND group_id=?2 AND user_id=?3 AND deleted=0 AND system_kind IS NULL)`)
      .bind(id,gid,target.id,u.id,target.label,mid),
  ])
  if(!insert.meta.changes) {
    const protectedWinner=await db.prepare('SELECT 1 FROM abyss_roulette_rewards WHERE user_id=? AND protected_until>unixepoch()')
      .bind(target.id).first()
    if(protectedWinner) return fail(409,'这位成员尚在轮盘胜利的五分钟保护期内','roulette_protected')
    return fail(409,'该成员不在群内、已有进行中的驱逐投票，或暂时不能发起投票')
  }
  return c.json({ok:true})
})

chatExile.post(groupBase+'/:mid/vote', async c=>{
  sameOrigin(c)
  const gid=activityMessageId(c.req.param('id')),mid=activityMessageId(c.req.param('mid')),db=c.env.DB
  const {u,g}=await exileRoom(c,gid)
  const {agree}=await boundedJson(c,512)
  if(typeof agree!=='boolean') return fail(400,'请选择同意或不同意')
  const message=await db.prepare(`SELECT id,created_at,system_ref FROM chat_messages
    WHERE id=? AND group_id=? AND system_kind='chat_exile' AND deleted=0`).bind(mid,gid)
    .first<{id:number;created_at:number;system_ref:string}>()
  if(!message) return fail(404,'驱逐投票不存在')
  assertChatHistory(g,message.id,message.created_at)
  const choice=Number(agree)
  const vote=await db.prepare(`INSERT OR IGNORE INTO chat_exile_votes(proposal_id,user_id,agree)
    SELECT p.id,?3,?4 FROM chat_exile_proposals p
    JOIN chat_messages m ON m.system_kind='chat_exile' AND m.system_ref=p.id AND m.group_id=p.group_id
    WHERE m.id=?1 AND p.group_id=?2 AND m.deleted=0 AND p.state='open' AND p.expires_at>unixepoch()
      AND ${currentMember('p.group_id','p.target_id')} AND ${currentMember('p.group_id','?3')}
      AND m.created_at>=(SELECT joined_at FROM chat_members WHERE group_id=p.group_id AND user_id=?3)`)
    .bind(mid,gid,u.id,choice).run()
  const result=(await chatExileViews(db,u.id,[message.system_ref])).get(message.system_ref)
  if(!vote.meta.changes&&result?.my_vote!==choice) return fail(409,'你已投票，或投票已结束')
  return c.json(result)
})
