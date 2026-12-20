import { getCookie } from 'hono/cookie'
import type { MiddlewareHandler } from 'hono'
import type { C, Ctx } from '../types'
import { sha256 } from '../lib/crypto'
import { now } from '../lib/time'
import { findSessionUser } from './auth'
import { isChatBotProtocol } from './chat-bot-protocol'
import { isImageBotProtocol } from '../routes/image-bots.ts'

// 只让精确的图片地址进入媒体处理器，是否公开仍由作品及当前群策略决定。
export function isImageWorkMediaRead(method:string,path:string) {
  return (method==='GET'||method==='HEAD') && /^\/api\/image-works\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\/media$/.test(path)
}
const publicAssets=/^\/(?:assets\/app-[\w-]+\.(?:js|css)|logo\.svg|favicon\.svg|sw\.js)$/
const authPages=new Set(['/login','/register','/reset','/i','/auth/email/verify','/account-password.html'])
const authApi=new Set([
  '/api/auth/config','/api/auth/login','/api/auth/password-login','/api/auth/register',
  '/api/auth/token/check','/api/auth/email/verify','/api/auth/reset/request','/api/auth/reset/confirm',
  '/api/auth/google/pending','/api/auth/google/complete',
  '/auth/login','/auth/callback','/auth/google/start','/auth/google/callback','/auth/github/start','/auth/github/callback',
  '/auth/logout','/auth/dev',
  '/oauth/authorize','/oauth/token','/oauth/userinfo','/oauth/revoke','/oauth/jwks.json',
  '/.well-known/openid-configuration','/.well-known/oauth-authorization-server',
  '/hb/balance','/hb/transfer','/hb/query',
])
const invitePage=/^\/i\/[A-HJ-NP-Z2-9]{8}$/i
const inviteCheck=/^\/api\/invites\/[A-HJ-NP-Z2-9]{8}$/i
const externalMiniApp=/^\/api\/miniapp\/(?:read|write|production|sandbox|gallery|bottles)(?:\/|$)/
const noCache={'cache-control':'private, no-store','cdn-cache-control':'no-store'}
export const siteUnavailable=(c:C)=>c.html(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>503 Service Temporarily Unavailable</title></head>
<body><center><h1>503 Service Temporarily Unavailable</h1></center><hr><center>nginx</center></body></html>`,503,{...noCache,'x-robots-tag':'noindex, nofollow'})
function keepPrivate(c:Parameters<MiddlewareHandler<Ctx>>[0]) {
  if(c.res.status===101) return
  const res=new Response(c.res.body,c.res)
  for(const [name,value] of Object.entries(noCache)) res.headers.set(name,value)
  c.res=res
}

export const siteAccess:MiddlewareHandler<Ctx>=async(c,next)=>{
  const path=c.req.path,read=c.req.method==='GET'||c.req.method==='HEAD'
  const bareDomain=path==='/'&&read
  c.set('user',null)
  if(read&&publicAssets.test(path)) return next()
  const sid=getCookie(c,'sid')
  if(sid){
    const sessionId=await sha256(sid)
    const u=await findSessionUser(c.env.DB,sessionId)
    if(u){
      if(bareDomain){
        const member=await c.env.DB.prepare(`SELECT 1 FROM chat_members m JOIN chat_groups g ON g.id=m.group_id
          WHERE m.group_id=8 AND m.user_id=?
            AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=m.group_id AND b.user_id=m.user_id)`).bind(u.id).first()
        if(member) return c.body(null,302,{...noCache,location:'/gallery'})
        return siteUnavailable(c)
      }
      c.set('user',u)
      c.set('sessionId',sessionId)
      const time=now(), updates=[]
      if(time-(u.last_seen??0)>120) updates.push(c.env.DB.prepare('UPDATE users SET last_seen=? WHERE id=?').bind(time,u.id))
      if(time-u.session_seen_at>120) updates.push(c.env.DB.prepare('UPDATE sessions SET seen_at=? WHERE id=?').bind(time,sessionId))
      if(updates.length) c.executionCtx.waitUntil(c.env.DB.batch(updates).catch(()=>{}))
      if(path==='/api/internal/session-check') return c.body(null,204,noCache)
      await next()
      keepPrivate(c)
      return
    }
  }
  if(bareDomain) return siteUnavailable(c)
  if(path==='/api/me'&&read) return c.json({user:null},200,noCache)
  if(path==='/api/me/login-password'&&read) return c.json({error:'请先登录'},401,noCache)
  if(authApi.has(path)||read&&(authPages.has(path)||invitePage.test(path)||inviteCheck.test(path))||
    externalMiniApp.test(path)||isChatBotProtocol(c.req.method,path)||isImageBotProtocol(c.req.method,path)||isImageWorkMediaRead(c.req.method,path)){
    await next()
    keepPrivate(c)
    return
  }
  if(path==='/api/internal/session-check') return c.body(null,401,noCache)
  if(read&&(!path.startsWith('/api/')||c.req.header('accept')?.includes('text/html'))) return siteUnavailable(c)
  return c.json({error:'服务暂时不可用',code:'site_unavailable'},503,noCache)
}
