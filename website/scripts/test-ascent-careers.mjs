import assert from 'node:assert/strict'
import {act,create,card,cardIds,roles,restore,events,eventCard,native,playable,forecast,debtCost,endPreview} from '../public/ascent/game.js'
import {awakenings} from '../public/ascent/careers.js'

function battle(role){
  const s=create(40,role)
  act(s,'enter')
  Object.assign(s.fight,{hp:500,max:500})
  return s
}
function replay(s){return restore(JSON.parse(JSON.stringify(s)))}
function checkEnd(s){
  const before=structuredClone(s)
  const result=endPreview(s)
  assert.deepEqual(s,before)
  const copy=replay(s)
  act(s,'end');act(copy,'end')
  assert.deepEqual(s,copy)
  assert.equal(result.damage,before.hp-s.hp)
  assert.equal(result.lost,s.phase==='lost')
}
assert.equal(new Set(cardIds).size,221)
assert.equal(cardIds.filter(id=>!card(id).owner&&!card(id).penalty).length,29)
assert.equal(cardIds.filter(id=>card(id).partner).length,6)
for(const id of cardIds){
  const c=card(id)
  const allowed=roles.filter(r=>native({role:r.id},id))
  assert.equal(allowed.length,c.partner?2:c.owner?1:7)
  for(const r of allowed){
    const s=battle(r.id)
    s.fight.hand=[id+100];s.fight.chips=10
    assert.ok(playable(s,id+100),c.name)
    const options=forecast(s,0)
    act(s,'play')
    assert.ok(options.some(o=>o.hit===500-s.fight.hp),c.name)
  }
}
for(const r of roles){
  const run=create(40,r.id)
  for(const [, ,a,b] of events)if(a.card!=null)assert.notEqual(eventCard(run,a.card),eventCard(run,b.card))
  for(const [i,[name]] of awakenings[r.id].entries()){
    const s=create(40,r.id,0,0,false,1)
    s.floor=5;act(s,'enter');s.fight.hp=1;s.fight.hand=[0];act(s,'play')
    assert.equal(s.phase,'reward')
    act(s,'skip');assert.equal(s.phase,'awakening')
    act(s,'awaken',i);act(s,'awaken',0)
    assert.equal(s.awake,name);assert.equal(s.floor,6)
    act(s,'enter',1);assert.equal(s.phase,'thief')
    assert.equal(new Set(s.stolen).size,3)
    for(const id of s.stolen){assert.ok(!native(s,id));assert.equal(card(id).rarity,'稀有')}
    const gift=replay(s);act(gift,'gift');assert.equal(gift.deck.at(-1),96)
    const id=s.stolen[i],max=s.max
    act(s,'steal',i);act(s,'steal',i)
    assert.equal(s.max,max-8);assert.equal(replay(s).deck.at(-1),id)
    assert.equal(s.floor,7)
    act(s,'enter');checkEnd(s)
  }
}
{
  const s=battle('pact'),f=s.fight
  f.haunts=[];f.pile=Array(12).fill(0)
  act(s,'borrow');act(s,'borrow');assert.equal(f.energy,4)
  f.stun=true;checkEnd(s);assert.equal(f.energy,3)
  f.stun=true;checkEnd(s);assert.equal(f.energy,1)
  f.debts=[{n:5,due:4}];f.stun=true
  const hp=s.hp;checkEnd(s);assert.equal(s.hp,hp-8)
}
{
  const s=battle('sentinel'),f=s.fight
  act(s,'stance',2);act(s,'stance',1);assert.equal(f.stance,2)
  f.hand=[0];act(s,'play');assert.equal(f.hp,486);assert.equal(f.block,1)
  checkEnd(s)
  f.id=0;f.block=24;act(s,'stance',1);checkEnd(s);assert.equal(f.hp,479)
}
{
  const s=battle('magician'),f=s.fight
  const id=f.hand[0]
  act(s,'stashCard');act(s,'stashCard');assert.equal(f.sleeve.length,1)
  checkEnd(s);act(s,'retrieve');assert.equal(f.hand.at(-1),id);assert.equal(f.discount,1)
}
{
  const s=battle('alchemist'),f=s.fight
  act(s,'mix',2);act(s,'mix',2);assert.deepEqual(f.mix,[1,2])
  f.hand=[30];act(s,'play');assert.equal(f.mix.length,0);assert.equal(f.hp,489);assert.equal(f.weak,1)
}
{
  const s=battle('reaper'),f=s.fight
  act(s,'summon');act(s,'summon');assert.equal(f.army.length,1)
  checkEnd(s);assert.equal(f.hp,499);checkEnd(s);assert.equal(f.hp,497)
  assert.equal(f.dead,1);assert.equal(f.souls,2)
  act(s,'summon',1);checkEnd(s);act(s,'bury');assert.equal(f.poison,1)
}
{
  const s=battle('berserker');s.awake='不死之躯';s.hp=1;s.fight.id=0
  checkEnd(s);assert.equal(s.hp,1);assert.ok(s.fight.immortal)
  s.fight.block=0;checkEnd(s);assert.equal(s.phase,'lost')
}
{
  const s=battle('gambler'),f=s.fight
  s.awake='赌场大亨';f.chips=30
  act(s,'buyFix');act(s,'buyEnergy');act(s,'buyFix')
  assert.equal(f.chips,16);assert.equal(f.exchanges,2)
  s.awake='千王之王';f.hand=[43];f.fix=0
  const chance=forecast(s,0).filter(x=>!x.dice.includes('反')).reduce((n,x)=>n+x.probability,0)
  assert.equal(chance,.1875)
}
{
  const s=create(2,'sentinel')
  s.items.push(86);act(s,'enter')
  assert.equal(s.fight.chips,3)
  s.fight.hand=[43];assert.ok(playable(replay(s),43))
  assert.ok(!playable(s,220))
}
for(const role of roles){
  for(let seed=0;seed<40;seed++){
    const s=create(seed,role.id)
    s.route[0]=[{kind:'shop'}];act(s,'enter')
    const ids=s.stock.slice(0,3).map(item=>item.id)
    assert.equal(new Set(ids).size,3)
    for(const id of ids.slice(0,2)){
      assert.equal(card(id).owner,role.id)
      assert.ok(!card(id).partner)
    }
    assert.ok(!card(ids[2]).owner||card(ids[2]).partner)
  }
}
// 同回合重复触发、预览和读档必须遵循同一组觉醒数值。
{
  const s=battle('berserker'),f=s.fight
  s.awake='嗜血之王';f.fury=3;f.hand=[0]
  act(s,'burst');assert.equal(f.fury,0);assert.equal(f.burst,11)
  assert.equal(forecast(s,0)[0].hit,17)
  act(s,'play');assert.equal(f.hp,483)
  s.awake='猩红暴君';f.hand=[25,0];f.energy=3
  assert.equal(forecast(s,0)[0].hit,16)
  act(s,'play');act(s,'play');assert.equal(f.hp,461)
}
{
  const s=battle('pact'),f=s.fight
  s.awake='拒付';f.haunts=[];f.stun=true;f.pile=Array(10).fill(1)
  f.debts=[{due:2,n:2},{due:2,n:2},{due:3,n:2}]
  assert.deepEqual(f.debts.map((_,i)=>debtCost(s,i)),[1,2,1])
  checkEnd(s);assert.equal(f.energy,0)
  f.stun=true;checkEnd(s);assert.equal(f.energy,2)
}
{
  const s=battle('magician'),f=s.fight
  s.awake='飞花';f.hand=[26,0,0,0,0]
  act(s,'play');assert.equal(f.hp,488)
  f.hand=[26,0,0];act(s,'play');assert.equal(f.hp,488)
}
{
  const s=battle('reaper'),f=s.fight
  s.awake='挽歌';s.inverse=true;f.army=[{kind:0,life:1}]
  act(s,'bury');assert.equal(f.hp,494)
}
{
  const s=create(1,'gambler');s.awake='赌场大亨';act(s,'enter')
  const f=s.fight
  assert.equal(f.chips,5)
  s.awake='命运赌徒';f.hand=[2];f.tableOdds=25;s.seed=1234
  act(s,'raise');act(s,'play')
  assert.deepEqual([f.carry,f.fix,f.chips],[-1,2,1])
}
{
  const s=battle('sentinel'),f=s.fight
  s.awake='不落王城';f.block=24;f.stun=true;checkEnd(s);assert.equal(f.block,12)
  f.block=10;f.stun=true;checkEnd(s);assert.equal(f.block,8)
  s.awake='荆棘王冠';f.id=0;f.turn=1;f.block=24;act(s,'stance',1)
  checkEnd(s);assert.equal(f.hp,477)
}
{
  const s=battle('alchemist'),f=s.fight
  s.awake='腐化';f.mix=[0,0];act(s,'mix',0);assert.equal(f.poison,6)
  f.stun=true;checkEnd(s);f.mix=[0,0];act(s,'mix',0);assert.equal(f.poison,9)
}
console.log('Seven careers, 21 awakenings, offers, thief choices and turn replay passed')
