// Starts a local site and uses an isolated database and mock user sessions.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {applyChatRealtimeTestMigrations,initializeChatRealtimeTestDb} from './chat-realtime-test-db.mjs'
import {testAbyssRoulette} from './test-abyss-roulette.mjs'

const site=fileURLToPath(new URL('../',import.meta.url)),data=mkdtempSync(join(tmpdir(),'abyss-test-'))
mkdirSync(join(data,'data/db'),{recursive:true})
const db=new DatabaseSync(join(data,'data/db/meme-hall.sqlite'))
const now=Math.floor(Date.now()/1000), day=Math.floor((now+28800)/86400)
const member=91, other=92, below=93, admin=94, owner=95, exceptional=96
const tickets=new Map()
let app, address, trace=''

function fixture(uid,isAdmin=0) {
  const sid=randomUUID()
  tickets.set(uid,'sid='+sid)
  db.prepare('INSERT INTO users(id,username,created_at,updated_at,trust_level,is_admin) VALUES(?,?,?,?,2,?)')
    .run(uid,'abyss-fixture-'+uid,now-40*86400,now,isAdmin)
  db.prepare('INSERT INTO sessions(id,user_id,expires_at,created_at,seen_at) VALUES(?,?,?,?,?)')
    .run(createHash('sha256').update(sid).digest('hex'),uid,now+1800,now,now)
}

async function api(path,uid,status,{method='GET',body,redirect='follow'}={}) {
  const headers={origin:address,cookie:tickets.get(uid)||''}
  let payload=body
  if(body && !(body instanceof FormData)){
    headers['content-type']='application/json'
    payload=JSON.stringify(body)
  }
  const res=await fetch(address+path,{method,headers,body:payload,redirect})
  const bytes=Buffer.from(await res.arrayBuffer())
  assert.equal(res.status,status,method+' '+path+' '+bytes.toString().slice(0,180))
  return {body:res.headers.get('content-type')?.includes('application/json')?JSON.parse(bytes):bytes,headers:res.headers}
}
const post=(path,uid,status,body)=>api(path,uid,status,{method:'POST',body})
const qualify=(uid,total)=>{
  for(let i=0;i<14;i++) db.prepare('INSERT OR IGNORE INTO site_activity_login_days VALUES(?,?)').run(uid,day-i-1)
  db.prepare('INSERT INTO site_activity_chat_totals VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET messages=excluded.messages').run(uid,total)
}

try {
  initializeChatRealtimeTestDb(db,259)
  db.exec('PRAGMA foreign_keys=ON')
  for(const uid of [member,other,below,admin,owner,exceptional]) fixture(uid,uid===admin?1:0)
  db.exec(`INSERT OR IGNORE INTO chat_groups(id,name,is_default,created_at) VALUES(1,'普通一群',1,1),(8,'普通八群',1,1);
    INSERT INTO chat_groups(id,name,created_at) VALUES(100,'天上人间',1);
    INSERT INTO chat_group_policy VALUES(100,'inner',1,1);`)
  for(const gid of [1,8]) {
    for(const uid of [member,other]) db.prepare('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(?,?,?)').run(gid,uid,now-30*86400)
    const send=db.prepare("INSERT INTO chat_messages(group_id,user_id,body,created_at,updated_at) VALUES(?,?,'backfill',?,?)")
    for(let i=0;i<126;i++) send.run(gid,member,now-(1+i%14)*86400,now)
  }
  applyChatRealtimeTestMigrations(db,276)
  assert.equal(db.prepare('SELECT messages FROM site_activity_chat_totals WHERE user_id=?').get(member).messages,252)
  assert.equal(db.prepare('SELECT count(*) n FROM site_activity_login_days WHERE user_id=?').get(member).n,15)
  qualify(below,251);qualify(other,252);qualify(exceptional,252)
  for(let i=0;i<12;i++){
    const {lastInsertRowid}=db.prepare("INSERT INTO memes(author_id,created_at,title,kind) VALUES(?,?,?,'text')").run(exceptional,now,'authored-'+i)
    for(const reader of [member,other,below,admin,owner]) db.prepare('INSERT INTO likes VALUES(?,?,?)').run(reader,lastInsertRowid,now)
    db.prepare('INSERT INTO likes VALUES(?,?,?)').run(exceptional,lastInsertRowid,now)
  }
  const thread=db.prepare("INSERT INTO memes(author_id,created_at,title,kind) VALUES(?,?,'thread','text')").run(owner,now).lastInsertRowid
  for(let i=0;i<50;i++) db.prepare("INSERT INTO comments(meme_id,user_id,body,created_at) VALUES(?,?,'reply',?)").run(thread,exceptional,now)
  for(let i=0;i<5;i++) db.prepare("INSERT INTO road_items(user_id,kind,title,status,created_at,updated_at) VALUES(?,'idea','adopted','done',?,?)").run(exceptional,now,now)

  const group=db.prepare('SELECT group_id FROM abyss_chat').get().group_id
  const root='/api/chat/groups/'+group, joinPath=root+'/join-req'
  const listener=createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  const port=listener.address().port
  await new Promise(done=>listener.close(done))
  address='http://127.0.0.1:'+port
  const fixtureEnv=join(data,'fixture.env')
  writeFileSync(fixtureEnv,'RATE_LIMIT=off\nMAIN_ACTIVATION=off\nADMIN_USER_IDS='+owner+'\n')
  app=spawn(process.execPath,['server/main.mjs'],{cwd:site,stdio:['ignore','pipe','pipe'],env:{...process.env,PORT:String(port),
    HOST:'127.0.0.1',MEME_ROOT:data,ENV_FILE:fixtureEnv,CLIENT_DIR:join(site,'web/dist/client'),DISABLE_CRON:'1'}})
  for(const stream of [app.stdout,app.stderr]) stream.on('data',b=>{trace=(trace+b).slice(-4000)})
  for(let i=0;i<140;i++){
    if(await fetch(address+'/api/me').then(r=>r.ok).catch(()=>false))break
    if(app.exitCode!==null)throw Error('test site failed to start')
    await delay(60)
  }
  const progress=(await api('/api/me/activity',member,200)).body.activity
  for (const path of ['/','/gallery','/chat/1','/m/123','/img/example.webp','/touhou/sanae/index.html']) {
    const blocked=await api(path,null,503)
    assert.match(blocked.body.toString(),/503 Service Temporarily Unavailable/)
    assert.match(blocked.headers.get('cache-control'),/no-store/)
  }
  const direct=await api('/',member,302,{redirect:'manual'})
  assert.equal(direct.headers.get('location'),'/gallery')
  assert.match(direct.headers.get('cache-control'),/no-store/)
  assert.equal((await api('/',member,302,{method:'HEAD',redirect:'manual'})).headers.get('location'),'/gallery')
  await api('/',below,503)
  await api('/',owner,503)
  db.prepare("INSERT INTO chat_bans(group_id,user_id,kind,created_at) VALUES(8,?,'left',?)").run(other,now)
  await api('/',other,503)
  db.prepare('DELETE FROM chat_bans WHERE group_id=8 AND user_id=?').run(other)
  db.prepare('UPDATE users SET disabled=1 WHERE id=?').run(member)
  await api('/',member,503)
  db.prepare('UPDATE users SET disabled=0 WHERE id=?').run(member)
  await api('/gallery',member,200)
  assert.deepEqual((await api('/api/me',null,200)).body,{user:null})
  assert.equal((await api('/api/auth/config',null,200)).body.register_mode,'invite')
  assert.equal((await api('/api/memes',null,503)).body.code,'site_unavailable')
  assert.equal((await api('/api/internal/session-check',member,204)).body.length,0)
  await api('/api/internal/session-check',null,401)
  assert.match((await api('/login',null,200)).body.toString(),/\/assets\/app-[\w-]+\.js/)
  assert.deepEqual([progress.level,progress.login_days,progress.messages],[3,15,252])
  assert.equal((await api('/api/me/activity',below,200)).body.activity.level,2)
  const special=(await api('/api/me/activity',exceptional,200)).body.activity
  assert.deepEqual([special.level,special.posts,special.received,special.adopted],[5,12,60,5])
  const groups=(await api('/api/chat/groups',member,200)).body
  assert.equal(groups.gone.find(g=>g.id===group).name,'地狱修罗')
  assert.equal(groups.gone.find(g=>g.id===100).activity_required,5)
  await api(root+'/messages',member,403)
  await post(joinPath,null,503,{adult_content_ack:true})
  await post(joinPath,member,400,{})
  await post(joinPath,below,403,{adult_content_ack:true})
  await post(root+'/members',admin,403,{usernames:['abyss-fixture-'+below]})
  await post('/api/chat/abyss/invite',member,403)
  const joined=await Promise.all(Array.from({length:5},()=>post(joinPath,member,200,{adult_content_ack:true})))
  assert.ok(joined.every(x=>x.body.visits===1&&x.body.joined))
  const firstIdentity=joined[0].body.identity
  assert.ok(firstIdentity&&joined.every(x=>x.body.identity===firstIdentity))
  assert.equal(db.prepare('SELECT count(*) n FROM chat_members WHERE group_id=?').get(group).n,1)
  const sent=await post(root+'/messages',member,200,{body:'message to clear at midnight'})
  const mid=sent.body.message.id
  assert.equal(sent.body.message.user.abyss_visits,1)
  assert.equal(sent.body.message.user.abyss_identity,firstIdentity)
  assert.equal((await api(root+'/members',member,200)).body.members.find(m=>m.id===member).abyss_identity,firstIdentity)
  await post(root+'/exile',owner,403,{message_id:mid})
  const image=new FormData()
  image.set('for','abyss')
  image.set('file',new Blob([readFileSync(join(site,'public/chat-abyss/badge.webp'))],{type:'image/webp'}),'test.webp')
  const upload=(await post('/api/uploads',member,200,image)).body
  await post(root+'/messages',member,200,{body:'image',media:[{key:upload.key,w:144,h:129}]})
  await api(upload.url,null,503)
  await api(upload.url,other,404)
  assert.match((await api(upload.url,member,200)).headers.get('cache-control'),/no-store/)
  await post('/api/chat/messages/'+mid+'/favorite',member,403)
  await post('/api/chat/messages/'+mid+'/to-post',member,403)
  await api('/api/chat/messages/'+mid+'/reactions',member,200)
  const invitation=(await post('/api/chat/abyss/invite',member,200)).body
  const token=new URL(invitation.url,address).searchParams.get('abyss')
  const invitePath='/api/chat/abyss/invite/'+token
  await api(invitePath,other,200)
  const share=await post('/api/chat/groups/8/messages',member,200,{body:address+invitation.url})
  assert.match(share.body.message.body,/abyss=/)
  assert.equal(share.body.message.user.abyss_visits,undefined)
  assert.equal(share.body.message.user.abyss_identity,undefined)
  await api(invitePath,below,200)
  await post(joinPath,below,403,{adult_content_ack:true})
  await post(joinPath,other,200,{adult_content_ack:true})
  await api(upload.url,other,200)

  await post('/api/chat/groups/100/join-req',member,403,{adult_content_ack:true})
  assert.equal((await post('/api/chat/groups/100/join-req',exceptional,200,{adult_content_ack:true})).body.req,0)
  await post('/api/chat/groups/100/members',admin,200,{usernames:['abyss-fixture-'+below]})
  await post('/api/chat/groups/100/members',owner,200,{usernames:['abyss-fixture-'+other]})
  db.prepare('UPDATE chat_group_policy SET open_apply=0 WHERE group_id=100').run()
  await post('/api/chat/groups/100/join-req',exceptional,404,{adult_content_ack:true})
  await post('/api/chat/groups/100/members',admin,200,{usernames:['abyss-fixture-'+member]})

  const firstGroup='/api/chat/groups/1'
  const requestPath=firstGroup+'/join-req'
  db.prepare('INSERT INTO chat_join_reqs(group_id,user_id,status,created_at) VALUES(1,?,0,?)').run(below,now-60)
  await post(firstGroup+'/members',admin,403,{usernames:['abyss-fixture-'+below]})
  await post(requestPath,below,400,{adult_content_ack:true,reason:'字'.repeat(30)+' ，。'})
  await post(requestPath,below,200,{adult_content_ack:true,reason:'字'.repeat(31)})
  await api(firstGroup+'/messages',below,403)
  const review=(await api(firstGroup+'/outside?view=membership&kind=req',admin,200)).body.users[0]
  assert.equal(review.reason,'字'.repeat(31))
  assert.match(review.review_key,/^[a-f\d]{32}$/)
  assert.notEqual(review.id,below)
  await post(requestPath+'/'+review.review_key,other,403,{ok:true})
  const reviews=await Promise.all([200,409].map(async()=>fetch(address+requestPath+'/'+review.review_key,{method:'POST',
    headers:{origin:address,cookie:tickets.get(admin),'content-type':'application/json'},body:JSON.stringify({ok:true})})))
  assert.deepEqual(reviews.map(r=>r.status).sort(),[200,409])
  await api(firstGroup+'/messages',below,200)
  assert.equal(db.prepare('SELECT reason FROM chat_join_reqs WHERE group_id=1 AND user_id=?').get(below).reason,'字'.repeat(31))
  db.prepare('UPDATE users SET disabled=1 WHERE id=?').run(exceptional)
  await api('/gallery',exceptional,503)
  db.prepare('UPDATE users SET disabled=0 WHERE id=?').run(exceptional)

  // Move the fixture room to the previous calendar slot and let normal HTTP clients race the reset.
  db.prepare('UPDATE abyss_chat SET day=?').run(day-1)
  db.prepare('UPDATE abyss_chat_visits SET last_day=?').run(day-1)
  await Promise.all([api('/api/chat/groups',member,200),api('/api/chat/groups',other,200)])
  assert.equal(db.prepare('SELECT day FROM abyss_chat').get().day,day)
  assert.equal(db.prepare('SELECT count(*) n FROM chat_messages WHERE group_id=?').get(group).n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM chat_members WHERE group_id=?').get(group).n,0)
  assert.equal(db.prepare('SELECT count(*) n FROM chat_messages WHERE group_id=8 AND id=?').get(share.body.message.id).n,1)
  await api(invitePath,member,404)
  await api(upload.url,member,404)
  assert.equal((await api('/api/me/activity',member,200)).body.abyss_identity,null)
  const next=(await post(joinPath,member,200,{adult_content_ack:true})).body
  assert.equal(next.visits,2)
  assert.ok(next.identity&&next.identity!==firstIdentity)
  assert.equal((await api('/api/me/activity',member,200)).body.activity.messages,255)
  const later=(await post(root+'/messages',member,200,{body:'每日称号验收'})).body.message
  assert.equal(later.user.abyss_visits,2)
  assert.equal((await api(root+'/messages/'+later.id,member,200)).body.message.user.abyss_visits,2)
  assert.equal(later.user.abyss_identity,next.identity)

  // Duplicate votes and a negative vote do not meet the threshold.
  for(const uid of [below,admin,owner]) {
    for(const gid of [1,8]) db.prepare('INSERT OR IGNORE INTO chat_members(group_id,user_id,joined_at) VALUES(?,?,?)').run(gid,uid,now-30*86400)
  }
  const ordinary='/api/chat/groups/8',exile=ordinary+'/exile'
  const targetMid=(await post(ordinary+'/messages',member,200,{body:'moderation fixture'})).body.message.id
  await post(exile,other,403,{message_id:targetMid})
  await post('/api/chat/groups/1/exile',admin,404,{message_id:targetMid})
  await post(exile,admin,200,{message_id:targetMid})
  await post(exile,owner,409,{message_id:targetMid})
  const notice=db.prepare("SELECT id FROM chat_messages WHERE group_id=8 AND system_kind='chat_exile'").get().id
  const vote=exile+'/'+notice+'/vote'
  await post(vote,exceptional,403,{agree:true})
  await post(vote,other,200,{agree:false})
  await post(vote,other,409,{agree:true})
  await Promise.all([post(vote,admin,200,{agree:true}),post(vote,admin,200,{agree:true}),post(vote,owner,200,{agree:true}),post(vote,below,200,{agree:true})])
  const active=(await api(ordinary+'/messages/'+notice,member,200)).body.message.exile
  assert.deepEqual([active.state,active.yes,active.no,active.my_vote],['open',3,1,null])
  assert.equal(db.prepare('SELECT count(*) n FROM chat_exile_mutes').get().n,0)
  await post(ordinary+'/messages',member,200,{body:'allowed with three yes votes'})
  const [passing]=await Promise.all([post(vote,member,200,{agree:true}),post(vote,member,200,{agree:true})])
  assert.deepEqual([passing.body.state,passing.body.yes],['approved',4])
  const results=db.prepare("SELECT body FROM chat_messages WHERE group_id=8 AND system_kind='chat_exile_result'").all()
  assert.deepEqual(results.map(r=>r.body),['abyss-fixture-91已被驱逐进入地狱修罗，无法继续在本群发言'])
  const expires=db.prepare('SELECT until_at-unixepoch() seconds FROM chat_exile_mutes WHERE group_id=8 AND user_id=?').get(member).seconds
  assert.ok(expires>=598&&expires<=600)
  assert.equal((await post(ordinary+'/messages',member,403,{body:'blocked',command_id:randomUUID()})).body.code,'chat_exile_muted')
  await post(ordinary+'/redpacks',member,403,{})
  await post(ordinary+'/polls',member,403,{})
  await api('/api/chat/messages/'+targetMid,member,403,{method:'PATCH',body:{body:'blocked edit'}})
  await api(ordinary+'/messages',member,200)
  await post('/api/chat/groups/1/messages',member,200,{body:'allowed in other group'})
  db.prepare('UPDATE chat_exile_mutes SET until_at=unixepoch() WHERE group_id=8 AND user_id=?').run(member)
  await post(ordinary+'/messages',member,200,{body:'allowed after auto-unmute'})

  // An owner uses the public snapshot even when their own view contains the real name.
  db.prepare('INSERT INTO anon_members(group_id,user_id,anon,changed_at) VALUES(1,?,1,?)').run(member,now-10)
  const anon='/api/chat/groups/1'
  const anonymous=(await post(anon+'/messages',member,200,{body:'anonymous target'})).body.message.id
  const masked=(await api(anon+'/messages/'+anonymous,other,200)).body.message.user
  assert.ok(masked.anon)
  {
    const path=anon+'/ascent'
    const {day}=(await api(path,member,200)).body
    const {daily}=await import('../public/ascent/ascension.js')
    const {create,act,roles}=await import('../public/ascent/game.js')
    const {routeVersion}=await import('../public/ascent/routes.js')
    const {seed,role,level}=daily(day)
    const run=create(seed,roles[role].id,0,level)
    run.daily=day
    const moves=[['enter',0]]
    act(run,'enter')
    while(run.phase==='battle'){act(run,'end');moves.push(['end',0])}
    const result={job:role,inverse:false,level,day,seed,mapVersion:routeVersion,moves}
    await post(path,member,400,{...result,moves:moves.slice(0,1)})
    await post(path,member,409,{...result,seed:seed+1})
    await post(path,member,409,{...result,day:0,level:10})
    await post(path,member,400,{...result,mapVersion:99})
    const old=create(seed,roles[role].id,0,level,false,1)
    const oldMoves=[['enter',0]]
    act(old,'enter')
    while(old.phase==='battle'){act(old,'end');oldMoves.push(['end',0])}
    const {mapVersion,...legacy}=result
    await post(path,member,200,{...legacy,moves:oldMoves})
    const earlierBranches=create(seed,roles[role].id,0,level,false,2)
    const earlierMoves=[['enter',0]]
    earlierBranches.daily=day
    act(earlierBranches,'enter')
    while(earlierBranches.phase==='battle'){act(earlierBranches,'end');earlierMoves.push(['end',0])}
    await post(path,member,200,{...result,mapVersion:2,moves:earlierMoves})
    // Valid first-floor playthrough followed by an attempted jump to the other branch.
    const firstFloor=[['enter',0],['play',2],['play',3],['play',1],['end',0],['play',1],['play',2],['play',4],['take',0]]
    const invalid=await post(path,member,400,{...result,seed:1638577082,job:0,day:0,level:0,
      moves:[...firstFloor,['enter',1]]})
    assert.equal(invalid.body.error,'回放路线不可达')
    await post(path,member,200,result)
    await post(path,member,200,result)
    const ranks=(await api(path,other,200)).body.today
    assert.equal(ranks.length,1);assert.equal(ranks[0].floor,1)
    assert.ok(!JSON.stringify(ranks).includes('abyss-fixture-'))
    assert.equal((await api('/api/chat/groups/8/ascent',other,200)).body.today.length,0)
  }
  {
    const {layout}=await import('../public/dodge52/board.js')
    const game=async(uid,id,action='start',opened=[],mode='race')=>(await post(anon+'/dodge52',uid,200,{id,mode,action,opened})).body
    const a=randomUUID(),b=randomUUID()
    assert.equal((await game(member,a)).state,'waiting')
    assert.equal((await game(other,b)).state,'playing')
    db.prepare('UPDATE dodge52_runs SET start=?').run(Date.now()-5000)
    const paired=await game(member,a,'poll')
    assert.equal(paired.seed,(await game(other,b,'poll')).seed)
    const solution=seed=>layout(12,12,24,65,seed).flatMap((c,i)=>c.mine?[]:[i])
    const safe=solution(paired.seed)
    await game(member,a,'move',safe.slice(0,10))
    assert.equal((await game(other,b,'poll')).rival.progress,10)
    const results=await Promise.all([game(member,a,'move',safe),game(other,b,'move',safe)])
    assert.deepEqual(results.map(x=>x.state).sort(),['lost','won'])
    const daily=await game(member,randomUUID(),'start',[],'daily')
    assert.equal((await game(other,randomUUID(),'start',[],'daily')).seed,daily.seed)
    assert.equal((await game(member,daily.id,'move',solution(daily.seed),'daily')).ranks.length,1)
    assert.equal((await game(member,randomUUID(),'start',[],'daily')).state,'won')
    const queue=(uid,id,room)=>post(anon+'/dodge52',uid,200,{id,room,action:'start',mode:'race',opened:[]})
    const firstKey=randomUUID(),otherKey=randomUUID()
    await queue(member,firstKey,'TEST')
    assert.equal((await queue(other,otherKey,'OTHER')).body.state,'waiting')
    await game(other,otherKey,'leave')
    const pairKey=randomUUID()
    assert.equal((await queue(other,pairKey,'TEST')).body.state,'playing')
    db.prepare('UPDATE dodge52_runs SET seen=? WHERE id=?').run(Date.now()-31000,pairKey)
    assert.equal((await game(member,firstKey,'poll')).state,'won')
    assert.equal((await game(other,pairKey,'poll')).state,'lost')
    console.log('Daily and race passed')
  }
  const playTab=randomUUID()
  await post(anon+'/game-board',member,200,{tab:playTab,viewer:member,revision:1,playing:true})
  const visible=(await api(anon+'/game-board',other,200)).body.playing
  assert.deepEqual(visible,[{name:masked.name,game:'草饲高塔'}])
  const dodge={tab:randomUUID(),viewer:member,game:'dodge52',revision:1,playing:true}
  await post(anon+'/game-board',member,200,dodge)
  assert.deepEqual((await api(anon+'/game-board',other,200)).body.playing.map(p=>p.game).sort(),['草饲高塔','躲避52D'].sort())
  await post(anon+'/game-board',member,200,{...dodge,revision:2,playing:false})
  await post(anon+'/game-board',member,200,dodge)
  assert.deepEqual((await api(anon+'/game-board',other,200)).body.playing,visible)
  const pinball={tab:playTab,viewer:member,game:'ship-it',revision:1,playing:true,summary:Array(10).fill(1)}
  const originalNotices=(await api(anon+'/game-board',other,200)).body.notices
  await post(anon+'/game-board',member,200,pinball)
  const pinballBoard=(await api(anon+'/game-board',other,200)).body
  assert.deepEqual(pinballBoard.playing.sort((a,b)=>a.game.localeCompare(b.game,'en')),[
    {name:masked.name,game:'SHIP IT! 弹球'},...visible])
  assert.deepEqual(pinballBoard.notices,originalNotices)
  await post(anon+'/game-board',member,200,{...pinball,revision:2,playing:false})
  await post(anon+'/game-board',member,200,pinball)
  assert.deepEqual((await api(anon+'/game-board',other,200)).body.playing,visible)
  await post(anon+'/game-board',member,200,{tab:playTab,viewer:member,revision:2,playing:false})
  if(process.env.SHIP_IT_PLAYWRIGHT){
    const {testShipItBrowser}=await import('./test-ship-it-browser.mjs')
    db.prepare('UPDATE chat_groups SET notice=?,notice_at=? WHERE id=8').run('用于验证公告和游戏播报不会互相遮挡',now)
    const showGameNotice=()=>db.prepare(`INSERT INTO chat_game_notices(group_id,system_kind,system_ref,body,created_at)
      VALUES(8,'roulette_result','pinball-layout-fixture','游戏播报布局测试',unixepoch())`).run()
    await testShipItBrowser({address,playerCookie:tickets.get(member).slice(4),watcherCookie:tickets.get(other).slice(4),showGameNotice})
    db.prepare("DELETE FROM chat_game_notices WHERE system_ref='pinball-layout-fixture'").run()
    db.prepare('UPDATE chat_groups SET notice=NULL,notice_at=NULL WHERE id=8').run()
  }
  await post(anon+'/exile',owner,200,{message_id:anonymous})
  const anonNotice=db.prepare("SELECT id FROM chat_messages WHERE group_id=1 AND system_kind='chat_exile'").get().id
  const publicNotice=(await api(anon+'/messages/'+anonNotice,other,200)).body.message
  assert.equal(publicNotice.body,'是否同意将'+masked.name+'驱逐至地狱？')
  assert.ok(!JSON.stringify(publicNotice).includes('abyss-fixture-91'))
  assert.ok(!JSON.stringify(publicNotice).includes('abyss-fixture-95'))
  db.prepare('UPDATE chat_exile_proposals SET expires_at=unixepoch() WHERE group_id=1').run()
  await post(anon+'/exile/'+anonNotice+'/vote',other,409,{agree:true})

  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
  console.log('Passed: activity and Autumn gates, daily identity and cumulative level, invite and media scopes, anonymous vote display, four distinct approvals, group-only mute and automatic expiry.')
  if(process.env.ABYSS_BROWSER_SCRIPT){
    db.prepare('UPDATE abyss_chat_visits SET visits=4 WHERE user_id=?').run(other)
    db.prepare('UPDATE users SET deco=? WHERE id=?').run(JSON.stringify({pt:'owner-52b'}),member)
    db.exec('UPDATE chat_members SET last_read=(SELECT MAX(id) FROM chat_messages WHERE group_id=8) WHERE group_id=8')
    const browser=spawn(process.env.ABYSS_BROWSER_PYTHON,[process.env.ABYSS_BROWSER_SCRIPT],{stdio:'inherit',
      env:{...process.env,ABYSS_ORIGIN:address,ABYSS_ID:String(group),ABYSS_SID:tickets.get(member),ABYSS_OTHER:tickets.get(other),ABYSS_ADMIN:tickets.get(admin),ABYSS_EXILE_TARGET:String(targetMid)}})
    assert.equal((await once(browser,'exit'))[0],0)
  }
  const roomPath='/api/chat/groups/100', victim=1099
  fixture(victim)
  db.prepare("INSERT INTO api_tokens(user_id,name,prefix,hash,scope,created_at) VALUES(?,'fixture','fixture','fixture','post',?)").run(victim,now)
  db.prepare('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(8,?,1)').run(victim)
  const addInner=(actor,id)=>post(roomPath+'/members',actor,200,{usernames:['abyss-fixture-'+id]})
  await addInner(owner,admin)
  await addInner(owner,victim)
  const removeInner=(actor,status)=>api(roomPath+'/members/'+victim,actor,status,{method:'DELETE'})
  const punish=(actor,status,action)=>post(roomPath+'/removed/'+victim,actor,status,{action})
  await punish(admin,409,'disable')
  await removeInner(member,403)
  await api(roomPath+'/members/'+owner,admin,403,{method:'DELETE'})
  await post('/api/chat/groups/8/removed/'+victim,admin,409,{action:'disable'})
  if(process.env.INNER_BROWSER) {
    const {chromium}=await import(process.env.ROULETTE_PLAYWRIGHT)
    const browser=await chromium.launch({executablePath:process.env.ROULETTE_CHROMIUM})
    try {
      const ctx=await browser.newContext({serviceWorkers:'block'})
      await ctx.addCookies([{name:'sid',value:tickets.get(admin).slice(4),url:address}])
      await ctx.addInitScript(()=>localStorage.setItem('guideDone','1'))
      const page=await ctx.newPage()
      page.setDefaultTimeout(7000)
      page.on('pageerror',e=>console.error(e.message))
      await page.goto(address+'/chat/100')
      await page.locator('.chat-members:visible').first().click()
      const row=page.locator('.gp-mem').filter({hasText:'abyss-fixture-'+victim})
      await row.getByText(/首次拉入人/).waitFor()
      await row.getByText('移出',{exact:true}).click()
      await page.getByRole('button',{name:'确定',exact:true}).click()
      await page.getByText('不追加处罚',{exact:true}).click()
      await addInner(owner,victim)
      console.log('Passed browser removal and optional sanctions.')
    } finally {await browser.close()}
  }
  await removeInner(admin,200)
  assert.equal(db.prepare('SELECT disabled FROM users WHERE id=?').get(victim).disabled,0)
  assert.equal(db.prepare('SELECT count(*) n FROM user_limits WHERE user_id=?').get(victim).n,0)
  await removeInner(admin,409)
  await addInner(admin,victim)
  await punish(admin,409,'mute')
  const managed=(await api(roomPath+'/members?view=manage',admin,200)).body.members
  assert.equal(managed.find(m=>m.id===victim).admitted_by,'abyss-fixture-'+owner)
  assert.ok((await api(roomPath+'/members',member,200)).body.members.every(m=>!('admitted_by' in m)))
  await removeInner(admin,200)
  const kicked=(await api(roomPath+'/outside?view=membership&kind=kick',admin,200)).body.users
  assert.equal(kicked.find(m=>m.id===victim).admitted_by,'abyss-fixture-'+owner)
  await punish(member,403,'disable')
  await punish(admin,200,'mute')
  for(const path of ['/api/chat/groups/8/messages','/api/memes','/api/memes/1/comments'])
    assert.match((await post(path,victim,403,{body:'test'})).body.error,/禁止/)
  await punish(admin,200,'disable')
  assert.equal(db.prepare('SELECT disabled FROM users WHERE id=?').get(victim).disabled,1)
  assert.equal(db.prepare('SELECT count(*) n FROM sessions WHERE user_id=?').get(victim).n,0)
  assert.ok(db.prepare('SELECT revoked_at FROM api_tokens WHERE user_id=?').get(victim).revoked_at)
  assert.deepEqual(db.prepare("SELECT action FROM autumn_moderation WHERE member=? ORDER BY id DESC LIMIT 3").all(victim).map(r=>r.action),['disable','mute','kick'])
  console.log('Passed Autumn membership history, removal, sanctions and access boundaries.')
  await testAbyssRoulette({db,fixture,qualify,tickets,address,group,admin,api,post})
} catch(e) {
  if(trace)console.error(trace)
  throw e
} finally {
  if(app&&app.exitCode===null){const exit=once(app,'exit');app.kill();await exit}
  db.close()
  rmSync(data,{recursive:true,force:true})
}
