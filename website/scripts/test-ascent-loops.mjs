import assert from 'node:assert/strict'
import {cardIds,act,create,restore,card,playable,fatigueDamage,fatigueStart} from '../public/ascent/game.js'

function start(deck,items=[],trophies=[],seed=5,role='gambler'){
  const s=create(seed,role)
  s.deck=deck.slice()
  s.items.push(...items)
  s.trophies=trophies.slice()
  s.route[0]=[{kind:'fight',id:3}]
  act(s,'enter')
  return s
}
// 原先可反复全挡，在同一个敌人身上无限刷镜盾力量。
{
  const s=start([0,107,101],[49])
  const f=s.fight
  while(s.phase==='battle'){
    assert.ok(f.turn<50)
    const hp=s.hp
    act(s,'play',f.hand.indexOf(107))
    const loss=fatigueDamage(s)
    act(s,'end')
    assert.equal(s.hp,Math.max(0,hp-loss))
  }
  assert.equal(s.phase,'lost')
  const lethalTurns=Math.ceil((Math.sqrt(1+8*s.max)-1)/2)
  assert.equal(f.turn,fatigueStart+lethalTurns-1)
}
{
  const s=start([107,101,30])
  s.hp=1
  Object.assign(s.fight,{hp:3,poison:3,turn:fatigueStart})
  act(s,'end')
  assert.equal(s.phase,'reward')
}
{
  const s=start([124,124,124],[1],[],5,'berserker')
  s.hp=1
  act(s,'play')
  assert.equal(s.hp,1)
  assert.equal(s.fight.energy,6)
  act(s,'play')
  assert.equal(s.phase,'lost')
  assert.equal(s.fight.energy,6)
}
{
  const s=start(Array(32).fill(142),[48])
  for(let i=0;i<24;i++)act(s,'play')
  assert.equal(s.fight.used,24)
  assert.equal(s.fight.hand.length,8)
  const saved=JSON.stringify(s)
  act(s,'play')
  assert.equal(JSON.stringify(s),saved)
  const clone=restore(JSON.parse(saved))
  assert.equal(playable(clone,142),false)
  act(clone,'end')
  assert.ok(playable(clone,142))
}
const contents=f=>[...f.hand,...f.pile,...f.discard].sort((a,b)=>a-b)
let moves=0,maxEnergy=0,maxHand=0,maxPlays=0
function play(s,i){
  const f=s.fight,id=f.hand[i],c=card(id)
  const expected=contents(f)
  if(c.exhaust)expected.splice(expected.indexOf(id),1)
  if(c.type==='price')expected.push(96)
  if(c.type==='purge')for(const x of f.hand)if(x%100>=96)expected.splice(expected.indexOf(x),1)
  const hp=s.hp,cash=s.cash,energy=f.energy,used=f.used
  const triggered={...f.triggered}
  act(s,'play',i)
  moves++
  assert.ok(s.hp>=0&&s.hp<=s.max&&s.cash>=0)
  if(s.phase==='lost')return
  assert.equal(f.used,used+1)
  assert.ok(f.energy+f.paid<=10&&f.block<=28&&f.turnShuffles<=2&&f.fury<=12&&(f.healed||0)<=10)
  assert.ok(f.used<=24&&f.hand.length<=12&&f.energy>=0&&f.block>=0)
  assert.deepEqual(contents(f),expected.sort((a,b)=>a-b))
  if(s.phase==='battle'){
    assert.ok(s.hp<=hp+(c.type==='pulse'?c.v:c.type==='siphon'?3:c.type==='bandage'?5:c.type==='career'&&c.template.includes('恢复')?2:0))
    assert.equal(s.cash,cash)
    assert.ok(f.chips>=0&&f.chips<=(s.role==='gambler'?30:0))
  }
  // 回能只能来自一次性牌或每个触发点的一次奖励。
  const grant=['bet','debt','price'].includes(c.type)?c.v:0
  const bonus=['shuffle','sixth','empty'].filter(t=>!triggered[t]&&f.triggered[t]).length
  assert.ok(f.energy<=energy+grant+bonus,c.name)
  maxEnergy=Math.max(maxEnergy,f.energy)
  maxHand=Math.max(maxHand,f.hand.length)
  maxPlays=Math.max(maxPlays,f.used)
}
// 同时装备多个抽牌、洗牌、弃牌与能量触发器，覆盖超出正常掉落的极端组合。
const gear=[6,9,23,26,27,30,36,37,40,45,46,48,53,63,66,71,73,74,77]
const tokens=[0,4,10,18,20,33,39]
let pairs=0
const variants=cardIds.flatMap(id=>[id,id+100])
for(const role of ['gambler','berserker'])for(const a of variants)for(const b of variants){
  if([a,b].some(id=>card(id).owner&&card(id).owner!==role))continue
  pairs++
  const s=start([a,b,4,62,66,81,96,97,99],gear,tokens,400*a+b,role)
  const f=s.fight
  f.hand=[a,b,4,62,66,81,96,97,99];f.pile=[]
  f.energy=6
  if(role==='gambler')f.chips=12
  play(s,0)
  if(s.phase==='battle'&&f.hand.includes(b)&&playable(s,b))play(s,f.hand.indexOf(b))
}
const engines=[
  [4,12,13,26,61,62,64,66,76,78,95],
  [3,17,24,35,42,44,45,62,66,93],
  [4,24,47,48,49,51,52,53,61,73,202,203,220,221,222,223],
  [26,55,59,61,75,76,78,79,80,81,206,207,210,211],
  [82,83,86,88,89,90,93,95,96,97,98,99,212,213,218,224,225,226],
]
for(let seed=0;seed<5000;seed++){
  const role=seed%2?'gambler':'berserker'
  const pool=engines[seed%engines.length].filter(id=>!card(id).owner||card(id).owner===role)
  let n=seed
  const rand=k=>((n=(Math.imul(n,1664525)+1013904223)>>>0)%k)
  const deck=Array.from({length:3+rand(16)},()=>pool[rand(pool.length)]+(rand(3)?100:0))
  const s=start(deck,gear,tokens,seed+1,role)
  s.hp=36
  for(let t=0;t<6&&s.phase==='battle';t++){
    const f=s.fight
    for(let j=0;j<=24&&s.phase==='battle';j++){
      if(role==='gambler'&&!f.exchanged){
        act(s,rand(2)?'buyFix':'buyEnergy')
        assert.ok(f.energy+f.paid<=10&&f.block<=28&&f.chips>=0)
      }
      const options=f.hand.flatMap((id,i)=>playable(s,id)?[i]:[])
      if(!options.length)break
      assert.ok(j<24)
      play(s,options[rand(options.length)])
    }
    if(s.phase==='battle'){
      const before=contents(f)
      act(s,'end')
      if(s.phase==='battle')assert.deepEqual(contents(f),before)
    }
  }
}
console.log(pairs,'role and ordered pair combinations, 5000 engine decks passed',{moves,maxEnergy,maxHand,maxPlays})
