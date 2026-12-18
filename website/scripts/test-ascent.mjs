import {schools,upgraded} from '../public/ascent/expansion.js'
import {availableRooms} from '../public/ascent/routes.js'
import assert from 'node:assert/strict'
import {eventCard,paths,drainGain,raiseOdds,cardIds,hexCount,roles,roleOf,relics,preview,activeKeeper,restore,practice,act,create,playable,card,cards,events,eventAllowed,intent} from '../public/ascent/game.js'

const start=(seed,role)=>{
  const s=create(seed,role)
  act(s,'enter')
  return s
}
const copy=s=>JSON.parse(JSON.stringify(s))
for(const base of cardIds)for(const id of [base,base+100]){
  const info=card(id)
  assert.equal(info.template.replace('#',info.base),card(base).text)
  assert.equal(info.template.replace('#',info.v),info.text)
  const s=start(1,info.owner)
  if(s.role==='gambler')s.fight.chips=10
  s.fight.hand=[id]
  const restored=copy(s)
  act(s,'play')
  act(restored,'play')
  assert.ok(s.log.includes('打出「'+info.name+'」。'))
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
  if(choice.card!==undefined)assert.equal(s.deck.at(-1),eventCard(s,choice.card))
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
const {keepers}=await import('../public/ascent/keepers.js')
assert.equal(keepers.length,48)
assert.ok(keepers.every(k=>!k.name.toLowerCase().endsWith('bot')))
for(const key of ['name','skill','item'])assert.equal(new Set(keepers.map(k=>k[key])).size,48)
{
  const old=create(19,'gambler',0,0,false,1)
  delete old.trophies
  delete old.seals
  Object.assign(old,{phase:'won',floor:10,hp:9})
  restore(old)
  assert.equal(old.phase,'pass')
  act(old,'ascend')
  assert.equal(old.hp,35)
  assert.equal(old.floor,11)
  const saved=copy(old)
  for(const k of keepers){
    const trial=practice(old,k.id)
    assert.equal(trial.hp,trial.max)
    assert.ok(intent(trial).text)
    trial.fight.hp=1
    trial.fight.hand=[105]
    act(trial,'play')
    assert.equal(trial.phase,'won')
    assert.deepEqual(old,saved)
  }
  for(let floor=11;floor<=30;floor++){
    old.floor=floor
    old.phase='route'
    if(old.route[floor-1][0].kind!=='boss')continue
    act(old,'enter')
    old.fight.hp=1
    old.fight.hand=[105]
    act(old,'play')
    if(floor===20)act(old,'ascend')
  }
  assert.equal(old.trophies.length,10)
  assert.equal(new Set(old.trophies.map(id=>keepers[id].kind)).size,10)
  assert.equal(old.seals,2)
  const normal=copy(old)
  act(normal,'finish')
  assert.equal(normal.phase,'won')
  act(old,'ascend')
  assert.equal(old.floor,31)
  act(old,'enter')
  const expected=activeKeeper(old,1)
  assert.equal(activeKeeper(old).id,old.trophies.at(-1))
  old.hp=old.max
  act(old,'end')
  assert.equal(activeKeeper(old),expected)
  old.fight.hp=1
  old.fight.hand=[105]
  act(old,'play')
  assert.equal(old.phase,'won')
}
assert.deepEqual([cards.length,relics.length,events.length],[221,88,40])
for(const list of [cards,relics,events])assert.equal(new Set(list.map(a=>a[0])).size,list.length)
for(const key of ['rule','boon'])assert.equal(new Set(keepers.map(k=>k[key])).size,48)
// Exercise each trigger through normal actions. A matching rule in the catalog alone isn't sufficient.
function probe(name,rule,item,trophy){
  const s=create(37,'gambler',0,0,false,1)
  s.borrowed=[47,75,30]
  if(item!=null)s.items.push(item)
  if(trophy!=null)s.trophies.push(trophy)
  s.floor=10
  s.deck.push(96)
  s.cash=rule.when==='poor'?0:100
  if(rule.when==='danger')s.hp=30
  const before=copy(s),hint=preview(s,12)
  assert.deepEqual(s,before)
  act(s,'enter')
  assert.ok(hint.endsWith(intent(s).text))
  const f=s.fight
  const play=(...ids)=>{f.hand=ids;act(s,'play')}
  switch(rule.when){
    case 'zero':play(6);break
    case 'fourth':case 'fourthOdd':case 'sixth':
      for(let i=0;i<6;i++)play(8)
      break
    case 'twice':play(0);play(0);break
    case 'attack':play(0);break
    case 'heavy':play(5);break
    case 'loss':play(47);break
    case 'empty':play(1);break
    case 'success':play(2);break
    case 'fail':f.fix=0;s.seed=1234;play(2);break
    case 'shuffle':f.pile=[];f.discard=[1];play(12);break
    case 'discard':play(75,81);break
    case 'pay':play(82);break
    case 'debt':play(30);break
    case 'exhaust':play(3);break
    case 'victory':f.hp=1;play(0);break
    case 'hit':act(s,'end');break
    case 'blocked':f.block=99;act(s,'end');break
    case 'even':case 'third':case 'quartet':case 'late':
      while(f.turn<({even:2,third:3,quartet:4,late:5})[rule.when]){f.block=100;act(s,'end')}
  }
  assert.ok(s.log.some(line=>line.startsWith(name+' · ')),name+' '+rule.when)
  for(const n of Object.values(f))if(typeof n==='number')assert.ok(Number.isFinite(n),name)
}
for(const [i,[name,,rule]] of relics.entries())if(rule)probe(name,rule,i)
for(const k of keepers)probe(k.item,k.effect,null,k.id)
{
  const s=start(5),f=s.fight
  delete f.triggered
  restore(s)
  s.borrowed=[31,75]
  f.hand=[31];f.poison=25
  act(s,'play')
  assert.equal(f.poison,36)
  f.hand=[75,81]
  act(s,'play')
  assert.equal(f.poison,39)
  f.used=24
  assert.ok(!playable(s,6))
}
{
  const s=start(1),f=s.fight
  s.items.push(63)
  f.hand=[8,8,8,8]
  for(let i=0;i<4;i++)act(s,'play')
  act(s,'end')
  assert.deepEqual([f.energy,f.hand.length],[4,5])
  f.discard.push(...f.hand)
  f.hand=[35]
  act(s,'play')
  act(s,'end')
  assert.deepEqual([f.energy,f.hand.length],[4,6])
}
{
  const s=start(3)
  s.items.push(29)
  s.fight.hp=1;s.fight.hand=[0]
  act(s,'play');act(s,'skip')
  assert.equal(s.picks,2)
  assert.equal(new Set(s.offer).size,3)
  act(s,'take')
  assert.equal(s.phase,'reward')
  act(s,'take')
  assert.equal(s.deck.length,12)
  assert.equal(s.floor,2)
}
{
  const s=create(5)
  s.items.push(25)
  s.route[0]=[{kind:'shop'}]
  act(s,'enter')
  const hp=Math.ceil(s.stock[0].price/4)
  s.hp=hp;act(s,'barter')
  assert.equal(s.deck.length,10)
  s.hp++;act(s,'barter')
  assert.deepEqual([s.hp,s.cash,s.deck.length],[1,36,11])
  s.deck=[0,1,1,8]
  act(s,'buy',5);act(s,'choose')
  assert.equal(s.phase,'remove')
  act(s,'choose',1)
  assert.deepEqual(s.deck,[0,1,8])
}
{
  const s=create(1)
  s.hp=1;s.deck=[100,101,101]
  s.route[0]=[{kind:'event',id:2}]
  act(s,'enter')
  assert.ok(!eventAllowed(s,0)&&!eventAllowed(s,1))
  act(s,'leave')
  assert.equal(s.floor,2)
}
{
  const s=start(8)
  s.borrowed=[49];s.hp=1;s.fight.hand=[49]
  act(s,'play')
  assert.equal(s.phase,'lost')
  assert.equal(s.fight.poison,0)
}
{
  const s=create(7)
  s.items.push(20,22,23,24,26,27,28)
  s.cash=0
  act(s,'enter')
  const f=s.fight
  assert.equal(f.energy,7)
  s.borrowed=[30,24]
  f.hand=[30,24,2]
  act(s,'play')
  assert.equal(f.poison,6)
  act(s,'play')
  assert.equal(f.hand.length,2)
  f.fix=0;s.seed=1234
  act(s,'play')
  assert.ok(f.flipped&&f.fix===1)
  f.block=60
  f.hp=100;f.max=100
  f.hand=[];f.pile=[]
  act(s,'end')
  assert.deepEqual([f.block,f.energy,f.shuffles],[15,4,1])
}
{
  const s=start(7),f=s.fight
  s.borrowed=[66]
  f.hand=[66,12];f.discard=[12];f.pile=[]
  act(s,'play');act(s,'play')
  assert.deepEqual([f.discount,f.block],[1,5])
  act(s,'play')
  assert.deepEqual([f.discount,f.block,f.shuffles],[0,5,2])
}
{
  const s=start(88)
  const owner=keepers.find(k=>k.name==='麦麦')
  assert.equal(owner.item,'麦麦的麦穗扣')
  assert.equal(card(52).name,'小可爱的夹心糖')
  assert.equal(relics[7][0],'大肥鱼的加餐券')
  assert.equal(events[8][0],'结城理的第十三响')
  assert.equal(keepers[0].item,'蕉叶签')
  s.trophies.push(owner.id)
  s.items.push(7)
  s.hp=30
  s.fight.hand=[52,0]
  s.fight.hp=1
  act(s,'play')
  assert.equal(s.hp,34)
  act(s,'play')
  assert.equal(s.hp,41)
  assert.ok(s.log.includes('麦麦的麦穗扣 · 生命 +3。'))
  assert.ok(s.log.some(line=>line.includes('大肥鱼')))
  assert.ok(s.log.some(line=>line.includes('小可爱的夹心糖在嘴里')))
  const t=start(88)
  t.fight.hand=[152]
  act(t,'play')
  assert.equal(t.fight.hand.length,1)
}
{
  const s=create(7,'gambler'),r=roleOf(s)
  assert.equal(r,roles[0])
  assert.deepEqual(s.deck,r.deck)
  assert.notEqual(s.deck,r.deck)
  assert.notEqual(s.items,r.items)
  delete s.role
  restore(s)
  assert.equal(s.role,'gambler')
  act(s,'enter')
  const f=s.fight
  f.hp=f.max=100
  f.hand=[2,2,2]
  for(let i=0;i<3;i++){
    s.seed=1234
    act(s,'play')
    assert.equal(f.block,i===0?0:4)
  }
  assert.equal(f.failures,2)
  assert.equal(s.log.filter(line=>line.startsWith('留一手')).length,1)
  const trial=practice(s,1)
  assert.equal(trial.fight.failures,0)
  const other=create(7)
  other.items=[]
  act(other,'enter')
  assert.equal(other.fight.fix,0)
}
// 四种构筑：临时诅咒只计入本场，抽牌触发的洗牌也计入本次攻击。
{
  const s=start(8),f=s.fight
  f.hp=f.max=100
  s.borrowed=[93,89]
  f.hand=[93,89,95]
  f.pile=[1,96]
  act(s,'play')
  assert.equal(hexCount(restore(copy(s))),1)
  act(s,'play')
  assert.equal(f.hp,86)
  act(s,'play')
  assert.deepEqual([f.hp,f.fix],[77,2])
  assert.equal(hexCount(practice(s,0)),0)
}
{
  const s=start(3),f=s.fight
  s.borrowed=[91]
  f.hand=[91]
  act(s,'play')
  assert.equal(f.block,7)
  act(s,'end')
  assert.equal(f.block,0)
  s.deck.push(96,97,98,99)
  act(s,'end')
  assert.equal(f.block,6)
}
{
  const s=start(9),f=s.fight
  f.hp=f.max=100
  s.borrowed=[36,66,63]
  f.hand=[12,8,36]
  f.pile=[]
  f.discard=[1]
  for(let i=0;i<3;i++)act(s,'play')
  assert.deepEqual([f.hp,f.shuffles],[72,1])
  f.hand=[66,63]
  f.energy=2
  f.block=0
  act(s,'play')
  assert.equal(f.energy,1)
  act(s,'play')
  assert.deepEqual([f.hp,f.block],[59,3])
}
{
  const s=start(5),f=s.fight
  s.borrowed=[26,77]
  f.hand=[26,80,81,0,1,2,3]
  f.pile=[1,1,77]
  f.hp=f.max=100
  act(s,'play')
  assert.deepEqual([f.dropped,f.block,f.poison],[6,10,3])
  act(s,'play')
  assert.equal(f.hp,80)
}
{
  const s=start(5),f=s.fight
  s.borrowed=[54,56]
  f.hand=[54,54,56]
  f.hp=f.max=100
  act(s,'play')
  act(s,'play')
  assert.deepEqual([f.poison,f.hp],[2,86])
  act(s,'play')
  assert.deepEqual([f.poison,f.hp],[0,72])
}
// 同一批种子与选牌顺序。只读当前手牌和公开状态，不试算下一次随机结果。
function simulate(role,mode,runs,offset=0,preference=null,path=0,level=0){
  const awakeningWins=[0,0,0]
  let raises=0,opportunities=0,wins=0,first=0,second=0,hidden=0,trueWins=0
  for(let seed=offset+1;seed<=offset+runs;seed++){
    const choice=mode==='career'?(seed-1)%3:seed%3
    const trial=mode==='career'?Math.ceil(seed/3)+Number(process.env.ASCENT_OFFSET||0):seed
    const s=create(trial,role,path,level,process.env.ASCENT_INVERSE==='1')
    for(let step=0;step<1800&&!['lost','won'].includes(s.phase);step++){
      if(s.phase==='battle'){
        const f=s.fight
        if(mode==='career'){
          if(f.bet){act(s,'bet',s.cash>=15?2:1);continue}
          if(f.pledge?.length){act(s,'seal',f.pledge.length-1);continue}
          if(role==='reaper'&&!f.jobUsed){
            const kind=s.awake==='白骨军团'?0:f.army.some(unit=>unit.kind===1)?0:1
            act(s,'summon',kind)
          }
          if(role==='sentinel'&&!f.jobUsed){
            const stance=s.awake==='不落王城'?0:s.awake==='铁骑奔袭'||!intent(s).attack?2:1
            act(s,'stance',stance)
          }
          if(role==='alchemist'&&!f.jobUsed)act(s,'mix',s.awake==='初雪'||intent(s).attack>12?2:f.poison?1:0)
          if(role==='pact'&&!f.jobUsed){
            if(f.haunts.length)act(s,'redeem')
            else if(!f.energy&&f.hand.length&&f.hp<25)act(s,'borrow')
          }
          if(role==='magician'){
            if(f.sleeve[0]?.turn<f.turn)act(s,'retrieve')
            else if(!f.energy){
              const slots=s.awake==='千面'?2:1
              while(f.stashed<slots&&f.sleeve.length<3&&f.hand.length&&f.used<24)act(s,'stashCard')
            }
          }
          if(s.phase!=='battle')continue
        }
        const rank=(id,i)=>{
          const c=card(id)
          if(!playable(s,id,i))return -1
          if(c.name.startsWith('向死而生')&&s.hp>10)return -1
          if(c.type==='guard')return intent(s).attack>f.block?7:0
          if(c.type==='draw'&&s.hp<=1)return -1
          return c.cost===0?12:c.type==='coin'&&f.fix?10:c.type==='hit'?5:8
        }
        if(mode!=='off'&&role==='gambler'&&!f.exchanged){
          if(f.energy===0&&f.chips>=8)act(s,'buyEnergy')
          else if(!f.fix&&f.chips>=6&&f.hand.some(id=>card(id).checks&&playable(s,id)))act(s,'buyFix')
        }
        const scores=f.hand.map(rank)
        const best=Math.max(-1,...scores)
        if(best<=0)act(s,'end')
        else {
          const i=scores.indexOf(best),c=card(f.hand[i])
          if(role==='gambler'&&c.checks&&!f.wagerResult){
            opportunities++
            const chance=raiseOdds(s)
            const safe=f.fix||s.items.includes(26)&&!f.flipped
            const lethal=safe&&['coin','allIn','redBlack'].includes(c.type)&&c.v+f.str>=f.hp+f.armor
            const shouldRaise=!lethal&&chance>=50&&(chance>=70||!safe||c.type==='hedge'||(c.type==='jackpot'&&f.fix<3))
            if(mode==='always'||(mode==='threshold'&&chance>=50)||(['selective','career'].includes(mode)&&shouldRaise)){
              act(s,'raise')
              if(f.raising)raises++
            }
          }
          const burstCost=s.awake==='嗜血之王'?3:4
          if(mode!=='off'&&role==='berserker'&&f.fury>=burstCost&&!f.spent){
            if(f.fury>=4&&drainGain(s)>=2&&mode!=='burst')act(s,'drain')
            else if(['hit','rip','blood','hurt','execute','coin','low'].includes(c.type)||c.type==='career'&&c.text.includes('造成'))act(s,'burst')
          }
          act(s,'play',i)
        }
      }else if(s.phase==='awakening')act(s,'awaken',choice)
      else if(s.phase==='pass'){
        if(s.floor===10)first++
        if(s.floor===20)second++
        if(s.floor===30)hidden++
        act(s,'ascend')
      }else if(s.phase==='route'){
        const options=availableRooms(s)
        const event=trial%2&&s.floor%10!==3?options.find(i=>s.route[s.floor-1][i].kind==='event'):undefined
        act(s,'enter',event??options[0])
      }
      else if(s.phase==='thief')act(s,'leave')
      else if(s.phase==='event')act(s,eventAllowed(s,0)||eventAllowed(s,1)?'event':'leave',eventAllowed(s,1)?1:0)
      else if(s.phase==='reward'){
        if(!preference)act(s,'take')
        else{
          const weights=s.offer.map(id=>{
            const c=card(id)
            if(c.penalty&&(preference!=='诅咒'||hexCount(s)>=2))return -1
            const favored=preference==='职业'?c.owner===role:c.school===preference
            return (favored?6:0)+(c.rarity==='稀有'?2:0)+(c.cost===0?1:0)
          })
          const best=Math.max(...weights)
          if(best<2&&s.deck.length>=12&&!s.items.includes(29))act(s,'skip')
          else act(s,'take',weights.indexOf(best))
        }
      }
      else if(s.phase==='shop'){
        act(s,'buy',3)
        act(s,'buy',4)
        act(s,'leave')
      }
      else if(s.phase==='rest')act(s,s.hp>s.max-18&&s.deck.some(id=>!upgraded(id))?'upgrade':'rest')
      else if(s.phase==='upgrade')act(s,'choose',s.deck.findIndex(id=>!upgraded(id)))
      else if(s.phase==='remove')act(s,'choose')
      else if(s.phase==='risk')act(s,'leave')
      else if(s.phase==='duplicate')act(s,'skip')
      else assert.fail(s.phase)
      assert.ok(s.hp>=0&&s.hp<=s.max&&s.cash>=0)
      if(s.fight)assert.ok(s.fight.energy>=0&&s.fight.hp>=0)
    }
    assert.ok(['lost','won'].includes(s.phase))
    if(s.phase==='won'){wins++;awakeningWins[choice]++;if(s.floor===31)trueWins++}
  }
  if(process.env.ASCENT_PATH_RUNS)return console.log(role,paths[path].name,runs,first,second,wins,trueWins)
  if(preference)console.log(role,level,preference,runs,first,second,wins,trueWins,awakeningWins)
  else console.log({role,mode,runs,offset,opportunities,raises,first,second,hidden,wins,trueWins})
  if(!level&&(mode!=='career'||runs>=100))assert.ok(wins>0&&wins<runs)
}
if(process.env.ASCENT_LEVELS){
  const jobs=roles.filter(r=>!process.env.ASCENT_JOB||r.id===process.env.ASCENT_JOB)
  for(let level=Number(process.env.ASCENT_FROM||0);level<=Number(process.env.ASCENT_TO||10);level++){
    for(const role of jobs)simulate(role.id,'career',Number(process.env.ASCENT_LEVELS),0,'职业',0,level)
  }
  process.exit(0)
}
if(process.env.ASCENT_CAREERS){
  for(const role of roles)simulate(role.id,'career',Number(process.env.ASCENT_CAREERS),0,'职业')
  process.exit(0)
}
if(process.env.ASCENT_PATH_RUNS){
  for(const role of roles)for(const i of paths.keys())simulate(role.id,'selective',Number(process.env.ASCENT_PATH_RUNS),Number(process.env.ASCENT_OFFSET||0),'职业',i)
  process.exit(0)
}
simulate('gambler','off',200)
if(process.env.ASCENT_RAISE_RUNS){
  for(const mode of ['never','threshold','selective','always'])
    simulate('gambler',mode,Number(process.env.ASCENT_RAISE_RUNS),1000)
}
if(process.env.ASCENT_AUDIT_RUNS){
  console.log('Role, preference, runs, chapter 1, chapter 2, wins, hidden wins')
  for(const preference of ['职业',...schools])for(const role of roles)
    simulate(role.id,'selective',Number(process.env.ASCENT_AUDIT_RUNS),Number(process.env.ASCENT_OFFSET||0),preference)
}
if(process.env.ASCENT_ROLE_RUNS){
  const runs=Number(process.env.ASCENT_ROLE_RUNS)
  for(const role of roles)for(const mode of role.id==='gambler'?['never','selective','always']:['off','selective','burst'])
    simulate(role.id,mode,runs,Number(process.env.ASCENT_OFFSET||0))
}
console.log('221 cards + upgrades, 88 relics, 48 keepers and trophies, 40 events, shop, save replay passed.')
