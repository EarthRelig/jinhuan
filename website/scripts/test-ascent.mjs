import assert from 'node:assert/strict'
import {act,create,playable,card,cards,events,eventAllowed,intent} from '../public/ascent/game.js'

const start=seed=>{
  const s=create(seed)
  act(s,'enter')
  return s
}
const copy=s=>JSON.parse(JSON.stringify(s))
for(const base of cards.keys())for(const id of [base,base+100]){
  const info=card(id)
  assert.equal(info.template.replace('#',info.base),card(base).text)
  assert.equal(info.template.replace('#',info.v),info.text)
  const s=start(1)
  s.fight.hand=[id]
  const restored=copy(s)
  act(s,'play')
  act(restored,'play')
  assert.deepEqual(s,restored)
  assert.ok(card(id).text&&!card(id).text.includes('#'))
  assert.equal(s.fight?.energy>=0||s.phase==='reward',true)
}
for(const id of events.keys())for(const i of [0,1]){
  const s=create(2)
  s.route[0]=[{kind:'event',id}]
  act(s,'enter')
  assert.ok(eventAllowed(s,i))
  act(s,'event',i)
  const choice=events[id][2+i]
  if(choice.card!==undefined)assert.equal(s.deck.at(-1),choice.card)
  if(s.phase==='remove'||s.phase==='upgrade')act(s,'choose')
  assert.equal(s.floor,2)
}
{
  const s=start(10),f=s.fight
  f.hand=[3,2,2]
  f.hp=30
  for(let i=0;i<3;i++)act(s,'play')
  assert.equal(f.hp,4)
  assert.equal(f.fix,0)
  assert.deepEqual(f.discard,[2,2])
}
{
  const s=create(9)
  s.route[0]=[{kind:'shop'}]
  act(s,'enter')
  act(s,'buy',5)
  act(s,'back')
  assert.equal(s.cash,36)
  act(s,'buy',5)
  act(s,'choose',1)
  assert.equal(s.cash,6)
  assert.equal(s.deck.length,9)
  act(s,'buy',5)
  assert.equal(s.phase,'shop')
}
let wins=0
for(let seed=1;seed<=200;seed++){
  const s=create(seed)
  for(let step=0;step<500&&!['lost','won'].includes(s.phase);step++){
    if(s.phase==='battle'){
      const f=s.fight
      const rank=id=>{
        const c=card(id)
        if(!playable(s,id))return -1
        if(c.type==='guard')return intent(s).attack>f.block?7:0
        if(c.type==='draw'&&s.hp<=1)return -1
        return c.cost===0?12:c.type==='coin'&&f.fix?10:c.type==='hit'?5:8
      }
      const scores=f.hand.map(rank)
      const best=Math.max(-1,...scores)
      if(best<=0)act(s,'end')
      else act(s,'play',scores.indexOf(best))
    }else if(s.phase==='route')act(s,'enter',seed%2&&s.route[s.floor-1][1]?.kind==='event'?1:0)
    else if(s.phase==='event')act(s,'event',eventAllowed(s,1)?1:0)
    else if(s.phase==='reward')act(s,'take')
    else if(s.phase==='rest')act(s,s.hp>s.max-18?'upgrade':'rest')
    else if(s.phase==='upgrade')act(s,'choose',s.deck.findIndex(id=>id<100))
    else if(s.phase==='remove')act(s,'choose')
    else assert.fail(s.phase)
    assert.ok(s.hp>=0&&s.hp<=s.max&&s.cash>=0)
    if(s.fight)assert.ok(s.fight.energy>=0&&s.fight.hp>=0)
  }
  assert.ok(['lost','won'].includes(s.phase))
  if(s.phase==='won')wins++
}
assert.ok(wins>0&&wins<200)
console.log('40 cards + upgrades, 10 events, shop, save replay, 200 runs passed. Wins:',wins)
