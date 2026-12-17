import {stain,polluted,modifiers,hash,sideRoom,rooms,goldFor,chapterHeal,inverted,phaseChange,hasTrait,surcharge,detach,isAttack} from './ascension.js'
import {owners,partner,careers,awakenings} from './careers.js'
import {professionState,jobAction,careerEffect,followers,infuse,borrow} from './profession.js'
import {baseId,cardIndex,upgraded,extraCards,additions,extraRelics,encounters,eventText,schoolOf,rarity,relicTier} from './expansion.js'
import {keepers,keeperOf,chapter,bonus,adjustDamage,guard,recover} from './keepers.js'
import {battleEvent} from './combat-events.js'
import {branchChapter,enterRoute,hasBranches,routeVersion} from './routes.js'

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
  battleEvent(s,'note',{line})
}
export const cards=[
  ['直击',1,'hit',6,10,'造成 # 点伤害'],
  ['格挡',1,'guard',6,10,'获得 # 点护甲'],
  ['掷骰子',1,'coin',13,19,'判定成功造成 # 点伤害，失败造成 2 点'],
  ['出老千',0,'fix',1,2,'接下来 # 次判定必胜'],
  ['复读姬的加演',0,'draw',2,3,'失去 1 点生命，抽 # 张牌'],
  ['重击',2,'hit',16,23,'造成 # 点伤害'],
  ['突袭',0,'hit',4,7,'造成 # 点伤害'],
  ['铁皮人的铁幕',2,'guard',15,22,'获得 # 点护甲'],
  ['侧闪',0,'guard',4,7,'获得 # 点护甲'],
  ['卸力',1,'weak',1,2,'敌人接下来 # 回合攻击减半'],
  ['看穿',1,'mark',2,3,'敌人易伤 # 回合，受攻击伤害增加一半'],
  ['底气',1,'power',3,5,'本场力量 +#，每段攻击都加成'],
  ['回旋击',1,'rush',6,10,'抽 1 张牌，造成 # 点伤害。本场洗过牌则多造成 4 点'],
  ['守势',1,'cover',5,9,'获得 # 点护甲，抽 1 张牌'],
  ['孤注一掷',2,'allIn',26,36,'判定成功造成 # 点伤害，加注成功再加 16 点，失败仅造成 2 点'],
  ['小赌怡情',0,'coin',7,11,'判定成功造成 # 点伤害，失败造成 2 点'],
  ['血性反扑',1,'hurt',9,14,'造成 # 点伤害，本回合失去过生命则翻倍'],
  ['赌狗的自信',0,'bet',2,3,'判定成功获得 # 点能量，失败失去 4 点生命'],
  ['双倍奉还',1,'return',5,10,'造成 # 点伤害，额外造成上回合敌人进攻所致生命损失的两倍，额外最多 24 点'],
  ['全力一击','X','all',9,13,'耗尽能量，每点造成 # 点伤害'],
  ['盾击',1,'armor',8,12,'造成 # 加上当前护甲的伤害'],
  ['风中残烛',1,'low',9,13,'造成 # 点伤害，生命不超过一半时翻倍'],
  ['破釜沉舟',0,'double',1,2,'清空护甲，接下来 # 次攻击牌伤害翻倍'],
  ['拆台',1,'shatter',8,13,'清除敌方护甲，造成 # 点伤害'],
  ['燃血',0,'debt',2,3,'失去 3 点生命，获得 # 点能量'],
  ['血刃',0,'blood',10,15,'失去 2 点生命，造成 # 点伤害'],
  ['换手',1,'cycle',3,5,'弃掉其余手牌，每张获得 1 点护甲（最多 5 点），抽 # 张牌'],
  ['震慑',2,'stun',7,13,'造成 # 点伤害，跳过敌人本次行动'],
  ['最后通牒',2,'finish',14,20,'造成 # 点伤害，敌方生命不超过三成时翻倍'],
  ['鸿运当头',1,'lucky',4,7,'本场每次判定成功获得 # 点护甲'],
  ['淬毒',1,'poison',4,7,'施加 # 层中毒。敌人行动前按层数失去生命，随后减 1 层'],
  ['明天iys 的浓缩毒液',1,'interest',3,6,'使中毒层数翻倍（最多增加 8），再追加 # 层'],
  ['空城计',1,'shell',11,17,'获得 # 点护甲，弃掉最左侧手牌'],
  ['攻守兼备',1,'bargain',6,9,'获得 # 点护甲，并造成等量基础伤害'],
  ['压制',2,'mute',12,17,'造成 # 点伤害，敌人本回合攻击减半'],
  ['藏牌',1,'reserve',1,2,'下一回合额外获得 # 点能量和 1 张牌'],
  ['虹夏的三连拍',2,'rain',4,6,'造成 3 次 # 点伤害。本回合此前已出至少两张牌，每次多造成 2 点'],
  ['连击收尾',1,'chain',4,7,'造成 # 点伤害，本回合此前每出一张牌再加 4 点，最多加 24 点'],
  ['随机应变',1,'safe',9,14,'判定成功获得 # 点护甲，失败抽 2 张牌'],
  ['逆风局',0,'risk',5,9,'造成 # 点伤害，敌人准备进攻时再加 4 点'],
  ...additions,
  ...extraCards,
]
const cardOwner=id=>owners.get(baseId(id))??cards[cardIndex(id)][9]
export const cardIds=cards.map((_,i)=>i+100*Math.floor(i/100))
const checks={chipAll:1,doubleBet:1,redBlack:1,grandPrize:2,coin:1,allIn:1,bet:1,safe:1,hedge:1,jackpot:3,luckDraw:1}
const penalties={96:'失去 5 点生命，无视护甲',97:'下回合少抽 2 张',98:'下回合能量 −1',99:'下回合少抽 1 张，抵消前 8 点护甲（含留甲）'}
export function card(id){
  if(stain(id)){
    const [name,cost,desc]=polluted[id-600]
    const text=desc+'。打出后本场移除。'
    return {name,cost,template:text,text,type:'pollution',v:0,base:0,checks:0,rarity:'诅咒',school:'污染',tag:'消耗',pollution:true,exhaust:true}
  }
  const [name,cost,type,a,b,desc,tag]=cards[cardIndex(id)],v=upgraded(id)?b:a
  const exhaust=tag==='消耗'||tag==='能力'||['fix','power','double','bet','debt','stun','lucky','reserve'].includes(type)
  const penalty=penalties[baseId(id)]
  const template=desc+'。'+(penalty?'入手即附身，回合末反噬 · '+penalty+'。':'')+(exhaust?'打出后本场移除。':'')
  return {penalty,owner:cardOwner(id),partner:partner[baseId(id)],checks:checks[type]||0,school:schoolOf(id),rarity:rarity(id),tag:tag||(exhaust?'消耗':''),name:name+(upgraded(id)?'⁺':''),cost,type,v,exhaust,base:a,template,text:template.replace('#',v)}
}
export const relics=[
  ['磨平的硬币','开战获得 1 次必胜。加注时保留必胜。'],
  ['52D 的发卡','每场首次致命伤时保留 1 点生命。'],
  ['禁言套餐','敌人第一次进攻少造成 6 点伤害。'],
  ['旧账本','每次战斗胜利多得 12 枚金币。'],
  ['过期会员卡','商店所有价格打七折，向上取整。'],
  ['风祝的祈愿绳','普通判定成功率提升到 70%，加注胜率提高 20 个百分点。'],
  ['陈年聊天记录','每回合多抽 1 张牌。'],
  ['大肥鱼的加餐券','战斗胜利后恢复 4 点生命。'],
  ['小呆太帅的碎镜','每回合首次攻击伤害增加 4。'],
  ['后门钥匙','每场第一回合多 1 点能量。'],
  ['青承的石匣','战斗开始获得 10 点护甲。'],
  ['乌鸦羽毛','判定失败获得 8 点护甲。'],
  ['红色骰子','每回合首次判定成功后，本场力量增加 1。'],
  ['铁甲小宝的备用电池','每逢第 3、6、9… 回合，多 1 点能量。'],
  ['老千的袖扣','战斗开始额外获得 1 次必胜。'],
  ['明天iys 的毒针','用牌施加中毒时额外增加 2 层。'],
  ['破损的盾牌','每回合开始获得 3 点护甲。'],
  ['空酒瓶','生命不超过一半时攻击伤害增加 3。'],
  ['拳套','战斗开始获得 2 点力量。'],
  ['Earthcat 的软枕','休息时额外恢复 12 点生命。'],
  ...extraRelics,
  ['断裂的獠牙','每场首次以半血或更低开始回合时，获得 1 能量并抽 1 张。'],
  ['旧王印','每场开战获得 5 护甲。'],
  ['琥珀瓶','每场开战预装一瓶火焰。'],
  ['铅封','每场首道附身获得 5 甲。'],
  ['假底礼帽','每回合首次袖藏获得 1 甲。'],
  ['摆渡钱','开战多得 1 魂，升格 7 起额外召唤一只傀儡。'],
  ['破碎的命运之轮','获得筹码与兑换能力。奖励有机会出现赌徒牌。'],
  ['裂隙王冠','开战获得 2 力量与 1 能量。'],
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
  ['无主的发卡','镜子里的人伸出手，指尖夹着一枚发卡。','交出 8 点生命，换取一件遗物','拿走 18 枚金币'],
  ['地下诊所','医生把账单压在一瓶药下面。','支付 25 枚金币，恢复 24 点生命','免费包扎，恢复 6 点生命'],
  ['典当行','柜台里摆着你从未见过的童年玩具。','交出 7 点生命，得到 55 枚金币','强化一张牌'],
  ['无声的牌局','一桌人没有一个开口。纸条上写着「选一边」。',{card:3},{card:14}],
  ['末班渡船','江晏把桨横在船头。「船票三十，送你一件河里捞来的宝贝。」','支付 30 枚金币，获得一件遗物','步行，恢复 8 点生命'],
  ['长安的落叶','随叶落长安拾起一片叶子。「写下不想再见的牌，让风带走吧。」','绕道，移除一张牌','原地等候，恢复 12 点生命'],
  ['遗忘之井','投进去的东西永远不会回来。','移除一张牌','捞走 23 枚金币'],
  ['同行者','陌生人愿意和你分享他最好的底牌。',{card:25},{card:30}],
  ['结城理的第十三响','钟声响了十二下，结城理按住分针。「多出来的这一小时，借你了。」','睡上一小时，恢复 15 点生命','练一小时牌，强化一张牌'],
  ['生死签','左手是命，右手是钱。','生命上限 +6，并恢复 6 点','拿走 38 枚金币'],
  ...encounters,
]
// 延迟到登上下一章时才生成路线，保留旧版存档和首章的发牌顺序。
// 职业以固定字符串写入存档，列表排序不影响旧局。战斗天赋与遗物共用触发器。
export const roles=[{
  // Pamela Colman Smith, Rider–Waite–Smith, public domain. Resized from
  // https://commons.wikimedia.org/wiki/File:RWS_Tarot_10_Wheel_of_Fortune.jpg
  id:'gambler',name:'赌徒',arcana:'X',tarot:'命运之轮',art:'wheel-of-fortune.webp',hp:78,cash:36,deck:[0,0,1,1,1,2,3,4,40,43],signature:[14,17,42,43,216,217,218,219,224,225,226,82,83],items:[0],
  motto:'骰子落地之前，我还有一手。',
  tip:'先出「出老千」攒到两次必胜，再加注打「满堂彩」。押中第一枚，后两枚就稳了。',
  talent:{name:'留一手',when:'firstFail',stat:'block',n:4,text:'每战 3 枚筹码起手，上限 30。自然判定成功得 2 枚，加注成功得 3 枚。每回合可用 6 枚换 2 次必胜，或 8 枚换 1 能量。首手优先摸到判定牌。每回合可加注一次，下一次判定跳过必胜和骰盅。赢则获得 1 能量并抽 1 张，输则失去至多 2 枚筹码，下回合少抽 1 张，敌人本回合若进攻则攻击 +3。每场首败获得 4 护甲。'},
},{
  // Pamela Colman Smith, Strength (1909), public domain.
  // https://commons.wikimedia.org/wiki/File:RWS_Tarot_08_Strength.jpg
  id:'berserker',name:'狂战士',arcana:'VIII',tarot:'力量',art:'strength.webp',hp:100,cash:24,
  deck:[0,0,0,1,1,1,202,220,221,16],signature:[48,50,51,203,220,221,222,223],items:[80],
  motto:'你听见的不是鼓声。是我的心跳。',
  tip:'打出「撕裂」攒够 4 血怒。先狂击再打「血性反扑」，或饮血后用「浴血奋战」补牌。',
  talent:{name:'沸腾之血',text:'不超过半血时每段攻击 +1，不超过四分之一时改为 +2。首手优先摸到「撕裂」。主动失去 1 生命积 1 血怒，上限 12。每回合可花 4 点让本回合下次攻击 +7，或按本回合实际攻击伤害的三分之一饮血（每场一次，最多 3 点且不超过主动失血量）。'},
},...careers]
const byName=name=>cardIds.find(id=>cards[cardIndex(id)][0]===name)
for(const job of roles){
  if(job.id==='reaper')job.deck=[...job.deck,...['白骨哨','招魂幡','守墓','送终'].map(byName)]
  job.signature??=cardIds.filter(id=>cardOwner(id)===job.id&&!partner[id])
}
export const roleOf=s=>roles.find(r=>r.id===s.role)??roles[0]
// 两个职业的旧档按原牌用途换成公共牌，保留强化等级。奇遇展示和入牌用同一映射。
const replacements={82:6,83:12,84:5,85:21,86:73,87:57,88:72,212:203,213:36,
  216:40,217:42,218:43,219:41,220:25,221:13,222:51,223:21,224:19,225:17,226:5}
const banker=s=>s.role==='gambler'||s.items.includes(86)
export function native(s,id){
  const owner=cardOwner(id)
  return !owner||owner===s.role||partner[baseId(id)]===s.role
}
export function allowed(s,id){
  if(stain(id))return true
  return native(s,id)||s.borrowed?.includes(baseId(id))||cardOwner(id)==='gambler'&&banker(s)
}
const alternatives={3:62,14:5,25:6,30:10,68:13,70:19,72:11,74:34,58:35,60:10,86:13,88:11}
export function eventCard(s,id){
  if(native(s,id))return id
  const replacement=replacements[baseId(id)]
  const fallback=alternatives[baseId(id)]??(card(id).text.includes('护甲')?13:5)
  return (replacement!=null&&native(s,replacement)?replacement:fallback)+(upgraded(id)?100:0)
}
function restoreCurrency(s){
  // cash 沿用原存档金额；筹码仅属于当场战斗。读档不能重置零余额。
  const f=s.fight
  if(f){
    f.chips??=banker(s)&&s.phase==='battle'?limits.startChips:0
    f.dividends??=0
  }
  const swap=ids=>ids.map(id=>allowed(s,id)?id:eventCard(s,id))
  if(f){
    for(const [key,value] of Object.entries(professionState()))f[key]??=value
    f.stashed??=0;f.redPower??=0;f.bonusDraw??=0
    for(const slot of f.sleeve)if(!allowed(s,slot.id))slot.id=eventCard(s,slot.id)
  }
  s.deck=swap(s.deck)
  if(s.offer)s.offer=swap(s.offer)
  if(f){
    for(const key of ['hand','pile','discard'])f[key]=swap(f[key])
    if(!banker(s)&&f.profit){f.forge+=f.profit;f.profit=0}
  }
  const replaceRelic=id=>!banker(s)&&relics[id][2]?.when==='pay'?(id===46?45:75):id
  s.items=s.items.map(replaceRelic)
  for(const item of s.stock||[]){
    if(item.kind==='card'&&!allowed(s,item.id))item.id=eventCard(s,item.id)
    if(item.kind==='relic')item.id=replaceRelic(item.id)
  }
}
export function restore(s){
  s.role??='gambler'
  s.trophies??=[]
  s.seals??=0
  if(s.fight&&!s.fight.triggered)initFight(s.fight)
  restoreCurrency(s)
  if(s.fight){
    s.fight.exchanges??=Number(!!s.fight.exchanged)
    // 兼容旧版多张同名能力叠加后的战斗存档。
    s.fight.pact=Math.min(s.fight.pact||0,card(191).v)
    s.fight.fortune=Math.min(s.fight.fortune||0,card(146).v)
    s.fight.scrap=Math.min(s.fight.scrap||0,card(179).v)
    s.fight.profit=Math.min(s.fight.profit||0,card(188).v)
  }
  if(s.fight&&!s.fight.haunts)s.fight.haunts=s.fight.hand.filter(id=>!stain(id)&&rarity(id)==='诅咒')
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
    heal(s,chapterHeal(s))
  }else{
    // 新分岔和每日路线使用独立的章节种子。旧普通局沿用当时的随机序列。
    const prior=s.seed
    const fixed=s.daily||hasBranches(s)
    if(fixed)s.seed=hash(s.initialSeed,floor)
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
    if(fixed)s.seed=prior
    if(s.level!=null)s.route[floor+6].push(sideRoom(s.initialSeed,floor+7))
    if(hasBranches(s))branchChapter(s,floor,events.length)
    heal(s,chapterHeal(s))
  }
  next(s)
}
export const paths=[
  {name:'原初',tip:'生命上限与初始生命 +14，狂战士额外强化一张直击'},
  {name:'铁棘',cards:[20,8],tip:'完全挡下进攻时反伤 3 点'},
  {name:'毒爆',cards:[30,56],tip:'每回合首次主动施毒多 2 层'},
  {name:'追击',cards:[6,12],tip:'每回合第三次攻击首段 +2'},
  {name:'冰封',cards:[0,27],tip:'震慑同时获得 3 点护甲'},
  {name:'召唤',cards:[13,8],tip:'纸鸦每回合末啄击 2 点，最多 2 次'},
  {name:'弃牌',cards:[26,32],tip:'每回合首次主动弃牌获得 5 甲'},
  {name:'血祭',cards:[47,0],tip:'每回合首次主动失血获得 1 甲'},
  {name:'咒契',cards:[96,89],tip:'带着诅咒开战时获得 3 点力量'}
]
export function create(seed,role='gambler',path=0,level=0,inverse=false,mapVersion=routeVersion){
  const r=roleOf({role})
  const s={version:1,level,inverse,initialSeed:seed,trophies:[],seals:0,seed,role:r.id,hp:r.hp,max:r.hp,cash:r.cash,floor:1,deck:[...r.deck],items:[...r.items],log:[],wins:0,phase:'route'}
  if(path===0){
    if(s.role==='berserker')s.deck[s.deck.indexOf(0)]+=100
    s.max+=14
    s.hp=s.max
  }else if(paths[path]?.cards){
    s.path=path
    s.deck.splice(s.deck.indexOf(0),1,paths[path].cards[0])
    s.deck.splice(s.deck.indexOf(1),1,paths[path].cards[1])
  }
  if(level>=8){s.max-=5;s.hp=s.max}
  s.deck=s.deck.map(id=>eventCard(s,id))
  s.route=Array.from({length:10},(_,i)=>{
    const fight={kind:'fight',id:roll(s,8)},event={kind:'event',id:roll(s,events.length)}
    if(i===4||i===9)return [{kind:'boss',id:i===4?11:12}]
    if(i===6&&seed%3===0)return [fight,event,{kind:'elite',id:mirror}]
    if(i===3||i===8)return [{kind:'rest'},{kind:'shop'}]
    if(i===0)return sample(s,[0,1,2,3],2).map(id=>({kind:'fight',id}))
    if(i===2||i===7)return [{kind:'elite',id:8+roll(s,3)},event,{kind:'shop'}]
    if(i===5&&seed%4===0)return [fight,{kind:'thief'}]
    return [fight,event]
  })
  s.route[1].push(sideRoom(seed,2))
  if(hasBranches({mapVersion})){
    s.mapVersion=mapVersion
    s.routeVisits=[]
    branchChapter(s,0,events.length)
  }
  log(s,'门票已撕开。你带着 '+s.cash+' 枚金币走入地狱赌城。')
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
// 旧档中的敌人编号固定，新遭遇追加在名录末尾。
const mirror=foes.length
foes.push(['镜中人 · 逆影',62,[9,-10,15,13]])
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
export function preview(s,id,room){
  const copy=structuredClone({...s,moves:undefined})
  enter(copy,room??{kind:id>=11&&id<62?'boss':'fight',id,...(id>=14&&id<62?{keeper:id-14}:{})})
  return '生命 '+copy.fight.hp+' · 首回合'+intent(copy).text
}
export function roomName(r){
  if(r.special)return rooms[r.special][0]+' · '+foes[r.id][0]
  if(rooms[r.kind])return rooms[r.kind][0]
  if(r.kind==='thief')return '命运的窃贼'
  return r.kind==='event'?events[r.id][0]:r.kind==='shop'?'夜市摊位':r.kind==='rest'?'麦麦的炉边客栈':foes[r.id][0]
}
const has=(s,i)=>s.items.includes(i)&&s.fight?.sealed!==i
export const limits={turnHeal:6,heal:10,block:28,retain:15,energy:10,reserve:3,shuffles:2,passiveDebt:10,startChips:3,chips:30}
export const healRoom=f=>Math.max(0,Math.min(limits.turnHeal-(f.turnHeal||0),(f.healLimit??limits.heal)-(f.healed||0)))
function heal(s,n){
  const gain=restoreHp(s,n)
  log(s,'恢复 '+gain+' 点生命。')
}
function restoreHp(s,n){
  const f=s.phase==='battle'&&s.fight?.hp>0?s.fight:null
  if(s.room?.special==='arena')return 0
  if(f&&inverted(s,'berserker'))n=Math.floor(n/2)
  const gain=Math.min(s.max-s.hp,n,f?healRoom(f):Infinity)
  if(gain&&f&&hasTrait(f,'贪食'))f.armor+=4
  if(f){f.healed=(f.healed||0)+gain;f.turnHeal=(f.turnHeal||0)+gain}
  s.hp+=gain
  return gain
}
function chooseRelic(s){
  const pool=relics.flatMap((_,id)=>{
    if(id===87)return []
    if(id===86&&(banker(s)||roll(s,4)!==0))return []
    if(!banker(s)&&([5,11,12,14,26].includes(id)||['fail','success','firstFail'].includes(relics[id][2]?.when)))return []
    if(has(s,id)||relicTier(id)==='初始'||!banker(s)&&relics[id][2]?.when==='pay')return []
    const weight={稀有:2,罕见:4,普通:6}[relicTier(id)]
    return Array(weight).fill(id)
  })
  return pool[roll(s,pool.length)]
}
// 前两格限本职业，第三格给公共或双职业牌。破碎轮盘只能替换第三格。
function offer(s,elite=false){
  const themes=s.deck.map(schoolOf).filter(name=>name!=='通用')
  const focus=themes.length?themes[roll(s,themes.length)]:null
  const result=[]
  const job=roleOf(s)
  const wheel=has(s,86)&&roll(s,3)===0
  for(let i=0;i<3;i++){
    const pool=[]
    for(const id of cardIds){
      if(id<2||result.includes(id)||rarity(id)==='诅咒')continue
      const owner=cardOwner(id)
      if(i<2){
        if(owner!==s.role||partner[id])continue
        if(i===1&&s.wins%3===1&&!job.signature.includes(id))continue
      }else if(wheel?owner!=='gambler':owner&&(!partner[id]||!native(s,id)))continue
      let weight={普通:6,罕见:4,稀有:elite?6:2}[rarity(id)]
      if(i===0&&schoolOf(id)===focus)weight*=3
      if(i===2&&partner[id])weight*=elite?8:4
      for(let j=0;j<weight;j++)pool.push(id)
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
const hpAfterHit=(hp,n,hasRescue)=>hp>n?hp-n:hasRescue?1:0
function hurt(s,n){
  const f=s.fight
  if(n>0)f.hurt=true
  const immortal=s.awake==='不死之躯'&&!f.immortal
  const next=hpAfterHit(s.hp,n,immortal||has(s,1)&&!f.revived)
  if(s.hp<=n&&immortal){
    f.immortal=true;f.block=Math.min(limits.block,f.block+15)
    log(s,'不死之躯 · 保留 1 生命，获得 15 甲。')
  }else if(s.hp<=n&&next){
    f.revived=true
    log(s,'发卡裂开，保住最后 1 点生命。')
  }
  s.hp=next
  if(!s.hp){f.chips=0;s.phase='lost'}
  if(n)battleEvent(s,'life')
}
// 在每个时间点先做标记，再执行抽牌等效果，避免洗牌与弃牌互相递归。
function fire(s,when){
  const f=s.fight
  if(f.triggered[when])return
  f.triggered[when]=true
  const talent=roleOf(s).talent
  if(talent)apply(talent,talent.name)
  for(const id of s.items)if(has(s,id))apply(relics[id][2],relics[id][0])
  for(const id of s.trophies)apply(keepers[id].effect,keepers[id].item)
  function apply(effect,name){
    if(effect?.when!==when)return
    const {stat,n}=effect
    if(stat==='draw')draw(s,n)
    else if(stat==='cash')s.cash+=n
    else if(stat==='heal'){
      const gain=restoreHp(s,n)
      log(s,name+' · '+(gain?'生命 +'+gain+'。':'生命或治疗额度已满。'))
      return
    }
    else if(stat==='poison'){
      // 被动中毒不应单独滚到击杀关主。主动卡牌、主动弃牌等效果仍走各自结算。
      const gain=Math.min(n,limits.passiveDebt-(f.passiveDebt||0))
      if(!gain)return
      f.passiveDebt=(f.passiveDebt||0)+gain
      f.poison+=gain
      log(s,name+' · 敌方中毒 +'+gain+'（被动 '+f.passiveDebt+'/'+limits.passiveDebt+'）。')
      return
    }
    else f[stat]+=n
    log(s,name+' · '+effect.text.split('，').at(-1))
  }
}
export const hexCount=s=>s.deck.filter(id=>rarity(id)==='诅咒').length+(s.fight?.extraHex??0)
function charge(s,n){
  const f=s.fight
  if(s.path===2&&!f.triggered.debt)f.poison+=2
  f.poison+=n+(has(s,15)?2:0)+(has(s,22)?Math.floor(n/2):0)
  if(s.role==='alchemist')infuse(s,0)
  f.charged=true
  fire(s,'debt')
}
function winChips(s,n){
  const f=s.fight
  if(!banker(s))return 0
  if(inverted(s,'gambler'))n*=2
  const gain=Math.min(n,limits.chips-f.chips)
  f.chips+=gain
  if(gain)log(s,'筹码 +'+gain+'，现有 '+f.chips+' 枚。')
  return gain
}
function pay(s,n){
  const f=s.fight
  if(!banker(s)||n<=0||f.chips<n)return false
  f.chips-=n
  log(s,'支付 '+n+' 枚筹码，剩余 '+f.chips+' 枚。')
  if(f.dividends<3&&f.profit){f.block+=f.profit;f.dividends++}
  fire(s,'pay')
  return true
}
export function furyPower(s){
  return s.role==='berserker'?(s.inverse?2:1)*(s.hp*4<=s.max?2:s.hp*2<=s.max?1:0):0
}
export function canExchange(s,action){
  const f=s.fight
  if(s.phase!=='battle'||!banker(s)||f.exchanged||f.used>=24)return false
  return action==='buyFix'?f.chips>=6:action==='buyEnergy'&&f.chips>=8&&f.energy+(f.paid||0)<limits.energy
}
function exchange(s,action){
  const f=s.fight
  if(!canExchange(s,action)||!pay(s,action==='buyFix'?6:8))return
  f.exchanges=(f.exchanges||0)+1
  f.exchanged=s.awake!=='赌场大亨'||f.exchanges>=2
  if(action==='buyFix'){f.fix+=2;log(s,'买通荷官 · 获得 2 次必胜。')}
  else {f.energy++;log(s,'金钱万能 · 能量 +1。')}
  capResources(f)
}
function gainFury(s,n){
  if(s.role==='berserker')s.fight.fury=Math.min(12,s.fight.fury+n)
}
export function drainGain(s){
  const f=s.fight
  if(f.drained||s.room?.special==='arena')return 0
  const raw=Math.min(3,Math.floor((f.damageDone||0)/3),f.bled)
  return Math.min(inverted(s,'berserker')?Math.floor(raw/2):raw,healRoom(f),s.max-s.hp)
}
export const burstDamage=s=>s.awake==='嗜血之王'?11:7
function spendFury(s,healInstead){
  const f=s.fight
  const gain=drainGain(s)
  const price=!healInstead&&s.awake==='嗜血之王'?3:4
  if(s.role!=='berserker'||(f.fury||0)<price||f.spent||healInstead&&!gain)return
  f.fury-=price
  f.spent=true
  if(healInstead){
    f.drained=true
    log(s,'饮血 · 消耗 4 血怒。')
    heal(s,s.inverse?gain*2:gain)
  }else{
    f.burst=burstDamage(s)
    log(s,'狂击 · 消耗 '+price+' 血怒，下次攻击额外伤害 +'+f.burst+'。')
  }
}
function bleed(s,n){
  const f=s.fight
  const prior=f.bled
  const before=s.hp
  hurt(s,n)
  if(!s.hp)return
  f.bled+=before-s.hp
  gainFury(s,before-s.hp+(!f.triggered.loss&&f.frenzy||0))
  if(!f.triggered.loss&&before>s.hp){
    if(s.awake==='嗜血之王')gainFury(s,2)
    if(s.awake==='猩红暴君')f.echoHit=true
  }
  if(s.path===7&&!f.triggered.loss)f.block++
  f.block+=f.painPower
  if(has(s,23))draw(s,Math.floor(f.bled/3)-Math.floor(prior/3))
  fire(s,'loss')
}
const knife=byName('飞刀')
function discard(s,n){
  const f=s.fight
  const removed=detach(f,0,n)
  if(!removed.length)return
  if(s.path===6&&!f.dropped)f.block+=5
  const prior=f.dropped
  f.dropped+=removed.length
  f.poison+=f.scrap*Math.min(removed.length,Math.max(0,3-prior))
  for(const id of removed){
    if(baseId(id)===80)f.block+=5
    if(baseId(id)===81)f.poison+=3
  }
  const knives=removed.filter(id=>baseId(id)===knife).length
  const flowers=s.awake==='飞花'?4*Math.min(removed.length,Math.max(0,3-prior)):0
  f.hp=Math.max(0,f.hp-knives*5-flowers)
  f.discard.push(...removed)
  battleEvent(s,'discard',{ids:removed})
  if(s.gift===5&&!prior)draw(s,1)
  fire(s,'discard')
}
// 附身独立于手牌。弃牌、出牌或净化后本次反噬仍在，重新入手会再次附身。
function receive(s,id){
  const f=s.fight
  if(f.hand.length<12)f.hand.push(id)
  else f.discard.push(id)
  battleEvent(s,'draw',{id})
  if(stain(id)){
    if(id===603&&f.hand.length>1)f.confusion=roll(s,f.hand.length-1)
    return
  }
  if(rarity(id)!=='诅咒')return
  if(has(s,83)&&!f.cursesDrawn)f.block+=5
  if(s.awake==='以咒养咒')f.block+=6
  f.cursesDrawn++
  f.haunts.push(id)
  log(s,card(id).name+'附身 · 回合末反噬 · '+card(id).penalty+'。')
}
function draw(s,n){
  const f=s.fight
  for(let i=0;i<n&&f.hand.length<12;i++){
    if(!f.pile.length&&f.discard.length){
      if(f.turnShuffles>=limits.shuffles)break
      f.turnShuffles=(f.turnShuffles||0)+1
      f.pile=sample(s,f.discard,f.discard.length)
      f.discard=[]
      f.shuffles++
      battleEvent(s,'shuffle')
      if(f.whirl&&!f.triggered.shuffle){f.block+=f.whirl;f.discount++}
      if(has(s,27)&&!f.triggered.shuffle)f.energy++
      fire(s,'shuffle')
    }
    if(!f.pile.length||f.hand.length>=12)return
    receive(s,f.pile.pop())
  }
}
function initFight(f){
  return Object.assign(f,{...professionState(),triggered:{},fury:0,bled:0,dropped:0,shuffles:0,discount:0,carry:0,painPower:0,
    successes:0,failures:0,fortune:0,installment:0,retain:0,whirl:0,forge:0,scrap:0,profit:0,pact:0,cursesDrawn:0,haunts:[]})
}
export function debtCost(s,i){
  const f=s.fight,debt=f.debts[i]
  const first=i===0||f.debts[i-1].due!==debt.due
  const waived=s.awake==='拒付'&&first&&!(debt.due===f.turn&&f.triggered.waived)
  return debt.n-Number(waived)
}
function turn(s){
  const f=s.fight
  f.turn++
  f.freeIndex=f.confusion=-1
  f.unbound=false
  f.judged=0
  if(hasTrait(f,'狂躁')&&f.turn>1&&f.turn%3===1)f.power+=2
  if(hasTrait(f,'审判'))f.judge=hash(s.initialSeed,s.floor,f.turn)%2?'攻击':'非攻击'
  if(f.id===12&&s.level>=5){
    if(f.turn%3===0)f.bet=true
    if(f.stage&&f.turn===f.switchAt){f.rule=f.rule%3+1;f.switchAt+=2}
  }
  if(f.sealed!=null&&f.turn>=f.release)delete f.sealed
  if(f.collect===f.turn){
    f.pledge=sample(s,s.items.filter(id=>id!==86),3)
    f.collect+=2
  }
  if(f.finalTurn){f.power+=2;f.str+=2;f.healLimit=Math.max(0,f.healLimit-2)}
  f.jobUsed=f.echoHit=false
  f.thorn=f.redPower=f.bonusDraw=f.stashed=0
  f.hurt=false
  f.triggered={}
  f.dividends=0
  f.exchanged=false;f.exchanges=0
  f.turnHeal=0
  // 开局随机数的快照决定这回合公开的加注概率，查看概率和撤销不消耗随机数。
  f.overbet=0
  f.tableOdds=[25,50,75][(Math.imul(s.seed,2654435761)>>>0)%3]
  f.turnShuffles=0
  f.paid=0
  f.damageDone=0
  f.burstUsed=false
  f.spent=false
  f.burst=0
  f.raising=false
  f.fortuneProcs=0
  f.wagerResult=''
  f.lastCheck=''
  f.dropped=f.discount=f.attacks=f.free=f.used=0
  f.charged=f.wounded=false
  if(f.id===mirror)f.armor+=Math.min(10,f.block)
  f.armor+=guard(f,activeKeeper(s))
  let hold=0
  if(s.role==='sentinel'){
    if(s.inverse)hold=Math.min(limits.retain,f.block)
    else if(!f.stance)hold=Math.floor(f.block/2)
    if(!f.stance&&s.awake==='不落王城'){
      hold=Math.max(hold,Math.min(8,f.block))
      if(s.inverse&&hold)hold+=5
    }
    hold=Math.min(hold,limits.retain)
  }
  const keep=Math.max(hold,Math.min(limits.retain,Math.floor(f.block*(f.bastion||0)/100)),has(s,24)?Math.min(15,Math.floor(f.block/2)):0,Math.min(f.retain,f.block||0))
  if(f.turn>1&&keep<f.block)battleEvent(s,'guardReset',{keep})
  f.block=(keep||0)+(has(s,16)?3:0)+(f.turn===1&&has(s,10)?10:0)+f.pact*Math.min(3,hexCount(s))
  if(s.gift===2)f.block+=2
  if(f.turn===1){
    if(s.awake==='赌场大亨')winChips(s,2)
    if(has(s,81))f.block+=5
    if(has(s,82))f.mix.push(1)
    if(has(s,85)){
      f.souls++
      if(s.level>=7)f.army.push({kind:2,life:2})
    }
    if(s.gift===0)f.fix++
    if(s.gift===4)f.str+=Math.min(3,hexCount(s))
  }
  f.scorch=f.nextScorch||0
  f.nextScorch=0
  f.retain=0
  f.poison+=f.installment
  f.energy=3+Number(!!f.finalTurn)+(f.turn===1&&has(s,9)?1:0)+(has(s,13)&&f.turn%3===0?1:0)+f.reserve
  if(has(s,20)&&!s.cash)f.energy++
  if(has(s,28))f.energy+=f.turn===1?3:f.turn<=4?-1:0
  f.energy=Math.max(0,f.energy-(f.energyDrain||0))
  f.energyDrain=0
  while(f.debts.length&&f.debts[0].due<=f.turn){
    const due=debtCost(s,0)
    f.debts.shift()
    f.triggered.waived=true
    const paid=Math.min(due,f.energy)
    f.energy-=paid
    log(s,'偿债 · 支付 '+paid+' 能量，损失 '+4*(due-paid)+' 生命。')
    if(due>paid)hurt(s,4*(due-paid))
    if(!s.hp)return
  }
  const count=Math.max(1,5-Number(!!inverted(s,'magician'))+Number(s.gift===0&&f.turn===1)+(has(s,6)?1:0)+f.carry)
  battleEvent(s,'turn')
  f.reserve=f.carry=0
  if(f.turn===1&&roleOf(s).id==='gambler'&&!f.pile.slice(-count).some(id=>card(id).checks)){
    const pos=f.pile.findLastIndex(id=>card(id).checks)
    if(pos>=0)f.pile.push(...f.pile.splice(pos,1))
  }
  if(f.turn===1&&s.role==='berserker'&&!f.pile.slice(-count).some(id=>baseId(id)===220)){
    const pos=f.pile.findIndex(id=>baseId(id)===220)
    if(pos>=0)f.pile.push(...f.pile.splice(pos,1))
  }
  draw(s,count)
  if(f.pollutes&&f.turn%3===1&&f.turn<=10){
    const id=600+hash(s.initialSeed,s.floor,f.turn)%6
    f.discard.push(id)
    log(s,'污染 · 「'+card(id).name+'」进入弃牌堆。')
  }
  if(s.awake==='不死之躯'&&s.hp*2<=s.max)f.block+=4
  if(has(s,80)&&!f.fang&&s.hp*2<=s.max){
    f.fang=true;f.energy++;draw(s,1)
    log(s,'断裂的獠牙 · 能量 +1，抽 1 张。')
  }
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
  scaleArmor(s,keep)
  capResources(f)
}
function scaleArmor(s,before){
  const f=s.fight
  const gain=f.block-before
  if(gain<=0)return
  const scale=(inverted(s,'sentinel') ? .80 : 1)*(f.rule===2 ? .75 : 1)
  f.block=before+Math.round(gain*scale)
  if(gain>=8&&hasTrait(f,'镜像')&&!f.triggered.mirror){f.armor+=Math.floor(gain/2);f.triggered.mirror=true}
}
function afterAbility(s,block,energy){
  const f=s.fight
  scaleArmor(s,block)
  if(f.backlash){hurt(s,f.backlash);f.backlash=0}
  if(f.energy>energy&&hasTrait(f,'嫉妒'))f.envy=Math.min(6,(f.envy||0)+2)
  capResources(f)
}
// 按整回合累计支付计算，反复清空能量再补充也不能刷新额度。
function capResources(f){
  if(f.scorch){
    const absorbed=Math.min(f.block,f.scorch)
    f.scorch-=absorbed
    f.block-=absorbed
  }
  f.block=Math.min(f.block,limits.block)
  f.energy=Math.min(f.energy,Math.max(0,limits.energy-(f.paid||0)))
  f.reserve=Math.min(f.reserve,limits.reserve)
}
// 长战防止只挡不攻无限累积力量。中毒致胜在疲劳前结算。
export const fatigueStart=26
export const fatigueDamage=s=>Math.max(0,s.fight.turn-fatigueStart+1,s.fight.finalTurn?s.fight.turn-s.fight.finalTurn-3:0)
export function curseDamage(s){
  return s.fight.haunts.filter(id=>baseId(id)===96).length*5
}
export function actualCost(s,id,i=s.fight.hand.indexOf(id)){
  const c=card(id),f=s.fight
  return c.cost==='X'?(f.freeIndex===i&&i>=0?0:'X'):Math.max(0,c.cost+surcharge(f,c,i)-f.discount)
}
export function intent(s,enemyHp=s.fight.hp,playerHp=s.hp){
  const f=s.fight,seq=foes[f.id][2]
  let base=seq[(f.turn-1)%seq.length]
  if(f.stun)return {text:'跳过行动'}
  if(f.bridge===f.turn)base=20
  if(base===0)return {text:'蓄力 · 本场攻击 +3',boost:true}
  if(base<0)return {text:'防守 · 护甲 +'+(-base),armor:-base}
  const threat=(f.envy||0)+(f.stored||0)+(hasTrait(f,'迅捷')&&!f.swings?5:0)+(hasTrait(f,'暴怒')&&enemyHp<=f.max/2?5:0)
  const extra=threat+(f.id===mirror?Math.min(12,f.attacks*3):0)+bonus(f,activeKeeper(s),playerHp/s.max,enemyHp)+(f.id===13?Math.max(0,f.used-3)*4:0)
  const attack=(f.rule===3?2:1)*Math.max(0,Math.floor((base+f.power+extra+(f.overbet||0)+(f.rage?4:0))*(f.weak ? .5 : 1))-(f.protected?6:0))
  // 每第三次实际进攻有一部分穿甲，虚弱先减伤，跳过行动不推进计数。
  const pierce=Math.max(hasTrait(f,'狩猎')&&playerHp<s.max*.3?Math.min(4,attack):0,s.room.kind==='boss'&&((f.swings||0)+1)%3===0?Math.ceil(attack/4):0)
  return {attack,pierce,text:'进攻 · '+attack+' 点伤害'+(pierce?'（含 '+pierce+' 点穿甲）':'')}
}
const attackDamage=(action,block)=>Math.max(action.pierce||0,(action.attack||0)-block)
const crowDamage=s=>s.path===5&&s.fight.turn<=2?2:0
export function endPreview(s){
  if(!s.hp)return {damage:0,lost:true}
  if(s.fight.hand.some(stain)||s.fight.traits?.length||s.fight.pollutes||s.fight.stage||s.fight.stance===1||s.fight.thorn||s.fight.army?.length||s.gift===6||s.awake==='不死之躯'||s.fight.debts?.length){
    const copy=structuredClone({...s,moves:undefined})
    copy.practice=true
    copy.phase='battle'
    const f=copy.fight
    const preview={}
    end(copy,preview)
    const action=preview.action
    return {action,damage:s.hp-copy.hp,lost:!copy.hp,victory:!f.hp,revived:!!(f.revived&&!s.fight.revived||f.immortal&&!s.fight.immortal)}
  }
  const f=s.fight,crow=crowDamage(s),enemyHp=f.hp-crow-f.poison
  if(enemyHp<=0)return {victory:true,crow,damage:0,lost:false,revived:false}
  let hp=s.hp,revived=false
  const canRevive=has(s,1)&&!f.revived
  const hit=n=>{
    const next=hpAfterHit(hp,n,canRevive&&!revived)
    if(hp<=n&&next)revived=true
    hp=next
  }
  hit(fatigueDamage(s))
  const action=hp?intent(s,enemyHp,hp):undefined
  for(let damage=curseDamage(s);hp&&damage>0;damage-=5)hit(5)
  if(hp&&action.attack!==undefined)hit(attackDamage(action,f.block))
  return {action,damage:s.hp-hp,lost:!hp,revived}
}
export const incoming=s=>endPreview(s).damage
export const naturalOdds=s=>(inverted(s,'gambler')?35:50)+(has(s,5)?20:0)
export const raiseOdds=s=>(s.fight.tableOdds??50)+(has(s,5)?20:0)
export function odds(s){
  const f=s.fight
  if(!f.raising&&f.fix)return '必胜'
  if(!f.raising&&has(s,26)&&!f.flipped)return '骰盅保底'
  return (f.raising?raiseOdds(s):s.awake==='千王之王'&&!f.triggered.reroll?100-(100-naturalOdds(s))**2/100:naturalOdds(s))+'%'
}
// 只沿全中路径计算，预览不抽随机数。骰盅改判后还会送一次必胜。
export function jackpotOdds(s){
  if(s.awake==='千王之王'){
    const copy=structuredClone({...s,moves:undefined});copy.fight.hand=[43];copy.fight.energy=3
    return Math.round(1000*forecast(copy,0).reduce((sum,x)=>sum+(x.dice.includes('反')?0:x.probability),0))/10
  }
  const p=naturalOdds(s)/100
  function all(n,fix,cup){
    if(!n)return 1
    if(fix)return all(n-1,fix-1,cup)
    return p*all(n-1,0,cup)+(cup?(1-p)*all(n-1,1,false):0)
  }
  const raised=s.fight.raising
  return Math.round(1000*(raised?raiseOdds(s)/100:1)*all(checks.jackpot-Number(!!raised),s.fight.fix,has(s,26)&&!s.fight.flipped))/10
}
function check(s,outcomes){
  const f=s.fight
  const raised=f.raising
  f.raising=false
  const multiplier=s.awake==='命运赌徒'?2:1
  const fixed=!raised&&f.fix>0
  let chance=raised?raiseOdds(s):naturalOdds(s)
  if(!fixed&&!raised&&s.awake==='千王之王'&&!f.triggered.reroll){
    f.triggered.reroll=true
    chance=100-(100-chance)**2/100
  }
  let ok=fixed||(outcomes?(chance>=100||outcomes.shift()):roll(s,100)<chance)
  if(outcomes&&!fixed&&chance<100)outcomes.weight*=ok?chance/100:1-chance/100
  if(fixed)f.fix--
  const rescued=!raised&&!ok&&has(s,26)&&!f.flipped
  battleEvent(s,'roll',{result:fixed?'必':rescued?'改':ok?'正':'反',raised})
  if(rescued){f.flipped=true;f.fix++;ok=true;log(s,'seven 掀开骰盅，替你改判了这一次。')}
  if(raised){
    if(ok){
      const gain=winChips(s,3*multiplier+Number(s.awake==='赌场大亨'))
      f.energy+=multiplier;draw(s,multiplier)
      f.wagerResult='加注赢了 · 筹码 +'+gain+'，能量 +'+multiplier+'，抽 '+multiplier+' 张'
    }else{
      // 输掉赌注不算主动支付，不触发分红或支付遗物。
      const loss=Math.min(2*multiplier,f.chips)
      f.chips-=loss;f.carry--
      if(s.awake==='命运赌徒')f.fix++
      if(intent(s).attack!==undefined)f.overbet=3*multiplier
      f.wagerResult='加注输了 · 筹码 −'+loss+'，下回合少抽 1 张'+(s.awake==='命运赌徒'?'，必胜 +1':'')+(f.overbet?'，敌人本回合进攻 +'+f.overbet:'')
    }
    log(s,f.wagerResult)
  }
  f.lastCheck=(f.lastCheck||'')+(fixed?'必':rescued?'改':ok?'正':'反')
  if(ok){
    if(!raised&&!fixed&&!rescued)winChips(s,2)
    if(!raised&&s.awake==='赌场大亨')winChips(s,1)
    if(s.awake==='千王之王'&&!f.triggered.success)f.block+=2
    f.successes++
    f.block+=f.lucky
    if(f.fortune&&(f.fortuneProcs||0)<3){
      f.fortuneProcs=(f.fortuneProcs||0)+1
      charge(s,f.fortune)
    }
    if(has(s,12)&&!f.triggered.success)f.str++
    fire(s,'success')
  }else{
    if(++f.failures===1)fire(s,'firstFail')
    if(has(s,11))f.block+=8
    fire(s,'fail')
  }
  log(s,fixed?'使用必胜，判定成功。':rescued?'骰盅改判成功。':ok?'掷骰成功。':'掷骰失败。')
  return ok
}
function victory(s){
  const f=s.fight
  if(s.phase==='lost')return false
  if(f.hp<=0&&hasTrait(f,'不死')&&!f.undying){
    Object.assign(f,{hp:1,undying:true,poison:0,stun:false,weak:0,mark:0,armor:f.armor+20})
    log(s,'不死 · 清除减益，获得 20 甲。')
    return false
  }
  const line=phaseChange(s)
  if(line)log(s,line)
  if(f.hp>0)return false
  battleEvent(s,'defeat',{side:'enemy'})
  if(s.practice){f.chips=0;s.phase='won';return true}
  s.wins++
  const gold=goldFor(s,s.room.kind)+(has(s,3)?12:0)
  s.cash+=gold
  log(s,'击败'+foes[f.id][0]+'，赢得 '+gold+' 枚金币。')
  if(has(s,7)){log(s,'大肥鱼看了一眼加餐券，给你盛了满满一碗饭。');heal(s,4)}
  fire(s,'victory')
  delete s.fight
  if(s.room.special==='arena'&&!s.room.second){
    s.offer=offer(s,true);s.picks=has(s,29)?2:1;s.prize=null;s.phase='reward';return true
  }
  if(s.room.special==='mirror'){s.phase='duplicate';return true}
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
  if(s.room.kind!=='fight'&&!keeper){relic(s,s.room.special==='rift'?87:s.room.special==='arena'?rareRelic(s):undefined);s.prize=s.items.at(-1)}
  if(f.id===11)heal(s,15)
  s.offer=offer(s,s.room.kind!=='fight')
  s.picks=has(s,29)?2:1
  s.phase='reward'
  return true
}
function end(s,preview){
  const f=s.fight
  if(f.army.length||s.gift===6){const block=f.block;followers(s);scaleArmor(s,block);capResources(f)}
  const crow=crowDamage(s)
  if(crow){
    f.hp=Math.max(0,f.hp-crow)
    battleEvent(s,'follower',{kind:3})
    log(s,'纸鸦啄击 · 敌方失去 2 点生命。')
  }
  f.hp=Math.max(0,f.hp-f.poison)
  if(f.poison){battleEvent(s,'poison');log(s,'中毒发作 · 敌人失去 '+f.poison+' 点生命。');f.poison--}
  if(victory(s))return
  for(const id of f.hand){
    if(id===601)hurt(s,3)
    if(id===604)f.carry--
    if(!s.hp)return
  }
  const fatigue=fatigueDamage(s)
  if(fatigue){
    hurt(s,fatigue)
    log(s,'疲劳 · 失去 '+fatigue+' 点生命。')
    if(!s.hp)return
  }
  const action=intent(s)
  if(preview)preview.action=action
  battleEvent(s,'enemyTurn')
  if(hasTrait(f,'倒悬')&&f.turn%3===0){
    const change=Math.min(15,f.armor)-Math.min(15,f.block)
    f.block=Math.min(limits.block,f.block+change);f.armor-=change
  }else f.armor=0
  f.blocked=false
  for(const id of f.haunts){
    battleEvent(s,'curse',{id})
    log(s,card(id).name+'反噬 · '+card(id).penalty+'。')
    switch(baseId(id)){
      case 96:hurt(s,5);break
      case 97:f.carry-=2;break
      case 98:f.energyDrain=(f.energyDrain||0)+1;break
      case 99:f.carry--;f.nextScorch=(f.nextScorch||0)+8;break
    }
    if(!s.hp)return
  }
  f.haunts=[]
  f.last=0
  if(f.stun)log(s,'敌人跳过行动。')
  else if(action.attack!==undefined){
    battleEvent(s,'attack',{side:'enemy',amount:action.attack})
    f.stored=f.envy=0
    f.protected=false
    f.swings=(f.swings||0)+1
    f.last=attackDamage(action,f.block)
    f.blocked=action.attack>0&&!f.last
    f.block=Math.max(0,f.block-(action.attack-action.pierce))
    battleEvent(s,'impact',{side:'hero'})
    log(s,'敌人进攻 '+action.attack+'，你损失 '+f.last+' 点生命。')
    hurt(s,f.last)
    const retaliation=(s.path===1?3:0)+f.thorn+(f.stance===1?(s.awake==='荆棘王冠'?23:7):0)
    if(retaliation&&f.blocked){
      f.hp=Math.max(0,f.hp-retaliation)
      battleEvent(s,'retaliate',{side:'enemy'})
      log(s,'完防反击 · 敌方失去 '+retaliation+' 点生命。')
      if(victory(s))return
    }
  }else if(action.armor){if(hasTrait(f,'蓄势'))f.stored=4;f.armor+=action.armor;log(s,'敌方获得 '+f.armor+' 点护甲。')}
  else {f.power+=3;log(s,'敌方蓄力，攻击 +3。')}
  if(s.phase==='lost')return
  if(hasTrait(f,'抗药性'))f.poison=Math.max(0,f.poison-2)
  if(hasTrait(f,'腐朽'))f.block=Math.max(0,f.block-4)
  if(hasTrait(f,'再生')&&f.turn<=5)f.hp=Math.min(f.max,f.hp+2)
  if(hasTrait(f,'轮回')&&f.turn%4===0){
    f.hp+=Math.min(25,Math.max(0,Math.floor(((f.previousHp??f.max)-f.hp)/5)))
    f.previousHp=f.hp
  }
  const n=Math.min(recover(f,activeKeeper(s)),f.max-f.hp)
  if(n&&!f.stun){
    f.hp+=n
    log(s,'「'+activeKeeper(s).skill+'」恢复 '+n+' 点生命。')
  }
  f.weak=Math.max(0,f.weak-1)
  f.mark=Math.max(0,f.mark-1)
  f.stun=false
  const discarded=f.hand
  f.discard.push(...discarded)
  f.hand=[]
  if(discarded.length)battleEvent(s,'discard',{ids:discarded})
  if((f.id===12||f.id===13)&&!f.rage&&f.hp<=f.max/2){
    f.rage=true
    log(s,'52D 笑了。「热身结束。」进攻 +4。')
  }
  turn(s)
}
export function playable(s,id,i=s.fight.hand.indexOf(id)) {
  if(s.fight.bet||s.fight.pledge?.length)return false
  if(!allowed(s,id))return false
  if((baseId(id)===224&&!s.fight.chips)||(baseId(id)===225&&s.fight.chips<5))return false
  const cost=actualCost(s,id,i)
  return s.fight.used<24&&s.fight.energy>=(cost==='X'?1:cost)
}
function play(s,i,outcomes) {
  const f=s.fight,id=f.hand[i]
  if(id===undefined||!playable(s,id,i))return
  const price=actualCost(s,id,i)
  if(isAttack(card(id)))f.unbound=true
  detach(f,i)
  const {name,cost,type,v,exhaust}=card(id)
  const paid=price==='X'?f.energy:price
  const priorEnergy=f.energy-paid
  const previousBlock=f.block
  if(cost!=='X')f.discount=0
  f.paid=(f.paid||0)+paid
  f.energy-=paid
  battleEvent(s,'play',{id,index:i,exhaust})
  let damage=0,hits=1
  log(s,'打出「'+name+'」。')
  if(checks[type])f.lastCheck=''
  switch(type) {
    case 'pollution':break
    case 'career':damage=careerEffect(s,cards[cardIndex(id)][10],v,{draw,charge,heal,receive,bleed,gainFury,hexCount,discard});break
    case 'allIn':{
      const stake=f.raising?16:0
      damage=check(s,outcomes)?v+stake:2
      break
    }
    case 'secondChance':f.block+=v;if(f.failures)draw(s,2);break
    case 'luckStrike':damage=v;if(f.triggered.success)hits=2;break
    case 'bloodGuard':bleed(s,3);f.block+=v;break
    case 'bandage':f.block+=v;heal(s,Math.min(f.bled,5));break
    case 'compound':charge(s,v+(f.poison>=6?4:0));break
    case 'debtHit':damage=v;if(f.poison){draw(s,1);f.block+=4}break
    case 'quickDraw':draw(s,v);if(f.shuffles)f.carry++;break
    case 'revolve':draw(s,1);f.block+=v+(f.triggered.shuffle?5:0);break
    case 'bastion':f.bastion=Math.max(f.bastion||0,v);break
    case 'wall':f.block+=v+(previousBlock?4:0);break
    case 'salvage':if(f.hand.length){discard(s,1);f.block+=v;draw(s,1)}break
    case 'pitchHit':damage=v;if(f.dropped){damage+=7;draw(s,1)}break
    case 'chipAll':{
      const stake=f.chips
      if(pay(s,stake))damage=Math.min(48,stake*v*(check(s,outcomes)?2:1))
      break
    }
    case 'doubleBet':if(pay(s,5)&&check(s,outcomes))winChips(s,v);break
    case 'broke':damage=f.chips?6:v;break
    case 'change':f.block+=v;winChips(s,6);break
    case 'bigSpend':damage=v;if(pay(s,8))hits=2;break
    case 'illOmen':charge(s,v);if(hexCount(s))f.block+=6;break
    case 'ward':f.block+=v+Math.min(12,3*hexCount(s));break
    case 'redBlack':if(check(s,outcomes))damage=v;else f.block+=v;break
    case 'stash':f.fix+=v;if(f.failures)draw(s,1);break
    case 'grandPrize':{
      const wins=Number(check(s,outcomes))+Number(check(s,outcomes))
      damage=v*wins
      if(wins===2)winChips(s,10)
      break
    }
    case 'comeback':damage=v+Math.min(20,5*f.failures);break
    case 'rip':bleed(s,2);if(s.hp)gainFury(s,2);damage=v;break
    case 'rageGuard':f.block+=v;if(f.spent)draw(s,2);break
    case 'frenzy':f.frenzy=Math.max(f.frenzy||0,v);break
    case 'execute':damage=v;if(f.spent||s.hp*2<=s.max)hits=2;break
    case 'hit':damage=v;break
    case 'guard':f.block+=v;break
    case 'coin':damage=check(s,outcomes)?v:2;break
    case 'fix':f.fix+=v;break
    case 'draw':bleed(s,1);if(s.hp)draw(s,v);break
    case 'weak':f.weak+=v;break
    case 'mark':f.mark+=v;break
    case 'power':f.str+=v;break
    case 'rush':draw(s,1);damage=v+(f.shuffles?4:0);break
    case 'cover':f.block+=v;draw(s,1);break
    case 'hurt':damage=f.hurt?v*2:v;break
    case 'bet':if(check(s,outcomes))f.energy+=v;else bleed(s,4);break
    case 'return':damage=v+Math.min(24,2*f.last);break
    case 'all':damage=v*(price===0?Math.max(f.energy,1):paid);break
    case 'armor':damage=v+f.block;break
    case 'low':damage=s.hp*2<=s.max?2*v:v;break
    case 'double':f.block=0;f.double+=v;break
    case 'shatter':f.armor=0;damage=v;break
    case 'debt':bleed(s,3);if(s.hp)f.energy+=v;break
    case 'blood':bleed(s,2);damage=v;break
    case 'cycle':f.block+=Math.min(5,f.hand.length);discard(s,f.hand.length);draw(s,v);break
    case 'stun':damage=v;f.stun=true;if(s.path===4)f.block+=3;break
    case 'finish':damage=f.hp<=f.max*.3?2*v:v;break
    case 'lucky':f.lucky+=v;break
    case 'poison':charge(s,v);break
    case 'interest':f.poison=Math.min(f.poison*2,f.poison+8);charge(s,v);break
    case 'shell':f.block+=v;discard(s,1);break
    case 'bargain':damage=v;f.block+=v;break
    case 'mute':damage=v;f.weak++;break
    case 'reserve':f.reserve+=v;f.carry++;break
    case 'rain':damage=v+(f.used>=2?2:0);hits=3;break
    case 'chain':damage=v+Math.min(24,4*f.used);break
    case 'safe':if(check(s,outcomes))f.block+=v;else draw(s,2);break
    case 'hedge':if(check(s,outcomes))f.block+=v;else damage=v;break
    case 'streak':damage=v+Math.min(12,2*f.successes);break
    case 'retry':draw(s,v);f.fix++;break
    case 'jackpot':{
      let wins=0
      for(let j=0;j<checks.jackpot;j++)if(check(s,outcomes))wins++
      damage=v*Math.max(1,wins)+(wins===3?15:0)
      if(wins===3)log(s,'满堂彩！三枚全中，额外伤害 +15。')
      break
    }
    case 'luckDraw':if(check(s,outcomes)){draw(s,v);f.energy+=paid}else draw(s,1);break
    case 'badLuck':f.block+=v;if(f.failures)f.fix++;break
    case 'fortune':case 'scrap':case 'profit':
      f[type]=Math.max(f[type],v)
      if(s.role==='alchemist'&&type==='scrap')discard(s,1)
      break
    case 'painPower':case 'installment':case 'whirl':case 'forge':f[type]+=v;break
    case 'pact':f.pact=Math.max(f.pact,v);f.block+=7;break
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
    case 'collect':damage=v+Math.min(15,f.poison);if(!f.poison)charge(s,upgraded(id)?4:2);break
    case 'badDebt':charge(s,v);discard(s,1);break
    case 'settle':damage=v+Math.min(30,2*f.poison);f.poison=0;break
    case 'due':f.block+=v;charge(s,2);break
    case 'recover':f.block+=v;if(f.poison>=3){f.poison-=3;draw(s,2)}break
    case 'default':charge(s,v);f.mark+=2;break
    case 'retrieve':damage=v;if(f.discard.length&&f.hand.length<12)receive(s,f.discard.pop());break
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
    case 'parry':{
      f.block+=v
      const a=intent(s)
      if(!a.pierce&&Math.min(f.block-(f.scorch||0),limits.block)>=a.attack)damage=9
      break
    }
    case 'pitch':discard(s,1);damage=v;break
    case 'pocket':discard(s,1);draw(s,v);f.block+=4;break
    case 'echo':damage=v+Math.min(12,f.dropped*4);break
    case 'reorder':f.block+=v*Math.min(4,f.hand.length);discard(s,f.hand.length);draw(s,2);break
    case 'rebound':case 'nightmare':case 'burn':f.block+=v;break
    case 'dart':case 'shackle':damage=v;break
    case 'spend':damage=pay(s,3)?v:5;break
    case 'tip':damage=v;winChips(s,4);break
    case 'rich':damage=v+Math.min(10,Math.floor(f.chips/5)*2);break
    case 'poor':damage=v*(f.chips<4?2:1);break
    case 'ransom':if(pay(s,5))f.block+=v;else {winChips(s,3);draw(s,1)}break
    case 'bribe':charge(s,v);if(pay(s,4))f.weak++;break
    case 'hex':damage=v+Math.min(12,hexCount(s)*4);break
    case 'purge':{
      const n=f.hand.length
      for(let j=f.hand.length-1;j>=0;j--)if(stain(f.hand[j])||rarity(f.hand[j])==='诅咒')detach(f,j)
      draw(s,Math.max(1,n-f.hand.length));f.block+=v;break
    }
    case 'exorcise':
      damage=v
      if(f.haunts.length&&!f.triggered.transfer){
        f.triggered.transfer=true
        log(s,'转嫁「'+card(f.haunts.shift()).name+'」 · 解除反噬，本次攻击 +9。')
        damage+=9
      }else if(!f.haunts.length)f.block+=5
      break
    case 'price':
      f.energy+=v
      receive(s,96)
      f.extraHex=(f.extraHex??0)+1
      log(s,'代价 · 噩梦入手，本场诅咒计数 +1。')
      break
    case 'dark':damage=v;if(hexCount(s))f.mark++;else f.block+=5;break
    case 'omen':{
      const before=f.cursesDrawn
      draw(s,v)
      if(f.cursesDrawn>before){
        if(s.role==='pact')f.block+=6
        else f.fix++
      }
      damage=7+Math.min(6,hexCount(s)*2)
      break
    }
    case 'greed':damage=v;break
    case 'risk':damage=v+(intent(s).attack!==undefined?4:0);break
    default:throw Error('未知牌型 '+type)
  }
  if(s.phase==='lost')return
  if(damage){
    if(f.stance===2){
      const used=Math.min(4,f.block)
      f.block-=used;f.burst+=used*(s.awake==='铁骑奔袭'?3:2)
    }
    if(s.gift===3&&!f.attacks)f.poison++
    const echo=f.echoHit
    f.echoHit=false
    const base=damage+f.str+f.redPower+Number(s.gift===1&&s.hp*2<=s.max)+furyPower(s)+(s.hp*2<=s.max&&has(s,17)?3:0)
    const total=Math.floor((base+(s.path===3&&f.attacks===2?2:0)+(f.burst||0)+(has(s,8)&&!f.attacks?4:0))*(f.double?2:1)*(f.mark?1.5:1))
      +(hits-1)*Math.floor(base*(f.double?2:1)*(f.mark?1.5:1))
    const extra=echo?Math.floor(base*65*(f.double?2:1)*(f.mark?1.5:1)/100):0
    const boosted=f.rule===3&&!f.attacks?2*(total+extra):total+extra
    const adjusted=Math.max(0,adjustDamage(f,activeKeeper(s),boosted)-(hasTrait(f,'重甲')&&!f.attacks?3:0))
    if(outcomes)outcomes.math={damage,hits,base,total:boosted,extra,adjusted,armor:f.armor}
    if(f.burst&&s.role==='berserker')f.burstUsed=true
    f.burst=0
    f.attacks++
    if(f.double)f.double--
    const dealt=Math.max(0,adjusted-f.armor)
    f.damageDone=(f.damageDone||0)+Math.min(f.hp,dealt)
    if(dealt)f.wounded=true
    f.armor=Math.max(0,f.armor-adjusted)
    battleEvent(s,'impact',{side:'enemy',hits})
    f.hp=Math.max(0,f.hp-dealt)
    battleEvent(s,'life',{side:'enemy'})
    if(hasTrait(f,'命运税')&&dealt>20&&!f.triggered.tax){f.armor+=Math.floor((dealt-20)/2);f.triggered.tax=true}
    if(hasTrait(f,'荆棘')&&f.attacks<=2)hurt(s,2)
    log(s,'「'+name+'」造成 '+dealt+' 点伤害。')
  }
  if(hasTrait(f,'反噬')&&!paid&&!f.free&&s.hp)hurt(s,2)
  if(f.judge&&f.judged<3&&s.hp&&isAttack(card(id))===(f.judge==='攻击')){hurt(s,2);f.judged++}
  if(!s.hp)return
  if(hasTrait(f,'记仇')&&f.lastName===baseId(id))f.armor+=6
  f.lastName=baseId(id)
  f.used++
  if(f.used===3&&s.awake==='谢幕'){
    if(f.turn%2&&f.energy<=1)f.energy++
    draw(s,1)
  }
  if(f.bonusDraw){draw(s,f.bonusDraw);f.bonusDraw=0}
  if(previousBlock<f.block&&f.forge&&!f.triggered.forge){f.triggered.forge=true;f.block+=f.forge}
  if(!paid){f.free++;fire(s,'zero')}
  if(damage&&f.attacks===1){
    if(f.profit)winChips(s,3)
    fire(s,'attack')
  }
  if(damage&&f.attacks===2)fire(s,'twice')
  if(paid>=2)fire(s,'heavy')
  if(exhaust)fire(s,'exhaust')
  if(f.used===4){
    fire(s,'fourth')
    if(f.turn%2)fire(s,'fourthOdd')
  }
  if(f.used===6)fire(s,'sixth')
  if(!f.hand.length&&!f.empty){f.empty=true;fire(s,'empty')}
  afterAbility(s,previousBlock,priorEnergy)
  if(!exhaust)f.discard.push(id)
  battleEvent(s,exhaust?'exhaust':'resolve',{id})
  victory(s)
}
// 图鉴试战使用当前构筑的副本，固定于第十一层，不推进主线随机数。
export function practice(source,id){
  const s=structuredClone({...source,moves:undefined})
  s.floor=11
  s.hp=s.max
  s.practice=true
  s.log=[]
  enter(s,{kind:'boss',id:14+id,keeper:id})
  return s
}
function next(s) {
  if(s.room?.special==='arena'&&!s.room.second){
    delete s.offer
    enter(s,{...s.room,id:8+(s.room.id-7)%3,second:true})
    return
  }
  if(s.floor===5&&s.phase==='reward'&&!s.awake){s.phase='awakening';return}
  s.floor++
  s.phase='route'
  delete s.room
  delete s.offer
  delete s.stock
}
// 只展示无需其他职业按钮或专属资源就能使用的稀有牌。
const portable=new Set([43,53,58,66,67,72,78,93,94,208,byName('向死而生'),byName('血债血偿'),byName('固若金汤'),byName('恶魔的馈赠'),byName('出卖灵魂'),byName('终场秀'),byName('安魂曲')])
function rareRelic(s){
  const pool=relics.flatMap((_,i)=>relicTier(i)==='稀有'&&!has(s,i)&&i!==86?[i]:[])
  return sample(s,pool)[0]
}
function enter(s,r) {
  s.room=r
  log(s,'第 '+s.floor+' 层 · '+roomName(r))
  if(keeperOf(r))log(s,'「'+keeperOf(r).quote+'」')
  if(rooms[r.kind]){
    s.phase='risk'
    if(r.kind==='altar'||r.kind==='market'){
      s.bids=sample(s,cardIds.filter(id=>rarity(id)==='稀有'&&(r.kind==='altar'?cardOwner(id)===s.role:!allowed(s,id)&&portable.has(id))),3)
    }
  }else if(r.kind==='thief'){
    s.phase='thief'
    const foreign=cardIds.filter(id=>!allowed(s,id)&&rarity(id)==='稀有'&&portable.has(baseId(id)))
    s.stolen=sample(s,foreign,3)
    s.giftIndex=sample(s,roles.map((_,i)=>i).filter(i=>roles[i].id!==s.role))[0]
  }else if(r.kind==='shop'){
    const stock=offer(s).map(id=>({kind:'card',id,price:{诅咒:20,普通:26,罕见:32,稀有:42}[rarity(id)]}))
    const id=chooseRelic(s)
    if(id!==undefined)stock.push({kind:'relic',id,price:58})
    stock.push({kind:'heal',price:22},{kind:'remove',price:30+15*(s.removed||0)})
    if(s.level>=6)for(const item of stock)item.price=Math.ceil(item.price*1.2)
    if(has(s,4))for(const item of stock)item.price=Math.ceil(item.price*.7)
    s.stock=stock
    s.phase='shop'
  }else if(r.kind==='event'||r.kind==='rest')s.phase=r.kind
  else {
    const id=r.id
    let growth=1
    if(s.level>=1&&r.kind==='fight')growth=1.10
    if(s.level>=1&&r.kind==='boss')growth=s.level>=3?1.08:1.05
    const hp=Math.ceil(enemyHp(s,id)*growth)
    s.phase='battle'
    const starting=s.level>=7?[...s.deck,604]:s.deck
    s.fight=initFight({chips:banker(s)?limits.startChips:0,id,hp,max:hp,turn:0,hand:[],pile:sample(s,starting,starting.length),discard:[],
      power:enemyPower(s,id)+Number(s.level>=2)+Number(s.level>=8&&r.kind==='fight'),str:has(s,18)?2:0,protected:has(s,2),
      block:0,reserve:0,armor:0,weak:0,mark:0,poison:0,lucky:0,last:0,double:0,fix:Number(has(s,0))+Number(has(s,14))})
    const f=s.fight
    f.traits=modifiers(s,r)
    f.healLimit=s.level>=10?6:s.level>=4?8:10
    f.pollutes=(s.level>=4&&(r.kind==='elite'||r.id===11))||
      (s.level>=5&&r.kind==='boss'&&(s.level>=6||s.floor%10===0))||(s.level>=8&&f.traits.length>0)
    if(hasTrait(f,'坚韧'))f.armor+=12
    if(has(s,87)){f.str+=2;f.reserve++}
    if(s.path===8&&hexCount(s))s.fight.str+=3
    equipSets(s)
    turn(s)
  }
}
export const restGain=s=>Math.floor((has(s,19)?35:23)*(s.level>=4 ? .75 : 1))
// 避免删完攻击牌后只剩防守和一次性效果。
const repeatDamage=new Set([
  'rip','execute','compound','illOmen','redBlack','luckStrike','debtHit','pitchHit','bigSpend','comeback','hit','coin','allIn','rush','hurt','return','all','armor','low','shatter','blood','finish','poison',
  'interest','bargain','mute','rain','chain','risk','streak','jackpot','bloodDebt','scar',
  'sacrifice','collect','badDebt','settle','due','default','retrieve','shuffleHit','wave',
  'shieldSmash','echo','dart','pitch','spend','rich','poor','bribe','hex','exorcise','dark','omen','shackle','greed',
])
const repeatable=id=>{
  const c=card(id)
  if(c.type!=='career')return repeatDamage.has(c.type)
  return !c.exhaust&&['strike','lowHit','rageHit','shieldHit','brew','hexHit','combo','sleeveHit','army','requiem','toxin'].some(k=>cards[cardIndex(id)][10][k])
}
export const canRemove=(s,i)=>s.deck.length>3&&s.deck.some((id,j)=>j!==i&&repeatable(id))
export function eventAllowed(s,index) {
  const c=events[s.room.id][2+index]
  if(c.hp>=s.hp||c.pay>s.cash||c.upgrade>s.deck.filter(id=>!upgraded(id)).length||c.remove&&s.deck.length<=3)return false
  if(index===0){
    if(s.room.id===0)return s.hp>8
    if(s.room.id===2)return s.hp>7
    if([5,6].includes(s.room.id))return s.deck.length>3
    if(s.room.id===1)return s.cash>=25
    if(s.room.id===4)return s.cash>=30
  }
  if(index===1&&[2,8].includes(s.room.id))return s.deck.some(id=>!upgraded(id))
  return true
}
function resolveEvent(s,i) {
  if(!eventAllowed(s,i))return
  const choice=events[s.room.id][2+i]
  if(choice.card!==undefined){
    const id=eventCard(s,choice.card)
    s.deck.push(id)
    log(s,'获得一张「'+card(id).name+'」')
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
      const indices=s.deck.map((_,i)=>i).filter(i=>!upgraded(s.deck[i]))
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
  if(!Number.isInteger(i)||i<0)return
  switch(s.phase) {
    case 'risk':{
      const kind=s.room.kind,id=s.bids?.[i]
      if(action==='leave'){delete s.bids;next(s);break}
      if(kind==='altar'&&action==='claim'&&s.max>8&&id!=null){
        s.max-=8;s.hp=Math.min(s.hp,s.max);s.deck.push(id)
      }else if(kind==='casino'&&action==='stake'&&s.cash>=20){
        const delta=roll(s,2)?20:-20;s.cash+=delta;log(s,'赌桌结算 · 金币 '+delta)
      }else if(kind==='chest'&&action==='claim'){s.deck.push(96);relic(s,rareRelic(s))}
      else if(kind==='market'&&id!=null){
        if(action==='gold'&&s.cash>=72)s.cash-=72
        else if(action==='blood'&&s.hp>18)s.hp-=18
        else break
        s.borrowed=[...new Set([...(s.borrowed||[]),id])];s.deck.push(id)
      }else if(kind==='forget'&&action==='forget'&&s.items[i]!=null&&s.items[i]!==86&&s.deck.length>=5){
        s.items.splice(i,1);s.phase='remove';s.forget=2;break
      }else break
      delete s.bids;next(s);break
    }
    case 'duplicate':
      if(action==='duplicate'&&s.deck[i]!=null){s.deck.push(baseId(s.deck[i])+100);next(s)}
      else if(action==='skip')next(s)
      break
    case 'thief':{
      const id=s.stolen[i]
      if(action==='steal'&&id!=null&&s.max>8){
        s.max-=8;s.hp=Math.min(s.hp,s.max)
        s.borrowed=[...new Set([...(s.borrowed||[]),id])]
        s.deck.push(id)
      }else if(action==='gift'){s.gift=s.giftIndex;s.deck.push(96)}
      else if(action==='leave')s.cash+=15
      else break
      delete s.stolen;delete s.giftIndex;next(s);break
    }
    case 'awakening':{
      const choice=awakenings[s.role][i]
      if(action!=='awaken'||!choice||s.awake)break
      s.awake=choice[0]
      if(s.awake==='猩红暴君'){s.max=Math.ceil(s.max*.75);s.hp=Math.min(s.hp,s.max)}
      log(s,'觉醒 · '+s.awake)
      next(s)
      break
    }
    case 'pass':
      if(action==='ascend')ascend(s)
      else if(action==='finish'&&s.floor===30)s.phase='won'
      break
    case 'route':if(action==='enter'&&enterRoute(s,i))enter(s,s.route[s.floor-1][i]);break
    case 'battle':{
      const f=s.fight,block=f.block,energy=f.energy
      if(f.bet){
        if(action!=='bet'||i>2)return
        if(i===2){if(s.cash<15)return;s.cash-=15}
        else if(i===1)f.armor+=8
        else if(roll(s,2)){f.energy+=2;capResources(f)}
        else hurt(s,6)
        f.bet=false;break
      }
      if(f.pledge?.length){
        if(action!=='seal'||f.pledge[i]==null)return
        f.sealed=f.pledge[i];f.release=f.turn+2;delete f.pledge;break
      }
      if(jobAction(s,action,i,card)){
        const f=s.fight
        if(f.bonusDraw){draw(s,f.bonusDraw);f.bonusDraw=0}
        afterAbility(s,block,energy);victory(s);break
      }
      if(action==='buyFix'||action==='buyEnergy'){exchange(s,action);afterAbility(s,block,energy)}
      if(action==='burst'||action==='drain')spendFury(s,action==='drain')
      if(action==='raise'&&roleOf(s).id==='gambler'&&!s.fight.wagerResult)s.fight.raising=!s.fight.raising
      if(action==='play')play(s,i)
      if(action==='end')end(s)
      break
    }
    case 'reward':
      if(action==='take'&&s.offer[i]!==undefined&&allowed(s,s.offer[i])) {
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
      if(action==='fuse'){
        const deck=fusion(s,i)
        if(deck){s.deck=deck;log(s,'融合获得「'+card(deck.at(-1)).name+'」。');next(s)}
      }
      if(action==='rest'){heal(s,restGain(s));next(s)}
      if(action==='upgrade'&&s.deck.some(id=>!upgraded(id)))s.phase='upgrade'
      break
    case 'shop': {
      if(action==='leave'){next(s);break}
      const item=s.stock[i]
      const blood=action==='barter'
      if(!item||item.sold||(item.kind==='card'&&!allowed(s,item.id)))break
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
      if(action==='back'&&!s.forget){s.phase=s.room.kind;break}
      if(action!=='choose'||s.deck[i]===undefined)break
      if(s.phase==='upgrade'){
        if(upgraded(s.deck[i])||!allowed(s,s.deck[i]))break
        s.deck[i]+=100
        log(s,'强化「'+card(s.deck[i]).name+'」。')
      }else {
        if(!canRemove(s,i))break
        log(s,'移除「'+card(s.deck[i]).name+'」。')
        s.deck.splice(i,1)
      }
      if(s.forget&&--s.forget)break
      if(s.room.kind==='shop'){
        s.removed=(s.removed||0)+1
        const item=s.stock.find(x=>x.kind==='remove')
        s.cash-=item.price;item.sold=true;s.phase='shop'
      }else next(s)
      break
  }
}

// 预演走同一套出牌规则，枚举可发生的判定分支，禁止读取下一次掷骰结果。
export function forecast(s,index){
  const id=s.fight.hand[index]
  if(id===undefined||!playable(s,id,index))return []
  const results=[]
  for(let mask=0;mask<2**card(id).checks;mask++){
    const copy=structuredClone({...s,moves:undefined})
    copy.practice=true
    const f=copy.fight
    const outcomes=Array.from({length:card(id).checks},(_,i)=>Boolean(mask&(1<<i)))
    outcomes.weight=1
    play(copy,index,outcomes)
    // 保底跳过随机分支。未用的二进制位会重复同一结果，均分该结果的权重。
    const probability=outcomes.weight/2**outcomes.length
    results.push({probability,dice:f.lastCheck||'',math:outcomes.math,hit:s.fight.hp-f.hp,guard:f.block-s.fight.block,life:copy.hp-s.hp,
      poison:f.poison-s.fight.poison,armor:s.fight.armor-f.armor,kill:f.hp===0,
      danger:copy.hp===0,loss:incoming(copy),energy:f.energy-s.fight.energy})
  }
  return results
}

export const recipes=[[0,1,33],[0,30,154],[5,9,34],[1,4,13],[0,27,127],[30,10,60]]
export function fusion(s,i){
  const recipe=recipes[i]
  if(!recipe||s.phase!=='rest'||s.deck.length<=4)return
  if(!recipe.every(id=>allowed(s,id)))return
  const [a,b,out]=recipe,deck=[...s.deck]
  for(const material of [a,b]){
    const at=deck.indexOf(material)
    if(at<0)return
    deck.splice(at,1)
  }
  deck.push(out)
  if(deck.some(id=>repeatable(id)))return deck
}
export const sets=[
  {name:'千术',ids:[0,5,14,26],effect:'开战必胜 +1，集齐三件再抽 1 张'},
  {name:'铁壁',ids:[2,10,16,24],effect:'开战护甲 +5，集齐三件再获 1 力量'},
  {name:'血誓',ids:[1,7,17,23],effect:'开战力量 +1，集齐三件再获 1 能量'}
]
export function setCount(s,set){return set.ids.filter(id=>s.items.includes(id)).length}
function equipSets(s){
  const f=s.fight
  const [luck,wall,blood]=sets.map(set=>setCount(s,set))
  if(luck>=2)f.fix++
  if(luck>=3)f.carry++
  if(wall>=2)f.retain=f.block=5
  if(wall>=3)f.str++
  if(blood>=2)f.str++
  if(blood>=3)f.reserve++
}
