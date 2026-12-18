import {battleState} from './combat-events.js'
import {card,intent,roleOf} from './game.js'
import {materials,spirits,stanceNames} from './careers.js'
import {actorMotion,careerGlyph,careerMotion} from './career-motion.js'
import {worldArt} from './world-art.js'

const companionNames=[...spirits,'纸鸦']
const paintedCompanions=['follower-bone','follower-ghost','follower-clay','follower-raven']
const companionArt=[
  '<path d="M11 29Q8 16 17 11 26 6 33 17l1 12-7 5v7l-8-3-2 3v-8ZM16 23l6-2-1 6-4 1m10-7 4 3-4 4m-4 3h3" fill="#ece0bb"/><path d="M16 38l-5 7m17-6 8 7m-16-6-1 9m7-8 3 9"/>',
  '<path d="M6 41q8-6 8-21Q16 9 25 11 36 11 37 25l7 16-10-6-7 9-6-9-7 7Z" fill="#bcb9eb"/><path d="M17 22l4 3 1-4m11 0-2 5-3-3m-5 9 5-1"/>',
  '<path d="M11 18l9-10 13 3 6 11-1 9 6 12-9 5-9-7-8 8-11-5 7-13Z" fill="#aeb9a0"/><path d="M17 19l3 2 5-4m3 2 4 2m-15 7 16-1m-17 8 7-5m10 5 7 3"/>',
  '<path d="M3 22l13 3 8-12 3 9 19-12-12 18 7 6-14-4-10 10-2-10Z" fill="#dccbb8"/><path d="M20 27l10 2m-4-8 1 1"/>',
]
const actions={
  raise:'加注', buyFix:'买通荷官',buyEnergy:'筹码换能量',burst:'蓄起狂击',drain:'饮血',
  stance:'切换架势',mix:'注入材料',borrow:'签订契约',redeem:'赎契',stashCard:'藏牌入袖',retrieve:'取回袖牌',
  summon:'召唤',bury:'献祭随从',bet:'庄家邀约',seal:'封印遗物',take:'收下卡牌',rest:'休息恢复',
  choose:'调整牌组',buy:'购入商品',barter:'以血交换',awaken:'觉醒',duplicate:'复制卡牌',claim:'领取奖励',event:'作出选择',
}
export const presentationLabels=actions

const safe=val=>String(val??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const ratio=(hp,max)=>max?Math.max(0,Math.min(1,hp/max)):0
function combatant(side,name,hp,max,armor,conditions){
  return `<div class="battle-readout ${side}" data-fighter="${side}"><div class="battle-label"><strong>${safe(name)}</strong><span data-armor ${armor?'':'hidden'}>${armor} 甲</span></div>
    <div class="battle-gauge${armor?' has-armor':''}" role="meter" aria-label="${safe(name)}生命" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${hp}"><i style="--life:${ratio(hp,max)}"></i><span data-life>${hp} / ${max}</span></div>
    <div class="battle-conditions" data-conditions>${conditions}</div></div>`
}
function companion({kind,life},i,painted,edition){
  const art=painted?`<img src="${worldArt(paintedCompanions[kind],edition)}" alt="" width="48" height="54" draggable="false">`:
    `<svg viewBox="0 0 48 56" aria-hidden="true" fill="none" stroke="#251e28" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${companionArt[kind]}</svg>`
  return `<span class="battle-follower" data-follower="${i}" data-spirit="${kind}" title="${companionNames[kind]} · 剩余 ${life} 次行动">
    ${art}<b>${companionNames[kind]}</b><em>${'●'.repeat(life)}${'○'.repeat(2-life)}</em></span>`
}
function mechanism(run,state){
  switch(run.role){
    case 'gambler':return [['筹码',state.chips],['必胜',state.fix],['加注',state.raising?'已押':'待押']]
    case 'berserker':return [['血怒',`${state.fury}/12`]]
    case 'sentinel':return [['架势',stanceNames[state.stance]]]
    case 'alchemist':return [['蒸馏',state.mix.length?state.mix.map(i=>materials[i]).join(' · '):'0/3']]
    case 'pact':return [['契约',state.debts.map(d=>`${d.due} 回合 · ${d.n} 能`).join(' / ')||'无欠款'],['附身',state.haunts]]
    case 'magician':return [['袖藏',`${state.sleeve}/3`]]
    case 'reaper':return [['灵魂',`${state.souls}/9`],['随从',`${state.army.length}/3`]]
    default:return []
  }
}
function mechanismHtml(run,state){
  return mechanism(run,state).map(([label,value])=>`<span>${label} <b>${safe(value)}</b></span>`).join('')
}
export function battleHud(run,name,painted){
  const state=battleState(run),job=roleOf(run)
  if(!state)return ''
  return `<div class="battle-hud">${combatant('hero',job.name,state.player,state.playerMax,state.block,statuses(state,'hero'))}
    <div class="battle-intent"><small>敌人意图</small><b>${safe(intent(run).text)}</b></div>
    ${combatant('enemy',name,state.enemy,state.enemyMax,state.armor,statuses(state,'enemy'))}</div>
    <div class="battle-mechanism" data-mechanism>${mechanismHtml(run,state)}</div>
    <div class="battle-company" data-company>${state.army.map((unit,i)=>companion(unit,i,painted)).join('')}</div>
    <div class="battle-ticker" role="status" aria-live="polite" data-ticker>第 ${state.turn} 回合</div>
    <div class="battle-overlay" aria-hidden="true"></div>`
}

function statuses(state,side){
  const active=side==='hero'?[[state.str,'力量'],[state.haunts,'附身']]:[[state.power,'增攻'],[state.poison,'中毒'],[state.weak,'虚弱'],[state.mark,'易伤'],[state.stun?1:0,'冻结'],[state.rage?1:0,'狂怒']]
  return active.filter(([value,label])=>value&&label).map(([value,label])=>`<span data-effect="${label}">${label}${value===1? '':` ${value}`}</span>`).join('')
}
function renderState(stage,run,state){
  if(!state)return
  for(const [side,hp,max,armor] of [['hero',state.player,state.playerMax,state.block],['enemy',state.enemy,state.enemyMax,state.armor]]){
    const fighter=stage.querySelector(`[data-fighter="${side}"]`)
    if(!fighter)continue
    const gauge=fighter.querySelector('.battle-gauge')
    gauge.setAttribute('aria-valuenow',hp);gauge.setAttribute('aria-valuemax',max)
    gauge.classList.toggle('has-armor',armor>0)
    gauge.querySelector('i').style.setProperty('--life',ratio(hp,max))
    fighter.querySelector('[data-life]').textContent=`${hp} / ${max}`
    const shield=fighter.querySelector('[data-armor]')
    shield.hidden=!armor;shield.textContent=`${armor} 甲`
    const tags=fighter.querySelector('[data-conditions]'),content=statuses(state,side)
    if(tags.innerHTML!==content)tags.innerHTML=content
  }
  const mechanism=stage.querySelector('[data-mechanism]'),company=stage.querySelector('[data-company]')
  if(mechanism){
    const html=mechanismHtml(run,state)
    if(mechanism.innerHTML!==html)mechanism.innerHTML=html
  }
  if(company){
    const html=state.army.map((unit,i)=>companion(unit,i,stage.hasAttribute('data-painted-world'),stage.dataset.artEdition)).join('')
    if(company.innerHTML!==html)company.innerHTML=html
  }
  const table=stage.closest('main')
  const values={draw:state.draw,discard:state.discard,hand:state.hand.length,energy:state.energy}
  for(const [name,value] of Object.entries(values)){
    const el=table?.querySelector(`[data-battle-count="${name}"]`)
    if(el)el.textContent=value
  }
  const orbs=table?.querySelector('.battle-orbs')
  if(orbs){
    const count=Math.max(3,state.paid+state.energy)
    if(orbs.childElementCount!==count)orbs.innerHTML='<i></i>'.repeat(count)
    for(const [i,orb] of [...orbs.children].entries())orb.classList.toggle('lit',i<state.energy)
    orbs.parentElement.classList.toggle('empty',!state.energy)
  }
}
// Arena units are already centered with the CSS `translate` property. Animate
// `transform` instead, so a lunge never replaces that placement offset.
const motions={
  heroLunge:[{transform:'none'},{transform:'translate(20%, -5%) rotate(7deg)',offset:.40},{transform:'none'}],
  foeLunge:[{transform:'none'},{transform:'translate(-20%, -4%) rotate(-7deg)',offset:.45},{transform:'none'}],
  heroImpact:[{transform:'none'},{transform:'translateX(-8px) rotate(-3deg)',filter:'brightness(1.6)',offset:.24},{transform:'translateX(4px)',offset:.59},{transform:'none'}],
  foeImpact:[{transform:'none'},{transform:'translateX(8px) rotate(3deg)',filter:'brightness(1.6)',offset:.24},{transform:'translateX(-4px)',offset:.59},{transform:'none'}],
  guard:[{filter:'none'},{filter:'brightness(1.4) drop-shadow(0 0 10px #8ee5e4)',offset:.37},{filter:'none'}],
  summon:[{opacity:0,transform:'translateY(16px) scale(.6)'},{opacity:1,transform:'translateY(-4px) scale(1.12)',offset:.68},{transform:'none'}],
  expire:[{opacity:1},{opacity:0,translate:'0 -15px',scale:.64}],
  defeat:[{opacity:1,transform:'none'},{opacity:.32,transform:'translateY(24%) rotate(11deg)'}],
}
function floatText(layer,kind,label){
  const el=layer.ownerDocument.createElement('span')
  el.className=`battle-popup ${kind}`
  el.textContent=label
  layer.append(el)
  return el
}
function trayDelta(a,b){
  const parts=[]
  if(b.energy!==a.energy)parts.push(['energy',`${b.energy-a.energy>0?'+':''}${b.energy-a.energy} 能量`])
  if(b.chips!==a.chips)parts.push(['energy',`${b.chips-a.chips>0?'+':''}${b.chips-a.chips} 筹码`])
  if(b.fury!==a.fury)parts.push(['energy',`${b.fury-a.fury>0?'+':''}${b.fury-a.fury} 血怒`])
  if(b.souls!==a.souls)parts.push(['energy',`${b.souls-a.souls>0?'+':''}${b.souls-a.souls} 灵魂`])
  return parts
}
function delta(a,b){
  const out=[]
  for(const [key,side,kind] of [['block','hero','甲'],['armor','enemy','甲'],['player','hero','生命'],['enemy','enemy','生命'],['poison','enemy','中毒']]){
    const change=b[key]-a[key]
    if(change)out.push({side,change,kind})
  }
  return out
}
// Draws and discards can happen in batches. Keep those bursts together so a full hand does not stop play.
function sequence(events){
  const out=[]
  const admin=/^(打出「|「.+」造成 |掷骰|骰盅改判|使用必胜|敌人进攻 |中毒发作|第 \d+ 层)/
  for(const event of events){
    if(event.type==='note'&&(admin.test(event.detail.line)||(event.detail.line.startsWith('「')&&!event.detail.line.includes('恢复'))))continue
    const last=out.at(-1)
    if(last?.type===event.type&&['draw','discard','note'].includes(event.type)){
      last.count+=event.type==='discard'?event.detail.ids.length:1
      last.state=event.state
      if(event.type==='note')last.detail=event.detail
      if(event.type==='discard')last.detail={ids:[...last.detail.ids,...event.detail.ids]}
    }else out.push({...event,count:event.type==='discard'?event.detail.ids.length:1})
  }
  return out
}

export function playBattlePresentation(stage,run,tape,action,source,{speed=1,signal,sound,entry=false}){
  const initial=tape.start||tape.events[0]?.state
  if(!stage||!initial||signal.aborted)return Promise.resolve()
  const layer=stage.querySelector('.battle-overlay'),ticker=stage.querySelector('[data-ticker]')
  const table=stage.closest('main'),endButton=table.querySelector('[data-act="end"]')
  const travel=stage.ownerDocument.createElement('div')
  travel.className='battle-travel'
  travel.setAttribute('aria-hidden','true')
  table.append(travel)
  const hero=stage.querySelector('.arena-unit.hero'),enemy=stage.querySelector('.arena-unit.enemy')
  const animated=new Set()
  const quiet=stage.hasAttribute('data-pixel-world')
  let showing=initial,played=null
  const picked=source?.matches('.card')?source.getBoundingClientRect():null
  let turnBadge=initial.turn
  function animate(el,frames,ms,fade=false){
    if(!el||signal.aborted)return Promise.resolve()
    // Keep the motion, but omit brightness and color pulses in the quieter art edition.
    const keys=quiet?frames.map(({filter,...key})=>key):frames
    const animation=el.animate(keys,{duration:ms/speed,easing:'cubic-bezier(.22,.72,.28,1)',fill:fade?'forwards':'none'})
    animated.add(animation)
    return animation.finished.catch(()=>{}).finally(()=>{
      animated.delete(animation)
      if(fade)el.remove()
    })
  }
  function popup(variant,text,frames,ms){
    const el=floatText(layer,variant,text)
    return animate(el,frames||[{opacity:0,translate:'0 8px'},{opacity:1,translate:'0 0',offset:.26},{opacity:0,translate:'0 -19px'}],ms||320,true)
  }
  function ward(side){
    if(quiet)return
    void popup(`${side} ward-ring`,'',[{opacity:0,scale:.54},{opacity:1,scale:1,offset:.45},{opacity:0,scale:1.22}],255)
  }
  function careerCue(kind,caption,side='hero',variant=kind){
    const el=floatText(layer,`${side} career-cue`,caption)
    el.dataset.careerEffect=kind
    if(quiet){
      return animate(el,[{opacity:0,translate:'-50% 5px'},{opacity:1,translate:'-50% 0',offset:.25},{opacity:1,translate:'-50% 0',offset:.78},{opacity:0,translate:'-50% -4px'}],320,true)
    }
    const painted=stage.hasAttribute('data-painted-world')
    const sprite={stance:'guard',sleeve:'stash'}
    const art=painted?`<img class="career-sprite" src="${worldArt('fx-'+(sprite[variant]||variant),stage.dataset.artEdition)}" alt="" width="144" height="125" draggable="false">`:careerGlyph(kind)
    el.insertAdjacentHTML('afterbegin',art)
    const image=el.firstElementChild
    const frames=careerMotion(kind,painted?variant:undefined)
    void animate(image,painted?[{...frames[0],opacity:0},{...frames[1],opacity:1},{...frames[2],opacity:.76}]:frames,360)
    return animate(el,[{opacity:0,scale:.58,translate:'-50% 12px'},{opacity:1,scale:1.05,translate:'-50% 0',offset:.35},
      {opacity:1,scale:1,translate:'-50% -5px',offset:.68},{opacity:0,scale:.97,translate:'-50% -15px'}],390,true)
  }
  function moveHero(move,ms=360){
    const actor=hero?.querySelector('.arena-portrait')
    return animate(actor,actorMotion(move),ms)
  }
  function show(state){renderState(stage,run,state);showing=state}
  function showDelta(state){
    const changes=delta(showing,state),resources=trayDelta(showing,state),priorEnergy=showing.energy
    if(state.fury>showing.fury)void careerCue('fury','血怒 +'+(state.fury-showing.fury))
    const statusChanges=[]
    for(const [side,key,label] of [['hero','str','力量'],['hero','haunts','附身'],['enemy','weak','虚弱'],['enemy','mark','易伤'],['enemy','stun','冻结'],['enemy','rage','狂怒']]){
      if(state[key]!==showing[key])statusChanges.push([side,label,state[key],state[key]>showing[key]])
    }
    show(state)
    for(const {side,change,kind} of changes){
      void popup(`${side} ${kind==='甲'?'shield':kind==='中毒'?'toxin':change>0?'healing':'damage'}`,`${change>0?'+':'−'}${Math.abs(change)} ${kind}`)
      if(change>0&&kind==='甲')ward(side)
    }
    for(const [side,label,value,gained] of statusChanges){
      if(!value||gained)void popup(`${side} status-change`,value?`${label}${value===true?'':` ${value}`}`:label+'结束')
    }
    if(resources.length)void popup('resource',resources.map(([,text])=>text).join(' · '))
    if(state.energy!==priorEnergy){
      const energy=table.querySelector('.battle-orb-group')
      void animate(energy,[{filter:'brightness(1.8)',scale:1.08},{filter:'none',scale:1}],200)
    }
    return changes
  }
  function turnCaption(text){
    ticker.textContent=text
    if(endButton)endButton.textContent=text
    const forecast=table.querySelector('.battle-turn-controls .battle-forecast')
    if(forecast)forecast.style.visibility='hidden'
  }
  function pileFlight(type,count,ids){
    const draw=['draw','retrieve'].includes(type)
    const fromPile=type==='shuffle'?'discard':'draw'
    const toPile=type==='shuffle'?'draw':'discard'
    const point=(selector,x,y)=>{
      const rect=table.querySelector(selector)?.getBoundingClientRect()
      if(rect)return {x:rect.left+rect.width/2-19,y:rect.top+rect.height/2-23}
      const arena=stage.getBoundingClientRect()
      return {x:arena.left+arena.width*x,y:arena.top+arena.height*y}
    }
    const sleeve='.battle-career[data-career="magician"]'
    const from=point(type==='retrieve'?sleeve:draw||type==='shuffle'?`[data-pile="${fromPile}"]`:'.battle-hand',.2,.73)
    const to=point(type==='stash'?sleeve:draw?'.battle-hand':`[data-pile="${toPile}"]`,.78,.73)
    const middle={x:(from.x+to.x)/2,y:(from.y+to.y)/2-70}
    return Promise.all(Array.from({length:Math.min(count,5)},(_,i)=>{
      const el=floatText(travel,'card-back',ids?.[i]==null?'':card(ids[i]).name)
      el.dataset.cardMotion=type
      if(type==='shuffle')el.classList.add('shuffle-card')
      return animate(el,[
        {opacity:0,transform:`translate(${from.x}px,${from.y}px) rotate(-16deg) scale(.66)`},
        {opacity:1,transform:`translate(${middle.x-25+i*12}px,${middle.y+i*2}px) rotate(${i*8-14}deg) scale(1.16)`,offset:.55},
        {opacity:0,transform:`translate(${to.x}px,${to.y}px) rotate(15deg) scale(.6)`},
      ],255+i*28,true)
    }))
  }
  const stop=()=>{for(const animation of animated)animation.cancel()}
  signal.addEventListener('abort',stop,{once:true})
  function cardFlight(id){
    const info=card(id)
    played=picked?source.cloneNode(true):floatText(travel,'flight',info.name)
    played.classList.add('flight')
    played.dataset.cardMotion='play'
    played.classList.remove('hand-selected')
    played.removeAttribute('data-act')
    played.removeAttribute('data-i')
    played.inert=true
    travel.append(played)
    const bounds=stage.getBoundingClientRect(),win=stage.ownerDocument.defaultView,modal=stage.closest('dialog')?.getBoundingClientRect()
    const low=Math.max(0,modal?.top??0)+8,high=Math.min(win.innerHeight,modal?.bottom??win.innerHeight)-8
    const handY=picked?.top??high
    const visibleTop=Math.max(bounds.top,low),visibleBottom=Math.min(bounds.bottom,high)
    const top=visibleBottom-visibleTop>130?visibleTop+(visibleBottom-visibleTop)*.18:handY-played.offsetHeight-12
    played.style.left=Math.round(bounds.left+bounds.width/2)+'px'
    played.style.top=Math.max(low,Math.min(high-played.offsetHeight,top))+'px'
    const target=played.getBoundingClientRect()
    if(source)source.classList.add('in-flight')
    const transform=picked?`translate3d(${picked.x+(picked.width-target.width)/2-target.x}px,${picked.y+(picked.height-target.height)/2-target.y}px,0) scale(${picked.width/target.width},${picked.height/target.height})`:'scale(.7)'
    return animate(played,[{transform,opacity:.95},{transform:'translate3d(0,0,0) scale(1)',opacity:1}],195)
  }
  async function perform(event){
    const {type,detail,state,count}=event
    stage.dataset.battleStep=type
    switch(type){
      case 'play':ticker.textContent=`打出 · ${card(detail.id).name}`;sound?.('card');showDelta(state);await cardFlight(detail.id);break
      case 'resolve':case 'exhaust':{
        showDelta(state)
        if(played){
          const flight=played;played=null
          flight.dataset.cardMotion=type==='exhaust'?'exhaust':'discard'
          const from=flight.getBoundingClientRect(),discard=table.querySelector('[data-pile="discard"]')?.getBoundingClientRect()
          const dx=discard?discard.left+discard.width/2-(from.left+from.width/2):from.width*.62
          const dy=discard?discard.top-(from.top+from.height/2):from.height*.37
          await animate(flight,[{opacity:1,transform:'translate3d(0,0,0) scale(1)'},{opacity:0,transform:type==='exhaust'?'translate3d(0,-30%,0) scale(.65)':`translate3d(${dx}px,${dy}px,0) scale(.24) rotate(12deg)`}],155,true)
        }
        if(type==='exhaust')ticker.textContent='消耗 · 本场移除'
        break
      }
      case 'enemyTurn':turnCaption('敌方回合');await popup('turn enemy-turn','敌方回合',undefined,275);break
      case 'guardReset':{
        ticker.textContent=detail.keep?`换轮 · 保留 ${detail.keep} 甲`:'换轮 · 护甲清空'
        show({...state,block:detail.keep})
        await popup('hero shield',ticker.textContent,undefined,245)
        break
      }
      case 'attack':ticker.textContent=`敌人进攻 · ${detail.amount}`;show(state);sound?.('swing');await animate(enemy,motions.foeLunge,190);break
      case 'impact':case 'retaliate':{
        const strike=detail.side==='enemy'
        if(strike){sound?.('swing');void animate(hero,motions.heroLunge,210)}
        const amount=strike?state.armor-showing.armor:state.block-showing.block
        showDelta(state);sound?.(amount<0?'armor':'hit')
        const target=strike?enemy:hero
        void popup(`${detail.side} cut${detail.hits>1?' multi':''}`,'', [{opacity:1,scale:.5},{opacity:0,scale:1.3}],205)
        if(amount<0)await animate(target,motions.guard,140)
        break
      }
      case 'life':case 'poison':{
        const change=showDelta(state)
        if(type==='poison')ticker.textContent='中毒发作'
        const target=change.some(x=>x.side==='hero'&&x.kind==='生命')?hero:enemy
        if(change.some(x=>x.kind==='生命'&&x.change<0)){sound?.(type==='poison'?'magic':'hit');await animate(target,target===hero?motions.heroImpact:motions.foeImpact,165)}
        break
      }
      case 'roll':{
        showDelta(state);sound?.('dice')
        ticker.textContent=detail.raised?'加注判定':'判定'
        const result=detail.result
        if(detail.raised){
          void careerCue('chips',result==='反'?'加注未中':'加注命中')
          void moveHero('chips',270)
        }
        await popup(`roll ${result==='反'?'failure':'success'}`,result,[{rotate:'-160deg',scale:.45},{rotate:'16deg',scale:1.24,offset:.64},{rotate:'0deg',scale:1}],270)
        ticker.textContent={必:'必胜',改:'骰盅改判',正:'判定成功',反:'判定失败'}[result]
        break
      }
      case 'draw':case 'discard':case 'shuffle':case 'stash':case 'retrieve':{
        const text={draw:`抽牌 ${count} 张`,discard:`弃牌 ${count} 张`,shuffle:'洗牌',stash:'牌藏入袖中',retrieve:'袖牌回手'}[type]
        ticker.textContent=text;showDelta(state);sound?.('card')
        const ids=type==='draw'?state.hand.slice(-count):detail.ids||[detail.id]
        if(type==='discard'&&action==='end')for(const card of stage.closest('main').querySelectorAll('.battle-hand .card'))card.classList.add('in-flight')
        if(type==='stash'||type==='retrieve'){
          void careerCue('sleeve',text,'hero',type)
          void moveHero(type,300)
        }
        await pileFlight(type,type==='shuffle'?3:count,ids);break
      }
      case 'summon':case 'follower':case 'expire':{
        const actor=()=>stage.querySelector(`[data-follower="${detail.index}"]`)
        const label=companionNames[detail.kind]
        if(type==='expire'){
          ticker.textContent=`${label}离场 · 回收灵魂`
          void careerCue('soul','回收灵魂','hero',action==='bury'?'bury':'soul')
          void moveHero('expire',280)
          await animate(actor(),motions.expire,205);showDelta(state)
        }else{
          ticker.textContent=type==='summon'?`召唤 · ${label}`:`${label}${detail.kind===2?'护卫': '出手'}`
          showDelta(state)
          if(type==='follower'&&detail.kind!==2)void animate(enemy,motions.foeImpact,218)
          sound?.(type==='summon'?'magic':detail.kind===2?'armor':'swing')
          if(type==='summon'){
            void careerCue('soul',label+'登场')
            void moveHero('summon')
          }
          if(actor())await animate(actor(),type==='summon'?motions.summon:motions.heroLunge,235)
          else await popup('spirit',label)
        }
        break
      }
      case 'brew':case 'ingredient':case 'contract':case 'curse':{
        const text=type==='brew'?detail.batch.map(index=>materials[index]).join(' ＋ '):type==='ingredient'?materials[detail.kind]:type==='contract'?'契约生效':`${card(detail.id).name}反噬`
        ticker.textContent=type==='brew'?`蒸馏 · ${text}`:text
        showDelta(state);sound?.('magic')
        if(type!=='curse')void moveHero(type)
        if(type==='brew'||type==='ingredient')await careerCue('brew',text,type==='brew'&&state.enemy<initial.enemy?'enemy':'hero',type)
        else await careerCue('contract',text,type==='curse'?'hero':undefined)
        break
      }
      case 'turn':turnBadge=state.turn;turnCaption(`第 ${turnBadge} 回合`);showDelta(state);await popup('turn','你的回合',undefined,285);break
      case 'defeat':ticker.textContent=detail.side==='enemy'?'敌人倒下':'本局落败';showDelta(state);sound?.(detail.side==='enemy'?'win':'hit');await animate(detail.side==='enemy'?enemy:hero,motions.defeat,300);break
      case 'note':{
        ticker.textContent=detail.line
        const changes=showDelta(state)
        if(detail.line.startsWith('偿债')){
          void moveHero('contract')
          await careerCue('contract','偿债')
        }
        else if(changes.length)await popup('note',detail.line,undefined,280)
        else if(/反噬|觉醒|封印|复活|阶段|跳过行动|敌方蓄力|改判|偿债|转嫁|镜像|护甲|狂怒|进攻 \+/.test(detail.line))await popup('note',detail.line,undefined,245)
        break
      }
      default:showDelta(state)
    }
  }
  return (async()=>{
    try{
      show(initial)
      if(entry){
        ticker.textContent='遭遇 · 战斗开始'
        sound?.('swing')
        await Promise.all([animate(hero,motions.summon,280),animate(enemy,motions.summon,320)])
      }
      if(action==='end'){
        stage.querySelector('.battle-hand')?.classList.add('hand-stowing')
        turnCaption('回合结算');await popup('turn','回合结算',undefined,145)
      }
      else if(actions[action]){
        ticker.textContent=actions[action]
        if(['raise','buyFix','buyEnergy'].includes(action))sound?.('dice')
        if(action==='stance'){ward('hero');sound?.('armor')}
        if(action==='burst'||action==='drain')void animate(hero,motions.guard,260)
        if(['raise','buyFix','buyEnergy'].includes(action)){
          void moveHero('chips')
          await careerCue('chips',action==='raise'&&initial.raising?'撤销加注':actions[action])
        }else if(action==='stance'){
          const stance=tape.end?.stance??initial.stance
          void moveHero('stance'+stance)
          await careerCue('stance',stanceNames[stance],'hero',['guard','parry','break'][stance])
        }else if(action==='burst'||action==='drain'){
          void moveHero(action==='drain'?'drain':'fury')
          await careerCue('fury',actions[action])
        }else if(action==='redeem'){
          void moveHero('redeem')
          await careerCue('contract','赎契','enemy','redeem')
        }
        else if(['bet','seal'].includes(action))await popup('magic',actions[action],undefined,155)
      }
      for(const event of sequence(tape.events)){
        if(signal.aborted)break
        await perform(event)
      }
      if(!signal.aborted&&tape.end){
        const changes=delta(showing,tape.end),resources=trayDelta(showing,tape.end)
        showDelta(tape.end)
        if(changes.length||resources.length)await popup('note',resources.length?resources.map(([,text])=>text).join(' · '):'结算完成',undefined,200)
        if(!tape.end.player)await perform({type:'defeat',detail:{side:'hero'},state:tape.end})
      }
    }finally{
      signal.removeEventListener('abort',stop)
      stop();layer.replaceChildren()
      travel.remove()
      source?.classList.remove('in-flight')
      delete stage.dataset.battleStep
      if(!signal.aborted&&tape.end)stage.dataset.resultLabel=`第 ${turnBadge} 回合 · ${ticker.textContent}`
    }
  })()
}
