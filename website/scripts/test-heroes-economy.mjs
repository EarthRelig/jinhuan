// Real HTTP/session tests using the local SQLite/site fixture in test-heroes.mjs.
import assert from 'node:assert/strict'
import { randomBytes,randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath,pathToFileURL } from 'node:url'

export async function testHeroEconomy({db,d1,api,svc,owner,other,subject,second,seedUser}) {
  const unit=1000,batchCost=10*unit
  const buyer=77801,poor=77802,collector=77803,legacyWallet=77804
  for(const uid of [buyer,poor,collector,legacyWallet]) seedUser(uid)
  db.prepare('INSERT INTO coin52_wallets(user_id,balance,updated_at) VALUES(?,?,0),(?,?,0)').run(buyer,2*batchCost,poor,unit)
  const economy=uid=>svc.heroEconomy(d1,uid)
  const post=(path,uid,status,body)=>api(path,uid,status,{method:'POST',body})
  const ledger=uid=>db.prepare("SELECT delta,balance_after FROM coin52_ledger WHERE user_id=? AND kind='heroes-summon' ORDER BY id").all(uid).map(Object.values)
  db.prepare('INSERT INTO farm_saves(user_id,revision,state,updated_at) VALUES(?,0,?,0)').run(legacyWallet,JSON.stringify({version:1,coins:unit+9,xp:0,plots:[]}))
  await post('draw',legacyWallet,409,{request_id:randomUUID()})
  assert.equal(db.prepare('SELECT balance FROM coin52_wallets WHERE user_id=?').get(legacyWallet),undefined)
  assert.equal((await api('home',legacyWallet,200)).economy.balance,unit+9)
  await post('draw',legacyWallet,200,{request_id:randomUUID(),count:1,confirmed_cost:unit})
  assert.deepEqual(ledger(legacyWallet),[[-unit,9]])
  function fixtureCard(uid,set,edition,{favorite=0,request=null}={}) {
    const id=randomBytes(8).toString('hex')
    db.prepare('INSERT INTO heroes_cards(id,user_id,subject_id,set_key,edition,favorite,created_at,request_id) VALUES(?,?,?,?,?,?,77,?)')
      .run(id,uid,set==='river'?subject:second,set,edition,favorite,request)
    return id
  }
  const oldKey=randomUUID(), oldCard=fixtureCard(buyer,'river','r',{request:oldKey})
  const legacy=await post('draw',buyer,200,{request_id:oldKey})
  assert.equal(legacy.card.id,oldCard);assert.equal(legacy.cost,0);assert.ok(legacy.replayed)
  const oldPaidKey=randomUUID()
  db.prepare(`INSERT INTO heroes_actions(id,user_id,request_id,fingerprint,kind,result_ids,consumed_ids,cost,balance_after,created_at)
    VALUES(?,?,?,?,'draw',?,'[]',2,?,77)`)
    .run(randomUUID(),buyer,oldPaidKey,JSON.stringify(['draw',1,'river']),JSON.stringify([oldCard]),2*batchCost)
  const oldPaid=await post('draw',buyer,200,{request_id:oldPaidKey,count:1,set_key:'river',confirmed_cost:2})
  assert.ok(oldPaid.replayed);assert.equal(oldPaid.cost,2);assert.equal(oldPaid.card.id,oldCard)
  for (const confirmation of [undefined,0,2,20,'1000']) {
    await post('draw',buyer,409,{request_id:randomUUID(),count:1,confirmed_cost:confirmation})
  }
  assert.equal((await economy(buyer)).balance,2*batchCost);assert.deepEqual(ledger(buyer),[])
  const batch={request_id:randomUUID(),set_key:'river',count:10,confirmed_cost:batchCost}
  const responses=await Promise.all(Array.from({length:7},()=>post('draw',buyer,200,batch)))
  assert.equal(responses.filter(r=>!r.replayed).length,1)
  assert.ok(responses.every(r=>r.cards.length===10 && r.cards.every(c=>c.set_key==='river')))
  assert.equal(new Set(responses.map(r=>r.cards.map(c=>c.id).join(','))).size,1)
  assert.deepEqual(ledger(buyer),[[-batchCost,batchCost]])
  await post('draw',buyer,409,{...batch,count:1,confirmed_cost:unit})
  const before=await economy(buyer)
  await post('draw',buyer,409,{...batch,request_id:randomUUID(),set_key:'missing'})
  assert.deepEqual(await economy(buyer),before);assert.deepEqual(ledger(buyer),[[-batchCost,batchCost]])
  const poorBefore=await economy(poor)
  await post('draw',poor,409,batch)
  assert.deepEqual(await economy(poor),poorBefore)
  const debit=await Promise.allSettled([1,2].map(()=>svc.drawHero(d1,poor,randomUUID(),123,null,1,unit)))
  assert.equal(debit.filter(r=>r.status==='fulfilled').length,1)
  assert.deepEqual(ledger(poor),[[-unit,0]])
  assert.equal((await economy(poor)).total_draws,1)

  // 50 low natural rolls alternate between wished/all sets and both batch sizes.
  db.prepare('INSERT INTO coin52_wallets(user_id,balance,updated_at) VALUES(?,?,0)').run(collector,50*unit)
  const pulls=[],lastKey=randomUUID()
  for(let i=0;i<10;i++) pulls.push(...(await svc.drawHero(d1,collector,randomUUID(),124,'stone',1,unit,()=>0)).cards)
  for(let i=0;i<4;i++) pulls.push(...(await svc.drawHero(d1,collector,i===3?lastKey:randomUUID(),125,i%2?'river':null,10,batchCost,()=>0)).cards)
  assert.deepEqual([9,19,29,39,49].map(i=>pulls[i].edition),['sr','ur','sr','ur','special'])
  assert.deepEqual([9,19,29,39,49].map(i=>pulls[i].pity_floor),['sr','ur','sr','ur','special'])
  assert.ok([9,19,29,39,49].every(i=>pulls[i].pity_upgraded))
  const replay=await post('draw',collector,200,{request_id:lastKey,set_key:'river',count:10})
  assert.deepEqual(replay.cards.map(c=>[c.id,c.pity_floor,c.pity_upgraded]),pulls.slice(-10).map(c=>[c.id,c.pity_floor,c.pity_upgraded]))
  assert.equal(db.prepare('SELECT COUNT(*) n FROM hero_room_acquisitions WHERE user_id=?').get(collector).n,50)
  assert.deepEqual((await economy(collector)).pity,{sr:0,ur:0,special:0})
  assert.equal((await economy(collector)).total_draws,50)
  assert.equal(ledger(collector).reduce((sum,[d])=>sum+d,0),-50*unit)
  assert.deepEqual(svc.heroRolls({sr:2,ur:3,special:4},1,()=>.95).pity,{sr:0,ur:0,special:5})
  assert.deepEqual(svc.heroRolls({sr:2,ur:3,special:4},1,()=>.99).pity,{sr:0,ur:0,special:0})

  function recycle(uid,ids,status=200,request_id=randomUUID()) {return post('recycle',uid,status,{request_id,card_ids:ids})}
  function forge(uid,ids,set='stone',status=200,request_id=randomUUID()) {return post('forge',uid,status,{request_id,card_ids:ids,set_key:set})}
  const pit=await economy(buyer)
  const mats=[fixtureCard(buyer,'river','ssr'),fixtureCard(buyer,'river','ssr'),fixtureCard(buyer,'stone','ssr')]
  const keep1=fixtureCard(buyer,'river','ssr',{favorite:1}),keep2=fixtureCard(buyer,'stone','ssr',{favorite:1})
  const framed=fixtureCard(buyer,'stone','ssr')
  db.prepare('INSERT OR IGNORE INTO hero_rooms(user_id) VALUES(?)').run(buyer)
  db.prepare("INSERT INTO hero_room_displays(user_id,scene,slot,card_id) VALUES(?,'parlor','frame',?)").run(buyer,framed)
  const list=await api('materials?edition=ssr&limit=100',buyer,200)
  assert.ok(mats.every(id=>list.cards.some(c=>c.id===id)))
  assert.ok(list.cards.every(c=>![keep1,keep2,framed].includes(c.id)&&c.edition==='ssr'))
  await recycle(other,[mats[0]],409);await recycle(buyer,[keep1],409);await recycle(buyer,[framed],409)
  await forge(buyer,[mats[0],mats[0],mats[1]],'stone',400)
  const rare=fixtureCard(buyer,'stone','r');fixtureCard(buyer,'stone','r')
  await forge(buyer,[mats[0],mats[1],rare],'stone',409)
  await forge(buyer,mats,'missing',409)
  for(const id of mats) await api('cards/'+id,buyer,200)
  const forgeId=randomUUID()
  const forged=await Promise.all([forge(buyer,mats,'stone',200,forgeId),forge(buyer,[...mats].reverse(),'stone',200,forgeId)])
  assert.equal(forged.filter(r=>r.replayed).length,1)
  assert.equal(forged[0].card.id,forged[1].card.id);assert.equal(forged[0].card.edition,'ur');assert.equal(forged[0].card.set_key,'stone')
  assert.deepEqual(forged[0].consumed_ids,[...mats].sort())
  assert.equal(db.prepare('SELECT 1 FROM hero_room_acquisitions WHERE card_id=?').get(forged[0].card.id),undefined)
  assert.throws(()=>db.prepare("INSERT INTO hero_room_displays(user_id,scene,slot,card_id) VALUES(?,'glasshouse','frame',?)").run(buyer,mats[0]),/spent|unavailable/)
  for(const id of mats) {
    await api('cards/'+id,buyer,404);await api('cards/'+id+'/art',other,404)
    await api('cards/'+id+'/favorite',buyer,404,{method:'PUT',body:{on:true}})
  }
  await recycle(buyer,mats,409);await recycle(buyer,[rare],409,forgeId)
  assert.deepEqual(await economy(buyer),pit)
  // A random draw earlier in the suite can already have awarded other a stone special.
  const recycler=77805
  seedUser(recycler)
  const special=Array.from({length:4},()=>fixtureCard(recycler,'stone','special'))
  await forge(recycler,special.slice(0,3),'river',409)
  await recycle(recycler,special,409)
  const recyclingId=randomUUID()
  const destroyed=await recycle(recycler,special.slice(0,3),200,recyclingId)
  assert.equal(destroyed.card,null);assert.equal(destroyed.consumed_ids.length,3)
  assert.equal((await recycle(recycler,special.slice(0,3),200,recyclingId)).replayed,true)
  await recycle(recycler,[special[3]],409)
  await api('cards/'+special[3],recycler,200)
  const shared=fixtureCard(buyer,'river','r',{request:randomUUID()})
  await recycle(buyer,[shared])
  const freeKey=db.prepare('SELECT request_id FROM heroes_cards WHERE id=?').get(shared).request_id
  const unavailable=await post('draw',buyer,200,{request_id:freeKey})
  assert.ok(unavailable.replayed);assert.equal(unavailable.card,null);assert.equal(unavailable.unavailable_count,1)
  assert.deepEqual(ledger(buyer),[[-batchCost,batchCost]])
  const concurrent=[fixtureCard(buyer,'river','r'),fixtureCard(buyer,'river','r')]
  const races=await Promise.allSettled([1,2].map(()=>svc.consumeHeroes(d1,buyer,randomUUID(),'recycle',concurrent,null,130)))
  assert.equal(races.filter(r=>r.status==='fulfilled').length,1)
  assert.ok(db.prepare('SELECT COUNT(*) n FROM heroes_card_sources s JOIN heroes_actions a ON a.id=s.action_id WHERE a.kind=\'forge\' AND s.card_id=?').get(forged[0].card.id).n)
  console.log('Economy: integer D-coin charge and ledger, old free receipt, priced 10x replay, concurrent low balance, all pity thresholds, source and ownership checks, mixed/last/starred/special protection, reversible failure, target forge, consumed artwork and receipt replay passed.')
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const run=spawnSync(process.execPath,[fileURLToPath(new URL('./test-heroes.mjs',import.meta.url))],{stdio:'inherit'})
  process.exitCode=run.status??1
}
