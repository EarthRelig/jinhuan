import {Hono} from 'hono'
import type {Ctx} from '../types'
import {boundedJson,fail,sameOrigin} from '../lib/http'
import {assertCurrentAccess} from '../services/chat-access'
import {needUser} from '../services/auth'
import {activityMessageId} from '../services/chat-polls'
import {publicChatName} from '../services/anon-identity'
// @ts-expect-error 浏览器与服务端使用同一套确定性战斗规则。
import {create,act,roles} from '../../public/ascent/game.js'
// @ts-expect-error 每日种子与难度使用同一算法。
import {daily,dayOf} from '../../public/ascent/ascension.js'
// @ts-expect-error 浏览器与服务端校验相同的可达节点。
import {availableRooms,routeVersion} from '../../public/ascent/routes.js'

export const ascent=new Hono<Ctx>()
const path='/api/chat/groups/:gid/ascent'
type Result={name:string|null;username:string;id:number;job:number;level:number;floor:number;won:number;inverse:number;moves:number;day:number}
ascent.get(path,async c=>{
  const gid=activityMessageId(c.req.param('gid')),u=needUser(c),db=c.env.DB,day=dayOf()
  await assertCurrentAccess(c,u.id,gid)
  const top=(date:number)=>db.prepare(`SELECT u.id,u.username,coalesce(nullif(u.nick,''),u.name) name,s.job,s.level,s.floor,s.won,s.inverse,s.moves,s.day
    FROM ascent_scores s JOIN users u ON u.id=s.player JOIN chat_members cm ON cm.user_id=u.id AND cm.group_id=s.gid
    WHERE s.gid=? AND s.day=? AND u.disabled=0 AND NOT EXISTS (SELECT 1 FROM chat_bans b WHERE b.user_id=u.id AND b.group_id=s.gid)
    AND NOT EXISTS (SELECT 1 FROM chat_group_policy p WHERE p.group_id=s.gid AND p.kind='abyss' AND (cm.joined_at+28800)/86400<>?)
    ORDER BY s.score DESC,s.finished LIMIT 20`).bind(gid,date,day)
  const [best,today,progress]=await db.batch([top(0),top(day),db.prepare('SELECT job,level FROM ascent_scores WHERE gid=? AND player=? AND day=0 AND won=1').bind(gid,u.id)])
  const display=(rows:unknown[])=>Promise.all((rows as Result[]).map(async row=>({
    name:await publicChatName(db,gid,row),job:row.job,level:row.level,floor:row.floor,won:row.won,inverse:row.inverse,moves:row.moves
  })))
  return c.json({day,best:await display(best.results),today:await display(today.results),progress:progress.results},200,{'Cache-Control':'private, no-store'})
})

ascent.post(path,async c=>{
  sameOrigin(c)
  const gid=activityMessageId(c.req.param('gid')),u=needUser(c),db=c.env.DB
  await assertCurrentAccess(c,u.id,gid)
  const {job,seed,level,inverse,day,moves,mapVersion=1}=await boundedJson(c,131072)
  if(typeof job!=='number'||!Number.isInteger(job)||!roles[job]||typeof seed!=='number'||seed!==(seed>>>0)||
    typeof level!=='number'||!Number.isInteger(level)||level<0||level>10||typeof inverse!=='boolean'||typeof day!=='number'||
    (mapVersion!==1&&mapVersion!==routeVersion)||!Array.isArray(moves)||moves.length<1||moves.length>6000)return fail(400,'挑战参数无效')
  const today=dayOf()
  if(day!==0){
    const expected=daily(today)
    if(day!==today||seed!==expected.seed||job!==expected.role||level!==expected.level||inverse)return fail(409,'每日挑战已更换')
  }else if(level||inverse){
    const prev=await db.prepare('SELECT level FROM ascent_scores WHERE gid=? AND player=? AND job=? AND day=0 AND won=1').bind(gid,u.id,job).first<{level:number}>()
    if(!prev||level>prev.level+1)return fail(409,'请先在本群完成前一档挑战')
  }
  const run=create(seed,roles[job].id,0,level,inverse,mapVersion)
  run.daily=day
  for(const move of moves){
    if(!Array.isArray(move)||move.length!==2||typeof move[0]!=='string'||move[0].length>16||!Number.isInteger(move[1])||move[1]<0||move[1]>255||run.phase==='won'||run.phase==='lost')return fail(400,'回放操作无效')
    if(move[0]==='enter'&&(run.phase!=='route'||!availableRooms(run).includes(move[1])))return fail(400,'回放路线不可达')
    act(run,move[0],move[1])
  }
  const won=Number(run.phase==='won')
  if(!won&&run.phase!=='lost')return fail(400,'对局尚未结束')
  const score=((won*11+level)*32+run.floor)*10000-moves.length
  await db.batch([
    db.prepare('DELETE FROM ascent_scores WHERE day>0 AND day<?').bind(today),
    db.prepare(`INSERT INTO ascent_scores(gid,player,day,job,level,floor,won,inverse,moves,score) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(gid,player,day,job) DO UPDATE SET level=excluded.level,floor=excluded.floor,won=excluded.won,inverse=excluded.inverse,moves=excluded.moves,score=excluded.score,finished=unixepoch()
      WHERE excluded.score>ascent_scores.score`).bind(gid,u.id,day,job,level,run.floor,won,Number(inverse),moves.length,score)
  ])
  return c.json({won,floor:run.floor})
})
