// 随机数随局保存，读取界面不会改变下一抽。
function roll(s,n){
  s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0
  return Math.floor(s.seed/4294967296*n)
}
function sample(s,pool,n=1){
  const copy=[...pool],out=[]
  while(copy.length&&out.length<n)out.push(copy.splice(roll(s,copy.length),1)[0])
  return out
}
function log(s,line){
  s.log.unshift(line)
  s.log.length=Math.min(s.log.length,24)
}
export const cards=[
  ['跟注',1,'hit',6,10,'造成 # 点伤害'],
  ['留手',1,'guard',6,10,'获得 # 点护甲'],
  ['掷硬币',1,'coin',13,19,'判定成功造成 # 点伤害，失败造成 2 点'],
  ['出老千',0,'fix',1,2,'接下来 # 次判定必胜'],
  ['再来一把',0,'draw',2,3,'失去 1 点生命，抽 # 张牌'],
  ['拍桌',2,'hit',16,23,'造成 # 点伤害'],
  ['袖中牌',0,'hit',4,7,'造成 # 点伤害'],
  ['铁门',2,'guard',15,22,'获得 # 点护甲'],
  ['装穷',0,'guard',4,7,'获得 # 点护甲'],
  ['虚张声势',1,'weak',2,3,'敌人接下来 # 回合攻击减半'],
  ['看穿',1,'mark',2,3,'敌人易伤 # 回合，受攻击伤害增加一半'],
  ['底气',1,'power',3,5,'本场力量 +#，每段攻击都加成'],
  ['开门红',1,'rush',6,10,'造成 # 点伤害，抽 1 张牌'],
  ['收手',1,'cover',5,9,'获得 # 点护甲，抽 1 张牌'],
  ['孤注一掷',2,'coin',29,40,'判定成功造成 # 点伤害，失败造成 2 点'],
  ['小赌怡情',0,'coin',7,11,'判定成功造成 # 点伤害，失败造成 2 点'],
  ['翻本',1,'hurt',9,14,'造成 # 点伤害，本回合失去过生命则翻倍'],
  ['赌狗的自信',0,'bet',2,3,'判定成功获得 # 点能量，失败失去 4 点生命'],
  ['双倍奉还',1,'return',5,10,'造成 # 加上上回合敌人造成的生命损失两倍的伤害'],
  ['梭哈','X','all',9,13,'耗尽能量，每点造成 # 点伤害'],
  ['借花献佛',1,'armor',5,9,'造成 # 加上当前护甲的伤害'],
  ['风中残烛',1,'low',9,13,'造成 # 点伤害，生命不超过一半时改为三倍'],
  ['胆怯是赌徒的禁忌',0,'double',1,2,'清空护甲，接下来 # 次攻击牌伤害翻倍'],
  ['拆台',1,'shatter',8,13,'清除敌方护甲，造成 # 点伤害'],
  ['拆东墙',0,'debt',2,3,'失去 3 点生命，获得 # 点能量'],
  ['血本',0,'blood',10,15,'失去 2 点生命，造成 # 点伤害'],
  ['换手',1,'cycle',3,5,'丢弃其余手牌，抽 # 张牌'],
  ['截胡',2,'stun',7,13,'造成 # 点伤害，跳过敌人本次行动'],
  ['最后通牒',2,'finish',14,20,'造成 # 点伤害，敌方生命不超过三成时翻倍'],
  ['鸿运当头',1,'lucky',4,7,'本场每次判定成功获得 # 点护甲'],
  ['滞纳金',1,'poison',5,8,'给敌人 # 层欠款，每回合末扣等量生命，随后减 1 层'],
  ['复利',1,'interest',4,8,'使欠款翻倍，再追加 # 层'],
  ['空城计',1,'shell',11,17,'获得 # 点护甲，弃掉最左侧手牌'],
  ['讨价还价',1,'bargain',5,8,'获得 # 点护甲，并造成等量基础伤害'],
  ['闭嘴',2,'mute',12,17,'造成 # 点伤害，敌人本回合攻击减半'],
  ['藏牌',1,'reserve',1,2,'下一回合额外获得 # 点能量和 1 张牌'],
  ['筹码雨',2,'rain',4,6,'造成 3 次 # 点伤害'],
  ['连庄',1,'chain',4,7,'造成 # 点伤害，本回合此前每出一张牌再加 3 点'],
  ['保底',1,'safe',9,14,'判定成功获得 # 点护甲，失败抽 2 张牌'],
  ['逆风局',0,'risk',5,9,'造成 # 点伤害，敌人准备进攻时再加 4 点'],
]
export function card(id){
  const [name,cost,type,a,b,desc]=cards[id%100],v=id>=100?b:a
  const exhaust=['fix','power','double','bet','debt','stun','lucky','reserve'].includes(type)
  const template=desc+'。'+(exhaust?'打出后本场移除。':'')
  return {name:name+(id>=100?'⁺':''),cost,type,v,exhaust,base:a,template,text:template.replace('#',v)}
}
export const relics=[
  ['磨平的硬币','每场战斗第一次判定必定成功。'],
  ['52D 的发卡','每场首次致命伤时保留 1 点生命。'],
  ['禁言套餐','敌人第一次进攻少造成 6 点伤害。'],
  ['旧账本','每次战斗胜利多得 12 枚筹码。'],
  ['过期会员卡','商店所有价格打七折，向上取整。'],
  ['幸运红绳','判定成功率提升到 70%。'],
  ['陈年聊天记录','每回合多抽 1 张牌。'],
  ['祖传茶杯','战斗胜利后恢复 4 点生命。'],
  ['碎镜','每回合首次攻击伤害增加 4。'],
  ['后门钥匙','每场第一回合多 1 点能量。'],
  ['保险箱','战斗开始获得 10 点护甲。'],
  ['乌鸦羽毛','判定失败获得 8 点护甲。'],
  ['红色骰子','判定成功后本场力量增加 1。'],
  ['备用电池','每逢第 3、6、9… 回合，多 1 点能量。'],
  ['老千的袖扣','战斗开始额外获得 1 次必胜。'],
  ['借条','每次施加欠款时额外增加 2 层。'],
  ['破损的盾牌','每回合开始获得 3 点护甲。'],
  ['空酒瓶','生命不超过一半时攻击伤害增加 3。'],
  ['拳套','战斗开始获得 2 点力量。'],
  ['软枕','休息时额外恢复 12 点生命。'],
]
// 数值依次为初始生命和循环意图，负数防守，零蓄力。
const foes=[
  ['看门的纸人',28,[6,8,0]],['走失的荷官',31,[4,-6,11]],['收债乌鸦',26,[8,0,11]],
  ['复读机',34,[5,5,12]],['倒票黄牛',35,[-8,13,7]],['假面赌客',30,[9,7,-9]],
  ['催眠师',32,[0,13,9]],['巡夜人',38,[7,-10,14]],
  ['千面老千',48,[11,-10,17]],['红眼赌徒',45,[8,9,0,20]],['金库守卫',54,[-14,16,10]],
  ['守桥人 · 阿渡',65,[9,0,16,10]],['恶魔庄家 · 52D',152,[15,-12,21,0,24]],
]
export const events=[
  ['无主的发卡','镜子里的人伸出手，指尖夹着一枚发卡。','交出 8 点生命，换取一件遗物','拿走 18 枚筹码'],
  ['地下诊所','医生把账单压在一瓶药下面。','支付 25 枚筹码，恢复 24 点生命','免费包扎，恢复 6 点生命'],
  ['典当行','柜台里摆着你从未见过的童年玩具。','交出 7 点生命，得到 55 枚筹码','强化一张牌'],
  ['无声的牌局','一桌人没有一个开口。纸条上写着「选一边」。',{card:3},{card:14}],
  ['最后一班车','没有车票，司机却叫得出你的名字。','支付 30 枚筹码，获得一件遗物','步行，恢复 8 点生命'],
  ['断掉的扶梯','底下传来熟悉的洗牌声。','绕道，移除一张牌','原地等候，恢复 12 点生命'],
  ['遗忘之井','投进去的东西永远不会回来。','移除一张牌','捞走 23 枚筹码'],
  ['同行者','陌生人愿意和你分享他最好的底牌。',{card:25},{card:30}],
  ['空酒馆','老板给你斟上最后一杯。','恢复 15 点生命','强化一张牌'],
  ['生死签','左手是命，右手是钱。','生命上限 +6，并恢复 6 点','拿走 38 枚筹码'],
]
export function create(seed){
  const s={version:1,seed,hp:72,max:72,cash:36,floor:1,deck:[0,0,0,0,1,1,1,2,3,4],items:[0],log:[],wins:0,phase:'route'}
  s.route=Array.from({length:10},(_,i)=>{
    const fight={kind:'fight',id:roll(s,8)},event={kind:'event',id:roll(s,events.length)}
    if(i===4||i===9)return [{kind:'boss',id:i===4?11:12}]
    if(i===3||i===8)return [{kind:'rest'},{kind:'shop'}]
    if(i===0)return sample(s,[0,1,2,3],2).map(id=>({kind:'fight',id}))
    if(i===2||i===7)return [{kind:'elite',id:8+roll(s,3)},event,{kind:'shop'}]
    return [fight,event]
  })
  log(s,'门票已撕开。你带着 36 枚筹码走入地狱赌城。')
  return s
}
function enemyHp(s,id){
  return foes[id][1]+(id<11?(s.floor-1)*3:0)
}
export function preview(s,id){
  const first=foes[id][2][0]
  const action=first>0?'首回合进攻 '+(first+(id<11?Math.floor(s.floor/3):0)):first<0?'首回合防守 '+(-first):'首回合蓄力'
  return '生命 '+enemyHp(s,id)+' · '+action
}
export function roomName(r){
  return r.kind==='event'?events[r.id][0]:r.kind==='shop'?'夜市摊位':r.kind==='rest'?'炉边客栈':foes[r.id][0]
}
const has=(s,i)=>s.items.includes(i)
function heal(s,n){
  const gain=Math.min(s.max-s.hp,n)
  s.hp+=gain
  log(s,'恢复 '+gain+' 点生命。')
}
function relic(s,id=sample(s,relics.map((_,i)=>i).filter(i=>!has(s,i)))[0]){
  if(id===undefined)return
  s.items.push(id)
  log(s,'获得遗物「'+relics[id][0]+'」。')
}
function hurt(s,n){
  const f=s.fight
  if(n>0)f.hurt=true
  s.hp-=n
  if(s.hp<=0&&has(s,1)&&!f.revived){
    f.revived=true;s.hp=1
    log(s,'发卡裂开，保住最后 1 点生命。')
  }
  if(s.hp<=0){s.hp=0;s.phase='lost'}
}
function draw(s,n){
  const f=s.fight
  for(let i=0;i<n;i++){
    if(!f.pile.length){f.pile=sample(s,f.discard,f.discard.length);f.discard=[]}
    if(!f.pile.length)return
    f.hand.push(f.pile.pop())
  }
}
function turn(s){
  const f=s.fight
  f.turn++
  f.hurt=false
  f.used=0
  f.attacks=0
  f.block=(has(s,16)?3:0)+(f.turn===1&&has(s,10)?10:0)
  f.energy=3+(f.turn===1&&has(s,9)?1:0)+(has(s,13)&&f.turn%3===0?1:0)+f.reserve
  draw(s,5+(has(s,6)?1:0)+(f.reserve?1:0))
  f.reserve=0
}
export function intent(s){
  const f=s.fight,seq=foes[f.id][2],base=seq[(f.turn-1)%seq.length]
  if(base===0)return {text:'蓄力 · 本场攻击 +3',boost:true}
  if(base<0)return {text:'防守 · 护甲 +'+(-base),armor:-base}
  const attack=Math.max(0,Math.floor((base+f.power+(f.rage?4:0))*(f.weak ? .5 : 1))-(f.protected?6:0))
  return {attack,text:'进攻 · '+attack+' 点伤害'}
}
function check(s){
  const f=s.fight,ok=f.fix>0||roll(s,10)<(has(s,5)?7:5)
  if(f.fix)f.fix--
  if(ok){f.block+=f.lucky;if(has(s,12))f.str++}
  else if(has(s,11))f.block+=8
  log(s,ok?'硬币正面，判定成功。':'硬币反面，判定失败。')
  return ok
}
function victory(s){
  const f=s.fight
  if(s.phase==='lost'||f.hp>0)return false
  s.wins++
  const gold=(f.id>=8?38:22)+(has(s,3)?12:0)
  s.cash+=gold
  log(s,'击败'+foes[f.id][0]+'，赢得 '+gold+' 枚筹码。')
  if(has(s,7))heal(s,4)
  delete s.fight
  if(s.floor===10){s.phase='won';return true}
  s.prize=null
  if(f.id>=8){relic(s);s.prize=s.items.at(-1)}
  if(f.id===11)heal(s,15)
  s.offer=sample(s,cards.map((_,i)=>i).slice(2),3)
  s.phase='reward'
  return true
}
function end(s){
  const f=s.fight
  f.hp=Math.max(0,f.hp-f.poison)
  if(f.poison){log(s,'讨回 '+f.poison+' 点欠款。');f.poison--}
  if(victory(s))return
  const action=intent(s)
  f.armor=0
  f.last=0
  if(f.stun)log(s,'敌人跳过行动。')
  else if(action.attack!==undefined){
    f.protected=false
    f.last=Math.max(0,action.attack-f.block)
    log(s,'敌人进攻 '+action.attack+'，你损失 '+f.last+' 点生命。')
    hurt(s,f.last)
  }else if(action.armor){f.armor=action.armor;log(s,'敌方获得 '+f.armor+' 点护甲。')}
  else {f.power+=3;log(s,'敌方蓄力，攻击 +3。')}
  if(s.phase==='lost')return
  f.weak=Math.max(0,f.weak-1)
  f.mark=Math.max(0,f.mark-1)
  f.stun=false
  f.discard.push(...f.hand)
  f.hand=[]
  if(f.id===12&&!f.rage&&f.hp<=f.max/2){
    f.rage=true
    log(s,'52D 笑了。「热身结束。」进攻 +4。')
  }
  turn(s)
}
export function playable(s,id) {
  const {cost}=card(id)
  return s.fight.energy>=(cost==='X'?1:cost)
}
function play(s,i) {
  const f=s.fight,id=f.hand[i]
  if(id===undefined||!playable(s,id))return
  f.hand.splice(i,1)
  const {name,cost,type,v,exhaust}=card(id)
  const paid=cost==='X'?f.energy:cost
  f.energy-=paid
  let damage=0,hits=1
  log(s,'打出「'+name+'」。')
  switch(type) {
    case 'hit':damage=v;break
    case 'guard':f.block+=v;break
    case 'coin':damage=check(s)?v:2;break
    case 'fix':f.fix+=v;break
    case 'draw':hurt(s,1);draw(s,v);break
    case 'weak':f.weak+=v;break
    case 'mark':f.mark+=v;break
    case 'power':f.str+=v;break
    case 'rush':damage=v;draw(s,1);break
    case 'cover':f.block+=v;draw(s,1);break
    case 'hurt':damage=f.hurt?v*2:v;break
    case 'bet':if(check(s))f.energy+=v;else hurt(s,4);break
    case 'return':damage=v+2*f.last;break
    case 'all':damage=v*paid;break
    case 'armor':damage=v+f.block;break
    case 'low':damage=s.hp*2<=s.max?3*v:v;break
    case 'double':f.block=0;f.double+=v;break
    case 'shatter':f.armor=0;damage=v;break
    case 'debt':hurt(s,3);f.energy+=v;break
    case 'blood':hurt(s,2);damage=v;break
    case 'cycle':f.discard.push(...f.hand);f.hand=[];draw(s,v);break
    case 'stun':damage=v;f.stun=true;break
    case 'finish':damage=f.hp<=f.max*.3?2*v:v;break
    case 'lucky':f.lucky+=v;break
    case 'poison':f.poison+=v+(has(s,15)?2:0);break
    case 'interest':f.poison=2*f.poison+v+(has(s,15)?2:0);break
    case 'shell':f.block+=v;if(f.hand.length)f.discard.push(f.hand.shift());break
    case 'bargain':damage=v;f.block+=v;break
    case 'mute':damage=v;f.weak++;break
    case 'reserve':f.reserve+=v;break
    case 'rain':damage=v;hits=3;break
    case 'chain':damage=v+3*f.used;break
    case 'safe':if(check(s))f.block+=v;else draw(s,2);break
    case 'risk':damage=v+(intent(s).attack!==undefined?4:0);break
  }
  if(s.phase==='lost')return
  if(damage){
    const base=damage+f.str+(has(s,17)&&s.hp*2<=s.max?3:0)
    const total=Math.floor((base+(has(s,8)&&!f.attacks?4:0))*(f.double?2:1)*(f.mark?1.5:1))
      +(hits-1)*Math.floor(base*(f.double?2:1)*(f.mark?1.5:1))
    f.attacks++
    if(f.double)f.double--
    const dealt=Math.max(0,total-f.armor)
    f.armor=Math.max(0,f.armor-total)
    f.hp=Math.max(0,f.hp-dealt)
    log(s,'「'+name+'」造成 '+dealt+' 点伤害。')
  }
  f.used++
  if(!exhaust)f.discard.push(id)
  victory(s)
}
function next(s) {
  s.floor++
  s.phase='route'
  delete s.room
  delete s.offer
  delete s.stock
}
function enter(s,r) {
  s.room=r
  log(s,'第 '+s.floor+' 层 · '+roomName(r))
  if(r.kind==='shop'){
    const stock=sample(s,cards.map((_,i)=>i).slice(2),3).map(id=>({kind:'card',id,price:32}))
    const id=sample(s,relics.map((_,i)=>i).filter(i=>!has(s,i)))[0]
    if(id!==undefined)stock.push({kind:'relic',id,price:58})
    stock.push({kind:'heal',price:22},{kind:'remove',price:30})
    if(has(s,4))for(const item of stock)item.price=Math.ceil(item.price*.7)
    s.stock=stock
    s.phase='shop'
  }else if(r.kind==='event'||r.kind==='rest')s.phase=r.kind
  else {
    const id=r.id,hp=enemyHp(s,id)
    s.phase='battle'
    s.fight={id,hp,max:hp,turn:0,hand:[],pile:sample(s,s.deck,s.deck.length),discard:[],
      power:id<11?Math.floor(s.floor/3):0,str:has(s,18)?2:0,protected:has(s,2),
      reserve:0,armor:0,weak:0,mark:0,poison:0,lucky:0,last:0,double:0,fix:1+Number(has(s,14))}
    turn(s)
  }
}
export const restGain=s=>has(s,19)?35:23
export function eventAllowed(s,index) {
  if(index===0){
    if(s.room.id===0)return s.hp>8
    if(s.room.id===2)return s.hp>7
    if([5,6].includes(s.room.id))return s.deck.length>3
    if(s.room.id===1)return s.cash>=25
    if(s.room.id===4)return s.cash>=30
  }
  if(index===1&&[2,8].includes(s.room.id))return s.deck.some(id=>id<100)
  return true
}
function resolveEvent(s,i) {
  if(!eventAllowed(s,i))return
  const choice=events[s.room.id][2+i]
  if(choice.card!==undefined){
    s.deck.push(choice.card)
    log(s,'获得一张「'+card(choice.card).name+'」')
    next(s)
    return
  }
  const pair=[
    [()=>{s.hp-=8;relic(s)},()=>s.cash+=18],
    [()=>{s.cash-=25;heal(s,24)},()=>heal(s,6)],
    [()=>{s.hp-=7;s.cash+=55},()=>s.phase='upgrade'],
    null, // 选牌由上面的通用逻辑处理
    [()=>{s.cash-=30;relic(s)},()=>heal(s,8)],
    [()=>s.phase='remove',()=>heal(s,12)],
    [()=>s.phase='remove',()=>s.cash+=23],
    null,
    [()=>heal(s,15),()=>s.phase='upgrade'],
    [()=>{s.max+=6;heal(s,6)},()=>s.cash+=38],
  ][s.room.id]
  log(s,choice)
  pair[i]()
  if(s.phase==='event')next(s)
}
export function act(s,action,i=0) {
  switch(s.phase) {
    case 'route':if(action==='enter'&&s.route[s.floor-1][i])enter(s,s.route[s.floor-1][i]);break
    case 'battle':
      if(action==='play')play(s,i)
      if(action==='end')end(s)
      break
    case 'reward':
      if(action==='take'&&s.offer[i]!==undefined) {
        s.deck.push(s.offer[i]);log(s,'收下「'+card(s.offer[i]).name+'」。');next(s)
      }else if(action==='skip')next(s)
      break
    case 'event':if(action==='event'&&(i===0||i===1))resolveEvent(s,i);break
    case 'rest':
      if(action==='rest'){heal(s,restGain(s));next(s)}
      if(action==='upgrade'&&s.deck.some(id=>id<100))s.phase='upgrade'
      break
    case 'shop': {
      if(action==='leave'){next(s);break}
      const item=s.stock[i]
      if(action!=='buy'||!item||item.sold||s.cash<item.price)break
      if(item.kind==='remove') {
        if(s.deck.length>3)s.phase='remove'
        break
      }
      if(item.kind==='heal'&&s.hp===s.max)break
      item.sold=true;s.cash-=item.price
      if(item.kind==='heal')heal(s,18)
      if(item.kind==='relic')relic(s,item.id)
      if(item.kind==='card'){s.deck.push(item.id);log(s,'买下「'+card(item.id).name+'」。')}
      break
    }
    case 'upgrade':case 'remove':
      if(action==='back'){s.phase=s.room.kind;break}
      if(action!=='choose'||s.deck[i]===undefined)break
      if(s.phase==='upgrade'){
        if(s.deck[i]>=100)break
        s.deck[i]+=100
        log(s,'强化「'+card(s.deck[i]).name+'」。')
      }else {
        if(s.deck.length<=3)break
        log(s,'移除「'+card(s.deck[i]).name+'」。')
        s.deck.splice(i,1)
      }
      if(s.room.kind==='shop'){
        const item=s.stock.find(x=>x.kind==='remove')
        s.cash-=item.price;item.sold=true;s.phase='shop'
      }else next(s)
      break
  }
}
