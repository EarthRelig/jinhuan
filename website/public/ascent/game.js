import {additions,extraRelics,encounters,eventText,schoolOf,rarity,relicTier} from './expansion.js'
import {keepers,keeperOf,chapter,bonus,adjustDamage,guard,recover} from './keepers.js'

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
  ['复读姬的加演',0,'draw',2,3,'失去 1 点生命，抽 # 张牌'],
  ['拍桌',2,'hit',16,23,'造成 # 点伤害'],
  ['袖中牌',0,'hit',4,7,'造成 # 点伤害'],
  ['铁皮人的铁幕',2,'guard',15,22,'获得 # 点护甲'],
  ['装穷',0,'guard',4,7,'获得 # 点护甲'],
  ['虚张声势',1,'weak',1,2,'敌人接下来 # 回合攻击减半'],
  ['看穿',1,'mark',2,3,'敌人易伤 # 回合，受攻击伤害增加一半'],
  ['底气',1,'power',3,5,'本场力量 +#，每段攻击都加成'],
  ['开门红',1,'rush',6,10,'抽 1 张牌，造成 # 点伤害。本场洗过牌则多造成 4 点'],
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
  ['换手',1,'cycle',3,5,'弃掉其余手牌，每张获得 1 点护甲（最多 5 点），抽 # 张牌'],
  ['截胡',2,'stun',7,13,'造成 # 点伤害，跳过敌人本次行动'],
  ['最后通牒',2,'finish',14,20,'造成 # 点伤害，敌方生命不超过三成时翻倍'],
  ['鸿运当头',1,'lucky',4,7,'本场每次判定成功获得 # 点护甲'],
  ['滞纳金',1,'poison',5,8,'给敌人 # 层欠款，每回合末扣等量生命，随后减 1 层'],
  ['明天iys 的复利',1,'interest',3,6,'使欠款翻倍（最多增加 12），再追加 # 层'],
  ['空城计',1,'shell',11,17,'获得 # 点护甲，弃掉最左侧手牌'],
  ['讨价还价',1,'bargain',5,8,'获得 # 点护甲，并造成等量基础伤害'],
  ['闭嘴',2,'mute',12,17,'造成 # 点伤害，敌人本回合攻击减半'],
  ['藏牌',1,'reserve',1,2,'下一回合额外获得 # 点能量和 1 张牌'],
  ['虹夏的三连拍',2,'rain',4,6,'造成 3 次 # 点伤害。本回合此前已出至少两张牌，每次多造成 2 点'],
  ['连庄',1,'chain',4,7,'造成 # 点伤害，本回合此前每出一张牌再加 4 点'],
  ['保底',1,'safe',9,14,'判定成功获得 # 点护甲，失败抽 2 张牌'],
  ['逆风局',0,'risk',5,9,'造成 # 点伤害，敌人准备进攻时再加 4 点'],
  ...additions,
]
export function card(id){
  const [name,cost,type,a,b,desc,tag]=cards[id%100],v=id>=100?b:a
  const exhaust=tag==='消耗'||tag==='能力'||['fix','power','double','bet','debt','stun','lucky','reserve'].includes(type)
  const template=desc+'。'+(exhaust?'打出后本场移除。':'')
  return {school:schoolOf(id),rarity:rarity(id),tag:tag||(exhaust?'消耗':''),name:name+(id>=100?'⁺':''),cost,type,v,exhaust,base:a,template,text:template.replace('#',v)}
}
export const relics=[
  ['磨平的硬币','每场战斗第一次判定必定成功。'],
  ['52D 的发卡','每场首次致命伤时保留 1 点生命。'],
  ['禁言套餐','敌人第一次进攻少造成 6 点伤害。'],
  ['旧账本','每次战斗胜利多得 12 枚筹码。'],
  ['过期会员卡','商店所有价格打七折，向上取整。'],
  ['风祝的祈愿绳','判定成功率提升到 70%。'],
  ['陈年聊天记录','每回合多抽 1 张牌。'],
  ['大肥鱼的加餐券','战斗胜利后恢复 4 点生命。'],
  ['小呆太帅的碎镜','每回合首次攻击伤害增加 4。'],
  ['后门钥匙','每场第一回合多 1 点能量。'],
  ['青承的石匣','战斗开始获得 10 点护甲。'],
  ['乌鸦羽毛','判定失败获得 8 点护甲。'],
  ['红色骰子','判定成功后本场力量增加 1。'],
  ['铁甲小宝的备用电池','每逢第 3、6、9… 回合，多 1 点能量。'],
  ['老千的袖扣','战斗开始额外获得 1 次必胜。'],
  ['明天iys 的借条','用牌施加欠款时额外增加 2 层。'],
  ['破损的盾牌','每回合开始获得 3 点护甲。'],
  ['空酒瓶','生命不超过一半时攻击伤害增加 3。'],
  ['拳套','战斗开始获得 2 点力量。'],
  ['Earthcat 的软枕','休息时额外恢复 12 点生命。'],
  ...extraRelics,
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
  ['末班渡船','江晏把桨横在船头。「船票三十，送你一件河里捞来的宝贝。」','支付 30 枚筹码，获得一件遗物','步行，恢复 8 点生命'],
  ['长安的落叶','随叶落长安拾起一片叶子。「写下不想再见的牌，让风带走吧。」','绕道，移除一张牌','原地等候，恢复 12 点生命'],
  ['遗忘之井','投进去的东西永远不会回来。','移除一张牌','捞走 23 枚筹码'],
  ['同行者','陌生人愿意和你分享他最好的底牌。',{card:25},{card:30}],
  ['结城理的第十三响','钟声响了十二下，结城理按住分针。「多出来的这一小时，借你了。」','睡上一小时，恢复 15 点生命','练一小时牌，强化一张牌'],
  ['生死签','左手是命，右手是钱。','生命上限 +6，并恢复 6 点','拿走 38 枚筹码'],
  ...encounters,
]
// 延迟到登上下一章时才生成路线，保留旧版存档和首章的发牌顺序。
// 职业以固定字符串写入存档，列表排序不影响旧局。战斗天赋与遗物共用触发器。
export const roles=[{
  // Pamela Colman Smith, Rider–Waite–Smith, public domain. Resized from
  // https://commons.wikimedia.org/wiki/File:RWS_Tarot_10_Wheel_of_Fortune.jpg
  id:'gambler',name:'赌徒',arcana:'X',tarot:'命运之轮',art:'wheel-of-fortune.webp',hp:72,cash:36,deck:[0,0,0,0,1,1,1,2,3,4],items:[0],
  motto:'硬币落地之前，我还有一手。',
  tip:'把首次必胜留给「掷硬币」，再用「出老千」锁定下一次判定。',
  talent:{name:'留一手',when:'firstFail',stat:'block',n:4,text:'每场战斗首次判定失败时，护甲 +4。'},
}]
export const roleOf=s=>roles.find(r=>r.id===s.role)??roles[0]
export function restore(s){
  s.role??='gambler'
  s.trophies??=[]
  s.seals??=0
  if(s.fight&&!s.fight.triggered)initFight(s.fight)
  if(s.phase==='won'&&s.floor===10)s.phase='pass'
  return s
}
// 终章逆序借用已获得信物的技能。每回合固定一招，预览和结算共用同一来源。
export function activeKeeper(s,ahead=0){
  if(s.room?.id!==13||!s.trophies.length)return keeperOf(s.room)
  const index=((s.fight?.turn||1)-1+ahead)%s.trophies.length
  return keepers[s.trophies.at(-1-index)]
}
function ascend(s){
  const floor=s.floor
  if(floor===30){
    s.route.push([{kind:'boss',id:13}])
    heal(s,30)
  }else{
    // 同局不重复题型。两章各有一次可跳过的试炼。
    const used=new Set(s.route.flat().filter(keeperOf).map(r=>keeperOf(r).kind))
    const pool=sample(s,[...new Set(keepers.map(k=>k.kind))].filter(k=>!used.has(k)),5)
    for(let i=1;i<=10;i++){
      const shop={kind:'shop'},event={kind:'event',id:roll(s,events.length)}
      if([1,3,5,8,10].includes(i)){
        const kind=pool.pop()
        const keeper=sample(s,keepers.filter(k=>k.kind===kind))[0].id
        const r={kind:'boss',id:14+keeper,keeper,trial:i===3}
        s.route.push(r.trial?[r,event]:[r])
      }else if(i===4||i===9)s.route.push([{kind:'rest'},shop])
      else if(i===7)s.route.push([shop,event])
      else s.route.push([{kind:'fight',id:62+(floor===10?0:14)+roll(s,14)},event])
    }
    heal(s,26)
  }
  next(s)
}
export function create(seed,role='gambler'){
  const r=roleOf({role})
  const s={version:1,trophies:[],seals:0,seed,role:r.id,hp:r.hp,max:r.hp,cash:r.cash,floor:1,deck:[...r.deck],items:[...r.items],log:[],wins:0,phase:'route'}
  s.route=Array.from({length:10},(_,i)=>{
    const fight={kind:'fight',id:roll(s,8)},event={kind:'event',id:roll(s,events.length)}
    if(i===4||i===9)return [{kind:'boss',id:i===4?11:12}]
    if(i===3||i===8)return [{kind:'rest'},{kind:'shop'}]
    if(i===0)return sample(s,[0,1,2,3],2).map(id=>({kind:'fight',id}))
    if(i===2||i===7)return [{kind:'elite',id:8+roll(s,3)},event,{kind:'shop'}]
    return [fight,event]
  })
  log(s,'门票已撕开。你带着 '+s.cash+' 枚筹码走入地狱赌城。')
  return s
}
foes.push(['终局庄家 · 52D',290,[18,22,-18,29,13,32]])
for(const k of keepers)foes.push([k.title+' · '+k.name,0,k.pattern])
// 后两章各自的普通遭遇。保留旧存档里的 0–61 号战斗。
foes.push(
  ['旧街灯夫',39,[6,9,16]],['提线客',36,[-7,13,10]],['纸面判官',44,[10,0,15]],
  ['无面伶人',38,[12,7,-8]],['哑钟',42,[0,17,9]],['拾荒学徒',40,[8,8,-5,14]],
  ['桥洞歌手',39,[6,11,14]],['瓷偶',35,[-11,15,9]],['收伞人',37,[9,-7,16]],
  ['背灯影',46,[7,10,12]],['摆渡学徒',41,[0,14,13]],['空座客',33,[13,11,8]],
  ['末班车长',36,[12,0,16]],['唱片幽灵',40,[9,9,9,18]],
  ['断星骑手',53,[12,14,0,18]],['王座侍从',51,[-12,19,11]],['无声卫兵',56,[9,9,18]],
  ['星屑祭司',52,[0,18,16]],['破晓记录官',48,[14,10,12]],['银翼猎手',55,[11,14,-9,19]],
  ['天幕织工',52,[8,13,17]],['巡星棋手',58,[11,-9,16]],['长夜学者',50,[0,15,18]],
  ['月面商人',53,[-14,17,14]],['辉光使者',49,[10,14,17]],['织梦蛛',55,[13,0,13]],
  ['时砂傀儡',57,[7,11,15,19]],['失冠者',54,[16,8,-8,20]],
)
function enemyPower(s,id){
  if(id>=62)return Math.floor(s.floor/4)
  if(id>=14)return (chapter(s.floor)-1)*3+(s.floor%10===0?4:0)
  return id<11?Math.floor(s.floor/3):0
}
function enemyHp(s,id){
  if(id>=62)return foes[id][1]+2*s.floor
  if(id>=14)return [0,80,112][chapter(s.floor)]+keepers[id-14].offset+
    ({0:74,3:20,5:30,8:16}[s.floor%10]||0)
  return foes[id][1]+(id<11?(s.floor-1)*3:0)
}
export function preview(s,id){
  const copy=structuredClone(s)
  enter(copy,{kind:id>=11&&id<62?'boss':'fight',id,...(id>=14&&id<62?{keeper:id-14}:{})})
  return '生命 '+copy.fight.hp+' · 首回合'+intent(copy).text
}
export function roomName(r){
  return r.kind==='event'?events[r.id][0]:r.kind==='shop'?'夜市摊位':r.kind==='rest'?'麦麦的炉边客栈':foes[r.id][0]
}
const has=(s,i)=>s.items.includes(i)
function heal(s,n){
  const gain=Math.min(s.max-s.hp,n)
  s.hp+=gain
  log(s,'恢复 '+gain+' 点生命。')
}
function chooseRelic(s){
  const pool=relics.flatMap((_,id)=>{
    if(has(s,id)||relicTier(id)==='初始')return []
    const weight={稀有:2,罕见:4,普通:6}[relicTier(id)]
    return Array(weight).fill(id)
  })
  return pool[roll(s,pool.length)]
}
// 每次给一张与已有构筑相关的候选，另两张从全池挑选。诅咒不会挤占普通奖励。
function offer(s,elite=false){
  const themes=s.deck.filter(id=>id%100>=5).map(schoolOf)
  const focus=themes.length?themes[roll(s,themes.length)]:null
  const result=[]
  for(let i=0;i<3;i++){
    const weights={普通:6,罕见:4,稀有:elite?5:2}
    const pool=[]
    for(let id=2;id<96;id++){
      if(result.includes(id))continue
      const count=weights[rarity(id)]*(i===0&&schoolOf(id)===focus?12:1)
      for(let j=0;j<count;j++)pool.push(id)
    }
    result.push(pool[roll(s,pool.length)])
  }
  return result
}
function relic(s,id=chooseRelic(s)){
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
// 在每个时间点先做标记，再执行抽牌等效果，避免洗牌与弃牌互相递归。
function fire(s,when){
  const f=s.fight
  if(f.triggered[when])return
  f.triggered[when]=true
  const talent=roleOf(s).talent
  if(talent)apply(talent,talent.name)
  for(const id of s.items)apply(relics[id][2],relics[id][0])
  for(const id of s.trophies)apply(keepers[id].effect,keepers[id].item)
  function apply(effect,name){
    if(effect?.when!==when)return
    const {stat,n}=effect
    if(stat==='draw')draw(s,n)
    else if(stat==='cash')s.cash+=n
    else if(stat==='heal'){
      const gain=Math.min(s.max-s.hp,n)
      s.hp+=gain
      log(s,name+' · '+(gain?'生命 +'+gain+'。':'生命已满。'))
      return
    }
    else f[stat]+=n
    log(s,name+' · '+effect.text.split('，').at(-1))
  }
}
export const hexCount=s=>s.deck.filter(id=>id%100>=96).length+(s.fight?.extraHex??0)
function charge(s,n){
  const f=s.fight
  f.poison+=n+(has(s,15)?2:0)+(has(s,22)?Math.floor(n/2):0)
  f.charged=true
  fire(s,'debt')
}
function pay(s,n){
  if(s.cash<n)return false
  s.cash-=n
  s.fight.block+=s.fight.profit
  fire(s,'pay')
  return true
}
function bleed(s,n){
  const f=s.fight
  const prior=f.bled
  const before=s.hp
  hurt(s,n)
  if(!s.hp)return
  f.bled+=before-s.hp
  f.block+=f.painPower
  if(has(s,23))draw(s,Math.floor(f.bled/3)-Math.floor(prior/3))
  fire(s,'loss')
}
function discard(s,n){
  const f=s.fight
  const removed=f.hand.splice(0,n)
  if(!removed.length)return
  f.dropped+=removed.length
  for(const id of removed){
    if(id%100===80)f.block+=5
    if(id%100===81)f.poison+=4
    f.poison+=f.scrap
  }
  f.discard.push(...removed)
  fire(s,'discard')
}
function draw(s,n){
  const f=s.fight
  for(let i=0;i<n&&f.hand.length<12;i++){
    if(!f.pile.length&&f.discard.length){
      f.pile=sample(s,f.discard,f.discard.length)
      f.discard=[]
      f.shuffles++
      if(f.whirl&&!f.triggered.shuffle){f.block+=f.whirl;f.discount++}
      if(has(s,27)&&!f.triggered.shuffle)f.energy++
      fire(s,'shuffle')
    }
    if(!f.pile.length||f.hand.length>=12)return
    const id=f.pile.pop()
    if(id%100>=96)f.cursesDrawn++
    f.hand.push(id)
  }
}
function initFight(f){
  return Object.assign(f,{triggered:{},bled:0,dropped:0,shuffles:0,discount:0,carry:0,painPower:0,
    successes:0,failures:0,fortune:0,installment:0,retain:0,whirl:0,forge:0,scrap:0,profit:0,pact:0,cursesDrawn:0})
}
function turn(s){
  const f=s.fight
  f.turn++
  f.hurt=false
  f.triggered={}
  f.dropped=f.discount=f.attacks=f.free=f.used=0
  f.charged=f.wounded=false
  f.armor+=guard(f,activeKeeper(s))
  const keep=Math.max(has(s,24)?Math.min(15,Math.floor(f.block/2)):0,Math.min(f.retain,f.block||0))
  f.block=(keep||0)+(has(s,16)?3:0)+(f.turn===1&&has(s,10)?10:0)+f.pact*Math.min(3,Math.max(1,hexCount(s)))
  f.retain=0
  f.poison+=f.installment
  f.energy=3+(f.turn===1&&has(s,9)?1:0)+(has(s,13)&&f.turn%3===0?1:0)+f.reserve
  if(has(s,20)&&!s.cash)f.energy++
  if(has(s,28))f.energy+=f.turn===1?3:f.turn<=4?-1:0
  const count=Math.max(1,5+(has(s,6)?1:0)+f.carry)
  f.reserve=f.carry=0
  draw(s,count)
  if(f.turn===1){
    fire(s,'start')
    if(s.room.kind==='boss')fire(s,'boss')
    if(s.cash<30)fire(s,'poor')
    if(s.cash>=80)fire(s,'rich')
    if(hexCount(s))fire(s,'curse')
  }
  if(f.turn%4===0)fire(s,'quartet')
  if(f.turn%2===0)fire(s,'even')
  if(f.turn===3)fire(s,'third')
  if(f.turn===5)fire(s,'late')
  if(f.last)fire(s,'hit')
  if(f.blocked)fire(s,'blocked')
  if(!f.danger&&s.hp*2<=s.max){f.danger=true;fire(s,'danger')}
}
// 长战防止只挡不攻无限累积力量。欠款致胜在疲劳前结算。
export const fatigueStart=26
export const fatigueDamage=s=>Math.max(0,s.fight.turn-fatigueStart+1)
export function curseDamage(s){
  return s.fight.hand.filter(id=>id%100===96).length*2
}
export function actualCost(s,id){
  const {cost}=card(id)
  return cost==='X'?cost:Math.max(0,cost-s.fight.discount)
}
export function intent(s){
  const f=s.fight,seq=foes[f.id][2],base=seq[(f.turn-1)%seq.length]
  if(f.stun)return {text:'跳过行动'}
  if(base===0)return {text:'蓄力 · 本场攻击 +3',boost:true}
  if(base<0)return {text:'防守 · 护甲 +'+(-base),armor:-base}
  const extra=bonus(f,activeKeeper(s),s.hp/s.max)+(f.id===13?Math.max(0,f.used-3)*4:0)
  const attack=Math.max(0,Math.floor((base+f.power+extra+(f.rage?4:0))*(f.weak ? .5 : 1))-(f.protected?6:0))
  return {attack,text:'进攻 · '+attack+' 点伤害'}
}
function check(s){
  const f=s.fight
  let ok=f.fix>0||roll(s,10)<(has(s,5)?7:5)
  if(f.fix)f.fix--
  if(!ok&&has(s,26)&&!f.flipped){f.flipped=true;f.fix++;ok=true;log(s,'seven 掀开骰盅，替你改判了这一次。')}
  if(ok){
    f.successes++
    f.block+=f.lucky
    if(f.fortune)charge(s,f.fortune)
    if(has(s,12))f.str++
    fire(s,'success')
  }else{
    if(++f.failures===1)fire(s,'firstFail')
    if(has(s,11))f.block+=8
    fire(s,'fail')
  }
  log(s,ok?'硬币正面，判定成功。':'硬币反面，判定失败。')
  return ok
}
function victory(s){
  const f=s.fight
  if(s.phase==='lost'||f.hp>0)return false
  if(s.practice){s.phase='won';return true}
  s.wins++
  const gold=(s.room.kind!=='fight'?38:22)+(has(s,3)?12:0)
  s.cash+=gold
  log(s,'击败'+foes[f.id][0]+'，赢得 '+gold+' 枚筹码。')
  if(has(s,7)){log(s,'大肥鱼看了一眼加餐券，给你盛了满满一碗饭。');heal(s,4)}
  fire(s,'victory')
  delete s.fight
  if(s.floor===31){s.phase='won';return true}
  const keeper=keeperOf(s.room)
  if(keeper){
    s.trophies.push(keeper.id)
    if(s.room.trial)s.seals++
    log(s,'获得信物「'+keeper.item+'」。'+keeper.boon)
    heal(s,8)
  }
  if(s.floor%10===0){s.phase=s.floor===30&&s.seals<2?'won':'pass';return true}
  s.prize=null
  if(s.room.kind!=='fight'&&!keeper){relic(s);s.prize=s.items.at(-1)}
  if(f.id===11)heal(s,15)
  s.offer=offer(s,s.room.kind!=='fight')
  s.picks=has(s,29)?2:1
  s.phase='reward'
  return true
}
function end(s){
  const f=s.fight
  f.hp=Math.max(0,f.hp-f.poison)
  if(f.poison){log(s,'讨回 '+f.poison+' 点欠款。');f.poison--}
  if(victory(s))return
  const fatigue=fatigueDamage(s)
  if(fatigue){
    hurt(s,fatigue)
    log(s,'疲劳 · 失去 '+fatigue+' 点生命。')
    if(!s.hp)return
  }
  const action=intent(s)
  f.armor=0
  f.blocked=false
  for(const id of f.hand){
    switch(id%100){
      case 96:hurt(s,2);log(s,'噩梦 · 失去 2 点生命。');break
      case 97:f.carry--;break
      case 98:s.cash=Math.max(0,s.cash-3);break
      case 99:f.armor+=6;break
    }
    if(!s.hp)return
  }
  f.last=0
  if(f.stun)log(s,'敌人跳过行动。')
  else if(action.attack!==undefined){
    f.protected=false
    f.last=Math.max(0,action.attack-f.block)
    f.blocked=action.attack>0&&!f.last
    f.block=Math.max(0,f.block-action.attack)
    log(s,'敌人进攻 '+action.attack+'，你损失 '+f.last+' 点生命。')
    hurt(s,f.last)
  }else if(action.armor){f.armor+=action.armor;log(s,'敌方获得 '+f.armor+' 点护甲。')}
  else {f.power+=3;log(s,'敌方蓄力，攻击 +3。')}
  if(s.phase==='lost')return
  const n=Math.min(recover(f,activeKeeper(s)),f.max-f.hp)
  if(n&&!f.stun){
    f.hp+=n
    log(s,'「'+activeKeeper(s).skill+'」恢复 '+n+' 点生命。')
  }
  f.weak=Math.max(0,f.weak-1)
  f.mark=Math.max(0,f.mark-1)
  f.stun=false
  f.discard.push(...f.hand)
  f.hand=[]
  if((f.id===12||f.id===13)&&!f.rage&&f.hp<=f.max/2){
    f.rage=true
    log(s,'52D 笑了。「热身结束。」进攻 +4。')
  }
  turn(s)
}
export function playable(s,id) {
  const cost=actualCost(s,id)
  return s.fight.used<24&&s.fight.energy>=(cost==='X'?1:cost)
}
function play(s,i) {
  const f=s.fight,id=f.hand[i]
  if(id===undefined||!playable(s,id))return
  f.hand.splice(i,1)
  const {name,cost,type,v,exhaust}=card(id)
  const paid=cost==='X'?f.energy:actualCost(s,id)
  const previousBlock=f.block
  if(cost!=='X')f.discount=0
  f.energy-=paid
  let damage=0,hits=1
  log(s,'打出「'+name+'」。')
  switch(type) {
    case 'hit':damage=v;break
    case 'guard':f.block+=v;break
    case 'coin':damage=check(s)?v:2;break
    case 'fix':f.fix+=v;break
    case 'draw':bleed(s,1);if(s.hp)draw(s,v);break
    case 'weak':f.weak+=v;break
    case 'mark':f.mark+=v;break
    case 'power':f.str+=v;break
    case 'rush':draw(s,1);damage=v+(f.shuffles?4:0);break
    case 'cover':f.block+=v;draw(s,1);break
    case 'hurt':damage=f.hurt?v*2:v;break
    case 'bet':if(check(s))f.energy+=v;else bleed(s,4);break
    case 'return':damage=v+2*f.last;break
    case 'all':damage=v*paid;break
    case 'armor':damage=v+f.block;break
    case 'low':damage=s.hp*2<=s.max?3*v:v;break
    case 'double':f.block=0;f.double+=v;break
    case 'shatter':f.armor=0;damage=v;break
    case 'debt':bleed(s,3);if(s.hp)f.energy+=v;break
    case 'blood':bleed(s,2);damage=v;break
    case 'cycle':f.block+=Math.min(5,f.hand.length);discard(s,f.hand.length);draw(s,v);break
    case 'stun':damage=v;f.stun=true;break
    case 'finish':damage=f.hp<=f.max*.3?2*v:v;break
    case 'lucky':f.lucky+=v;break
    case 'poison':charge(s,v);break
    case 'interest':f.poison=Math.min(f.poison*2,f.poison+12);charge(s,v);break
    case 'shell':f.block+=v;discard(s,1);break
    case 'bargain':damage=v;f.block+=v;break
    case 'mute':damage=v;f.weak++;break
    case 'reserve':f.reserve+=v;f.carry++;break
    case 'rain':damage=v+(f.used>=2?2:0);hits=3;break
    case 'chain':damage=v+4*f.used;break
    case 'safe':if(check(s))f.block+=v;else draw(s,2);break
    case 'hedge':if(check(s))f.block+=v;else damage=v;break
    case 'streak':damage=v+Math.min(12,2*f.successes);break
    case 'retry':draw(s,v);f.fix++;break
    case 'jackpot':damage=v*Math.max(1,Number(check(s))+Number(check(s)));break
    case 'luckDraw':if(check(s)){draw(s,v);f.energy+=paid}else draw(s,1);break
    case 'badLuck':f.block+=v;if(f.failures)f.fix++;break
    case 'fortune':case 'painPower':case 'installment':case 'whirl':case 'forge':case 'scrap':case 'profit':f[type]+=v;break
    case 'pact':f.pact+=v;f.block+=4;break
    case 'cut':bleed(s,1);f.block+=v;break
    case 'siphon':damage=v;if(f.bled)heal(s,3);break
    case 'bloodDebt':bleed(s,2);if(!s.hp)return;charge(s,v);draw(s,1);break
    case 'scar':damage=v+Math.min(15,f.bled);break
    case 'pulse':
      if(s.hp*2<=s.max){
        log(s,'小可爱的夹心糖在嘴里化开，伤口慢慢愈合。')
        heal(s,v)
      }else{
        log(s,'小可爱朝你眨了眨眼。糖纸里还藏着一张牌。')
        draw(s,1)
      }
      break
    case 'sacrifice':bleed(s,4);damage=v;f.weak++;break
    case 'collect':damage=v+Math.min(15,f.poison);if(!f.poison)charge(s,2);break
    case 'badDebt':charge(s,v);discard(s,1);break
    case 'settle':damage=v+Math.min(40,2*f.poison);f.poison=0;break
    case 'due':f.block+=v;charge(s,2);break
    case 'recover':f.block+=v;if(f.poison>=3){f.poison-=3;draw(s,2)}break
    case 'default':charge(s,v);f.mark+=2;break
    case 'retrieve':damage=v;if(f.discard.length&&f.hand.length<12)f.hand.push(f.discard.pop());break
    case 'tailwind':draw(s,v);f.discount++;break
    case 'shuffleHit':damage=v+Math.min(16,f.shuffles*4);if(f.triggered.shuffle)f.block+=3;break
    case 'flow':damage=v;if(f.used>=2)draw(s,1);break
    case 'carry':f.block+=8;f.carry+=v;break
    case 'wave':damage=v;hits=Math.min(4,Math.max(1,f.hand.length));break
    case 'retain':f.block+=v;f.retain=10;break
    case 'fortify':f.block+=v+(intent(s).attack!==undefined?5:0);break
    case 'shieldSmash':damage=v+Math.min(30,2*f.block);f.block=0;break
    case 'thorns':if(f.block)damage=v;else f.block+=v;break
    case 'repair':f.block+=v;if(f.last)draw(s,1);break
    case 'parry':f.block+=v;if(f.block>=intent(s).attack)damage=6;break
    case 'pitch':discard(s,1);damage=v;break
    case 'pocket':discard(s,1);draw(s,v);f.block+=4;break
    case 'echo':damage=v+Math.min(16,f.dropped*5);break
    case 'reorder':f.block+=v*Math.min(4,f.hand.length);discard(s,f.hand.length);draw(s,2);break
    case 'rebound':case 'nightmare':case 'burn':f.block+=v;break
    case 'dart':case 'shackle':damage=v;break
    case 'spend':damage=pay(s,4)?v:3;break
    case 'tip':damage=v;s.cash+=5;break
    case 'rich':damage=v+Math.min(12,Math.floor(s.cash/20)*2);break
    case 'poor':damage=v*(s.cash<30?2:1);break
    case 'ransom':if(pay(s,5))f.block+=v;else draw(s,1);break
    case 'bribe':charge(s,v);if(pay(s,6))f.weak++;break
    case 'hex':damage=v+Math.min(18,hexCount(s)*6);break
    case 'purge':{
      const n=f.hand.length
      f.hand=f.hand.filter(x=>x%100<96)
      draw(s,n-f.hand.length);f.block+=v;break
    }
    case 'exorcise':charge(s,v);if(f.hand.some(x=>x%100>=96))draw(s,1);break
    case 'price':
      f.energy+=v
      f.discard.push(96)
      f.extraHex=(f.extraHex??0)+1
      log(s,'代价 · 噩梦入堆，本场诅咒计数 +1。')
      break
    case 'dark':damage=v;if(hexCount(s))f.mark+=2;break
    case 'omen':{
      const before=f.cursesDrawn
      draw(s,v)
      if(f.cursesDrawn>before)f.fix++
      damage=5+Math.min(9,hexCount(s)*3)
      break
    }
    case 'greed':charge(s,v);break
    case 'risk':damage=v+(intent(s).attack!==undefined?4:0);break
    default:throw Error('未知牌型 '+type)
  }
  if(s.phase==='lost')return
  if(damage){
    const base=damage+f.str+(s.hp*2<=s.max&&has(s,17)?3:0)
    const total=Math.floor((base+(has(s,8)&&!f.attacks?4:0))*(f.double?2:1)*(f.mark?1.5:1))
      +(hits-1)*Math.floor(base*(f.double?2:1)*(f.mark?1.5:1))
    const adjusted=adjustDamage(f,activeKeeper(s),total)
    f.attacks++
    if(f.double)f.double--
    const dealt=Math.max(0,adjusted-f.armor)
    if(dealt)f.wounded=true
    f.armor=Math.max(0,f.armor-adjusted)
    f.hp=Math.max(0,f.hp-dealt)
    log(s,'「'+name+'」造成 '+dealt+' 点伤害。')
  }
  f.used++
  if(previousBlock<f.block&&f.forge&&!f.triggered.forge){f.triggered.forge=true;f.block+=f.forge}
  if(!paid){f.free++;fire(s,'zero')}
  if(damage&&f.attacks===1)fire(s,'attack')
  if(damage&&f.attacks===2)fire(s,'twice')
  if(paid>=2)fire(s,'heavy')
  if(exhaust)fire(s,'exhaust')
  if(f.used===4){
    fire(s,'fourth')
    if(f.turn%2)fire(s,'fourthOdd')
  }
  if(f.used===6)fire(s,'sixth')
  if(!f.hand.length&&!f.empty){f.empty=true;fire(s,'empty')}
  if(!exhaust)f.discard.push(id)
  victory(s)
}
// 图鉴试战使用当前构筑的副本，固定于第十一层，不推进主线随机数。
export function practice(source,id){
  const s=structuredClone(source)
  s.floor=11
  s.hp=s.max
  s.practice=true
  s.log=[]
  enter(s,{kind:'boss',id:14+id,keeper:id})
  return s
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
  if(keeperOf(r))log(s,'「'+keeperOf(r).quote+'」')
  if(r.kind==='shop'){
    const stock=offer(s).map(id=>({kind:'card',id,price:{普通:26,罕见:32,稀有:42}[rarity(id)]}))
    const id=chooseRelic(s)
    if(id!==undefined)stock.push({kind:'relic',id,price:58})
    stock.push({kind:'heal',price:22},{kind:'remove',price:30})
    if(has(s,4))for(const item of stock)item.price=Math.ceil(item.price*.7)
    s.stock=stock
    s.phase='shop'
  }else if(r.kind==='event'||r.kind==='rest')s.phase=r.kind
  else {
    const id=r.id,hp=enemyHp(s,id)
    s.phase='battle'
    s.fight=initFight({id,hp,max:hp,turn:0,hand:[],pile:sample(s,s.deck,s.deck.length),discard:[],
      power:enemyPower(s,id),str:has(s,18)?2:0,protected:has(s,2),
      block:0,reserve:0,armor:0,weak:0,mark:0,poison:0,lucky:0,last:0,double:0,fix:Number(has(s,0))+Number(has(s,14))})
    turn(s)
  }
}
export const restGain=s=>has(s,19)?35:23
// 避免删完攻击牌后只剩防守和一次性效果。
const repeatDamage=new Set([
  'hit','coin','rush','hurt','return','all','armor','low','shatter','blood','finish','poison',
  'interest','bargain','mute','rain','chain','risk','streak','jackpot','bloodDebt','scar',
  'sacrifice','collect','badDebt','settle','due','default','retrieve','shuffleHit','wave',
  'shieldSmash','echo','dart','pitch','spend','rich','poor','bribe','hex','exorcise','dark','omen','shackle','greed',
])
export const canRemove=(s,i)=>s.deck.length>3&&s.deck.some((id,j)=>j!==i&&repeatDamage.has(card(id).type))
export function eventAllowed(s,index) {
  const c=events[s.room.id][2+index]
  if(c.hp>=s.hp||c.pay>s.cash||c.upgrade>s.deck.filter(id=>id<100).length||c.remove&&s.deck.length<=3)return false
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
  if(typeof choice==='object'){
    log(s,eventText(choice))
    if(choice.hp)s.hp-=choice.hp
    if(choice.pay)s.cash-=choice.pay
    if(choice.max){s.max+=choice.max;heal(s,choice.max)}
    if(choice.heal)heal(s,choice.heal)
    if(choice.cash)s.cash+=choice.cash
    if(choice.curse)s.deck.push(choice.curse)
    if(choice.relic)relic(s)
    if(choice.upgrade){
      const indices=s.deck.map((_,i)=>i).filter(i=>s.deck[i]<100)
      for(const i of sample(s,indices,choice.upgrade)){
        s.deck[i]+=100
        log(s,'强化「'+card(s.deck[i]).name+'」。')
      }
    }
    if(choice.remove)s.phase='remove'
    else next(s)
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
    case 'pass':
      if(action==='ascend')ascend(s)
      else if(action==='finish'&&s.floor===30)s.phase='won'
      break
    case 'route':if(action==='enter'&&s.route[s.floor-1][i])enter(s,s.route[s.floor-1][i]);break
    case 'battle':
      if(action==='play')play(s,i)
      if(action==='end')end(s)
      break
    case 'reward':
      if(action==='take'&&s.offer[i]!==undefined) {
        const [chosen]=s.offer.splice(i,1)
        s.deck.push(chosen);log(s,'收下「'+card(chosen).name+'」。')
        if((s.picks??1)>1)s.picks--
        else next(s)
      }else if(action==='skip'&&!has(s,29))next(s)
      break
    case 'event':
      if(action==='event'&&(i===0||i===1))resolveEvent(s,i)
      else if(action==='leave'&&!eventAllowed(s,0)&&!eventAllowed(s,1))next(s)
      break
    case 'rest':
      if(action==='rest'){heal(s,restGain(s));next(s)}
      if(action==='upgrade'&&s.deck.some(id=>id<100))s.phase='upgrade'
      break
    case 'shop': {
      if(action==='leave'){next(s);break}
      const item=s.stock[i]
      const blood=action==='barter'
      if(!item||item.sold)break
      if(blood){
        if(!has(s,25)||!['card','relic'].includes(item.kind)||s.hp<=Math.ceil(item.price/4))break
      }else if(action!=='buy'||s.cash<item.price)break
      if(item.kind==='remove') {
        if(s.deck.length>3)s.phase='remove'
        break
      }
      if(item.kind==='heal'&&s.hp===s.max)break
      item.sold=true
      if(blood)s.hp-=Math.ceil(item.price/4)
      else s.cash-=item.price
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
        if(!canRemove(s,i))break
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
