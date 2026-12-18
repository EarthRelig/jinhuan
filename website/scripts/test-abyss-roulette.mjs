import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testRouletteNicknames} from './test-abyss-roulette-nicknames.mjs'
import {testRouletteProbation} from './test-abyss-roulette-probation.mjs'
import {testRouletteInvitations} from './test-abyss-roulette-invitations.mjs'

const nonce=()=>randomUUID().replaceAll('-','')
const now=()=>Math.floor(Date.now()/1000)

// Runs against the isolated site and session fixtures started by test-abyss-chat.mjs.
export async function testAbyssRoulette({db,fixture,qualify,tickets,address,group,admin,api,post}) {
  const hero=1001
  const rivals=Array.from({length:9},(_,i)=>1002+i)
  const watcher=1011, outsider=1012, offline=1013, feeder=1014
  const ordinary='/api/chat/groups/8', abyss='/api/chat/groups/'+group
  const lobby=gid=>'/api/chat/groups/'+gid+'/roulette'
  const get=async(path,uid,status=200)=>(await api(path,uid,status)).body
  const send=async(path,uid,body={},status=200)=>(await post(path,uid,status,body)).body
  const one=(sql,...args)=>db.prepare(sql).get(...args)
  const run=(sql,...args)=>db.prepare(sql).run(...args)
  const receipt=uid=>one('SELECT * FROM abyss_roulette_rewards WHERE user_id=?',uid)
  const member=db.prepare('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(?,?,?)')
  for(const uid of [hero,...rivals,watcher,outsider,offline,feeder]) {
    fixture(uid)
    member.run(1,uid,now()-30*86400)
    if(uid!==outsider) member.run(8,uid,now()-30*86400)
    if(rivals.includes(uid)||uid===watcher) {
      qualify(uid,252)
      await send(abyss+'/join-req',uid,{adult_content_ack:true})
    }
  }

  async function open(gid,uid,mode,options={}) {
    const id=nonce()
    await send(lobby(gid)+'/tables',uid,{id,mode,accept_risk:true,accept_retry:true,...options})
    return lobby(gid)+'/tables/'+id
  }
  async function move(path,uid,action) {
    const {version}=await get(path,uid)
    return send(path+'/move',uid,{version,move:action})
  }
  async function duel(gid,winner,loser,guestWins=false) {
    const path=await open(gid,guestWins?loser:winner,'pvp')
    await send(path+'/join',guestWins?winner:loser,{accept_risk:true,accept_retry:true})
    await move(path,loser,'resign')
    return path
  }
  async function beatKeeper(path,uid) {
    // Fix the final decision, then settle through the same versioned route as a real browser.
    const id=path.split('/').at(-1), raw=one('SELECT board FROM abyss_roulette_matches WHERE id=?',id)
    const board=JSON.parse(raw.board)
    Object.assign(board,{turn:0,hp:[3,1],traps:[null,null],contract:0,deck:[true,false],reading:[null,null],distorted:[false,false],invertNext:false})
    Object.assign(board.series,{duel:2,wins:[1,0]})
    run('UPDATE abyss_roulette_matches SET board=? WHERE id=?',JSON.stringify(board),id)
    await move(path,uid,'opponent')
    return path
  }
  async function reenter() {
    // Let the previous protection expire before a new ordinary-group defeat.
    run('UPDATE abyss_roulette_rewards SET protected_until=unixepoch() WHERE user_id=?',hero)
    await duel(8,rivals[0],hero,true)
    run('UPDATE abyss_roulette_probation SET deadline=unixepoch()-1 WHERE user_id=?',hero)
    await get(lobby(8),hero)
    assert.ok(one('SELECT until_at FROM chat_exile_mutes WHERE group_id=8 AND user_id=?',hero).until_at>now())
  }
  async function race(path,uid,body) {
    const request=()=>fetch(address+path,{method:'POST',headers:{origin:address,cookie:tickets.get(uid),
      'content-type':'application/json'},body:JSON.stringify(body)}).then(async r=>{await r.arrayBuffer();return r.status})
    return (await Promise.all([request(),request()])).sort()
  }

  assert.equal((await get(lobby(8),hero)).enabled,false)
  await send(lobby(8)+'/tables',hero,{mode:'pvp',id:nonce(),accept_risk:true},409)
  await send(lobby(8)+'/settings',hero,{enabled:true},403)
  await send(lobby(8)+'/settings',admin,{enabled:true})
  await send(lobby(8)+'/tables',hero,{mode:'pc',id:nonce()},400)
  await get(lobby(8),outsider,403)

  const boardPath=ordinary+'/game-board'
  const session={tab:randomUUID(),viewer:hero,revision:1,playing:true}
  await get(boardPath,outsider,403)
  await send(boardPath,outsider,{...session,viewer:outsider},403)
  await send(boardPath,watcher,session,400)
  await send(boardPath,hero,session)
  const otherTab={...session,tab:randomUUID()}
  await send(boardPath,hero,otherTab)
  assert.deepEqual((await get(boardPath,watcher)).playing,[{name:'abyss-fixture-1001',game:'草饲高塔'}])
  assert.deepEqual((await get('/api/chat/groups/1/game-board',watcher)).playing,[])
  await send(boardPath,hero,{...session,revision:2,playing:false})
  await send(boardPath,hero,session)
  assert.equal((await get(boardPath,watcher)).playing.length,1)
  run('UPDATE chat_ascent_presence SET expires_at=unixepoch()-1 WHERE tab=?',otherTab.tab)
  assert.deepEqual((await get(boardPath,watcher)).playing,[])

  const waiting=await open(8,hero,'pvp'),id=waiting.split('/').at(-1)
  await send(lobby(8)+'/tables',hero,{mode:'pvp',id,accept_risk:true})
  assert.equal((await get(waiting,rivals[0])).seat,null)
  assert.equal((await get(boardPath,watcher)).playing.length,0)
  await send(waiting+'/join',rivals[0],{},400)
  assert.deepEqual(await race(waiting+'/join',rivals[0],{accept_risk:true}),[200,200])
  await send(waiting+'/join',rivals[1],{accept_risk:true},409)
  const live=await get(boardPath,watcher)
  assert.deepEqual(live.playing.map(p=>p.name),['abyss-fixture-1001','abyss-fixture-1002'])
  assert.ok(live.playing.every(p=>p.game==='恶魔轮盘'))
  assert.equal(live.notices[0].table_id,id)
  const spectator=await get(waiting,watcher)
  assert.deepEqual(spectator.board.hand,[])
  assert.equal(spectator.board.next,null)
  assert.ok(!('deck' in spectator.board))
  assert.equal((await get(waiting,rivals[0])).seat,1)
  const comment={nonce:nonce(),kind:'text',body:'围观席能听见吗？'}
  assert.deepEqual(await race(waiting+'/chat',watcher,comment),[200,200])
  await send(waiting+'/chat',rivals[0],{...comment,nonce:nonce()},403)
  await send(waiting+'/chat',hero,{kind:'emoji',nonce:nonce(),body:'写字'},400)
  await send(waiting+'/chat',hero,{kind:'emoji',nonce:nonce(),body:'👏'})
  assert.deepEqual((await get(waiting,hero)).messages.map(x=>x.body),[comment.body,'👏'])
  await send(waiting+'/move',watcher,{move:'resign',version:spectator.version},403)
  const firstDuel=JSON.parse(one('SELECT board FROM abyss_roulette_matches WHERE id=?',id).board)
  const cap=firstDuel.series.maxHp
  Object.assign(firstDuel,{turn:1,hp:[1,cap],deck:[true],invertNext:false})
  run('UPDATE abyss_roulette_matches SET board=? WHERE id=?',JSON.stringify(firstDuel),id)
  await move(waiting,rivals[0],'opponent')
  const between=await get(waiting,hero)
  assert.equal(between.status,'playing')
  assert.equal(between.winner,null)
  assert.deepEqual(between.board.series.wins,[0,1])
  assert.deepEqual(between.board.hp,[cap,cap])
  assert.equal(between.board.series.duel,2)
  assert.equal(between.board.round,1)
  assert.deepEqual(between.board.visibleHands.map(hand=>hand.length),[cap,cap])
  assert.equal(one("SELECT count(*) AS n FROM chat_game_notices WHERE system_ref=? AND system_kind='roulette_result'",id).n,0)
  assert.deepEqual(await race(waiting+'/move',hero,{move:'resign',version:between.version}),[200,409])
  assert.deepEqual((await get(boardPath,watcher)).playing,[])
  const notices=db.prepare("SELECT system_kind,body FROM chat_game_notices WHERE system_ref=? AND system_kind<>'roulette_probation' ORDER BY id").all(id)
  assert.equal(one("SELECT count(*) n FROM chat_messages WHERE system_ref=? AND system_kind GLOB 'roulette_*'",id).n,0)
  assert.deepEqual(notices.map(x=>x.system_kind),['roulette_open','roulette_join','roulette_result'])
  assert.equal(notices[2].body,'abyss-fixture-1001 在与 abyss-fixture-1002 的恶魔轮盘对赌中失败了，失去了自己的唧唧，让我们用欢笑声庆祝又一个乌鸡的诞生！同时，让我们为 abyss-fixture-1002 喝彩，他赢得了 abyss-fixture-1001 的唧唧！')
  const ranks=await get(lobby(8)+'/ranks',hero)
  assert.deepEqual([ranks.wins[0].wins,ranks.losses[0].losses,ranks.losses[0].games],[1,1,1])
  const probation=(await get(waiting,hero)).probation[0]
  assert.equal(probation.deadline,one('SELECT finished_at FROM abyss_roulette_matches WHERE id=?',id).finished_at+180)
  await send(ordinary+'/messages',hero,{body:'三分钟内可以发言找人翻盘'})
  assert.match(one("SELECT body FROM chat_game_notices WHERE system_ref=? AND system_kind='roulette_probation'",id).body,/真人或地狱守门人/)
  run('UPDATE abyss_roulette_probation SET deadline=unixepoch()-1 WHERE user_id=?',hero)
  assert.equal((await get(waiting,hero)).abyss_id,group)
  assert.match(one("SELECT body FROM chat_game_notices WHERE system_ref=? AND system_kind='roulette_exile_due'",id).body,/abyss-fixture-1001.*地狱修罗.*10 分钟/)
  await send(ordinary+'/messages',hero,{body:'在原群禁言中'},403)
  await get(abyss+'/messages',hero,403)
  assert.equal((await get(lobby(group),hero)).origin,8)
  const protectedLoss=await duel(8,rivals[1],rivals[0])
  assert.equal(one('SELECT 1 FROM chat_exile_mutes WHERE group_id=8 AND user_id=? AND until_at>unixepoch()',rivals[0]),undefined)
  assert.ok((await get(protectedLoss,rivals[0])).reward.protected_until>now())

  const first=await open(group,hero,'pc',{origin:1})
  run('INSERT INTO chat_exile_mutes VALUES(1,?,unixepoch()+45)',hero)
  await beatKeeper(first,hero)
  const won=await get(first,hero)
  assert.deepEqual([won.winner,won.reward.streak,won.reward.origin,won.reward.in_hell],[0,0,8,1])
  assert.equal(won.reward.protected_until,one('SELECT finished_at FROM abyss_roulette_matches WHERE id=?',won.id).finished_at+300)
  assert.equal(one('SELECT count(*) AS n FROM chat_exile_mutes WHERE user_id=? AND until_at>unixepoch()',hero).n,0)
  await send(ordinary+'/messages',hero,{body:'首胜立即解禁'})
  await get(abyss+'/messages',hero,403)
  await send(first+'/choice',watcher,{choice:'leave'},403)
  await send(first+'/choice',hero,{choice:'stay'})

  const openHard=()=>open(group,hero,'pc',{ai_level:'death'})
  const beatHard=async()=>beatKeeper(await openHard(),hero)
  const firstHard=await beatHard()
  assert.equal(receipt(hero).streak,1)
  const firstDeadline=receipt(hero).streak_until
  assert.equal(firstDeadline,receipt(hero).protected_until-300+3600)
  await beatHard()
  assert.equal(receipt(hero).streak,2,'the same hard dealer counts in consecutive tables')
  assert.equal(receipt(hero).streak_until,receipt(hero).protected_until-300+3600)
  await send(firstHard+'/choice',hero,{choice:'leave'},403)
  await duel(group,hero,rivals[0],true)
  assert.equal(receipt(hero).streak,0,'an intervening PvP victory resets the challenge')
  await beatHard()
  await beatKeeper(await open(group,hero,'pc'),hero)
  assert.equal(receipt(hero).streak,0,'a normal dealer victory resets the challenge')
  await beatHard()
  await move(await openHard(),hero,'resign')
  assert.equal(receipt(hero).streak,0)

  // An abandoned active table breaks the run; cancelling an unaccepted invitation does not.
  await beatHard()
  const invite=await open(group,hero,'pvp')
  await send(invite+'/cancel',hero)
  assert.equal(receipt(hero).streak,1)
  const abandoned=await openHard()
  run('UPDATE abyss_roulette_matches SET expires_at=unixepoch() WHERE id=?',abandoned.split('/').at(-1))
  assert.equal((await get(abandoned,hero)).status,'closed')
  assert.equal((await get(lobby(group),hero)).reward.streak,0)
  const quitter=await beatHard()
  assert.equal(receipt(hero).streak,1)
  assert.deepEqual(await race(quitter+'/choice',hero,{choice:'leave'}),[200,200])
  assert.deepEqual([receipt(hero).streak,receipt(hero).in_hell],[0,0])
  await get(lobby(group),hero,403)
  await reenter()
  const firstAgain=await beatHard()
  await send(firstAgain+'/choice',hero,{choice:'stay'})
  await beatHard()
  assert.deepEqual([receipt(hero).streak,receipt(hero).origin],[2,8])
  const crownPath=await openHard()
  const lastId=crownPath.split('/').at(-1),victim=rivals[0]

  // Winning a single round of a normal best-of-three match changes its score only.
  const b=JSON.parse(one('SELECT board FROM abyss_roulette_matches WHERE id=?',lastId).board)
  const forcedWin={turn:0,hp:[3,1],shield:[0,0],traps:[null,null],deck:[true,false],invertNext:false}
  Object.assign(b,forcedWin)
  run('UPDATE abyss_roulette_matches SET board=? WHERE id=?',JSON.stringify(b),lastId)
  await move(crownPath,hero,'opponent')
  const early=await get(crownPath,hero)
  assert.equal(early.status,'playing')
  assert.equal(early.board.series.wins[0],1)
  assert.equal(receipt(hero).streak,2)
  assert.equal(one("SELECT 1 FROM chat_messages WHERE system_kind='roulette_ascension' AND system_ref=?",lastId),undefined)
  const finalBoard=JSON.parse(one('SELECT board FROM abyss_roulette_matches WHERE id=?',lastId).board)
  Object.assign(finalBoard,forcedWin)
  run('UPDATE abyss_roulette_matches SET board=? WHERE id=?',JSON.stringify(finalBoard),lastId)

  await beatKeeper(await open(group,victim,'pc'),victim)
  const targetMid=(await send(ordinary+'/messages',victim,{body:'带保护的群友'})).message.id
  const myMid=(await send(ordinary+'/messages',hero,{body:'三胜待飞升'})).message.id
  const direct={command_id:nonce(),message_id:targetMid,grant:lastId,direct:true}
  await send(ordinary+'/exile',hero,direct,403)
  await send(ordinary+'/exile',admin,{message_id:targetMid},409)
  await get('/api/me',watcher)
  await get('/api/me',outsider)
  run('UPDATE users SET last_seen=unixepoch()-601 WHERE id=?',offline)
  const input={db,address,tickets,hero,rivals,watcher,outsider,admin,feeder,ordinary,group,crownPath}
  let browser
  try {
    if(process.env.ROULETTE_BROWSER==='1' && process.env.ROULETTE_NICKNAME_BROWSER_ONLY!=='1') {
      const {rouletteBrowser}=await import('./test-abyss-roulette-browser.mjs')
      browser=await rouletteBrowser(input)
    }
    const finalMove={version:early.version,move:'opponent'}
    assert.deepEqual(await race(crownPath+'/move',hero,finalMove),[200,409])
    const finished=await get(crownPath,hero)
    assert.deepEqual(finished.board.series.wins,[2,0])
    assert.deepEqual([finished.reward.ascended,finished.reward.departure_tier,finished.reward.choice,finished.reward.streak,finished.reward.in_hell],[1,3,'stay',0,1])
    assert.deepEqual(await race(crownPath+'/choice',hero,{choice:'stay'}),[200,200])
    await send(crownPath+'/choice',hero,{choice:'leave'},409)
    assert.equal((await get(lobby(group),hero)).eligible,true)
    await get(abyss+'/messages',hero,403)
    await browser?.checkCrown()
    const crown=one("SELECT id,body,created_at,group_id FROM chat_messages WHERE system_ref=? AND system_kind='roulette_ascension'",lastId)
    assert.match(crown.body,/三狱尽断.*困难守门人三场.*五道狱印.*免投票.*UTC\+8/)
    assert.equal(crown.group_id,8)
    assert.equal(one("SELECT count(*) AS n FROM chat_messages WHERE system_kind='roulette_ascension' AND system_ref=?",lastId).n,1)
    const grant=one('SELECT * FROM abyss_roulette_grants WHERE user_id=? AND group_id=8',hero)
    assert.equal(grant.match_id,lastId)
    assert.equal(grant.expires_at,crown.created_at+600)
    assert.equal(grant.remaining,5)
    const groups=await get('/api/chat/groups',hero)
    assert.deepEqual(groups.groups.find(x=>x.id===8).roulette_grant,{id:lastId,expires_at:grant.expires_at,remaining:5})
    assert.equal(groups.groups.find(x=>x.id===1).roulette_grant,undefined)
    for(const uid of [offline,outsider]) assert.deepEqual((await get('/api/chat/roulette/crowns',uid)).items,[])
    assert.equal((await get(ordinary+'/messages/'+crown.id,offline)).message.body,crown.body)
    await get(ordinary+'/messages/'+crown.id,outsider,403)
    const recipient=rivals[8]
    const pending=await get('/api/chat/roulette/crowns',recipient)
    assert.equal(pending.items[0]?.id,crown.id)
    const gameBoard=await get(ordinary+'/game-board',recipient)
    assert.ok(!gameBoard.notices.some(x=>x.kind==='roulette_ascension'))
    assert.deepEqual(gameBoard.exileGrants,[{name:'abyss-fixture-'+hero,expires_at:grant.expires_at,remaining:5}])
    assert.deepEqual((await get('/api/chat/groups',recipient)).roulette_crowns,pending.items)
    await send('/api/chat/roulette/crowns/'+crown.id+'/seen',recipient)
    assert.deepEqual((await get('/api/chat/roulette/crowns',recipient)).items,[])
    const remaining=()=>one('SELECT remaining FROM abyss_roulette_grants WHERE user_id=? AND group_id=8',hero).remaining
    for(let expected=6;expected<=7;expected++) {
      const bonus=await beatHard()
      assert.equal(receipt(hero).streak,0)
      assert.equal(receipt(hero).streak_until,0)
      const refreshed=one('SELECT match_id,expires_at,remaining FROM abyss_roulette_grants WHERE user_id=? AND group_id=8',hero)
      assert.deepEqual({...refreshed},{match_id:lastId,expires_at:grant.expires_at,remaining:expected})
      const notices=db.prepare("SELECT group_id,body FROM chat_game_notices WHERE system_kind='roulette_seal_bonus' AND system_ref=?").all(bonus.split('/').at(-1))
      assert.equal(notices.length,1)
      assert.equal(notices[0].group_id,8)
      assert.match(notices[0].body,new RegExp('狱火再燃.*剩余 '+expected+' 道'))
    }
    await browser?.checkSealBonus()
    assert.equal(one("SELECT count(*) AS n FROM chat_messages WHERE system_kind='roulette_ascension' AND group_id=8").n,1)
    await send('/api/chat/groups/1/exile',hero,direct,403)
    await send(ordinary+'/exile',hero,{...direct,message_id:myMid},400)
    await send(ordinary+'/exile',rivals[1],direct,403)
    run('UPDATE users SET silenced=1 WHERE id=?',hero)
    await send(ordinary+'/exile',hero,direct,403)
    assert.equal(remaining(),7)
    run('UPDATE users SET silenced=0 WHERE id=?',hero)
    assert.deepEqual(await race(ordinary+'/exile',hero,direct),[200,200])
    assert.equal(remaining(),6)
    const penalty=one('SELECT created_at FROM abyss_roulette_exiles WHERE id=?',direct.command_id)
    assert.equal(one('SELECT until_at FROM chat_exile_mutes WHERE group_id=8 AND user_id=?',victim).until_at,penalty.created_at+600)
    assert.ok(receipt(victim).protected_until>penalty.created_at)
    await send(ordinary+'/messages',victim,{body:'直接放逐生效'},403)
    await send('/api/chat/groups/1/messages',victim,{body:'其他群发言正常'})
    assert.equal((await get(lobby(group),victim)).origin,8)
    run('INSERT INTO chat_exile_mutes VALUES (8,?,unixepoch()+600) ON CONFLICT(group_id,user_id) DO UPDATE SET until_at=excluded.until_at',hero)
    await Promise.all(Array.from({length:2},()=>send(ordinary+'/exile',hero,{...direct,command_id:nonce()})))
    assert.equal(remaining(),4)
    assert.equal(one('SELECT until_at FROM chat_exile_mutes WHERE group_id=8 AND user_id=?',victim).until_at,penalty.created_at+1800)
    const roster={direct:true,grant:lastId,command_id:nonce(),member_id:offline}
    assert.equal(one('SELECT 1 FROM chat_messages WHERE group_id=8 AND user_id=? AND system_kind IS NULL',offline),undefined)
    await send(ordinary+'/exile',hero,{...roster,member_id:outsider},404)
    await send(ordinary+'/exile',hero,{...roster,member_id:hero},400)
    if(browser) await browser.exileMember(offline)
    else assert.deepEqual(await race(ordinary+'/exile',hero,roster),[200,200])
    assert.ok(one('SELECT 1 FROM chat_exile_mutes WHERE group_id=8 AND user_id=? AND until_at>unixepoch()',offline))
    assert.equal(one('SELECT count(*) AS n FROM abyss_roulette_exiles WHERE actor_id=? AND member_ref=?',hero,offline).n,1)
    assert.equal((await get(ordinary+'/game-board',recipient)).exileGrants[0].remaining,3)
    await send(ordinary+'/exile',hero,{...roster,command_id:nonce()})
    assert.equal((await get(ordinary+'/game-board',recipient)).exileGrants[0].remaining,2)
    await send(ordinary+'/exile',hero,{...roster,command_id:nonce(),member_id:rivals[1]})
    const finalAttempts=[rivals[8],watcher].map(async uid=>{
      const r=await fetch(address+ordinary+'/exile',{method:'POST',headers:{origin:address,cookie:tickets.get(hero),'content-type':'application/json'},
        body:JSON.stringify({...roster,command_id:nonce(),member_id:uid})})
      await r.arrayBuffer()
      return r.status
    })
    assert.deepEqual((await Promise.all(finalAttempts)).sort(),[200,403])
    assert.equal(remaining(),0)
    assert.equal(one('SELECT count(*) AS n FROM abyss_roulette_exiles WHERE actor_id=? AND group_id=8',hero).n,7)
    assert.equal((await get(ordinary+'/game-board',hero)).exileGrants[0].remaining,0)
    assert.equal((await get('/api/chat/groups',hero)).groups.find(x=>x.id===8).roulette_grant,undefined)
    await beatHard()
    assert.equal(receipt(hero).streak,0)
    assert.equal(remaining(),1)
    assert.equal(one('SELECT expires_at FROM abyss_roulette_grants WHERE user_id=? AND group_id=8',hero).expires_at,grant.expires_at)
    run('UPDATE abyss_roulette_grants SET expires_at=unixepoch() WHERE user_id=?',hero)
    await send(ordinary+'/exile',hero,{...direct,command_id:nonce()},403)
    await send(ordinary+'/exile',hero,direct)
    await beatHard()
    assert.equal(receipt(hero).streak,1,'the first win after expiry starts a new run')
    assert.equal(remaining(),1)
    assert.equal(one('SELECT count(*) AS n FROM abyss_roulette_exiles WHERE id=?',direct.command_id).n,1)
    assert.equal(one("SELECT count(*) AS n FROM chat_game_notices WHERE system_ref=? AND system_kind='roulette_exile'",direct.command_id).n,1)
  } finally {await browser?.close()}

  const totals=one(`SELECT sum(winner_id=?) AS wins,sum(loser_id=?) AS losses FROM abyss_roulette_matches
    WHERE group_id=? AND status='finished' AND (host=? OR guest=?)`,hero,hero,group,hero,hero)
  const board=await get(lobby(group)+'/ranks',watcher)
  for(const list of [board.wins,board.losses]) {
    const player=list.find(x=>x.label==='abyss-fixture-'+hero)
    assert.deepEqual([player.wins,player.losses,player.games],[totals.wins,totals.losses,totals.wins+totals.losses])
  }
  testStreakClock(db,group,hero,qualify)
  await testRouletteNicknames({db,fixture,qualify,api,post,address,tickets,group,duel,open,move,beatKeeper,watcher})
  await testRouletteProbation({db,fixture,qualify,api,post,address,tickets,group,duel,open,move,beatKeeper})
  await testRouletteInvitations({db,fixture,api,post,address,tickets,admin})
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
  console.log('Passed roulette HTTP acceptance: three-match ascension, public and online announcements, five initial seals, bonus notices, concurrent repeat exiles, quota and expiry, and normal table/protection behavior.')
}

// The same migration triggers use this connection's fixed SQLite clock. No real-time sleeps or clock races.
function testStreakClock(db,group,hero,qualify) {
  const day=Math.floor((now()+28800)/86400), midnight=day*86400-28800
  let clock=midnight+3600
  db.exec('SAVEPOINT roulette_clock')
  db.function('unixepoch',()=>BigInt(clock))
  const streak=()=>db.prepare('SELECT streak FROM abyss_roulette_rewards WHERE user_id=?').get(hero).streak
  const playAt=at=>{
    clock=at-10
    const id=nonce()
    db.prepare(`INSERT INTO abyss_roulette_matches(id,group_id,day,mode,status,host,host_name,guest_name,host_origin,expires_at,board)
      VALUES(?,?,(unixepoch()+28800)/86400,'pc','waiting',?,'hero','dealer',8,unixepoch()+600,'{"aiLevel":"death"}')`).run(id,group,hero)
    db.prepare("UPDATE abyss_roulette_matches SET status='playing' WHERE id=?").run(id)
    clock=at
    db.prepare("UPDATE abyss_roulette_matches SET status='finished',winner=0,finished_at=unixepoch() WHERE id=?").run(id)
    return streak()
  }
  try {
    db.prepare('DELETE FROM abyss_roulette_grants WHERE user_id=?').run(hero)
    db.prepare('UPDATE abyss_roulette_rewards SET streak=0,streak_until=0 WHERE user_id=?').run(hero)
    const start=clock
    assert.equal(playAt(start),1)
    assert.equal(playAt(start+3599),2)
    // This match began before expiry, but its settlement is precisely 3600 seconds after the previous one.
    assert.equal(playAt(start+3599+3600),1)
    assert.equal(playAt(start+3599+3600+3601),1)
    const tomorrow=midnight+86400
    assert.equal(playAt(tomorrow-30),1)
    clock=tomorrow
    db.prepare('UPDATE abyss_chat SET day=?').run(day+1)
    assert.equal(streak(),1)
    assert.equal(db.prepare('SELECT count(*) AS n FROM abyss_roulette_matches WHERE day<?').get(day+1).n,0)
    db.prepare('DELETE FROM chat_bans WHERE group_id=? AND user_id=?').run(group,hero)
    qualify(hero,252)
    db.prepare('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(?,?,unixepoch())').run(group,hero)
    const member=db.prepare('SELECT joined_at FROM chat_members WHERE group_id=? AND user_id=?')
    const joinedAt=member.get(group,hero).joined_at
    assert.equal(playAt(tomorrow+20),2)
    assert.equal(playAt(tomorrow+3610),0)
    assert.equal(db.prepare('SELECT departure_tier FROM abyss_roulette_rewards WHERE user_id=?').get(hero).departure_tier,3)
    assert.equal(member.get(group,hero).joined_at,joinedAt)
    assert.equal(db.prepare('SELECT 1 FROM chat_bans WHERE group_id=? AND user_id=?').get(group,hero),undefined)
    const deadline=tomorrow+4210
    assert.equal(playAt(tomorrow+3620),0)
    assert.equal(playAt(deadline-1),0)
    const extended=db.prepare('SELECT remaining,expires_at FROM abyss_roulette_grants WHERE user_id=? AND group_id=8').get(hero)
    assert.deepEqual({...extended},{remaining:7,expires_at:deadline})
    assert.equal(playAt(deadline),1)
    assert.equal(playAt(deadline+1),2)
    assert.equal(playAt(deadline+2),0)
    const fresh=db.prepare('SELECT remaining,expires_at FROM abyss_roulette_grants WHERE user_id=? AND group_id=8').get(hero)
    assert.deepEqual({...fresh},{remaining:5,expires_at:deadline+602})
    console.log('Passed ascension clock: one-hour streak boundary, midnight, exact grant expiry, and fresh quota after three new wins.')
  } finally {
    db.exec('ROLLBACK TO roulette_clock; RELEASE roulette_clock')
    db.function('unixepoch',()=>BigInt(now()))
  }
}
