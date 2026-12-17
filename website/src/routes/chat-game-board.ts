import {ascent} from './ascent'
import {Hono} from 'hono'
import type {Ctx} from '../types'
import {boundedJson,fail,sameOrigin} from '../lib/http'
import {needUser} from '../services/auth'
import {assertCurrentAccess,needMember} from '../services/chat-access'
import {publicChatName} from '../services/anon-identity'
import {activityMessageId,activityRequestId} from '../services/chat-polls'

export const gameBoard=new Hono<Ctx>()
gameBoard.route('/',ascent)
const path='/api/chat/groups/:gid/game-board'

gameBoard.post(path,async c=>{
  sameOrigin(c)
  const gid=activityMessageId(c.req.param('gid')),user=needUser(c),db=c.env.DB
  const b=await boundedJson(c,1024)
  if(b.game!==undefined&&b.game!=='ascent'&&b.game!=='dodge52'&&b.game!=='ship-it')return fail(400,'未知游戏')
  // 老客户端的高塔标签为裸 UUID，新游戏按名称隔离心跳和退出序号。
  const prefix=b.game==='dodge52'||b.game==='ship-it'?b.game+':':''
  const tab=prefix+activityRequestId(b.tab)
  const summary=!prefix&&Array.isArray(b.summary)&&b.summary.length>=10&&b.summary.length<=90&&b.summary.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=4294967295)?JSON.stringify(b.summary):null
  const rev=b.revision
  if(typeof rev!=='number'||!Number.isSafeInteger(rev)||rev<1||typeof b.playing!=='boolean'||b.viewer!==user.id)
    return fail(400,'游戏状态无效')
  await assertCurrentAccess(c,user.id,gid)
  await db.batch([
    db.prepare('DELETE FROM chat_ascent_presence WHERE expires_at<=unixepoch()'),
    db.prepare(`INSERT INTO chat_ascent_presence(group_id,user_id,tab,revision,playing,expires_at,summary)
      VALUES(?,?,?,?,?,unixepoch()+45,?)
      ON CONFLICT(group_id,user_id,tab) DO UPDATE SET revision=excluded.revision,
        summary=excluded.summary,playing=excluded.playing,expires_at=excluded.expires_at
      WHERE excluded.revision>chat_ascent_presence.revision`).bind(gid,user.id,tab,rev,Number(b.playing),summary),
    db.prepare(`DELETE FROM chat_ascent_presence WHERE group_id=?1 AND user_id=?2 AND tab IN
      (SELECT tab FROM chat_ascent_presence WHERE group_id=?1 AND user_id=?2
       ORDER BY playing DESC,expires_at DESC LIMIT -1 OFFSET 8)`).bind(gid,user.id)
  ])
  return c.json({ok:true})
})

gameBoard.get(path,async c=>{
  const gid=activityMessageId(c.req.param('gid')),db=c.env.DB
  const {u,g}=await needMember(c,gid)
  await assertCurrentAccess(c,u.id,gid)
  // 轮盘取服务器上的真人席位和开局时的公开名，不显示观众、等待席、AI 或账号编号。
  const [tables,players,feed,personal,grants]=await db.batch([
    db.prepare(`SELECT host_name,guest_name,guest FROM abyss_roulette_live
      WHERE group_id=? AND status='playing' AND turn_deadline>unixepoch()
      ORDER BY created_at,id`).bind(gid),
    db.prepare(`SELECT DISTINCT
      CASE WHEN p.tab LIKE 'dodge52:%' OR p.tab LIKE 'ship-it:%' THEN NULL ELSE p.summary END AS summary,
      CASE WHEN p.tab LIKE 'dodge52:%' THEN '躲避52D' WHEN p.tab LIKE 'ship-it:%' THEN 'SHIP IT! 弹球' ELSE '草饲高塔' END AS game,
      u.id,u.username,coalesce(nullif(u.nick,''),u.name) AS name
      FROM chat_ascent_presence p JOIN users u ON u.id=p.user_id
      JOIN chat_members cm ON cm.group_id=p.group_id AND cm.user_id=p.user_id
      WHERE p.group_id=? AND p.playing=1 AND p.expires_at>unixepoch() AND u.disabled=0 AND u.kind='user'
      AND NOT EXISTS(SELECT 1 FROM chat_group_policy a WHERE a.group_id=p.group_id AND a.kind='abyss'
        AND (cm.joined_at+28800)/86400<>(unixepoch()+28800)/86400)
      AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=p.group_id AND b.user_id=p.user_id)
      ORDER BY name,u.username`).bind(gid),
    db.prepare(`SELECT id,system_kind AS kind,body,created_at AS at,
      CASE WHEN system_kind IN ('roulette_open','roulette_join','roulette_result') THEN system_ref END AS table_id
      FROM chat_game_notices WHERE group_id=? AND created_at>=? AND created_at>unixepoch()-300
      ORDER BY id DESC LIMIT 16`).bind(gid,g.joined_at),
    db.prepare('SELECT deadline FROM abyss_roulette_probation WHERE group_id=? AND user_id=?').bind(gid,u.id),
    db.prepare(`SELECT u.id,u.username,coalesce(nullif(u.nick,''),u.name) AS name,r.expires_at,r.remaining
      FROM abyss_roulette_grants r JOIN users u ON u.id=r.user_id
      JOIN chat_members cm ON cm.group_id=r.group_id AND cm.user_id=r.user_id
      WHERE r.group_id=? AND r.expires_at>unixepoch() AND r.remaining>0 AND u.disabled=0 AND u.kind='user'
        AND NOT EXISTS(SELECT 1 FROM chat_bans b WHERE b.group_id=r.group_id AND b.user_id=r.user_id)
      ORDER BY r.expires_at,u.id`).bind(gid)
  ])
  const playing=await Promise.all(players.results.map(async value=>{
    const row=value as {id:number;username:string;name:string|null;game:string;summary:string|null}
    return {
        name:await publicChatName(db,gid,row),game:row.game,...(row.summary?{summary:JSON.parse(row.summary)}:{})
    }
  }))
  for(const row of tables.results as {host_name:string;guest:number|null;guest_name:string|null}[]){
    playing.push({name:String(row.host_name),game:'恶魔轮盘'})
    if(row.guest!=null)playing.push({name:String(row.guest_name),game:'恶魔轮盘'})
  }
  const exileGrants=await Promise.all((grants.results as {id:number;name:string|null;username:string;expires_at:number;remaining:number}[])
    .map(async row=>({name:await publicChatName(db,gid,row),expires_at:row.expires_at,remaining:row.remaining})))
  return c.json({playing,notices:feed.results,exileGrants,probationDeadline:(personal.results[0] as {deadline:number}|undefined)?.deadline??null},200,{'Cache-Control':'private, no-store'})
})

// @ts-expect-error 浏览器和服务端共用无依赖的棋盘生成器。
import {layout} from '../../public/dodge52/board.js'
type Run={id:string;gid:number;player:number;mode:string;day:number;seed:number;start:number;progress:number;state:string;finish:number|null;rival:string|null}
const runs='/api/chat/groups/:gid/dodge52'
gameBoard.post(runs,async c=>{
  sameOrigin(c)
  const gid=activityMessageId(c.req.param('gid')),db=c.env.DB,u=needUser(c)
  await assertCurrentAccess(c,u.id,gid)
  const {action,mode,id,opened,room=''}=await boundedJson(c,2048)
  const now=Date.now(),day=Math.floor((now+28800000)/86400000)
  const daily=mode==='daily'
  if(!['start','move','leave','poll'].includes(String(action)))return fail(400,'无效操作')
  if(!daily&&mode!=='race')return fail(400,'未知挑战')
  if(typeof room!=='string'||!/^([A-Z0-9]{4,12})?$/.test(room))return fail(400,'约战码需为 4 至 12 位字母或数字')
  if(action==='start'){
    const key=activityRequestId(id)
    const seed=daily?day:crypto.getRandomValues(new Uint32Array(1))[0]
    const commands=[db.prepare('DELETE FROM dodge52_runs WHERE day<?').bind(day-1),
      db.prepare(`UPDATE dodge52_runs SET state='lost',finish=?1 WHERE state IN ('playing','waiting') AND (start<?1-900000 OR (state='waiting' AND start<?1-60000) OR (mode='race' AND seen<?1-30000))`).bind(now),
      db.prepare(`INSERT OR IGNORE INTO dodge52_runs(id,gid,player,mode,day,seed,start,state,room,seen) VALUES(?,?,?,?,?,?,?,?,?,?)`)
        .bind(key,gid,u.id,mode,day,seed,now,daily?'playing':'waiting',room,now)]
    if(!daily)commands.push(
      db.prepare(`UPDATE dodge52_runs SET rival=(SELECT id FROM dodge52_runs WHERE gid=?1 AND mode='race' AND state='waiting' AND player<>?2 AND room=?4 ORDER BY start LIMIT 1)
        WHERE id=?3 AND player=?2 AND gid=?1 AND room=?4 AND state='waiting'`).bind(gid,u.id,key,room),
      db.prepare(`UPDATE dodge52_runs SET rival=?1,seed=?2,start=?3,state='playing' WHERE id=(SELECT rival FROM dodge52_runs WHERE id=?1 AND player=?4 AND gid=?5 AND state='waiting') AND state='waiting'`).bind(key,seed,now+3000,u.id,gid),
      db.prepare(`UPDATE dodge52_runs SET start=?1,state='playing' WHERE id=?2 AND player=?3 AND gid=?4 AND state='waiting' AND rival IS NOT NULL`).bind(now+3000,key,u.id,gid))
    await db.batch(commands)
  }
  const read=()=>daily&&action==='start'
    ?db.prepare("SELECT * FROM dodge52_runs WHERE player=? AND mode='daily' AND day=?").bind(u.id,day).first<Run>()
    :db.prepare('SELECT * FROM dodge52_runs WHERE player=? AND mode=? AND id=? AND (gid=? OR mode=\'daily\')')
      .bind(u.id,mode,activityRequestId(id),gid).first<Run>()
  let mine=await read()
  if(!mine)return fail(409,'已有其他竞速或本局已失效，请在 30 秒后重试')
  if(!daily&&mine.state==='playing'&&mine.rival){
    await db.batch([
      db.prepare("UPDATE dodge52_runs SET seen=? WHERE id=? AND state='playing'").bind(now,mine.id),
      db.prepare("UPDATE dodge52_runs SET state='lost',finish=?1 WHERE id=?2 AND state='playing' AND seen<=?1-30000").bind(now,mine.rival)
    ])
  }else if(mine.state==='waiting')await db.prepare('UPDATE dodge52_runs SET seen=? WHERE id=?').bind(now,mine.id).run()
  if(mine.state==='waiting'&&now-mine.start>=60000){
    await db.prepare("UPDATE dodge52_runs SET state='lost',finish=? WHERE id=? AND state='waiting'").bind(now,mine.id).run()
  }else if(action==='leave'&&!daily){
    await db.prepare(`UPDATE dodge52_runs SET state='lost',finish=? WHERE id=? AND state IN ('waiting','playing')`).bind(now,mine.id).run()
  }else if(mine.state==='playing'&&now>=mine.start){
    const expired=now-mine.start>=900000
    if(expired||action==='move'&&mine.id===id){
      if(!Array.isArray(opened)||opened.some(i=>!Number.isInteger(i)||i<0||i>=144))return fail(400,'无效格子')
      const board=layout(12,12,24,65,mine.seed)
      const progress=new Set(opened).size
      const state=expired||opened.some(i=>board[i].mine)?'lost':progress===120?'won':'playing'
      await db.prepare(`UPDATE dodge52_runs SET state=?,progress=max(progress,?),finish=? WHERE id=? AND state='playing'`)
        .bind(state,progress,state==='playing'?null:now,mine.id).run()
    }
  }
  mine=(await read())!
  const rival=mine.rival?await db.prepare('SELECT progress,state,finish FROM dodge52_runs WHERE id=? AND gid=?').bind(mine.rival,gid).first():null
  const ranks=daily&&mine.state!=='playing'?(await db.prepare(`SELECT min(finish-start) ms,player=? AS mine,substr(id,1,5) AS alias FROM dodge52_runs WHERE day=? AND mode='daily' AND state='won' GROUP BY player ORDER BY ms LIMIT 20`).bind(u.id,mine.day).all()).results:[]
  return c.json({id:mine.id,seed:mine.state!=='waiting'&&mine.start<=now?mine.seed:null,start:mine.start,now,state:mine.state,finish:mine.finish,rival,ranks,paired:!!mine.rival})
})
