import {selector,challengeInfo,risk,records} from './journey.js'
import {dayOf,daily,rooms,modifiers,traits,goldFor,chapterHeal,inversions,isAttack} from './ascension.js'
import {colors,awakenings,materials,stanceNames,spirits,gifts} from './careers.js'
import {die,diceFace,badge,prediction,effects,workshop,suitList,cardJobs,cardJobsOf,deckJobs,cardPurpose,purposeNames} from './tactics.js'
import {keepers,keeperOf,chapter,chapters} from './keepers.js'
import {upgraded,eventText,relicTier} from './expansion.js'
import {battleStage,cardIllustration,heroArt,routeSheet} from './illustrated.js'
import {worldArt} from './world-art.js'
import {currentEdition,withEdition,productionEdition,isRoses,isPixel,pixelWorld,rosesWorld,rosesReference} from './art-edition.js'
import {availableRooms,branchHighlights,branchLoad,hasBranches} from './routes.js'
import {burstDamage,debtCost,forecast,paths,canExchange,eventCard,drainGain,limits,healRoom,endPreview,cardIds,furyPower,odds,raiseOdds,hexCount,fatigueDamage,fatigueStart,roles,roleOf,canRemove,actualCost,cards,activeKeeper,restore,practice,create,act,preview,roomName,card,relics,intent,playable,restGain,events,eventAllowed} from './game.js'

import {captureBattle} from './combat-events.js'
import {playBattlePresentation,presentationLabels} from './battle-view.js'
import {bindBattleHand,syncHandFold} from './battle-hand.js'
import {gameWindow} from '../game-window.js'

const battleFocusQuery='(max-width: 720px), (orientation: landscape) and (max-height: 540px) and (pointer: coarse)'
export function openAscent(doc,uid,onPlaying,challenge) {
  gameWindow(doc,'ascent','草饲高塔',onPlaying,(dialog,minimize)=>{
    dialog.style.cssText='box-sizing:border-box;width:96vw;height:96dvh;max-width:100vw;max-height:100dvh;border:1px solid #697b75;padding:0;background:#36434a;color:#edece1;box-shadow:0 0 0 100vmax #000b'
    dialog.style.setProperty('--battle-window-bottom','2dvh')
    const host=doc.createElement('div')
    dialog.append(host)
    const close=()=>dialog.close()
    close.minimize=minimize
    const onBattleFocus=active=>{
      dialog.style.width=active?'100vw':'96vw'
      dialog.style.height=active?'100dvh':'96dvh'
      dialog.style.margin=active?'0':''
      dialog.style.borderWidth=active?'0':'1px'
      dialog.style.overscrollBehavior=active?'contain':''
      dialog.style.setProperty('--battle-window-bottom',active?'0px':'2dvh')
      if(active)dialog.scrollTop=0
    }
    return mount(host,uid,close,onPlaying,challenge,{artPreview:true,edition:productionEdition,onBattleFocus})
  })
}
const kinds={thief:'奇遇',fight:'遭遇',elite:'精英',boss:'关主',shop:'商店',event:'奇遇',rest:'休息'}
const goldLabel=label=>`<b class="chips" title="金币用于夜市购物和奇遇。新局重新计算。">${label}</b>`
const hints={thief:'以最大生命换取异职稀有牌，或用诅咒换取天赋',fight:'赢得 '+goldLabel('22 枚金币')+'，三选一收牌',elite:'高危战斗 · 额外获得一件遗物',shop:'购买卡牌、遗物或精简牌组',rest:'恢复生命或永久强化一张牌',event:'两种选择，代价各不相同',boss:'击败守桥人，夺取遗物并恢复 15 点生命'}
const icons={thief:'✧',fight:'♠',elite:'♣',boss:'♛',shop:'♦',rest:'♥',event:'?'}
const button=(a,name,i=0,cls='',disabled=false)=>`<button type="button" class="${cls}" data-act="${a}" data-i="${i}" ${disabled?'disabled':''}>${name}</button>`
const title=(tag,name,line)=>`<div class="title"><small>${tag}</small><h2>${name}</h2><p>${line}</p></div>`
const attribute=text=>String(text).replace(/[&<">]/g,ch=>({'&':'&amp;','<':'&lt;','"':'&quot;','>':'&gt;'}[ch]))
const schoolTints={通用:'#b7b6b0',幸运:'#efbf59',筹码:'#c79b53',循环:'#93d5d2',叠甲:'#95cfdf',卖血:'#ff887c',中毒:'#86d77c',
  弃牌:'#aeb4ff',诅咒:'#d69beb',蒸馏:'#77d3c2',引魂:'#a5d1b6',污染:'#e29c9b'}
function jobLabels(jobs,counts){
  return '<span class="card-jobs">'+jobs.map(({key,name,hint})=>`<span data-job="${key}" title="${hint}">${name}${counts?' '+counts[key]:''}</span>`).join('')+'</span>'
}
function deckReadout(s){
  return `<div class="deck-readout" aria-label="牌组用途"><span>牌组 ${s.deck.length} 张</span>${jobLabels(cardJobs,deckJobs(s.deck))}
    <small>一张牌可承担多种用途</small></div>`
}
export function face(id,i,action,disabled=false,compare=false,cost,state,selectable=false,frameTier,roses=isRoses()) {
  const c=card(id)
  const value=compare?`<em class="upgrade-diff">${c.base} → <strong>${c.v}</strong></em>`:`<strong>${c.v}</strong>`
  const effect=upgraded(id)?c.template.replace('#',value):c.text
  const job=c.owner?roleOf({role:c.owner}).name:''
  const origin=c.partner?job+' × '+roleOf({role:c.partner}).name:job?job+'专属':c.penalty||c.pollution?'':'公共'
  const label=[origin,c.penalty?'入手附身':c.school==='诅咒'?'咒术配合':c.school,c.penalty?'':c.tag].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ')
  const f=state?.fight
  const detail=action==='play'&&c.type==='exorcise'?(!f.haunts.length?'护甲 +5':f.triggered.transfer?'本回合已转嫁':'转嫁「'+card(f.haunts[0]).name+'」 · +9 伤害'):
    action==='play'&&c.type==='hex'?'当前额外伤害 +'+Math.min(12,hexCount(state)*4):
    action==='take'&&roleOf(state).signature?.includes(id)?roleOf(state).name+'招牌':''
  const [color,symbol]=badge(c)
  const purpose=cardPurpose(c)
  const inHand=action==='play'
  const outcomes=inHand&&!disabled?forecast(state,i):[]
  const dice=c.checks?diceFace(c,outcomes,state):null
  const head=`<span class="card-head">
    <span class="cost${cost!=null&&cost!==c.cost?' reduced':''}">${cost??c.cost}</span>
    <span class="card-title"><b>${c.name}</b><span class="card-type"><span class="purpose-name">${purposeNames[purpose]}</span><span class="sigil ${color}"${c.penalty?' role="img" aria-label="诅咒"':''}>${symbol}</span></span></span>
  </span>`
  const compact=inHand&&dice&&['jackpot','allIn','coin','grandPrize','chipAll'].includes(c.type)&&outcomes.length
  const quick=!compact&&outcomes.length?prediction(state,i,outcomes):''
  const stake=c.type==='chipAll'&&inHand?`<small>押全部 ${f.chips} 枚筹码</small>`:''
  const body=compact?`<span class="roll-body" title="${attribute(dice.details)}">${dice.damage}${stake}${dice.strip}${dice.caption}</span>`:
    `${quick}${dice?.strip||''}<small class="card-affinity">${label}</small>${detail?'<strong>'+detail+'</strong>':''}<span class="description">${effect}</span>${dice?.caption||''}`
  const primary=colors[c.owner]||'#a5acb4'
  const secondary=colors[c.partner]||primary
  const edge=`<i class="origin" style="--job-primary:${primary};--job-secondary:${secondary}" aria-hidden="true"></i>`
  const jobs=inHand?[]:cardJobsOf(c)
  const copy=head+cardIllustration(id,purpose,roses)+`<span class="rank-crest" aria-hidden="true"></span><span class="card-rule">${body}${jobs.length?jobLabels(jobs):''}</span>`+edge
  const cls='card tarot-card tier-'+(frameTier??c.rarity)+(c.checks?' fate':'')
  const traits=`data-purpose="${purpose}"${upgraded(id)&&!c.pollution?' data-upgraded':''}`
  const palette=`--career-left:${primary};--career-right:${secondary};--school-tint:${schoolTints[c.school]||primary};`
  if(inHand){
    const offense=isAttack(c)||outcomes.some(x=>x.hit||x.armor||x.poison)||/中毒|易伤|虚弱|敌人跳过/.test(c.template)
    const fan=Math.max(-3,Math.min(3,i-(f.hand.length-1)/2))
    const exhausted=cost==='X'?!f.energy:f.energy<cost
    return `<button type="button" class="${cls}" ${traits} data-act="play" data-i="${i}" data-aim="${offense?'enemy':'hero'}"
      data-rule="${attribute(c.text)}" aria-description="${attribute(c.text)}"${selectable?' aria-pressed="false"':''} data-low-energy="${exhausted}" style="${palette}--card-angle:${fan*1.65}deg;--card-rise:${Math.abs(fan)*2}px" ${disabled?'disabled':''}>${copy}</button>`
  }
  return action?`<button type="button" class="${cls}" ${traits} style="${palette}" data-act="${action}" data-i="${i}" ${disabled?'disabled':''}>${copy}</button>`:
    `<span class="${cls}" ${traits} style="${palette}">${copy}</span>`
}
const list=(ids,fn)=>'<div class="cards">'+ids.map(fn).join('')+'</div>'
function bar(hp,max,armor,label) {
  const badge=armor>0?`<b class="armor"><span aria-hidden="true"></span>护甲 ${armor}</b>`:''
  return `<div class="life-bar${armor>0?' armored':''}">
    <meter aria-label="${label}" min="0" max="${max}" value="${hp}"></meter>${badge}
  </div>`
}
function hallmark(k){
  return `<div class="signature"><b>${k.skill}</b>　${k.rule}</div>`
}
function collection(){
  const cardsBy=(name,ids,tip='')=>`<details><summary>${name} · ${ids.length} 张</summary>${tip?'<p>'+tip+'</p>':''}${list(ids,id=>face(id+100,0,null,false,true))}</details>`
  const categories={基础攻击:[0,5,6,12,19,39,64],基础防御:[1,7,8,13,33,207],过牌辅助:[4,61,62,206],战术干扰:[9,10,23,34],通用强化:[11,35,65],特殊救场:[18,27,28,52,90]}
  return title(cards.length+' 张卡牌　/　'+relics.length+' 件遗物','构筑图鉴','箭头右侧是强化后的数值。守关信物收录在守关者名录。')+
    '<h3>职业专属牌</h3>'+roles.map(r=>cardsBy(r.name,cardIds.filter(id=>card(id).owner===r.id&&!card(id).partner),r.talent.text)).join('')+
    cardsBy('双职业',cardIds.filter(id=>card(id).partner),'两种职业均可获得。')+
    '<h3>公共牌</h3>'+Object.entries(categories).map(([name,ids])=>cardsBy(name,ids)).join('')+
    cardsBy('诅咒',cardIds.filter(id=>card(id).penalty),'所有职业都可能在奇遇中受到诅咒，入手后立即附身。')+
    '<h3>遗物</h3>'+
    ['初始','普通','罕见','稀有','传说'].map(tier=>{
      const group=relics.filter((_,i)=>relicTier(i)===tier)
      return '<details><summary>'+tier+'遗物 · '+group.length+' 件</summary>'+group.map(([name,text])=>'<p><strong>'+name+'</strong>　'+text+'</p>').join('')+'</details>'
    }).join('')
}
function codex(s){
  return title('天上人间　/　48 席','守关者名录','以当前牌组满血试战，难度按第 11 层计算。试战不影响主线进度，不掉落奖励。')+
    '<label class="lookup">查找守关者<input type="search" placeholder="昵称、称号、技能或信物"></label><p class="empty" hidden>没有匹配的守关者。</p>'+
    '<div class="roster">'+keepers.map(k=>`<section>
      <small>${k.title}${s.trophies.includes(k.id)?'　✓ 已击败':''}</small><h3>${k.name}</h3>
      ${hallmark(k)}<p><strong>${k.item}</strong>　${k.boon}</p>
      ${button('practice','试战 →',k.id)}</section>`).join('')+'</div>'
}
function route(s,illustrated,artPreview){
  const rooms=s.route[s.floor-1],k=keeperOf(rooms[0])
  const available=availableRooms(s)
  const branches=hasBranches(s)
  const byLane=(a,b)=>(rooms[a].lane??a)-(rooms[b].lane??b)
  const ordered=rooms.map((_,index)=>index).sort(byLane)
  const directions={2:['左路','右路'],3:['左路','中路','右路'],4:['左路','中左路','中右路','右路']}
  const label=s.floor===1?'入场券只有半张':s.floor===10?'赌城最后一桌':s.floor===31?'半张票的背面':k?(rooms[0].trial?'封印试炼':k.title):'高塔里的岔路'
  const line=s.floor===1?'「另一半，赢了我就给你。」52D 把骰子推过桌沿。挑一个对手，往第十层走。':
    s.floor===10?'52D 把发卡摘下，压在半张入场券上。「你想押什么？」':
    s.floor===31?'「你还记得吗？我们赌的，从来就不是这张票。」':k?'「'+k.quote+'」':'生命、金币、遗物和牌组会带到下一层。只能选一条路。'
  const choices=title('第 '+s.floor+' 层　/　'+chapters[chapter(s.floor)],label,line)+
    '<div class="choices">'+ordered.filter(i=>available.includes(i)).map(i=>{
      const r=rooms[i]
      const boss=keeperOf(r)
      const extra=rooms[r.special||r.kind]
      const stops=branches?branchHighlights(s,i):[]
      const ahead=stops.length?'<small class="route-stops">'+stops.map(({floor,label,optional})=>`<span>${floor}F ${label}${optional?'（可选）':''}</span>`).join('')+'</small>':''
      const load=branches&&available.length>1?branchLoad(s,i):[]
      const threats=load.flatMap(([min,max],i)=>max?[`${min===max?min:`${min}–${max}`} 场${i?'精英或试炼':'普通战斗'}`]:[])
      const forecast=threats.length?`<small class="route-load">之后 · ${threats.join(' / ')}</small>`:''
      const lane=branches&&rooms.length>1?directions[rooms.length][ordered.indexOf(i)]+'　·　':''
      const desc=extra?'<p>'+extra[1]+'</p>':r.id===90?'<p>隐藏强敌 · 每次攻击令镜中人本回合攻击 +3，最多 +12；下回合复制你的剩余护甲，最多 10 点。胜利额外获得遗物。</p>':boss?hallmark(boss)+'<p>信物 · '+boss.item+'　'+boss.boon+'</p>'+
        (r.trial?'<p class="gold">胜利可得一枚封印。绕行会错过隐藏终章。</p>':''):
        '<p>'+(s.floor===10?'半血后提升攻击':s.floor===31?'每回合逆序借用一件信物原主的技能。第 4 张牌起每张使本回合进攻 +4，半血后狂怒。':
        r.kind==='fight'?'赢得 '+goldLabel((goldFor(s,'fight')+(s.items.includes(3)?12:0))+' 枚金币')+'，三选一收牌':
          r.kind==='rest'?`恢复 ${Math.min(s.max-s.hp,restGain(s))} 点生命，或强化一张牌`:hints[r.kind])+'</p>'
      return button('enter','<small>'+lane+(icons[r.kind]||'✦')+'　'+(kinds[r.kind]||'险境')+'</small><h3>'+roomName(r)+'</h3>'+
        (['fight','elite','boss'].includes(r.kind)?'<span>'+preview(s,r.id,r)+'</span>'+modifiers(s,r).map(t=>'<p class="gold">'+t+' · '+traits[t]+'</p>').join(''):'')+
        desc+ahead+forecast+'<strong>进入　→</strong>',i,'choice '+r.kind)
    }).join('')+'</div>'
  return illustrated?`<div class="illustrated-route">${routeSheet(s,artPreview)}<section class="route-choices">${choices}</section></div>`:
    (branches?'<details class="text-route"><summary>查看路线</summary>'+routeSheet(s)+'</details>':'')+choices
}
function furyPanel(s,compact){
  const f=s.fight
  const price=s.awake==='嗜血之王'?3:4
  const locked=f.spent||f.fury<price
  return `<div class="fury">
    <div><b>血怒　${f.fury} / 12</b>　每段伤害 +${furyPower(s)}
      <div class="rage-meter">${Array.from({length:12},(_,i)=>'<i class="'+(i<f.fury?'lit':'')+'"></i>').join('')}</div>
    </div>
    ${compact&&!f.burst?'':`<p aria-live="polite">${f.burst?'狂击就绪 · 本回合下次攻击 +'+f.burst:f.burstUsed?'狂击已结算':f.spent?'饮血已用 · 恢复生命':'狂击需 '+price+' 血怒，饮血需 4 · 饮血每 3 伤回 1，整场一次。'}</p>`}
    <div>${button('burst','狂击 +'+burstDamage(s),0,'',locked)} ${button('drain',f.drained?'饮血已用':'饮血 +'+drainGain(s),0,'',locked||f.fury<4||!drainGain(s))}</div>
  </div>`
}
function professionPanel(s,compact=false){
  const f=s.fight
  if(s.role==='gambler')return ''
  if(s.role==='berserker')return furyPanel(s,compact)
  let line='',controls='',tip=''
  const blocked=f.used>=24||f.jobUsed
  if(s.role==='sentinel'){
    line='架势 · '+stanceNames[f.stance]+(f.thorn?'　额外反伤 '+f.thorn:'')
    controls=stanceNames.map((name,i)=>button('stance',name,i,i===f.stance?'primary':'',blocked||i===f.stance)).join('')
    tip='每回合可换一次。坚守保留一半护甲，反击完防反伤 7，破阵消耗至多 4 甲，每甲增伤 2。'
  }else if(s.role==='alchemist'){
    line='蒸馏　'+Array.from({length:3},(_,i)=>materials[f.mix[i]]||'◇').join(' · ')
    controls=materials.map((name,i)=>button('mix','注入'+name,i,'vial v'+i,blocked)).join('')
    tip='每回合可注入一次，主动施毒自动注入毒素。满三瓶触发，每毒 +1 毒，每火 3 伤，每霜 2 甲。毒火消耗至多 8 毒造成 1.5 倍伤害（向上取整），每战首次火霜虚弱、首次三霜冻结，三火额外 6 伤。'
  }else if(s.role==='pact'){
    line='契约 · '+(f.debts.map((d,i)=>'第 '+d.due+' 回合还 '+debtCost(s,i)+' 能量').join(' / ')||'无欠款')
    controls=button('borrow',s.inverse?'借 2 能量':'借 1 能量',0,'',blocked||f.energy+f.paid>=10)+button('redeem','赎契 · 1 费',0,'',blocked||!f.energy||!f.haunts.length)
    tip=roleOf(s).talent.text
  }else if(s.role==='magician'){
    line='袖藏 '+f.sleeve.length+' / 3'
    controls=f.sleeve.map(({id},i)=>button('retrieve','取回 '+card(id).name,i,'',f.hand.length>=12||blocked)).join('')
    if(f.stashed<(s.awake==='千面'?2:1)&&f.sleeve.length<3)controls+='<details><summary>选择手牌藏入袖中</summary>'+f.hand.map((id,i)=>button('stashCard',card(id).name,i,'',blocked)).join('')+'</details>'
    tip=roleOf(s).talent.text
  }else if(s.role==='reaper'){
    line='灵魂 '+f.souls+' / 9　亡者 '+f.dead+'　随从 '+f.army.length+' / 3'
    controls=spirits.map((name,i)=>button('summon','召'+name,i,'',blocked||!f.souls||f.army.length>=3)).join('')
    controls+=f.army.map(({kind,life},i)=>button('bury','献祭 '+spirits[kind]+' · 余 '+life+' 次',i,'',blocked)).join('')
    tip='每回合可用 1 魂召唤或免费献祭。回合末骷髅、怨灵各打 1 伤，傀儡加 3 甲。行动两次或献祭后返 1 魂，并依次对应 1 伤、1 毒、3 甲。'
  }
  if(s.awake)tip+=' '+s.awake+' · '+awakenings[s.role].find(([name])=>name===s.awake)?.[1]
  if(s.inverse)tip=inversions[s.role]+' '+tip
  return `<section class="profession" style="--job:${colors[s.role]}"><b>${line}</b><div>${controls}</div>${compact?'':`<details><summary>${roleOf(s).talent.name} · 规则</summary>${tip}</details>`}</section>`
}
function wager(s,compact=false){
  const f=s.fight
  if(s.role!=='gambler'&&!s.items.includes(86))return ''
  const available=f.hand.some((id,i)=>card(id).checks&&playable(s,id,i))
  const chipMultiplier=s.role==='gambler'&&s.inverse?2:1
  const risk=intent(s).attack===undefined?'本回合无进攻惩罚':'本回合敌攻 +3（虚弱前）'
  const result=[...(f.lastCheck||'')].map(die).join('')
  return `<div class="bankroll">
    <b class="tokens" aria-live="polite" title="仅本场使用。自然判定成功 +2，加注成功 +3，必胜和改判不产筹码。">筹码 ${f.chips} / ${limits.chips}</b>
    ${compact?'':`<small>${f.exchanged?'本回合已兑换':s.awake==='赌场大亨'?'剩余兑换 '+(2-f.exchanges)+' 次':'每回合二选一'}</small>`}
    <div>${button('buyFix','6 枚换 2 次必胜',0,'',!canExchange(s,'buyFix'))}
    ${button('buyEnergy','8 枚换 1 能量',0,'',!canExchange(s,'buyEnergy'))}</div>
  </div>`+(s.role!=='gambler'?'':`<div class="wager${f.raising?' raised':''}">
    <div>${compact?'':'<b class="gold">♠ 赌徒</b>　'}下次判定 <strong>${odds(s)}</strong>${result?'<span class="dice history-dice" aria-label="上次判定">上次 '+result+'</span>':''}</div>
    ${compact&&!f.wagerResult?'':`<p aria-live="polite">${f.wagerResult||(f.raising?'只押第一枚，保留必胜和骰盅。':'')+(s.awake==='命运赌徒'?'押中 +'+6*chipMultiplier+' 筹码、2 能量并抽 2 张。押输最多丢 4 枚，下回合少抽 1 张，敌人进攻 +6，立即获得 1 次必胜。':'押中 +'+(s.awake==='赌场大亨'?4:3)*chipMultiplier+' 筹码、1 能量并抽 1 张。押输最多丢 2 枚，下回合少抽 1 张，'+risk+'。')}</p>`}
    ${button('raise',f.wagerResult?'本回合已押':f.raising?'撤销加注':'加注 · '+raiseOdds(s)+'%',0,f.raising?'primary':raiseOdds(s)<50?'raise-low':raiseOdds(s)>=75?'raise-high':'',!!f.wagerResult||(!available&&!f.raising))}
  </div>`)
}
function energyMeter(f){
  const total=Math.max(3,f.energy+(f.paid||0))
  const segments=Array.from({length:total},(_,i)=>`<i class="${i<f.energy?'lit':''}"></i>`).join('')
  return `<div class="resources"><b class="gold">能量 ${f.energy}</b>
    <span class="energy-meter" role="meter" aria-label="剩余能量" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${f.energy}">${segments}</span></div>`
}
function battleSupplies(s){
  const ward=s.fight?.sealed
  const items=s.items.map(id=>`<li${id===ward?' class="sealed"':''}><b>${relics[id][0]}</b>${id===ward?'（封印）':''}<br>${relics[id][1]}</li>`).join('')
  const tokens=s.trophies.map(id=>`<li><b>${keepers[id].item}</b><br>${keepers[id].boon}</li>`).join('')
  return `<section class="battle-supplies" aria-label="本局资源">
    <b>${roleOf(s).name}</b><span>第 ${s.floor} 层</span><span>${s.daily?'每日 · ':''}升格 ${s.level||0}${s.inverse?' · 逆位':''}</span><span class="gold">金币 ${s.cash}</span>
    <span>${s.practice?'试战':'封印 '+s.seals+'/2'}</span>
    <details><summary>遗物 ${s.items.length}${s.trophies.length?' · 信物 '+s.trophies.length:''}</summary><ul>${items+tokens||'<li>尚无遗物。</li>'}</ul></details>
  </section>`
}
function battle(s,illustrated,artPreview,backdrop){
  const board=content=>{
    if(!illustrated)return content
    const supplies=battleSupplies(s)
    return artPreview?battleStage(s,true,backdrop,{supplies,content}):
      `${supplies}<section class="battle-board" aria-label="战斗桌面">${battleStage(s,false,backdrop)}${content}</section>`
  }
  if(s.fight.bet)return board('<div class="battle-prompt">'+title('庄家邀约','押一把？','五成赢 2 能量，失败扣 6 生命。当前金币 '+s.cash+'，生命 '+s.hp)+button('bet','接受')+button('bet','拒绝 · 敌人 +8 甲',1)+button('bet','支付 15 金币',2,'',s.cash<15)+'</div>')
  if(s.fight.pledge?.length)return board('<div class="battle-prompt">'+title('终局庄家','收债','选一件遗物，暂时封印两个回合。')+s.fight.pledge.map((id,i)=>button('seal',relics[id][0]+' · '+relics[id][1],i,'choice')).join('')+'</div>')
  const f=s.fight,{action,damage,victory,lost,revived}=endPreview(s)
  const forecast=victory?'结束回合即可赢得战斗':lost?'若现在结束，本局将落败':revived?'若现在结束，将触发保命效果':damage?'若现在结束，将损失 '+damage+' 点生命':'本回合预计不会受伤'
  const curses=f.haunts.map(card)
  const playableNow=f.hand.some((id,i)=>playable(s,id,i))
  const hand=list(f.hand,(id,i)=>face(id,i,'play',!playable(s,id,i),false,actualCost(s,id,i),s,illustrated))
  const measures=`<div class="encounter">
    <div><small>第 ${f.turn} 回合　/　${kinds[s.room.kind]}</small><h2>${roomName(s.room)}</h2>
    <b class="red">生命 ${f.hp} / ${f.max}</b>　${bar(f.hp,f.max,f.armor,'敌人生命')}
    ${effects(s,true)}</div>
    <div class="intent"><small>敌人意图</small><h3>${action?.text??'不会行动'}</h3>
    <span>${forecast}</span></div></div>`
  const info=`${f.turn>=fatigueStart-3&&f.poison<f.hp?'<p class="red">'+(fatigueDamage(s)?'疲劳 · 本回合结束失去 '+fatigueDamage(s)+' 点生命，之后每回合多失去 1 点。':'第 '+fatigueStart+' 回合起将受到递增的疲劳伤害。')+'护甲无法抵挡。</p>':''}
    ${keeperOf(s.room)?hallmark(keeperOf(s.room)):f.id===13?hallmark(activeKeeper(s))+
      '<p class="echo">下回合 · '+activeKeeper(s,1).skill+'　'+activeKeeper(s,1).rule+'</p><p class="echo">终局加注 · 第 4 张牌起每张使本回合进攻 +4。回合末若生命不超过一半，狂怒 +4。</p>':''}
    ${!illustrated?`<section class="player${s.hp*4<=s.max?' danger':''}" aria-label="我的状态">
      <div class="health"><b aria-live="polite">♥ 我的生命　${s.hp} / ${s.max}</b>${bar(s.hp,s.max,f.block,'我的生命')}</div>
      ${energyMeter(f)}
      ${button('end','结束回合',0,playableNow?'':'primary')}
      ${effects(s,false)}
    </section>`:''}
    <details class="ledger"><summary>本回合计数与触发记录</summary>已出 ${f.used} 张 · 攻击 ${f.attacks} 次 · 弃牌 ${f.dropped} 张 · 累计洗牌 ${f.shuffles||0} 次 · 牌组诅咒 ${hexCount(s)} · 被动施毒 ${f.passiveDebt||0}/${limits.passiveDebt} · 幸运毒印 ${f.fortuneProcs||0}/3</details>
    ${!illustrated?professionPanel(s)+wager(s):''}
    ${f.healed||f.block>=limits.block||f.paid>=7?'<p class="gold">本回合还可治疗 '+healRoom(f)+' · 本场剩余治疗 '+((f.healLimit??limits.heal)-(f.healed||0))+' · 护甲 '+f.block+'/'+limits.block+' · 已耗能量 '+(f.paid||0)+'/'+limits.energy+'</p>':''}
    ${!illustrated?`<p class="sub">牌面 → 实际 · ↑ 增加，↓ 减少 · 点击出牌　抽牌堆 ${f.pile.length} / 弃牌堆 ${f.discard.length}　洗牌 ${f.turnShuffles||0}/2</p>`:''}
    ${!illustrated&&s.items.includes(21)&&f.sealed!==21?'<p class="sub">义眼 · '+(f.pile.slice(-3).reverse().map(id=>card(id).name).join(' → ')||'抽牌堆已空')+'</p>':''}
    ${curses.length?'<p class="malice">已附身 · 回合末反噬'+curses.map(c=>'<br>'+c.name+' · '+c.penalty).join('')+'</p>':''}
    ${f.used>=16?'<p>本回合已出 '+f.used+' / 24 张牌。</p>':''}
    ${!playableNow&&!illustrated?'<p class="gold">暂无可用手牌，请结束回合。</p>':''}
    ${f.id===12?'<p>52D 在回合末生命不超过一半时进入狂怒，之后进攻 +4。</p>':''}`
  if(!illustrated)return challengeInfo(s)+measures+info+hand
  const total=Math.max(3,f.energy+(f.paid||0))
  const orbs=Array.from({length:total},(_,i)=>`<i class="${i<f.energy?'lit':''}"></i>`).join('')
  const pile=(kind,label,ids)=>{
    const counts=new Map()
    for(const id of ids)counts.set(id,(counts.get(id)||0)+1)
    const list=[...counts].sort(([id],[other])=>id-other).map(([id,n])=>`<li>${card(id).name}${n>1?' ×'+n:''}</li>`)
    const peek=kind==='draw'&&s.items.includes(21)&&f.sealed!==21?'<li class="gold">义眼 · '+(ids.slice(-3).reverse().map(id=>card(id).name).join(' → ')||'牌堆已空')+'</li>':''
    return `<details class="battle-stack"><summary class="battle-pile" data-pile="${kind}"><i></i>${label} <b data-battle-count="${kind}">${ids.length}</b></summary>
      <ul aria-label="${label}堆">${peek}${list.join('')||'<li>空</li>'}</ul></details>`
  }
  const career=`<div class="battle-career" data-career="${s.role}" aria-label="${roleOf(s).name}职业操作">${professionPanel(s,true)}${wager(s,true)}</div>`
  const handControl=`<div class="battle-hand"${artPreview?' id="ascent-hand"':''} tabindex="0" aria-label="手牌，可横向滚动">${hand}</div>`
  const draw=pile('draw','抽牌',f.pile),discard=pile('discard','弃牌',f.discard)
  const centeredEnergy=artPreview&&isPixel()
  const energy=`<span class="battle-orb-group${f.energy?'':' empty'}"${centeredEnergy?' role="status"':''}><span class="battle-energy-value">能量 <b data-battle-count="energy">${f.energy}</b></span><span class="battle-orbs" aria-hidden="true">${orbs}</span></span>`
  const turn=`<span class="battle-turn-controls"><small class="battle-forecast${damage?' warns':''}">${forecast}</small>${button('end','结束回合',0,playableNow?'battle-end':'battle-end ready')}</span>`
  const hint=`<p class="hand-tip"><span>点牌选定后点目标，或直接拖牌</span><span>点牌选定后点目标，长按查看效果</span></p>`
  return board(`<section class="battle-table" aria-label="出牌区">${career}${artPreview?
    `${centeredEnergy?`<div class="combat-energy-center">${energy}</div>`:''}
    <div class="combat-controls"><div class="combat-left">${centeredEnergy?'':energy}${draw}</div>${handControl}<div class="combat-right">${turn}${discard}</div></div>
    <div class="combat-hand-tools">${hint}<button type="button" data-hand-fold aria-controls="ascent-hand" aria-expanded="true">收起手牌</button></div>`:
    `${hint}${handControl}<div class="battle-table-bar">${draw}${energy}${discard}${turn}</div>`}
  </section>`)+`<div class="battle-details">${challengeInfo(s)}${effects(s,false)}${effects(s,true)}${info}</div>`
}
function merchandise({kind,id}){
  if(kind==='card')return face(id)
  const relic=kind==='relic'
  const [name,text]=relic?relics[id]:kind==='heal'?['热汤','恢复 18 点生命。']:['剪刀','移除一张牌。']
  const tier=relic?relicTier(id):'基础'
  const symbol=relic?'✦ 遗物':kind==='heal'?'♥ 恢复':'✂ 精简'
  return `<span class="card tier-${tier}">
    <span class="card-head"><span class="card-title"><span class="sigil ${relic?'luck':kind==='heal'?'toxin':'guard'}">${symbol}</span> <b>${name}</b></span></span>
    <span class="description">${text}</span>
  </span>`
}
function shop(s){
  const goods=s.stock.map((item,i)=>{
    const {kind,price,sold}=item
    const disabled=sold||price>s.cash||(kind==='heal'&&s.hp===s.max)||(kind==='remove'&&s.deck.length<=3)
    const tag=`<span class="shop-price">${sold?'售罄':goldLabel(price+' 金币')}</span>`
    const buy=button('buy',merchandise(item)+tag,i,'shop-buy',disabled)
    const hp=Math.ceil(price/4)
    const barter=s.items.includes(25)&&!sold&&['card','relic'].includes(kind)
    return `<div class="shop-item${sold?' sold':''}">${buy}${barter?button('barter','改付 '+hp+' 生命',i,'shop-barter',s.hp<=hp):''}</div>`
  })
  return title('夜市','夜市商店','购买后可以继续挑选。金币仅在本局有效。')+
    deckReadout(s)+'<div class="shop-grid">'+goods.join('')+'</div>'+button('leave','离开夜市 →')
}
function scene(s,illustrated,artPreview,backdrop){
  if(s.practice&&s.phase!=='battle')return title('图鉴试战 · '+keeperOf(s.room).name,s.phase==='won'?'试战胜利':'试战落败','主线进度未变。')+button('return','返回名录',0,'primary')
  switch(s.phase){
    case 'duplicate':return title('镜像之间','复制并强化一张牌','原牌仍留在牌组中。')+list(s.deck,(id,i)=>face(id,i,'duplicate'))+button('skip','跳过')
    case 'risk':return risk(s,face)+(s.room.kind==='forget'?s.items.map((id,i)=>button('forget','舍弃 '+relics[id][0],i,'',s.deck.length<5||id===86)).join(''):'')+button('leave','离开')
    case 'awakening':return title('第五层 · 觉醒',roleOf(s).name+'的抉择','选择一项能力，持续至本局结束。')+
      '<div class="choices">'+awakenings[s.role].map(([name,text],i)=>button('awaken','<h3>'+name+'</h3><p>'+text+'</p>',i,'choice')).join('')+'</div>'
    case 'thief':return title('奇遇','命运的窃贼','失去 8 点最大生命带走一张异职稀有牌，或选择下方交易。')+
      list(s.stolen,(id,i)=>face(id,i,'steal',s.max<=8))+button('gift','接受噩梦，获得 '+roles[s.giftIndex].name+'天赋 · '+gifts[s.giftIndex])+button('leave','收下 15 金币离开')
    case 'route':return route(s,illustrated,artPreview)
    case 'battle':return battle(s,illustrated,artPreview,backdrop)
    case 'pass':{
      const n=chapter(s.floor),hidden=s.floor===30
      return title(chapters[n]+' · 已攻克',hidden?'两枚封印，一张旧票':'下一站 · '+chapters[n+1],
        ['52D 把另一半票推过来。接缝处浮出四十八个名字。','长街的灯逐盏熄灭。尽头的王座，正等着下一位挑战者。','票背的两枚封印亮了起来。你可以带着胜利离开，也可以再赌一次。'][n])+
        (keeperOf(s.room)?'<p>获得信物 · '+keeperOf(s.room).item+'　'+keeperOf(s.room).boon+'</p>':'')+
        '<p>保留当前构筑和金币，继续时恢复 '+chapterHeal(s)+' 点生命。第 13 和 23 层的试炼各有一枚封印。</p>'+
        button('ascend',hidden?'进入隐藏终章':'继续登阶 →',0,'primary')+(hidden?button('finish','收下胜利'):'')
    }
    case 'reward':return title('战斗胜利',s.items.includes(29)?'贪婪之冠 · 还需选 '+s.picks+' 张':'带走一张牌',keeperOf(s.room)?'信物 · '+keeperOf(s.room).item+'　'+keeperOf(s.room).boon+(s.room.trial?' 已获得一枚封印。':''):s.prize!=null?'获得遗物「'+relics[s.prize].slice(0,2).join('」 · '):s.items.includes(29)?'本次必须选择两张牌。':'点击收下，也可以保持精简的牌组。')+
      deckReadout(s)+list(s.offer,(id,i)=>face(id,i,'take',false,false,undefined,s))+(s.items.includes(29)?'':button('skip','不加牌 · 继续 →'))
    case 'event':{
      const [name,line,...choices]=events[s.room.id]
      if(!eventAllowed(s,0)&&!eventAllowed(s,1))return title('奇遇',name,'当前无法达成任何条件。')+button('leave','离开')
      if(choices.every(c=>c.card!==undefined))return title('奇遇 · 选一张加入牌组',name,line)+
        list(choices,(c,i)=>face(eventCard(s,c.card),i,'event',!eventAllowed(s,i)))
      return title('奇遇',name,line)+'<div class="choices">'+choices.map((label,i)=>button('event',eventText(label)+(label.curse?'<p>'+card(label.curse).text+'</p>':''),i,'choice',!eventAllowed(s,i))).join('')+'</div>'
    }
    case 'rest':return workshop(s)+title('休息',roomName(s.room),s.trophies.some(id=>keepers[id].name==='麦麦')?'麦麦认出了你衣领上的麦穗扣。「老朋友，面包给你留着呢。」':'麦麦往炉里添了把柴。「火还够烤一炉面包，或者淬一张牌。」')+
      '<div class="choices">'+button('rest','休息 · 恢复 '+restGain(s)+' 点生命',0,'choice')+button('upgrade','强化一张牌',0,'choice',!s.deck.some(id=>!upgraded(id)))+'</div>'
    case 'upgrade':case 'remove':{
      const up=s.phase==='upgrade'
      return title('牌组调整',up?'强化一张牌':s.forget?'还需移除 '+s.forget+' 张牌':'移除一张牌',up?'箭头右侧是强化后的数值。点击牌面强化，每张牌限一次。':'至少保留三张牌，其中一张须能反复造成伤害或施加中毒，且不依赖额外条件。')+
        list(s.deck,(id,i)=>up&&upgraded(id)?'':face(up?id+100:id,i,'choose',!up&&!canRemove(s,i),up))+(s.forget?'':button('back','返回'))
    }
    case 'shop':return shop(s)
    case 'won':case 'lost':{
      const win=s.phase==='won'
      return title(win?'通关 · 第 '+s.floor+' 层':'止步于第 '+s.floor+' 层',win?(s.floor===31?'最后的庄家':'高塔之巅'):'桌上又空了一个位置',
        win?(s.floor===31?'52D 把座位让给了你。「下次有人来，记得把票撕成两半。」':'你登上了王座。集齐第 13、23 层的封印，还可以挑战隐藏终章。'):'「知足是凡人的美德，胆怯是赌徒的禁忌。」')+
        '<p>击败 '+s.wins+' 位对手 · '+s.items.length+' 件遗物 · '+s.deck.length+' 张牌 · '+goldLabel(s.cash+' 枚金币')+'</p>'+button('roles','再赌一局',0,'primary')+(Number.isInteger(s.initialSeed)?button('share','复制同种子挑战'): '')
    }
  }
}
const rules=`<h2>赌桌规矩</h2>
<p>${goldLabel('金币')} 用于夜市购物和奇遇，整局保留。赌徒的战斗筹码独立结算，不能与金币兑换。</p>
<p>赌徒每场起始有 3 枚筹码，上限 30。自然判定成功 +2，加注成功改为 +3。必胜、骰盅改判不额外产筹码。默认每回合兑换一次，战斗结束清空。</p>
<p>手牌上限 12 张，每回合最多打出 24 张。单场战斗从第 ${fatigueStart} 回合起，回合末因疲劳失去 1 点生命，之后每回合多失去 1 点，无视护甲。能力牌打出后本场持续生效，消耗牌打出后本场移除。主动弃牌不包括回合结束时的自动弃牌。</p><p>诅咒每次入手都会附身，回合末依次反噬。打出、弃掉、净化都不会解咒。每回合可用「厄运转嫁」解除最早的一道附身并增加攻击伤害。转嫁不改变牌组咒数。牌组咒数按永久牌组中的诅咒张数加上本场「代价」生成的噩梦计算。净化只移除本场手牌，不扣咒数。</p>
<p>奖励和夜市前两张为本职业专属，第三张提供公共牌或双职业牌。持有破碎的命运之轮时，第三张也可能是赌徒牌。精英提高稀有牌和双职业牌权重。第五层战后选择觉醒。第六层有机会遇到命运的窃贼，交换异职能力。</p>
<p>三章共 30 层。第 10 层击败 52D 后，群友守关者登场。击败第 13 和 23 层试炼守关者可开启第 31 层。每回合抽五张牌，每回合基础能量为 3。牌面数字是费用，点击立即使用，目标只有当前对手。</p>
<p>结束回合后敌人按意图行动。除穿甲外，护甲先抵伤，下回合默认清空。手牌进入弃牌堆，抽牌堆用尽时重新洗牌。减费效果会在打出下一张非 X 费牌时用掉，包括原本就是零费的牌。</p>
<p>战斗内每回合最多恢复 ${limits.turnHeal} 点生命，标准局整场最多 ${limits.heal} 点，战后奖励另算。护甲上限 ${limits.block}，跨回合最多保留 ${limits.retain}。关主每第三次进攻有四分之一伤害穿甲，向上取整。每回合累计最多支付 10 能量，最多蓄能 3 点，最多洗牌 2 次、出 24 张牌。</p>
<p>未觉醒时，狂战士每主动失去 1 生命积 1 血怒，战斗结束清空。每回合可花 4 点发动狂击或饮血。狂击只给本回合下一次攻击的首段加 7 伤害，饮血按本回合攻击穿过护甲后的实际伤害，每 3 点回 1 生命，上限 3 点且不超过本场主动失血量，每场仅一次。敌人攻击不会积攒血怒。</p>
<p>判定基础成功率为 50%。骰子标记判定牌，每枚骰子代表一次判定。金色骰子表示保底，空心骰子表示待判定。每次普通判定消耗 1 次可用必胜。赌徒每回合可加注一次，仅下一枚跳过必胜和骰盅，仍享受祈愿绳。加注胜率每回合公开，基础值为 25%、50% 或 75%，祈愿绳提高 20 个百分点。押中额外获得 1 能量并抽 1 张。押输最多丢 2 枚筹码，下回合少抽 1 张，敌人本回合若进攻则攻击 +3，之后结算虚弱。出牌前可撤销，回合结束自动取消。上次掷骰中绿骰为成功，红骰为失败，金骰为必胜，紫骰为骰盅改判。</p>
<p>力量提高每段伤害，易伤增加一半攻击伤害，虚弱令敌方攻击减半。敌人行动前，中毒每层扣 1 点生命，无视护甲，然后减少 1 层。遗物和信物自动施加的中毒每场合计最多 10 层，主动用牌施加中毒不占此额度。</p>
<p>每场战斗结束清空临时状态。精英和守桥人掉落遗物。群友守关者掉落信物并恢复 8 点生命。生命归零本局结束。每个职业通关后解锁下一档升格和逆位，逆位规则见选角页面。牌组进度保存在本机。群聊新局结算时提交操作回放，服务器核验后更新群榜。每次在夜市删牌后，下一次基础价格增加 15 金币。</p>`
function coverArt(){
  // Pamela Colman Smith, The Tower (1909), public domain.
  // https://commons.wikimedia.org/wiki/File:RWS_Tarot_16_Tower.jpg
  const ticks=Array.from({length:120},(_,i)=>
    `<path transform="rotate(${3*i})" d="M0 -292v${i%5?5:16}"/>`).join('')
  const stars=Array.from({length:84},(_,i)=>
    `<circle cx="${(i*739)%997}" cy="${(i*i*137+31)%641}" r="${.4+i%4*.23}"/>`).join('')
  return `<svg class="sky" aria-hidden="true" viewBox="0 0 1000 650" preserveAspectRatio="none" fill="#f3d693">${stars}</svg>
    <div class="spread" aria-hidden="true">
      <svg class="orbit" viewBox="-330 -330 660 660" fill="none" stroke="currentColor">
        <circle r="314"/><circle r="297"/><circle r="266"/><circle r="260"/>${ticks}
        <path d="M0 -260 225 130H-225Z M0 260 225 -130H-225Z"/>
        ${Array.from({length:12},(_,i)=>`<path transform="rotate(${i*30})" fill="#ffdc91" d="M0 -328 3 -317 10 -314 3 -311 0 -300 -3 -311 -10 -314 -3 -317Z"/>`).join('')}
      </svg>
      <img class="cover-card wheel" alt="" src="${new URL('./wheel-of-fortune.webp',import.meta.url).href}">
      <svg class="cover-card reverse" viewBox="0 0 180 312" stroke="#dbb574" fill="none">
        <rect x="6" y="6" width="168" height="300" rx="4"/><rect x="11" y="11" width="158" height="290"/>
        <path d="M90 12 169 156 90 300 11 156Z M11 11 169 301M11 301 169 11"/>
        <g transform="translate(90 156)">
          ${Array.from({length:16},(_,i)=>`<ellipse transform="rotate(${i*11.25})" rx="19" ry="69"/>`).join('')}
          <circle r="34" fill="#581f26"/><path d="M-28 0Q0 -32 28 0Q0 32 -28 0Z"/><circle r="10" fill="#dbb574"/>
        </g>
        <circle cx="90" cy="53" r="14"/><circle cx="90" cy="259" r="14"/>
      </svg>
      <img class="cover-card tower" alt="" src="${new URL('./tower.webp',import.meta.url).href}">
    </div>`
}
function modeButton(illustrated){
  return `<button type="button" class="ascent-display" data-act="display" aria-pressed="${illustrated}">${illustrated?'切换文字版':'切换动画版'}</button>`
}
function chooseRole(r,active,home,illustrated,artPreview){
  const art=illustrated?heroArt(r.id,artPreview):new URL(r.art,import.meta.url).href
  return `<main class="role-page">
    <div class="role-top">${button('backView',home?'← 返回主菜单':'← 返回结算')}<small>草饲高塔　/　职业选择</small>${modeButton(illustrated)}</div>
    <div class="role-grid">
      <section class="role-art">${illustrated&&artPreview?`<b class="tarot-index">${r.arcana}</b>`:''}<img src="${art}" alt="${r.tarot} · ${r.name}" width="${illustrated?512:736}" height="${illustrated?576:1280}">
        ${illustrated&&artPreview?`<strong class="tarot-caption">${r.tarot}</strong>`:''}
        <p>「${r.motto}」</p>
      </section>
      <section class="role-info">
        <h2>选择职业</h2>
        <div class="arcana">${r.arcana}　·　${r.tarot}</div>
        <div class="role-options">${roles.map((job,i)=>`<button style="--job:${colors[job.id]}" data-act="role" data-i="${i}" aria-pressed="${r===job}">${job.name}${r===job?'　✓':''}</button>`).join('')}</div>
        <div class="role-stats"><b class="red">♥ 生命 ${r.hp}</b>${goldLabel('金币 '+r.cash)}<b>牌组 ${r.deck.length} 张</b></div>
        ${r.talent?`<h3><small>职业天赋</small>${r.talent.name}</h3><p>${r.talent.text}</p>`:''}
        ${r.items.map(id=>`<h3><small>初始遗物</small>${relics[id][0]}</h3><p>${relics[id][1]}</p>`).join('')}
        <details></details>
        <p>击败第五层守桥人后，从三种觉醒中选择一项。</p><p class="role-tip">${r.tip}</p>
        ${active?'<p class="red">出发后将覆盖第 '+active.floor+' 层的存档。</p>':''}
        <details><summary>查看三种觉醒</summary>${awakenings[r.id].map(([name,line])=>`<p><b>${name}</b>　${line}</p>`).join('')}</details>
        <label>同种子挑战 <input id="seed" type="number" min="0" max="4294967295" placeholder="留空随机"></label>
        ${button('new',active?'确认重开 · '+r.name:'以'+r.name+'身份出发　→',0,'primary')}
      </section>
    </div>
    </main>`
}
function windowButtons(close){
  if(!close)return ''
  return (close.minimize?button('minimize','小窗'):'')+button('close','退出')
}
function homePage(s,started,saved,close,illustrated,artPreview){
  const finished=['won','lost'].includes(s.phase)
  const active=started&&!finished
  const status=active?chapters[chapter(s.floor)]+'　·　第 '+s.floor+' 层　·　生命 '+s.hp+' / '+s.max:
    finished?(s.phase==='won'?'上局通关':'上局止步')+'　·　第 '+s.floor+' 层':'七职业　◆　三章旅程　◆　四十八位守关者'
  const printedSpread=isRoses()&&rosesWorld('tarot-spread')
  const mascot=isPixel()&&pixelWorld('cover-emblem')
  const coverSpread=mascot?`<div class="home-tarot" aria-hidden="true"><img src="${mascot}" width="232" height="218" alt=""></div>`:
    printedSpread?`<div class="home-tarot" aria-hidden="true"><img src="${printedSpread}" width="600" height="470" alt=""></div>`:
    isRoses()?`<div class="home-tarot roses-spread" aria-hidden="true">
      ${['wheel','priestess','tower'].map(name=>`<img src="${rosesReference(name)}" width="290" height="505" alt="">`).join('')}
    </div>`:`<div class="home-tarot" aria-hidden="true"><img src="${worldArt('tarot-spread')}" width="640" height="640" alt=""></div>`
  return `<section class="cover">
    <div class="cover-top"><small>52D MEME　 /　${illustrated?'动画版':'文字版'}</small><div>${modeButton(illustrated)} ${windowButtons(close)}</div></div>
    ${illustrated&&artPreview?coverSpread:coverArt()}
    <div class="home-body">
      <div class="arcana-title" aria-hidden="true">XVI　✦　THE TOWER</div>
      <h1>草饲高塔</h1>
      <p class="motto">知足是凡人的美德，胆怯是赌徒的禁忌。</p>
      <div class="home-actions">
        <p class="progress">${status}</p>
        ${active?button('resume','继续游戏',0,'primary')+button('roles','开始新局'):button('roles','开始游戏',0,'primary')}
        <div class="books">${button('codex','守关者名录')}${button('collection','构筑图鉴')}</div>${button('help','玩法说明')}${button('records','每日挑战 · 群榜与战绩')}
        ${finished?button('resume','查看上局结算'):''}
      </div>
      <p class="save-note">${saved?'进度自动保存在本机':'本机存档不可用，退出后进度将丢失'}</p>
    </div>
  </section>`
}
export function mount(host,uid,close,onPlaying,challenge,{artPreview=false,demo,resume=false,edition=currentEdition(),onBattleFocus}={}) {
  const pixel=artPreview&&edition==='pixel',roses=artPreview&&edition==='roses'
  const root=host.attachShadow({mode:'open'})
  const doc=host.ownerDocument
  const css=doc.createElement('link')
  css.rel='stylesheet';css.href=new URL('./style.css',import.meta.url).href
  const panel=doc.createElement('article')
  root.append(css,panel)
  if(artPreview){
    const visual=doc.createElement('link')
    visual.rel='stylesheet';visual.href=new URL('./art-preview.css',import.meta.url).href
    css.after(visual)
    if(roses||pixel){
      const ink=doc.createElement('link')
      ink.rel='stylesheet';ink.href=(pixel?new URL('./pixel-preview.css',import.meta.url):new URL('./roses-preview.css',import.meta.url)).href
      visual.after(ink)
    }
    const focusCss=doc.createElement('link')
    focusCss.rel='stylesheet';focusCss.href=new URL('./battle-focus.css',import.meta.url).href
    panel.before(focusCss)
  }
  const disposeHand=bindBattleHand(panel)
  const viewport=host.closest('dialog')||doc.scrollingElement
  const priorAnchor=viewport.style.overflowAnchor
  // Line-height and hand size change during combat. The browser must not pick a new scroll anchor.
  viewport.style.overflowAnchor='none'
  const scope=onPlaying?.group??'local'
  const legacyKey='52dmeme.ascent.1.'+uid
  const displayKey=legacyKey+(pixel?'.pixel.display':roses?'.roses.display':'.display')
  let illustrated=true,fast=false,muted=true,disposed=false,sceneAnimation=null
  let audio=null
  const reduce=doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)')
  const narrowBattle=doc.defaultView.matchMedia(battleFocusQuery)
  let battleMenu
  function closeBattleMenu(){
    if(!battleMenu)return
    battleMenu.close()
    battleMenu.remove()
    battleMenu=null
    panel.querySelector('.battle-menu-toggle')?.setAttribute('aria-expanded','false')
  }
  function syncBattleFocus(){
    const active=artPreview&&narrowBattle.matches&&panel.classList.contains('in-battle')
    if(host.hasAttribute('data-battle-focus')===active)return
    host.toggleAttribute('data-battle-focus',active)
    if(!active)closeBattleMenu()
    onBattleFocus?.(active)
  }
  function openBattleMenu(opener){
    if(battleMenu||!host.hasAttribute('data-battle-focus'))return
    const sheet=doc.createElement('dialog')
    sheet.className='combat-menu'
    sheet.setAttribute('aria-label','战斗菜单')
    sheet.innerHTML=`<div class="combat-menu-head"><h2>战斗菜单</h2><button type="button" data-act="combatMenuClose" autofocus>返回战斗</button></div>`
    const nav=panel.querySelector(':scope > header nav')?.cloneNode(true)
    if(nav){nav.setAttribute('aria-label','战斗选项');sheet.append(nav)}
    const supplies=panel.querySelector('.battle-canvas > .battle-supplies')?.cloneNode(true)
    if(supplies)sheet.append(supplies)
    const warning=panel.querySelector(':scope > .status .warning')?.cloneNode(true)
    if(warning)sheet.append(warning)
    const notes=panel.querySelector('.battle-layout .battle-details')?.cloneNode(true)
    const log=panel.querySelector('.battle-layout > aside')?.cloneNode(true)
    if(notes||log){
      const more=doc.createElement('details')
      more.innerHTML='<summary>战斗详情与记录</summary>'
      if(notes)more.append(notes)
      if(log)more.append(log)
      sheet.append(more)
    }
    sheet.addEventListener('close',()=>{
      if(battleMenu!==sheet)return
      sheet.remove();battleMenu=null
      opener.setAttribute('aria-expanded','false')
    })
    battleMenu=sheet
    panel.append(sheet)
    opener.setAttribute('aria-expanded','true')
    sheet.showModal()
  }
  narrowBattle.addEventListener('change',syncBattleFocus)
  try{
    illustrated=localStorage.getItem(displayKey)!=='text'
    fast=localStorage.getItem(displayKey+'.fast')==='1'
    muted=localStorage.getItem(displayKey+'.sound')!=='1'
  }catch{}
  function motionControls(){
    return `<button type="button" data-act="speed" aria-pressed="${fast}">${fast?'演出 ×2':'演出 ×1'}</button>
      <button type="button" data-act="sound" aria-pressed="${!muted}">${muted?'音效关':'音效开'}</button>`
  }
  const frequencies={card:284,swing:153,hit:108,armor:488,magic:650,dice:811,win:521}
  function unlockAudio(){
    if(muted)return
    const AudioContext=doc.defaultView.AudioContext||doc.defaultView.webkitAudioContext
    try{
      if(AudioContext)audio??=new AudioContext()
      if(audio?.state==='suspended')void audio.resume().catch(()=>{})
    }catch{}
  }
  function sound(effect){
    if(muted||!audio||audio.state!=='running')return
    const oscillator=audio.createOscillator(),volume=audio.createGain(),now=audio.currentTime
    oscillator.type=effect==='hit'?'triangle':'sine'
    oscillator.frequency.setValueAtTime(frequencies[effect],now)
    oscillator.frequency.exponentialRampToValueAtTime(frequencies[effect]*(effect==='magic'||effect==='win'?1.48:.54),now+.11)
    volume.gain.setValueAtTime(.045,now);volume.gain.exponentialRampToValueAtTime(.001,now+.13)
    oscillator.connect(volume).connect(audio.destination);oscillator.start(now);oscillator.stop(now+.14)
  }
  const normalKey=onPlaying?.group?legacyKey+'.group.'+scope:legacyKey
  const profileKey=legacyKey+'.profile.'+scope
  const dailyKey=profileKey+'.daily'
  let key=normalKey,remote=null,notice='',level=challenge?.level??0,inverse=!!challenge?.inverse
  let progress={best:{},history:[]}
  function load(key){
    try{
      return JSON.parse(localStorage.getItem(key),(_,value)=>{
        if(typeof value==='string'&&/[<>&"']/.test(value))throw Error('无效存档')
        return value
      })
    }catch{return null}
  }
  progress=load(profileKey)||progress
  function sync(){
    if(!onPlaying?.scores)return
    onPlaying.scores().then(data=>{
      remote=data
      for(const {job,level} of data.progress)progress.best[roles[job].id]=Math.max(level,progress.best[roles[job].id]??-1)
      if(view==='records'||view==='roles')render()
    }).catch(()=>{notice='群榜暂时不可用，已保留本机进度。';if(view==='records')render()})
  }
  let selected=roles[0]
  const fresh=()=>create(crypto.getRandomValues(new Uint32Array(1))[0],selected.id)
  let s,mainRun,view='',saved=true,home=true
  s=load(key)
  if(!s&&key!==legacyKey){
    const legacy=load(legacyKey)
    if(legacy&&!legacy.group)s=legacy
  }
  let started=!!s&&s.version===1&&Array.isArray(s.route)
  if(!started)s=fresh()
  restore(s)
  let ordinary=s
  if(resume&&started&&!['won','lost'].includes(s.phase))home=false
  if(demo){
    selected=roles.find(r=>r.id===demo.role)||roles[0]
    if(demo.screen==='roles'){view='roles';illustrated=true}
    else if(demo.screen==='battle'){
      mainRun=s
      s=practice(create(52,selected.id),demo.boss??[0,16,32,47][demo.backdrop]??0)
      illustrated=true
      if(s.role==='berserker')s.fight.fury=4
      if(s.role==='reaper')s.fight.souls=3
      if(s.role==='alchemist')s.fight.mix=[0,1]
      if(s.role==='gambler')s.fight.hand[0]=2
    }
  }
  if(onPlaying?.resume?.playing){
    if(onPlaying.resume.daily===dayOf()){
      const current=load(dailyKey)
      if(current?.daily===dayOf()){
        s=restore(current)
        key=dailyKey
        home=false
      }
    }else if(!onPlaying.resume.daily&&started)home=false
  }
  if(challenge){
    selected=roles[challenge.role]||roles[0]
    view='roles'
  }
  function finishRun(){
    if(s.practice||s.recorded||!['won','lost'].includes(s.phase))return
    const won=s.phase==='won'
    if(won&&!s.daily&&!onPlaying?.scores)progress.best[s.role]=Math.max(progress.best[s.role]??-1,s.level??0)
    progress.history.unshift({role:s.role,level:s.level??0,won,floor:s.floor,seed:s.initialSeed,awake:s.awake,deck:s.deck})
    progress.history.length=Math.min(20,progress.history.length)
    s.recorded=true
    try{localStorage.setItem(profileKey,JSON.stringify(progress))}catch{saved=false}
    if(s.moves&&onPlaying?.scores&&s.group===scope)submit(s)
  }
  const pending=new WeakSet()
  function submit(run){
    if(pending.has(run))return
    pending.add(run)
    notice='正在核验群榜成绩…'
    onPlaying.scores({seed:run.initialSeed,job:roles.indexOf(roleOf(run)),level:run.level,inverse:run.inverse,day:run.daily||0,mapVersion:run.mapVersion||1,moves:run.moves}).then(()=>{
      run.synced=true
      if(!run.daily&&run.phase==='won'){
        progress.best[run.role]=Math.max(progress.best[run.role]??-1,run.level)
        try{localStorage.setItem(profileKey,JSON.stringify(progress))}catch{saved=false}
      }
      if(s===run)notice='成绩已核验，群榜保留最佳纪录。'
      if(s===run)save()
      sync()
    }).catch(()=>{if(s===run)notice='群榜核验失败，可在结算页重试。'}).finally(()=>{pending.delete(run);if(s===run)render()})
  }
  function save(){
    if(s.practice)return
    try{localStorage.setItem(key,JSON.stringify(s));saved=true}catch{saved=false}
  }
  function centerMap(){
    const scroll=panel.querySelector('.ink-scroll'),current=scroll?.querySelector('.ink-row.current')
    if(current&&scroll.clientHeight){
      const offset=current.getBoundingClientRect().top-scroll.getBoundingClientRect().top
      scroll.scrollTop+=offset-(scroll.clientHeight-current.offsetHeight)/2
    }
  }
  function render(keepScroll=false){return withEdition(edition,()=>renderEdition(keepScroll))}
  function renderEdition(keepScroll){
    if(disposed||sceneAnimation)return
    closeBattleMenu()
    const previousTop=keepScroll?viewport.scrollTop:0
    panel.style.minHeight=''
    panel.classList.remove('in-battle')
    panel.classList.toggle('illustrated',illustrated)
    panel.classList.toggle('art-preview',illustrated&&artPreview)
    panel.classList.toggle('roses-preview',illustrated&&roses)
    panel.classList.toggle('pixel-preview',illustrated&&pixel)
    const previousHand=panel.querySelector('.battle-hand')?.scrollLeft||0
    const activeHand=root.activeElement?.closest('.battle-hand button[data-act="play"]')
    const handIndex=activeHand?Number(activeHand.dataset.i):null
    const f=s.fight
    const snapshot=Number.isInteger(s.initialSeed)?[s.floor,s.hp,s.max,f?.hp??0,f?.block??0,f?.turn??0,s.initialSeed,roles.indexOf(roleOf(s)),f?.poison??0,f?.energy??0,s.path??0,
      (s.mapVersion||1)*1000+(s.level||0)+100*Number(!!s.inverse),...s.deck.slice(0,78)]:null
    if(onPlaying)onPlaying.daily=s.daily||0
    onPlaying?.((!home||!!s.practice)&&!['won','lost'].includes(s.phase),snapshot)
    const deck=view==='deck',help=view==='help',role=roleOf(s)
    if(view==='roles'){
      syncBattleFocus()
      panel.classList.remove('on-cover')
      panel.innerHTML=chooseRole(selected,started&&!['won','lost'].includes(s.phase)?s:null,home,illustrated,artPreview)
      const cleared=progress.best[selected.id]??-1
      if(challenge?.level!=null&&cleared>=challenge.level-1)level=challenge.level
      if(challenge?.inverse&&cleared>=0)inverse=true
      level=Math.min(level,cleared+1,10)
      inverse=inverse&&cleared>=0
      const run=create(0,selected.id,challenge?.path??0,level,inverse)
      panel.querySelector('.role-tip').insertAdjacentHTML('afterend',selector(selected,cleared,level,inverse))
      const art=panel.querySelector('.role-art img')
      art.classList.toggle('inverted',inverse)
      art.onclick=()=>panel.querySelector('#inverse').click()
      const change=()=>{
        level=Number(panel.querySelector('#level').value)
        inverse=panel.querySelector('#inverse').checked
        challenge={...challenge,seed:panel.querySelector('#seed').value}
        render()
      }
      panel.querySelector('#level').onchange=change
      panel.querySelector('#inverse').onchange=change
      panel.querySelector('.role-stats .red').textContent='♥ 生命 '+run.max
      const counts=new Map()
      for(const id of run.deck)counts.set(id,(counts.get(id)||0)+1)
      const deck=panel.querySelector('.role-info details')
      deck.innerHTML='<summary>初始牌组 · '+run.deck.length+' 张</summary>'+[...counts].map(([id,n])=>`<p><strong>${card(id).name} ×${n}</strong>　${card(id).cost} 费　${card(id).text}</p>`).join('')
      if(challenge?.seed!=null)panel.querySelector('#seed').value=challenge.seed
      panel.querySelector('#seed').oninput=e=>{challenge={...challenge,seed:e.target.value}}
      return
    }
    if(home&&!s.practice){
      syncBattleFocus()
      const body=view==='records'?records(progress,remote,!!onPlaying?.scores)+notice:view==='collection'?collection():help?rules:view==='codex'?codex(s):''
      panel.classList.toggle('on-cover',!body)
      panel.innerHTML=body?button('backView','← 返回主菜单')+modeButton(illustrated)+'<main class="menu-view">'+body+'</main>':homePage(s,started,saved,close,illustrated,artPreview)
      return
    }
    panel.classList.remove('on-cover')
    const start=chapter(s.floor)*10
    const main=view==='codex'?codex(s):deck?title('本局牌组','全部 '+s.deck.length+' 张','按获得顺序排列，⁺ 表示已经强化。')+deckReadout(s)+list(s.deck,(id,i)=>face(id,i)):
      help?rules:scene(s,illustrated,artPreview,demo?.screen==='battle'&&s.practice?demo.backdrop:undefined)
    const showMap=illustrated&&s.phase==='route'&&!view
    const showBattle=illustrated&&s.phase==='battle'&&!view
    panel.classList.toggle('in-battle',showBattle)
    syncBattleFocus()
    panel.innerHTML=`<header><div><small>52D MEME　 /　${illustrated?'动画版':'文字版'}</small><h1>草饲高塔 <em>${s.practice?'图鉴试战':chapters[chapter(s.floor)]}</em></h1></div>
      <nav>${button('deck','牌组 '+s.deck.length)}${button('help','规则')}${s.practice?button('return','结束试战'):button('codex','名录')+button('home','主菜单')}${modeButton(illustrated)}${illustrated?motionControls():''}${windowButtons(close)}</nav></header>
      <section class="status"><b class="gold">${s.daily?'每日 · ':''}升格 ${s.level||0}${s.inverse?' · 逆位':''}</b>${Number.isInteger(s.initialSeed)?`<span>种子 ${s.initialSeed}</span>`:''}<b>${role.name}${s.awake?' · '+s.awake:''}</b><b class="red">生命 ${s.hp} / ${s.max}</b>${goldLabel('金币 '+s.cash)}${s.practice?'试战 · 不存档':'<b>封印 '+s.seals+'/2</b>'}<span class="${saved?'':'warning'}">${s.practice?'':saved?'已保存至本机':'无法保存，退出会丢失进度'}</span></section>
      ${s.practice||showMap||showBattle?'':'<div class="track">'+s.route.slice(start,start+10).map((rooms,i)=>{
        const floor=start+i+1
        return '<span title="第 '+floor+' 层" class="'+(floor===s.floor?'current':floor<s.floor?'done':'')+'">'+(floor<s.floor?'✓':rooms[0].trial?'◆':rooms[0].kind==='boss'?'♛':floor)+'</span>'
      }).join('')+'</div>'}
      <div class="layout${showMap?' map-layout':showBattle?' battle-layout':''}"><main>${view?button('backView','← 回到本局'):''}${main}</main>
      <aside>${s.inverse?`<p>逆位 · ${inversions[s.role]}</p>`:''}${s.awake?`<p><b>${s.awake}</b> · ${awakenings[role.id].find(([name])=>name===s.awake)?.[1]}</p>`:''}${s.gift!=null?`<p>窃取天赋 · ${gifts[s.gift]}</p>`:''}${s.path?`<p>${paths[s.path].name} · ${paths[s.path].tip}</p>`:''}${suitList(s)}${role.talent?`<section><h3>职业天赋 · ${role.talent.name}</h3><p>${role.talent.text}${s.fight&&role.talent.when==='firstFail'&&s.fight.failures?'（首败护甲已触发）':''}</p></section>`:''}${s.trophies.length?'<section><h3>守关信物 · '+s.trophies.length+'</h3>'+s.trophies.map(id=>'<p><strong>'+keepers[id].item+'</strong>　'+keepers[id].boon+'</p>').join('')+'</section>':''}<section><h3>随身遗物 · ${s.items.length}</h3>${s.items.map(id=>'<p><b class="gold">'+relics[id][0]+'</b>　'+relics[id][1]+'</p>').join('')}</section>
      <section><h3>牌桌记录</h3><ol aria-live="polite">${s.log.map(line=>'<li>'+line+'</li>').join('')}</ol></section></aside></div>`
    if(showBattle){
      syncHandFold(panel)
      const hand=panel.querySelector('.battle-hand')
      if(hand)hand.scrollLeft=previousHand
      if(hand&&handIndex!==null){
        const cards=[...hand.querySelectorAll('button[data-act="play"]:enabled')]
        const toFocus=cards.find(card=>Number(card.dataset.i)>=handIndex)||cards.at(-1)||panel.querySelector('[data-act="end"]')
        toFocus?.focus({preventScroll:true})
      }
      if(keepScroll){
        // A shorter hand can shrink the page below the current scroll position.
        const extra=previousTop-(viewport.scrollHeight-viewport.clientHeight)
        if(extra>0)panel.style.minHeight=Math.ceil(panel.getBoundingClientRect().height+extra)+'px'
        if(viewport.scrollTop!==previousTop)viewport.scrollTop=previousTop
      }
    }
    if(showMap)centerMap()
    if(!s.practice&&['lost','won'].includes(s.phase)&&!view){
      const rank=doc.createElement('p')
      rank.textContent=notice||(s.synced?'群榜成绩已核验。':'')
      panel.querySelector('main').append(rank)
      if(onPlaying?.scores&&s.moves&&!s.synced&&s.group===scope)rank.insertAdjacentHTML('beforeend',button('retry','重试核验'))
    }
  }
  let hold,inspected=false
  panel.addEventListener('pointerdown',e=>{
    clearTimeout(hold)
    inspected=false
    if(illustrated&&e.target.closest('.battle-hand'))return
    const target=e.target.closest('.card')?.querySelector('.roll-body[title],.prediction[title]')
    if(!target?.title||e.pointerType==='mouse')return
    hold=setTimeout(()=>{
      inspected=true
      const note=doc.createElement('p')
      note.className='math-note'
      note.textContent=target.title
      panel.querySelector('.math-note')?.remove()
      target.after(note)
    },450)
  })
  for(const event of ['pointerup','pointercancel','pointermove'])panel.addEventListener(event,()=>clearTimeout(hold))
  function highlightMap(target){
    const map=panel.querySelector('.ink-map')
    if(!map)return
    const kind=target?.closest?.('[data-act="mapKind"]')?.dataset.kind||map.querySelector('[data-act="mapKind"][aria-pressed="true"]')?.dataset.kind
    map.classList.toggle('is-filtering',!!kind)
    for(const node of map.querySelectorAll('.ink-node'))node.classList.toggle('is-room-match',node.dataset.kind===kind)
    const choice=target?.closest?.('button[data-act="enter"]')
    const index=hasBranches(s)?choice?.dataset.i:undefined
    map.classList.toggle('is-tracing',index!=null)
    for(const el of map.querySelectorAll('[data-branches]')){
      el.classList.toggle('is-highlighted',index!=null&&el.dataset.branches.split(' ').includes(index))
    }
  }
  panel.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')highlightMap(e.target)})
  panel.addEventListener('pointerout',e=>{if(e.pointerType==='mouse')highlightMap(e.relatedTarget)})
  panel.addEventListener('focusin',e=>{
    if(e.target.matches(':focus-visible'))highlightMap(e.target)
  })
  panel.addEventListener('focusout',e=>highlightMap(e.relatedTarget))
  panel.addEventListener('toggle',e=>{
    if(e.target.matches('.text-route[open]'))centerMap()
  },true)
  let query=''
  function filterRoster(){
    const input=panel.querySelector('.lookup input')
    if(!input)return
    input.value=query
    const term=query.trim().toLowerCase()
    let shown=0
    for(const row of panel.querySelectorAll('.roster section')){
      row.hidden=!row.textContent.toLowerCase().includes(term)
      if(!row.hidden)shown++
    }
    panel.querySelector('.empty').hidden=shown>0
  }
  panel.addEventListener('input',e=>{
    if(e.target.matches('.lookup input')){query=e.target.value;filterRoster()}
  })
  panel.addEventListener('click',e=>{
    if(inspected){inspected=false;return}
    const b=e.target.closest('button')
    if(!b||b.disabled||disposed)return
    const a=b.dataset.act,old=s.phase,prior=view,wasHome=home
    if(sceneAnimation&&!['minimize','close','skipMotion'].includes(a))return
    if(a==='combatMenu'){openBattleMenu(b);return}
    if(battleMenu?.contains(b))closeBattleMenu()
    if(a==='combatMenuClose')return
    if(a==='skipMotion'){sceneAnimation?.abort();return}
    if(a==='mapKind'){
      const map=b.closest('.ink-map'),active=b.getAttribute('aria-pressed')==='true'
      for(const option of map.querySelectorAll('[data-act="mapKind"]'))option.setAttribute('aria-pressed',String(option===b&&!active))
      highlightMap(null)
      return
    }
    if(a==='speed'||a==='sound'){
      if(a==='speed')fast=!fast
      else{
        muted=!muted
        unlockAudio()
      }
      try{localStorage.setItem(displayKey+'.'+(a==='speed'?'fast':'sound'),(a==='speed'?fast:!muted)?'1':'0')}catch{}
      render();return
    }
    unlockAudio()
    if(a==='share'){
      const text='草饲高塔 · '+roleOf(s).name+' · 升格 '+(s.level||0)+(s.inverse?' 逆位':'')+(s.awake?' / '+s.awake:'')+' · 种子 '+s.initialSeed+'，我打到了第 '+s.floor+' 层，来挑战！'
      const note=doc.createElement('p')
      note.textContent=text
      b.replaceWith(note)
      doc.defaultView.navigator.clipboard?.writeText(text).then(()=>{note.textContent='已复制 · '+text}).catch(()=>{})
      return
    }
    if(a==='minimize'){sceneAnimation?.abort();return close?.minimize()}
    if(a==='close')return close?.()
    if(a==='display'){
      const seed=panel.querySelector('#seed')
      if(seed)challenge={...challenge,seed:seed.value}
      illustrated=!illustrated
      try{localStorage.setItem(displayKey,illustrated?'animated':'text')}catch{}
      render()
      panel.querySelector('[data-act="display"]')?.focus({preventScroll:true})
      if(view==='codex')filterRoster()
      return
    }
    if(a==='retry'){submit(s);return}
    let tape
    const useMotion=illustrated&&!reduce.matches
    const stage=useMotion?panel.querySelector('.ascent-arena'):null
    if(a==='daily'){
      const day=remote?.day??dayOf(),config=daily(day)
      key=dailyKey
      const prior=load(key)
      if(prior?.daily===day&&!['lost','won'].includes(prior.phase))s=restore(prior)
      else s={...create(config.seed,roles[config.role].id,0,config.level),daily:day,moves:[],group:scope}
      view='';home=false;notice='';save()
    }
    else if(a==='home'){
      home=true;view=''
      if(key===dailyKey){key=normalKey;s=ordinary}
    }
    else if(a==='records'){view='records';notice='';sync()}
    else if(a==='resume'){home=false;view=''}
    else if(a==='practice'){mainRun=s;s=practice(s,Number(b.dataset.i));view=''}
    else if(a==='return'){s=mainRun;mainRun=null;view='codex'}
    else if(a==='roles'){selected=roleOf(s);view='roles';level=s.level||0;inverse=false;sync()}
    else if(a==='role'){
      const seed=panel.querySelector('#seed').value
      selected=roles[Number(b.dataset.i)]
      level=0;inverse=false
      challenge=seed?{seed,mapVersion:challenge?.mapVersion}:null
    }
    else if(['deck','help','codex','collection'].includes(a))view=view===a?'':a
    else if(a==='backView')view=''
    else {
      if(a==='new'){
        const seed=panel.querySelector('#seed')
        if(!seed.reportValidity())return
        key=normalKey
        const runSeed=seed.value===''?crypto.getRandomValues(new Uint32Array(1))[0]:Number(seed.value)
        s=create(runSeed,selected.id,challenge?.path??0,level,inverse,challenge?.mapVersion)
        if(!s.path){s.moves=[];s.group=scope}
        notice='';ordinary=s
        challenge=null
        started=true
        home=false
        view=''
        query=''
      }
      else {
        const i=Number(b.dataset.i)
        if(!s.practice&&s.moves&&!['won','lost'].includes(s.phase))s.moves.push([a,i])
        if(useMotion&&(s.phase==='battle'||a==='enter'))tape=captureBattle(s,()=>act(s,a,i))
        else act(s,a,i)
        finishRun()
      }
      save()
    }
    function finish(){
      render(old==='battle'&&s.phase==='battle'&&prior===view&&wasHome===home)
      if(view==='codex')filterRoster()
      if(old!==s.phase||prior!==view||wasHome!==home)host.scrollIntoView({block:'start'})
    }
    function animateAction(arena,entry=false){
      const controller=new AbortController()
      sceneAnimation=controller
      panel.setAttribute('data-resolving','')
      panel.querySelector('.layout')?.setAttribute('aria-busy','true')
      const skipHost=arena.querySelector('.combat-right')||panel
      skipHost.insertAdjacentHTML('beforeend',button('skipMotion','跳过演出',0,'battle-skip'))
      void playBattlePresentation(arena,s,tape,a,b,{speed:fast?2:1,signal:controller.signal,sound,entry}).catch(error=>{
        console.error('高塔战斗演出',error)
      }).finally(()=>{
        sceneAnimation=null
        panel.removeAttribute('data-resolving')
        panel.querySelector('.layout')?.removeAttribute('aria-busy')
        panel.querySelector('.battle-skip')?.remove()
        if(!disposed){
          finish()
          if(a==='end'&&!controller.signal.aborted)panel.querySelector('.battle-canvas .battle-hand')?.classList.add('hand-dealing')
          const ticker=panel.querySelector('[data-ticker]')
          if(ticker&&arena.dataset.resultLabel)ticker.textContent=arena.dataset.resultLabel
        }
      })
    }
    if(stage&&tape&&(tape.events.length||presentationLabels[a]))animateAction(stage)
    else{
      finish()
      const arena=tape?.end&&a==='enter'&&panel.querySelector('.ascent-arena')
      if(arena)animateAction(arena,true)
    }
  })
  render()
  sync()
  return ()=>{
    disposed=true
    viewport.style.overflowAnchor=priorAnchor
    narrowBattle.removeEventListener('change',syncBattleFocus)
    closeBattleMenu()
    host.removeAttribute('data-battle-focus')
    clearTimeout(hold)
    disposeHand()
    sceneAnimation?.abort()
    void audio?.close().catch(()=>{})
  }
}
