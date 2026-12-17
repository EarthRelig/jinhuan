import {card,forecast,incoming,intent,furyPower,sets,setCount,recipes,fusion,relics} from './game.js'

export function badge(c){
  if(c.pollution)return ['curse','☣ 污染']
  if(c.penalty)return ['curse','☾']
  if(c.checks)return ['luck','⚄ 判定']
  if(c.exhaust&&c.tag==='能力')return ['skill','✦ 能力']
  if(c.template.includes('中毒'))return ['toxin','☠ 毒术']
  if(/^失去 .*生命/.test(c.template))return ['blood','♥ 献祭']
  if(/造成|攻击伤害/.test(c.template)&&!['weak','mark','power'].includes(c.type))return ['attack','⚔ 攻击']
  if(c.template.includes('护甲'))return ['guard','▣ 防御']
  if(/易伤|减半|跳过/.test(c.template))return ['skill','↓ 控制']
  return ['luck','✧ 调度']
}

export const cardJobs=[
  {key:'pressure',name:'进攻',hint:'打伤害或施毒'},
  {key:'shelter',name:'防守',hint:'叠甲、减伤或恢复'},
  {key:'setup',name:'运转',hint:'过牌、回能或铺垫后续回合'},
]
export function cardJobsOf(c){
  if(c.pollution||c.penalty)return []
  const text=c.template
  const pressure=/造成[^。]*(?:伤害|点伤|等量伤)|施加[^。]*中毒|使中毒层数翻倍/.test(text)||
    ['poison','collect','default','interest'].includes(c.type)
  const shelter=/获得[^。]*(?:护甲|点甲|\d\s*甲)|恢复[^。]*生命|攻击减半|跳过敌人|施加[^。]*虚弱/.test(text)||
    ['weak','stun','mute','retain','bastion','bandage'].includes(c.type)
  const setup=/抽[^。]*张|获得[^。]*(?:能量|筹码|必胜|力量|灵魂|血怒)|降低[^。]*费用|伤害翻倍|能量加|藏入|袖中|注入|借款|召唤|易伤/.test(text)||
    c.tag==='能力'||['fix','lucky','debt','double','power','reserve','cycle','draw','quickDraw','reduce','stash','reorder','retain'].includes(c.type)
  return cardJobs.filter((_,i)=>[pressure,shelter,setup||!pressure&&!shelter][i])
}

export const purposeNames={pressure:'进攻',shelter:'防守',setup:'运转',hybrid:'攻守',hazard:'负面'}
export function cardPurpose(c){
  if(c.penalty||c.pollution)return 'hazard'
  const jobs=cardJobsOf(c)
  if(jobs[0].key==='pressure'&&jobs.some(job=>job.key==='shelter'))return 'hybrid'
  return jobs[0].key
}
export function deckJobs(ids){
  const counts=Object.fromEntries(cardJobs.map(({key})=>[key,0]))
  for(const id of ids)for(const {key} of cardJobsOf(card(id)))counts[key]++
  return counts
}
// 用当前强化等级的印刷值作比较。多段先合计，随机判定保留区间。
const blockTypes=new Set(['guard','cover','shell','bargain','cut','due','retain','fortify','repair','parry','rebound','nightmare','burn','secondChance','bloodGuard','bandage','rageGuard','wall','revolve','salvage','change','ward','badLuck','purge'])
const poisonTypes=new Set(['poison','interest','bloodDebt','badDebt','default','bribe','compound','illOmen'])
function printed(c,key,s){
  const {type,v}=c
  if(type==='career'){
    const pattern={hit:/造成 (\d+) (?:点伤害|伤|加)/,guard:/获得 (\d+) 甲/,poison:/施加 (\d+) 层中毒/}[key]
    const n=pattern&&Number(c.text.match(pattern)?.[1])
    if(n)return [n,n]
    return
  }
  if(key==='guard'){
    if(blockTypes.has(type))return [v,v]
    if(['hedge','safe','redBlack'].includes(type))return [0,v]
    if(type==='ransom'&&s.fight.chips>=5)return [v,v]
    if(type==='carry')return [8,8]
    if(type==='pact')return [7,7]
  }
  if(key==='poison'){
    if(poisonTypes.has(type))return [v,v]
    if(type==='due')return [2,2]
  }
  if(key==='life'&&type==='pulse'&&s.hp*2<=s.max)return [v,v]
  if(key!=='hit')return null
  switch(type){
    case 'coin':case 'allIn':return [2,v]
    case 'hedge':case 'redBlack':return [0,v]
    case 'grandPrize':return [0,2*v]
    case 'jackpot':return [v,3*v+15]
    case 'rain':return [3*v,3*v]
    case 'wave':{
      const count=Math.min(4,Math.max(1,s.fight.hand.length-1))
      return [count*v,count*v]
    }
    case 'all':return [v*s.fight.energy,v*s.fight.energy]
    case 'chipAll':return [Math.min(48,v*s.fight.chips),Math.min(48,2*v*s.fight.chips)]
    case 'parry':return [9,9]
    case 'omen':return [7,7]
    default:return [v,v]
  }
}
function range(lo,hi){return lo===hi?String(lo):lo+'～'+hi}
function compare(name,values,base){
  const lo=Math.min(...values),hi=Math.max(...values)
  const actual=range(lo,hi)
  if(!base||actual===range(...base))return name+' '+actual
  const up=lo>=base[0]&&hi>=base[1]
  const down=lo<=base[0]&&hi<=base[1]
  const tone=up?'gain':down?'loss':'mixed'
  return `${name} <span class="printed">${range(...base)}</span> → <span class="${tone}">${actual}${up?' ↑':down?' ↓':''}</span>`
}
export function prediction(s,i,outcomes=forecast(s,i)){
  if(!outcomes.length)return ''
  const c=card(s.fight.hand[i]),f=s.fight
  const parts=[]
  for(const [name,key] of [['伤','hit'],['甲','guard'],['毒','poison'],['生命','life']]){
    const values=outcomes.map(x=>x[key])
    const base=printed(c,key,s)
    const blocked=key==='hit'&&outcomes.some(x=>x.math)
    if(values.some(Boolean)||blocked||key==='guard'&&base||key==='life'&&base){
      parts.push(compare(name,values,base))
    }
  }
  if(outcomes.every(x=>x.energy>0))parts.push('能量 +'+Math.min(...outcomes.map(x=>x.energy)))
  if(outcomes.every(x=>x.danger))parts.push('自损致命')
  else if(outcomes.some(x=>x.danger))parts.push('可能致命自损')
  else if(outcomes.every(x=>x.kill))parts.push('斩杀')
  else if(outcomes.some(x=>x.kill))parts.push('可能斩杀')
  else if(incoming(s)&&outcomes.every(x=>!x.loss))parts.push('回合末免伤')
  if(outcomes.every(x=>x.armor>0))parts.push('破甲 '+Math.min(...outcomes.map(x=>x.armor)))
  if(c.type==='mark'||c.type==='weak')parts.push((c.type==='mark'?'易伤':'虚弱')+' +'+c.v+' 回合')
  if(c.type==='stun')parts.push('跳过敌方行动')
  if(c.type==='power')parts.push('力量 +'+c.v)
  if(c.type==='double')parts.push('双倍 +'+c.v+' 次')
  if(c.type==='draw'||c.type==='quickDraw')parts.push('至多抽 '+c.v)
  if(c.type==='fix')parts.push('必胜 +'+c.v)
  const combo=(c.type==='armor'&&f.block)||(c.type==='rain'&&f.used>=2)||(c.type==='hurt'&&f.hurt)||(['collect','settle','interest'].includes(c.type)&&f.poison)||(c.type==='chain'&&f.used)
  if(combo)parts.unshift('连携')
  const math=outcomes[0].math
  const detail=math&&outcomes.length===1?`每段基础 ${math.damage} → 力量及被动后 ${math.base} · ${math.hits} 段${math.extra?' + 追击 '+math.extra:''}含倍率共 ${math.total} → 敌方技能后 ${math.adjusted} · 敌甲 ${math.armor} · 实扣 ${outcomes[0].hit}`:''
  return parts.length?`<strong title="${detail}" class="prediction${combo?' combo':''}">${parts.join(' · ')}</strong>`:''
}
export function effects(s,enemy){
  const f=s.fight
  const tags=[]
  function add(on,label,bad=false){if(on)tags.push(`<span class="${bad?'negative':'positive'}">${bad?'−':'+'} ${label}</span>`)}
  if(enemy){
    add(f.id===90,'逆影 · 每次攻击令敌攻 +3，上限 12；换轮复制余甲至多 10')
    add(f.armor,`护甲 ${f.armor} · 行动前清空`)
    add(f.power,`攻击 +${f.power} · 本场`)
    add(f.rage,'狂怒 · 本场攻击 +4')
    add(f.overbet,`加注反噬 · 本回合攻击 +${f.overbet}`)
    add(f.weak,`虚弱 ${f.weak} 回合 · 攻击减半`,true)
    add(f.mark,`易伤 ${f.mark} 回合 · 受击 ×1.5`,true)
    add(f.stun,'眩晕 · 跳过本次行动',true)
    add(f.poison,`中毒 ${f.poison} 层 · 行动前扣 ${Math.min(f.hp,f.poison)} 血，随后减 1 层`,true)
    add(f.protected,'禁言 · 下次进攻 −6',true)
    add(intent(s).pierce,`本次穿甲 ${intent(s).pierce}`)
  }else{
    const power=f.str+furyPower(s)+f.redPower+Number(s.gift===1&&s.hp*2<=s.max)+(s.items.includes(17)&&f.sealed!==17&&s.hp*2<=s.max?3:0)
    add(power,`当前每段攻击 +${power}（力量 ${f.str}）`)
    add(s.path===5&&f.turn<=2,`纸鸦 · 回合末扣敌方 2 血，余 ${3-f.turn} 次`)
    add(s.path===1,'铁棘 · 完全格挡反伤 3')
    add(s.path===3&&f.attacks===2,'追击 · 下次首段 +2')
    add(f.echoHit,'猩红暴君 · 本回合下一次攻击追加 65% 伤害')
    add(f.double,`双倍 · 剩 ${f.double} 次攻击`)
    add(f.fix,`必胜 ${f.fix} 次 · 加注跳过`)
    add(f.burst,'狂击 · 本回合下次攻击 +'+f.burst)
    add(f.reserve,`下回合能量 +${f.reserve}`)
    add(f.carry,`下回合抽牌 ${f.carry>0?'+':''}${f.carry}`,f.carry<0)
    add(f.discount,`下一张非 X 牌减 ${f.discount} 费 · 本回合`)
    add(f.retain,`下回合保留至多 ${f.retain} 甲`)
    add(f.scorch,`回火 · 本回合抵消 ${f.scorch} 甲`,true)
    add(f.haunts.length,`附身 ${f.haunts.length} 张 · 回合末反噬`,true)
    const powers={bastion:'换轮留甲百分比',fortune:'每回合前三次判定成功或蒸馏施毒',lucky:'判定成功加甲',painPower:'主动失血加甲',installment:'回合开始施毒',forge:'每回合首次增甲额外加甲',pact:'每张诅咒每回合加甲（最多三张）',profit:'每回合前三次支付加甲',scrap:'每回合前三张弃牌施毒',whirl:'每回合首次洗牌加甲并减费 1',frenzy:'每回合首次主动失血额外血怒'}
    for(const [key,name] of Object.entries(powers))add(f[key],`本场 · ${name} ${f[key]}`)
  }
  return `<div class="effects"><b>${enemy?'敌方':'我方'}状态</b>${tags.join('')||'暂无'}</div>`
}
export function workshop(s){
  return '<details><summary>炉边融合 · 消耗本次休息机会</summary>消耗两张未强化的牌，合成后至少保留四张。'+recipes.map(([a,b,out],i)=>`<button data-act="fuse" data-i="${i}" ${fusion(s,i)?'':'disabled'}>${card(a).name} + ${card(b).name} → ${card(out).name}<br>${card(out).text}</button>`).join('')+'</details>'
}
export function suitList(s){
  return '<details><summary>遗物套装 · 两件生效</summary>'+sets.map(set=>`<p>${set.name} ${setCount(s,set)}/4 · ${set.effect}<br>${set.ids.map(i=>s.items.includes(i)?'<b>✓ '+relics[i][0]+'</b>':relics[i][0]).join(' / ')}</p>`).join('')+'</details>'
}

const percent=p=>`${Math.round(p*1000)/10}%`
const resultNames={'必':'必胜','改':'改判','正':'成功','反':'失败'}
export function die(side){
  const label=resultNames[side]||'待判定'
  return `<i class="die" data-side="${side}" role="img" aria-label="${label}" title="${label}"></i>`
}
export function diceFace(c,results,s){
  const distribution=new Map()
  let all=0,kill=0,average=0
  for(const {hit,probability,dice,kill:lethal} of results){
    distribution.set(hit,(distribution.get(hit)||0)+probability)
    average+=hit*probability
    if(lethal)kill+=probability
    if(dice.length===c.checks&&!dice.includes('反'))all+=probability
  }
  const dice=Array.from({length:c.checks},(_,i)=>{
    const guaranteed=results.length&&results.every(row=>row.dice[i]&&row.dice[i]!=='反')
    return die(guaranteed?'必':'?')
  }).join('')
  const values=[...distribution.keys()].sort((a,b)=>a-b)
  const chance=all>=1-1e-9?(c.checks>1?'必定全中':'必定成功'):(c.checks>1?'全中 ':'成功 ')+percent(all)
  const label=kill>0?(kill>=1-1e-9?'斩杀':'斩杀 '+percent(kill)):''
  const details=[c.text]
  if(results.some(row=>row.math)){
    for(const hit of values)details.push(`实扣 ${hit} 点　${percent(distribution.get(hit))}`)
    details.push(`期望扣血 ${average.toFixed(1)} 点`)
  }
  const strip=`<span class="dice">${dice}</span>`
  const caption=results.length?`<span class="chance">${chance}${label?' · '+label:''}</span>`:''
  let damage=''
  if(values.length){
    const actual=range(values[0],values.at(-1))
    const base=printed(c,'hit',s)
    const original=base&&range(...base)
    const reference=original&&original!==actual?`<small>基础 ${original}</small>`:''
    const tone=base&&values[0]>=base[0]&&values.at(-1)>=base[1]?'gain':
      base&&values[0]<=base[0]&&values.at(-1)<=base[1]?'loss':'mixed'
    damage=`<strong class="prediction">伤 <span class="${reference?tone:''}">${actual}</span></strong>${reference}`
  }
  return {damage,strip,caption,details:details.join('\n')}
}
