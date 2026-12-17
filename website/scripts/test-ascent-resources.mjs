import assert from 'node:assert/strict'
import {availableRooms} from '../public/ascent/routes.js'
import {native,cardIds,eventCard,paths,events,relics,act,create,roles,card,playable,limits,restore,incoming,intent,endPreview,raiseOdds,jackpotOdds,practice,furyPower} from '../public/ascent/game.js'
import {keepers} from '../public/ascent/keepers.js'

function start(role='gambler',seed=38){
  const s=create(seed,role)
  act(s,'enter')
  return s
}
function play(s,id){
  const i=s.fight.hand.indexOf(id)
  assert.ok(i>=0&&playable(s,id),card(id).name)
  act(s,'play',i)
}
function bounds(s){
  const f=s.fight
  if(!f||s.phase==='lost')return
  assert.ok(f.energy>=0&&f.energy+f.paid<=limits.energy)
  assert.ok(f.reserve<=limits.reserve&&f.turnShuffles<=limits.shuffles)
  assert.ok(f.block<=limits.block&&f.hand.length<=12&&f.used<=24)
  assert.ok((f.turnHeal||0)<=limits.turnHeal&&(f.healed||0)<=limits.heal)
  assert.ok((f.passiveDebt||0)<=limits.passiveDebt)
  assert.ok(f.fury<=12&&f.fury>=0)
}
// 旧存档、七职业的首手、奖励与商店隔离。
for(const role of roles)for(let seed=1;seed<=250;seed++){
  const s=start(role.id,seed),f=s.fight
  if(role.id==='gambler')assert.ok(f.hand.some(id=>card(id).checks))
  if(role.id==='berserker')assert.ok(f.hand.includes(220))
  assert.ok(s.deck.every(id=>native(s,id)))
  f.hp=1;f.hand=[0]
  play(s,0)
  assert.equal(s.phase,'reward')
  assert.ok(role.signature.includes(s.offer[1]))
  const rewards=s.offer
  act(s,'skip')
  s.route[s.floor-1]=[{kind:'shop'}]
  act(s,'enter')
  if(role.id==='berserker')assert.ok(!s.stock.some(item=>item.kind==='relic'&&relics[item.id][2]?.when==='pay'))
  for(const id of [...rewards,...s.stock.filter(x=>x.kind==='card').map(x=>x.id)])
    assert.ok(native(s,id))
}
{
  const s=start(),f=s.fight
  assert.equal(jackpotOdds(s),25)
  play(s,3)
  assert.equal(jackpotOdds(s),50)
  const seed=s.seed
  act(s,'raise');act(s,'raise')
  assert.equal(s.seed,seed)
  act(s,'raise')
  const copy=restore(structuredClone(s))
  assert.equal(raiseOdds(copy),75)
  assert.equal(jackpotOdds(s),75)
  play(s,43);play(copy,43)
  assert.deepEqual(s,copy)
  assert.deepEqual([f.lastCheck,f.energy,f.fix,f.hp],['正必必',2,0,4])
  act(s,'raise')
  assert.equal(f.raising,false)
}
{
  const s=start(),f=s.fight
  s.items.push(26);f.hand=[2,2];s.seed=1234;f.tableOdds=25
  const before=intent(s).attack
  act(s,'raise');play(s,2)
  assert.equal(f.lastCheck,'反')
  assert.equal(f.chips,1)
  assert.equal(f.fix,1)
  assert.ok(!f.flipped)
  assert.equal(f.block,4)
  assert.equal(f.overbet,3)
  assert.equal(intent(s).attack,before+3)
  act(s,'end')
  assert.equal(f.overbet,0)
  assert.equal(f.hand.length,4)
  Object.assign(f,{id:1,hand:[2],tableOdds:25})
  s.seed=1234
  assert.ok(intent(s).armor)
  act(s,'raise');play(s,2)
  assert.equal(f.lastCheck,'反')
  assert.equal(f.overbet,0)
}
{
  const s=start(),f=s.fight
  delete f.tableOdds
  assert.equal(raiseOdds(s),50)
  for(const p of [25,50,75]){
    f.tableOdds=p
    assert.equal(raiseOdds(s),p)
    s.items.push(5)
    assert.equal(raiseOdds(s),p+20)
    s.items.pop()
  }
}
{
  const s=start('berserker'),f=s.fight
  f.hand=[220,0];f.hp=f.max=100
  play(s,220)
  assert.equal(f.fury,4)
  act(s,'burst');act(s,'drain')
  play(s,0)
  assert.equal(f.hp,100-8-6-7)
  assert.equal(s.hp,s.max-2)
  s.hp=Math.floor(s.max/4)
  assert.equal(furyPower(s),2)
  s.hp++
  assert.equal(furyPower(s),1)
  s.hp=Math.floor(s.max/2)+1
  assert.equal(furyPower(s),0)
  act(s,'end')
  assert.equal(f.fury,0)
  assert.equal(f.energy,4)
  f.hand=[220,152,152]
  play(s,220);act(s,'drain');play(s,152);play(s,152)
  assert.equal(f.turnHeal,6)
  assert.ok(f.drained)
  act(s,'end')
  f.hand=[220,303,303]
  play(s,220)
  const hp=s.hp
  act(s,'drain')
  assert.equal(s.hp,hp)
  play(s,303);play(s,303)
  assert.equal(f.healed,10)
  bounds(s)
}
{
  const s=start(),f=s.fight
  s.borrowed=[24]
  f.hp=f.max=999;f.hand=[124,124,124,5,124,5,5,5,5,5]
  for(const id of [124,124,124,5,124,5,5,5,5]){
    play(s,id)
    bounds(s)
  }
  assert.equal(f.paid,10)
  assert.equal(f.energy,0)
  assert.ok(!playable(s,5))
}
// 假设每次都能白拿满甲，连续三次 30 点攻击仍造成 2+2+8 点损失，超过整场回复额度。
{
  const s=start(),f=s.fight
  s.room.kind='boss';f.id=3;f.hp=f.max=1000
  const losses=[]
  for(const base of [5,5,12]){
    f.power=30-base;f.block=limits.block
    assert.equal(intent(s).attack,30)
    const hp=s.hp,expected=incoming(s)
    act(s,'end')
    losses.push(hp-s.hp)
    assert.equal(hp-s.hp,expected)
  }
  assert.deepEqual(losses,[2,2,8])
  assert.ok(losses.reduce((a,b)=>a+b)>limits.heal)
}
// 中毒和疲劳先于敌人意图；反噬则在确定意图后、敌人行动前结算。
for(const {k:kind,variant,path=0,enemyHp,poison,turn,hp,haunts,revive,damage,lost,revived,attack} of [
  {k:11,variant:0,path:5,enemyHp:53,poison:1,damage:14,attack:14},
  {k:11,variant:0,path:5,enemyHp:3,poison:1,turn:2,damage:0},
  {k:11,variant:0,enemyHp:51,poison:1,damage:14,attack:14},
  {k:11,variant:3,hp:37,turn:26,damage:13,attack:12},
  {k:11,variant:3,hp:37,haunts:[96],damage:20,attack:15},
  {k:11,variant:0,hp:5,haunts:[96],damage:5,lost:true,attack:10},
  {k:11,variant:0,hp:5,haunts:[96],revive:true,damage:5,lost:true,revived:true,attack:10},
  {k:11,variant:0,hp:4,revive:true,damage:3,revived:true,attack:10},
  {k:11,variant:0,enemyHp:1,poison:1,hp:1,turn:26,haunts:[96],damage:0},
]){
  const k=keepers.find(k=>k.kind===kind&&k.variant===variant)
  const s=practice(create(38),k.id),f=s.fight
  s.path=path
  s.items=revive?[1]:[];s.max=72;s.hp=hp??72
  f.max=100;f.hp=enemyHp??100;f.poison=poison??0;f.turn=turn??1
  f.haunts=haunts??[];f.block=0
  const before=structuredClone(s),outcome=endPreview(s)
  assert.deepEqual(s,before)
  assert.equal(outcome.action?.attack,attack)
  assert.equal(outcome.damage,damage)
  assert.equal(outcome.lost,!!lost)
  assert.equal(outcome.revived,!!revived)
  assert.equal(incoming(s),damage)
  act(s,'end')
  assert.equal(before.hp-s.hp,damage)
  assert.equal(s.phase==='lost',!!lost)
  assert.equal(s.phase==='won',attack===undefined)
  assert.equal(!!f.revived,!!revived)
}
// 抽牌和洗牌不能借助极小牌组无限循环。护甲与能量跨回合也有独立上限。
{
  const s=start(),f=s.fight
  s.borrowed=[208]
  f.hand=[308,108,108,108,108,108,135,135,135]
  f.energy=10
  for(const id of f.hand.slice())play(s,id)
  assert.equal(f.reserve,3)
  assert.equal(f.block,28)
  act(s,'end')
  assert.equal(f.block,15)
  assert.equal(f.energy,6)
  assert.equal(f.paid,0)
  f.pile=[];f.discard=[13];f.hand=[13];f.turnShuffles=0
  play(s,13);play(s,13);play(s,13)
  assert.equal(f.hand.length,0)
  assert.equal(f.turnShuffles,2)
}
{
  const s=start('berserker'),f=s.fight
  f.armor=99;f.hand=[220];s.hp=50
  play(s,220);act(s,'drain')
  assert.equal(f.fury,4)
  assert.equal(s.hp,48)
  assert.ok(!f.drained)
  const clone=restore(structuredClone(s))
  act(s,'burst');act(clone,'burst')
  assert.deepEqual(s,clone)
}
{
  const s=start()
  delete s.role
  for(const key of ['paid','turnHeal','turnShuffles','raising','fury','damageDone'])delete s.fight[key]
  s.fight.hand=[100,101]
  restore(s)
  play(s,100)
  assert.equal(s.fight.paid,1)
  assert.equal(s.role,'gambler')
  s.phase='upgrade';s.deck=[100,220,320]
  act(s,'choose',1)
  assert.deepEqual(s.deck,[100,220,320])
  s.role='berserker'
  act(s,'choose',1)
  assert.deepEqual(s.deck,[100,320,320])
  assert.equal(card(320).v,12)
}
// 守桥人、52D、隐藏终章和 48 位守关者，分别空过、极限堆甲、以及每回合直接补满护甲。不主动攻击，终章保留第四张牌追加中毒的信物。
let trials=0,longest=0
for(const role of roles)for(const k of [...keepers,{id:-3},{id:-2},{id:-1}])for(const mode of ['idle','wall','cap']){
  const hero=create(k.id+1,role.id,0,0,false,1)
  hero.deck=[308,107,107,108,108,109,101,168,209,209,152,303]
  hero.items.push(1,2,6,10,16,24,31,34,35,49,50,61,73)
  let s
  if(k.id>=0)s=practice(hero,k.id)
  else{
    s=hero
    s.floor=[5,10,31][k.id+3]
    if(s.floor===31)s.trophies=[0,4,8,12,16,20,24,28,32,36]
    s.route[s.floor-1]=[{kind:'boss',id:k.id+14}]
    act(s,'enter')
  }
  const f=s.fight
  while(s.phase==='battle'){
    assert.ok(f.turn<=42)
    if(mode==='wall')for(let n=0;n<24;n++){
      const i=f.hand.findIndex(id=>playable(s,id))
      if(i<0)break
      act(s,'play',i)
      bounds(s)
    }
    if(mode==='cap')f.block=limits.block
    act(s,'end')
    bounds(s)
  }
  assert.equal(s.phase,'lost',JSON.stringify([role.id,k.id,mode,f.turn,s.hp,f.poison]))
  longest=Math.max(longest,f.turn)
  trials++
}
console.log({trials,longest})

for(const id of events.keys())for(const option of [0,1]){
  if(events[id][2+option].card===undefined)continue
  const s=create(8,'berserker')
  s.route[0]=[{kind:'event',id}]
  act(s,'enter');act(s,'event',option)
  assert.equal(s.deck.length,11)
  assert.notEqual(card(s.deck.at(-1)).owner,'gambler')
}
// 商店金币和战斗筹码互不兑换。保底、改判不会靠重复支付回本。
{
  const s=start(),f=s.fight
  delete f.chips
  restore(s)
  assert.equal(f.chips,3)
  f.hand=[3,43,82,82]
  play(s,3);act(s,'raise');play(s,43)
  assert.deepEqual([f.lastCheck,f.chips,s.cash],['正必必',6,36])
  act(s,'buyFix')
  assert.deepEqual([f.chips,f.fix],[0,2])
  f.chips=20
  const copy=restore(structuredClone(s))
  act(copy,'buyEnergy')
  assert.deepEqual(copy,s)
  play(s,82)
  assert.equal(s.phase,'reward')
  assert.equal(s.cash,58)
  act(s,'skip')
  const shop=availableRooms(s)[0]
  s.route[1][shop]={...s.route[1][shop],kind:'shop'}
  act(s,'enter',shop)
  const price=s.stock[0].price
  act(s,'buy',0)
  assert.equal(s.cash,58-price)
  act(s,'leave')
  const next=availableRooms(s)[0]
  s.route[s.floor-1][next]={...s.route[s.floor-1][next],kind:'fight',id:0}
  act(s,'enter',next)
  assert.equal(s.fight.chips,3)
}
{
  const s=start(),f=s.fight
  f.hp=f.max=500
  f.hand=[2,2,2,2];f.chips=6;f.fix=0
  act(s,'buyFix')
  play(s,2);play(s,2)
  assert.equal(f.chips,0)
  assert.equal(restore(structuredClone(s)).fight.chips,0)
  s.items.push(26);s.seed=1234
  play(s,2)
  assert.equal(f.lastCheck,'改')
  assert.equal(f.chips,0)
  act(s,'end')
  f.hand=[212,225,218,83];f.chips=29
  play(s,212)
  assert.equal(f.chips,30)
  act(s,'buyEnergy');act(s,'buyEnergy')
  assert.deepEqual([f.chips,f.energy],[22,3])
  play(s,225);play(s,218)
  assert.equal(s.cash,36)
  assert.ok(f.chips<=30)
  act(s,'end')
  f.chips=10;f.energy=0;f.paid=10
  act(s,'buyEnergy')
  assert.equal(f.chips,10)
}
{
  const s=start(),f=s.fight
  f.chips=30;f.hand=[88,82,82,82,82,324]
  f.hp=f.max=500
  play(s,88)
  for(let i=0;i<4;i++)play(s,82)
  assert.deepEqual([f.chips,f.block],[21,15])
  play(s,324)
  assert.deepEqual([f.chips,f.block,s.cash],[0,15,36])
}
{
  const s=start('berserker')
  s.deck=[182,85,212,213];s.fight.hand=[83,86];s.items.push(46,70)
  delete s.fight.chips
  restore(s)
  assert.equal(s.cash,24)
  assert.deepEqual(s.deck,[106,21,203,5])
  assert.deepEqual(s.fight.hand,[12,13])
  assert.deepEqual(s.items,[80,45,75])
  assert.equal(s.fight.chips,0)
  assert.ok(!playable(s,82))
  act(s,'buyFix');act(s,'buyEnergy')
  assert.deepEqual([s.fight.fix,s.fight.energy],[0,3])
}
console.log('Currency separation, chip cap, shop, exchange, cross-fight reset and legacy saves passed.')

// 真正走入手流程，避免手工塞牌绕过附身。固定下一轮牌堆以隔离重复抽咒。
function afflicted(ids){
  const s=create(38)
  s.borrowed=[92,93,75]
  s.deck=ids.slice()
  act(s,'enter')
  const f=s.fight
  f.pile=Array(12).fill(1)
  f.hp=f.max=200
  f.stun=true
  return s
}
for(const id of [96,97,98,99,196,197,198,199]){
  const s=afflicted([id]),f=s.fight,hp=s.hp
  assert.deepEqual(f.haunts,[id])
  play(s,id)
  assert.deepEqual(f.haunts,[id])
  const copy=restore(structuredClone(s))
  assert.deepEqual(copy.fight.haunts,[id])
  assert.equal(incoming(s),id%100===96?5:0)
  act(s,'end')
  assert.deepEqual(f.haunts,[])
  assert.equal(s.hp,hp-(id%100===96?5:0))
  assert.equal(f.hand.length,({97:3,99:4})[id%100]??5)
  assert.equal(f.energy,id%100===98?2:3)
  if(id%100===99){
    play(s,1);assert.equal(f.block,0)
    play(s,1);assert.equal(f.block,4)
  }
}
{
  const s=afflicted([96,90,92,92,97]),f=s.fight
  const [first,last]=f.haunts
  play(s,90)
  assert.ok(!f.hand.includes(96)&&!f.hand.includes(97))
  assert.deepEqual(f.haunts,[first,last])
  play(s,92);assert.equal(f.hp,185)
  play(s,92);assert.equal(f.hp,179)
  assert.deepEqual(f.haunts,[last])
  act(s,'end')
  f.hand=[93,92]
  play(s,93)
  assert.deepEqual(f.haunts,[96])
  play(s,92)
  assert.deepEqual(f.haunts,[])
}
{
  const s=afflicted([96,75,61]),f=s.fight
  f.hand=[96,75,61]
  play(s,75)
  assert.deepEqual(f.haunts,[96])
  assert.ok(!f.hand.includes(96))
  // 弃子本身在弃牌堆顶，移走后用沉钩再次取回噩梦。
  assert.equal(f.discard.pop(),75)
  play(s,61)
  assert.deepEqual(f.haunts,[96,96])
  assert.equal(incoming(s),10)
  const copy=structuredClone(s)
  delete copy.fight.haunts
  assert.deepEqual(restore(copy).fight.haunts,[96])
}
console.log('Curse draw, penalties, transfer limit, upgrades and save replay passed.')

// 单卡的上限、重复能力和多段触发。模拟值全部为施加易伤等倍率前的基础值。
{
  const s=start(),f=s.fight
  s.borrowed=[37,21]
  f.hp=f.max=500;f.last=40;f.hand=[18,37,21]
  play(s,18);assert.equal(f.hp,471)
  f.used=22
  play(s,37);assert.equal(f.hp,443)
  s.hp=36
  play(s,21);assert.equal(f.hp,425)
}
{
  const s=start(),f=s.fight
  s.items.push(12)
  f.hp=f.max=500;f.hand=[46,146,46,15,15,15,15];f.fix=4
  for(const id of f.hand.slice())play(s,id)
  assert.deepEqual([f.fortune,f.poison,f.str],[4,12,1])
  act(s,'end')
  f.hand=[15];f.fix=1
  play(s,15)
  assert.deepEqual([f.poison,f.str],[15,2])
}
{
  const s=start(),f=s.fight
  s.borrowed=[79,26]
  f.hp=f.max=500;f.hand=[179,79,26,0,0,0,0,0,0]
  play(s,179);play(s,79);play(s,26)
  assert.deepEqual([f.scrap,f.dropped,f.poison],[3,6,9])
}
{
  const s=start(),f=s.fight
  s.deck.push(96,97,98,99)
  s.borrowed=[91]
  f.hand=[191,91,191]
  play(s,191);play(s,91);play(s,191)
  act(s,'end')
  assert.equal(f.block,9)
  assert.equal(f.pact,3)
}
{
  const s=start(),f=s.fight
  f.hp=f.max=500;f.hand=[88,188,83,82]
  play(s,88);play(s,188);play(s,83);play(s,82)
  assert.deepEqual([f.profit,f.chips,f.block],[7,7,7])
  assert.ok(f.discard.includes(83))
}
{
  const s=start('berserker'),f=s.fight
  f.hp=f.max=500;f.hand=[222,220,223,221]
  play(s,222);play(s,220)
  assert.equal(f.fury,6)
  act(s,'burst')
  play(s,223)
  assert.equal(f.hp,500-8-9*2-7)
  play(s,221)
  assert.deepEqual([f.hand.length,f.block,f.energy],[2,6,0])
}
console.log('Damage ceilings, repeated powers, chip income and fury combos passed.')

// 旧存档的跨职业卡须在可选列表和所有牌堆中同步替换。
for(const {id:role} of roles){
  const allowed=id=>native({role},id)
  for(const path of paths.keys())assert.ok(create(42,role,path).deck.every(allowed))
  const foreign=cardIds.filter(id=>!allowed(id)).flatMap(id=>[id,id+100])
  const s=start(role)
  s.deck=foreign
  s.offer=foreign
  s.stock=foreign.map(id=>({kind:'card',id,price:1}))
  for(const key of ['hand','pile','discard'])s.fight[key]=foreign
  restore(s)
  const expected=foreign.map(id=>eventCard(s,id))
  assert.ok(expected.every(allowed))
  for(let i=0;i<expected.length;i+=2)assert.equal(expected[i]+100,expected[i+1])
  for(const ids of [s.deck,s.offer,s.stock.map(x=>x.id),s.fight.hand,s.fight.pile,s.fight.discard])assert.deepEqual(ids,expected)
  s.phase='reward';s.offer=[foreign[0]]
  act(s,'take',0)
  assert.equal(s.phase,'reward')
  s.phase='shop';s.stock=[{kind:'card',id:foreign[0],price:1}]
  const cash=s.cash
  act(s,'buy',0)
  assert.equal(s.cash,cash)
  assert.ok(s.deck.every(allowed))
}
