export const levels=[
  ['正位','标准挑战'],['险途','普通敌人生命 +10%，关主生命 +5%'],['迷雾','所有敌人进攻 +1'],
  ['战车','精英携带词缀，关主生命再加 3%'],['饥荒','精英与守桥人污染牌堆，休息治疗 −25%，每战最多回复 8 生命'],
  ['审判','关主进入第二阶段，章节关主污染牌堆'],['贪婪','全部守关者污染牌堆，商店价格 +20%，战斗金币减少'],
  ['苦难','每战混入一张恐惧'],['灾厄','初始生命和上限 −5，普通敌人进攻再加 1，可能有词缀和污染，精英双词缀'],
  ['崩塌','跨章恢复减半，章节关主携带词缀'],['绝望','章节关主双词缀，终局庄家追加最后的赌局，战斗治疗上限 6'],
]
export const inversions={
  gambler:'自然判定基础成功率 35%，赢得筹码翻倍。',berserker:'低血增伤翻倍，战斗治疗减半。',
  sentinel:'保留全部余甲（至多 15），获得护甲减少 20%。',alchemist:'基础反应的伤害、毒和护甲追加一半（向下取整），每次蒸馏失去 1 生命。',
  pact:'借款获得 2 能量，所有债务提前一回合到期。',magician:'每回合首张取回的牌本回合免费，基础抽牌 −1。',
  reaper:'随从自身死亡效果翻倍，觉醒只触发一次，主动召唤消耗 1 生命。',
}
export const common={坚韧:'开场 12 甲',狂躁:'每过三回合攻击 +2',荆棘:'每回合前两次攻击各反伤 2',再生:'前五回合每轮回血 2',重甲:'每回合首次受击减伤 3',蓄势:'防御后下次进攻 +4',迅捷:'首次进攻 +5',贪食:'玩家回血时获得 4 甲'}
export const rare={缄默:'第四张牌费用 +1',镜像:'每轮首次获得至少 8 甲时复制一半',记仇:'连续打同名牌获得 6 甲',反噬:'每轮首张零费牌反伤 2',腐朽:'回合末余甲 −4',嫉妒:'玩家回能使下次攻击 +2，最多 +6',抗药性:'回合末再清 2 毒',噬魂:'每轮首次随从死亡时回血 3',暴怒:'半血时攻击 +5',狩猎:'玩家低于三成生命时穿甲 4'}
export const legendary={不死:'首次致命伤保留 1 血，清除减益并获得 20 甲',轮回:'每四回合恢复期间损血的 20%，最多 25',审判:'违规出牌每次失去 2 生命，每轮至多三次',暴君:'第四张起费用 +1',倒悬:'每三回合交换双方至多 15 点余甲',命运税:'每轮首次攻击超过 20 的部分折半转为敌甲'}
export const traits={...common,...rare,...legendary}
export const polluted=[['伤口',1,'清理伤口'],['灼伤',0,'留在手中，回合末损失 3 生命'],['束缚',1,'在手中时，下次攻击费用 +1'],['迷茫',0,'抽到时随机一张其他牌本回合费用 +1'],['恐惧',1,'留在手中，下回合少抽一张'],['腐化',2,'本场每次洗牌费用 −1']]
export const stain=id=>id>=600&&id<606
export const rooms={arena:['血腥竞技场','连续两场，禁止治疗。两次选牌和稀有遗物。'],altar:['禁忌祭坛','用 8 最大生命换职业稀有牌。'],market:['黑市','以金币或生命交换异职稀有牌。'],casino:['命运赌桌','押 20 金币，五成机会拿回 40。'],chest:['诅咒宝箱','带走一道诅咒和一件稀有遗物。'],mirror:['镜像之间','击败逆影，复制并强化一张牌。'],forget:['遗忘之门','舍弃遗物，移除两张牌。'],rift:['深渊裂隙','传说词缀精英，掉落传说遗物。']}
export function dayOf(now=Date.now()){return Math.floor((now+28800000)/86400000)}
export function daily(day){return {seed:Math.imul(day,2654435761)>>>0,role:day%7,level:1+day%5}}
export const inverted=(s,job)=>s.inverse&&s.role===job
export const hasTrait=(f,name)=>!!f.traits?.includes(name)
export function hash(seed,floor,salt=0){
  let x=seed^Math.imul(floor,2246822519)^Math.imul(salt,3266489917)
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}
export function sideRoom(seed,floor){
  const kind=Object.keys(rooms)[hash(seed,floor)%8]
  const id=kind==='mirror'?90:8+hash(seed,floor,1)%3
  return ['arena','mirror','rift'].includes(kind)?{kind:'elite',special:kind,id}:{kind}
}
export function modifiers(s,room){
  const level=s.level||0
  const pick=hash(s.initialSeed,s.floor,room.id)
  const elite=room.kind==='elite',boss=room.kind==='boss'&&(s.floor%10===0||s.floor===31)
  const result=[]
  if(room.special==='rift')result.push(Object.keys(legendary)[pick%5])
  else if(elite&&level>=3||boss&&level>=9||room.kind==='fight'&&level>=8&&pick%2===0){
    result.push(Object.keys(common)[(pick>>>8)%8])
  }
  if(elite&&level>=8||boss&&level>=10){
    const pool=Object.keys({...rare,...(level===10?legendary:{})}).filter(name=>{
      if(result.includes(name)||name==='噬魂'&&s.role!=='reaper')return false
      return ![['暴君','缄默'],['再生','抗药性'],['荆棘','反噬'],['不死','轮回']].some(pair=>pair.includes(name)&&pair.includes(result[0]))
    })
    result.push(pool[(pick>>>12)%pool.length])
  }
  return result
}
export const isAttack=c=>/造成|攻击牌/.test(c.template)&&!c.pollution
export function surcharge(f,c,i){
  if(c.cost==='X')return 0
  if(f.freeIndex===i&&i>=0)return -c.cost
  let n=Number(hasTrait(f,'缄默')&&f.used===3||hasTrait(f,'暴君')&&f.used>=3)
  if(isAttack(c)){
    if(!f.unbound&&f.hand.includes(602))n++
    if(f.rule===1&&!f.attacks)n++
  }
  if(f.confusion===i&&i>=0)n++
  return n-(c.name==='腐化'?f.shuffles:0)
}
export function detach(f,at,count=1){
  for(const key of ['freeIndex','confusion']){
    if(f[key]>=at)f[key]=f[key]<at+count?-1:f[key]-count
  }
  return f.hand.splice(at,count)
}
export const chapterHeal=s=>(s.floor===30?30:26)/(s.level>=9?2:1)
export const goldFor=(s,kind)=>kind==='fight'?(s.level>=6?17:22):(s.level>=6?32:38)
export const rules=['','首张攻击费用 +1','获得护甲 −25%','首击伤害和敌人进攻翻倍']
export function phaseChange(s){
  const f=s.fight
  if(s.room.kind!=='boss'||!(s.level>=5))return
  if(!f.stage&&f.hp<=f.max*(f.id===13 ? .6 : .5)){
    f.stage=1
    f.hp=Math.max(1,f.hp)
    f.armor+=f.id===11?12:8
    if(f.id===11)f.bridge=f.turn+1
    else if(f.id===12){f.rule=1;f.switchAt=f.turn+2}
    else if(f.id===13)f.collect=f.turn+1
    else f.power+=1
    return '第二阶段 · '+(f.id===11?'守桥人举盾，下一回合重击！':f.id===12?'你不会真以为，这家赌场是靠运气赚钱的吧？':f.id===13?'一路上拿了这么多东西，现在该还了吧？':'守关者觉醒，攻击 +1。')
  }
  if(s.level===10&&f.id===13&&f.stage===1&&f.hp<=f.max/4){
    f.hp=Math.max(1,f.hp);f.stage=2;f.finalTurn=f.turn+1
    return '最后的赌局 · 赌上你所拥有的一切。'
  }
}
