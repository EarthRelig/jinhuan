import assert from 'node:assert/strict'
import {create,act,roles,restore,actualCost,endPreview,forecast,canRemove} from '../public/ascent/game.js'
import {daily,levels,modifiers,rooms,sideRoom,traits} from '../public/ascent/ascension.js'
function battle(role='gambler',level=10,inverse=false,id=11){
  const s=create(35,role,0,level,inverse)
  s.route[0]=[{kind:'boss',id}]
  act(s,'enter')
  return s
}
function advance(s){
  const copy=restore(structuredClone(s))
  const before=structuredClone(s)
  const prediction=endPreview(s)
  assert.deepEqual(s,before)
  act(s,'end');act(copy,'end')
  assert.deepEqual(s,copy)
  assert.equal(before.hp-s.hp,prediction.damage)
}
for(const role of roles)for(const level of levels.keys()){
  const s=battle(role.id,level,true)
  assert.equal(s.fight.hand.length,role.id==='magician'?4:5)
  assert.equal([...s.fight.hand,...s.fight.pile].includes(604),level>=7)
  assert.equal(s.fight.power,Number(level>=2))
  for(let j=0;j<2;j++)advance(s)
}
for(const id of [11,12,13]){
  const s=battle('gambler',10,false,id),f=s.fight
  f.hp=3;f.hand=[0];f.armor=0;act(s,'play')
  assert.equal(f.stage,1);assert.equal(f.hp,1)
  f.stun=true;advance(s)
  if(id===11)assert.equal(f.bridge,2)
  if(id===12){f.stun=true;advance(s);assert.ok(f.bet);act(s,'bet',2);assert.equal(s.cash,21)}
  if(id===13){assert.ok(f.pledge.length);act(s,'seal');assert.equal(f.sealed,0);assert.equal(f.stage,2)}
}
{
  const s=battle(),f=s.fight
  Object.assign(f,{hand:[602,0,0,603,604,601],confusion:1,freeIndex:2,energy:6})
  assert.equal(actualCost(s,0,1),3);assert.equal(actualCost(s,0,2),0)
  act(s,'play',2);assert.equal(f.energy,6);assert.equal(actualCost(s,0,1),2)
  f.haunts=[];f.stun=true;const hp=s.hp;advance(s);assert.equal(s.hp,hp-3)
  assert.equal(f.hand.length,4)
}
const seen=new Set()
for(let seed=0;seed<500;seed++){
  const r=sideRoom(seed,2),kind=r.special||r.kind
  if(seen.has(kind))continue
  seen.add(kind)
  const s=create(seed,'gambler',0,0,false,1);s.floor=2;s.route[1]=[r];act(s,'enter')
  if(r.special){
    for(let i=0;i<(kind==='arena'?2:1);i++){
      const f=s.fight
      Object.assign(f,{hp:1,armor:0,hand:[0,0],energy:4,undying:true});act(s,'play')
      if(kind==='mirror')act(s,'duplicate')
      else act(s,'take')
    }
    if(kind==='rift')assert.ok(s.items.includes(87))
  }else if(kind==='forget'){
    act(s,'forget');act(s,'back');assert.equal(s.phase,'remove')
    for(let j=0;j<2;j++)act(s,'choose',s.deck.findIndex((_,i)=>canRemove(s,i)))
    assert.equal(s.deck.length,8)
  }else act(s,kind==='casino'?'stake':kind==='market'?'blood':'claim')
  assert.equal(s.floor,3,kind)
}
assert.equal(seen.size,Object.keys(rooms).length)
for(const name of Object.keys(traits)){
  const s=battle('reaper'),f=s.fight
  f.traits=[name];f.hp=100;f.max=100
  f.hand=[0,0,1,1,601,603,604,605];f.energy=10
  for(let i=0;i<4;i++){
    const options=forecast(s,0),hp=f.hp
    act(s,'play');assert.ok(options.some(x=>x.hit===hp-f.hp),name)
  }
  advance(s)
}
for(let seed=1;seed<200;seed++){
  const s=create(seed,'gambler',0,10)
  const pair=modifiers(s,{kind:'boss',id:12})
  assert.equal(new Set(modifiers(s,{kind:'elite',id:8})).size,2)
  assert.ok(pair.length<=2)
}
for(const day of [20000,20001]){
  const d=daily(day),a=create(d.seed,roles[d.role].id,0,d.level)
  a.daily=day;a.phase='pass';a.floor=10
  const b=structuredClone(a);b.seed++
  act(a,'ascend');act(b,'ascend');assert.deepEqual(a.route,b.route)
}
console.log('Ascension, reversed tarot, bosses, temporary cards, 8 risk rooms, all traits, replay and daily map passed')
