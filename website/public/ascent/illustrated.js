import {chapter,chapters,keeperOf} from './keepers.js'
import {roleOf,roomName} from './game.js'
import {battleHud} from './battle-view.js'
import {hasBranches,mapTrails} from './routes.js'
import {baseId} from './expansion.js'
import {generatedArtIds,artRevision} from './generated-art.js'
import {currentEdition,isRoses,isPixel,pixelCard,pixelWorld,rosesCard,rosesWorld} from './art-edition.js'

import {worldArt,arenaArt,combatArt} from './world-art.js'
import {mirrorPixelOpponent} from './pixel-facing.js'
export function heroArt(role,artPreview){
  return artPreview?worldArt(role):new URL(`./illustrations/hero-${role}.svg`,import.meta.url).href
}
const dealerArt=new URL('./illustrations/dealer.svg',import.meta.url).href

const inks={
  grey:'#d3caaf',copper:'#d79b66',blue:'#9ad6ea',gold:'#ffdb87',violet:'#e8adc9',
  red:'#eba393',green:'#b1dbab',purple:'#c6b6ec'
}
const glyphs={
  sword:'M13 36l17-20 12-5-4 12-17 21M13 36l8 8m-13-2 18 6m-8-8-9 12 4 4 10-12',
  shield:'M13 16q10-2 18-8 9 6 20 8l-2 17q-5 13-18 20-12-6-16-19Z M31 18v24m-9-12h18',
  dice:'M12 21l15-11 24 5-14 12Z M12 21v22l25 11V27m0 27 14-14V15 M22 31l2 2m5 10 2 1m12-10 2-2M28 18l3 1m5 1 3 1',
  flask:'M25 10h16m-13 1v16L16 46q-3 7 4 8h26q8-1 4-8L38 27V11 M20 41q6-5 13 0t13 0m-12 6h1m4-13h1',
  heart:'M32 53Q6 39 9 23q3-14 15-10l8 7q14-17 23-2 8 15-23 35Z M21 33l6-6 4 11 6-12 5 6',
  curse:'M11 19q20-16 42 0-4 17-21 33-15-11-21-33Z M17 24l10 4-5 5-5-9m29-1-10 4 6 5 4-9m-15 10-3 9 8-2',
  scroll:'M14 15q0-5 7-5h24q8 2 7 10h-7v25q0 10-9 9H13q-8 0-7-10h9V17m0 27h24M22 22h14m-14 7h16m-16 7h8',
  wheel:'M32 10a22 22 0 1 0 0 44 22 22 0 0 0 0-44Z M32 16v32m-16-16h32M21 21l22 22m0-22L21 43M32 24l8 8-8 8-8-8Z',
  hand:'M19 54v-9L8 35q-4-5 2-7l10 6V15q0-7 6-4v16l2-19q1-6 6-3v21l3-16q3-6 7-1l-2 20 5-10q5-4 8 1l-7 23-7 11Z',
  bolt:'M34 8L13 35l16-2-3 23 24-31-17 2Z M8 21l9 3m35 9 7-3M47 9l-5 7',
  lamp:'M18 40Q7 29 22 23l4-13h12l5 13q16 7 4 17Z M17 42h32l4 7H12Zm15-31q-5-6 1-11 7 8 0 11M27 29l-4 5m12-6v7m7-6 4 5',
  skull:'M14 24q0-14 18-14t18 14q0 12-8 15l-3 11-5-5-4 7-4-6-6 4-2-12q-6-5-4-14Z M21 26q4-5 8 0-1 8-8 3Zm15 0q5-5 8 0 0 7-8 4Zm-4 5-4 8h8Z',
  crown:'M10 19l10 9 12-17 12 17 10-9-6 25H17Z M17 50h30 M32 31l4 4-4 4-4-4Z',
  fire:'M16 39q-7-11 11-19 5-5 4-12 14 12 6 23 8-6 8-12 11 13 1 23-8 8-19 3m4-4q-3-7 4-12 10 10-4 12M12 53l39-8M14 45l35 9',
  bag:'M22 11l5 8h11l6-9-15 4Zm6 9Q8 28 13 47q5 9 35 7 10-6 2-23l-11-11m-10 4 5 4 6-5m-10 11h7m-9 8h11m-5-10-1 16',
  question:'M18 22q-1-12 14-12 14 0 13 10-1 8-10 10l-3 13m0 9h1',
}
function emblem(key,cls=''){
  return `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true"><path d="${glyphs[key]}"/></svg>`
}

const generatedArt=new Set(generatedArtIds)
export function cardIllustration(id,purpose,roses=isRoses()){
  const base=baseId(id)
  if(generatedArt.has(base)){
    const original=new URL(`./painted/${base}-gpt.webp`,import.meta.url)
    original.searchParams.set('v',artRevision)
    const selected=roses&&rosesCard(base),pixel=isPixel()&&pixelCard(base)
    const url=selected||pixel||original
    return `<span class="engraving painted-card${purpose?' purpose-window window-'+purpose:''}"${selected?' data-roses-card':pixel?' data-pixel-card':''} aria-hidden="true"><img src="${url.href}" width="640" height="404" alt="" draggable="false" decoding="async" loading="lazy"></span>`
  }
  return ''
}

const roomGlyph={fight:'sword',elite:'skull',boss:'crown',rest:'fire',shop:'bag',thief:'hand',event:'question'}
const mapNames={fight:'战斗',elite:'精英',boss:'关主',rest:'篝火',shop:'夜市',event:'奇遇',thief:'窃贼'}
const rowHeight=96

function trailPath(from,a,to,b){
  const bend=from===to?2.5:Math.sign(to-from)*2.5
  const pull=(a-b)*.36
  return `M${from} ${a} C${from+bend} ${a-pull} ${to-bend} ${b+pull} ${to} ${b}`
}
function scrollMargins(){
  return `<svg class="ink-margins" viewBox="0 0 500 1000" preserveAspectRatio="none" aria-hidden="true">
    <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 180q18-30 39-23t39-12 M4 189q24-26 47-20t31-11 M7 200q24-20 50-18t31-8
        M500 249q-20-26-44-21t-40-14m84 53q-29-27-54-22t-35-15m89 51q-30-21-53-17t-41-19
        M3 530q34-18 48-55 6-15 21-23m-69 89q46-18 57-52m-55 63q37-12 58-43
        M497 633q-25-37-49-30t-26-17m72 61q-29-33-52-28m49 41q-24-24-49-22
        M3 836q30-2 60-30m-60 44q39-1 74-37m-74 51q44 0 85-39
        M497 888q-43 5-60-10m60 25q-40 5-71-11m71 28q-50 8-83-14"/>
      <path d="M24 267l8-15 7 12 9-19 15 22m-32-6 6 7m10-15 6 11
        M456 410l9-17 6 15 11-24 12 28m-26-8 8 7"/>
      <path d="M24 697v38m-16-19h34m-18-22 5 19-5 22-5-22Z M457 54v37m-15-19h31m-16-17 5 15-5 19-5-19Z"/>
    </g>
  </svg>`
}

export function routeSheet(run,artPreview){
  const area=chapter(run.floor),start=area*10,floors=mapTrails(run)
  const branched=hasBranches(run)
  const boss=floors.at(-1).nodes[0].room
  const height=floors.length*rowHeight
  const icon=kind=>artPreview?`<img class="painted-map-icon" src="${worldArt('icon-'+kind)}" alt="" width="28" height="28">`:emblem(roomGlyph[kind])
  const curves=floors.flatMap(({nodes,edges},i)=>{
    const y=height-(i+.5)*rowHeight
    if(branched)return edges.map(edge=>
      `<path class="${edge.state}" data-branches="${edge.options.join(' ')}" d="${trailPath(edge.from,y+edge.fromY,edge.to,y-rowHeight+edge.toY)}"/>`)
    const targets=floors[i+1]?.nodes
    if(!targets)return []
    const mid=y-rowHeight/2
    return [...nodes.map(node=>trailPath(node.x,y+node.dy,50,mid)),...targets.map(node=>trailPath(50,mid,node.x,y-rowHeight+node.dy))]
      .map(path=>`<path class="open" d="${path}"/>`)
  }).join('')
  return `<section class="ink-map" aria-label="${chapters[area]}路线图">
    <header class="ink-heading"><div><small>第 ${area+1} 章 · ${start+1}–${start+floors.length} 层</small><b>${chapters[area]}</b></div>
      <span class="ink-boss-name">${icon('boss')}${roomName(boss)}</span></header>
    <div class="ink-scroll"><div class="ink-page">${artPreview?'':scrollMargins()}<div class="ink-network" style="--row-height:${rowHeight}px">
      <svg class="ink-route" viewBox="0 0 100 ${height}" preserveAspectRatio="none" aria-hidden="true">${curves}</svg>
      ${floors.map(({floor,nodes},row)=>`<div class="ink-row${floor===run.floor?' current':''}${row===floors.length-1?' summit':''}" data-floor="${floor}">
        <span class="ink-floor"${floor===run.floor?' aria-current="step"':''}>${floor}F</span>
        ${nodes.map(({room,index,x,dy,state,options})=>{
          const kind=room.kind
          const name=room.trial?'封印试炼':mapNames[kind]||'险境'
          const label=`${floor} 层 · ${roomName(room)}${room.trial?' · 封印试炼':''}${state==='blocked'?' · 不可达':state==='visited'?' · 已走':''}`
          const attrs=`class="ink-node kind-${kind}${room.trial?' seal':''}" data-kind="${mapNames[kind]?kind:'event'}" data-node-state="${state}" data-branches="${options.join(' ')}" style="--x:${x}%;--dy:${dy}px" title="${label}"`
          const body=`${icon(mapNames[kind]?kind:'event')}<span class="ink-node-label" aria-hidden="true">${name}</span>`
          return state==='available'?`<button type="button" ${attrs} data-act="enter" data-i="${index}" aria-label="进入${label}">${body}</button>`:
            `<span ${attrs} role="img" aria-label="${label}">${body}</span>`
        }).join('')}</div>`).reverse().join('')}
    </div></div></div>
    <footer class="ink-legend">
      ${Object.entries(mapNames).map(([kind,name])=>`<button type="button" data-act="mapKind" data-kind="${kind}" class="kind-${kind}" aria-pressed="false">${icon(kind)}${name}</button>`).join('')}
      ${branched?'<span class="ink-key"><i></i>已走路线</span>':'<small class="ink-legacy">旧路线 · 每层任选</small>'}
    </footer>
  </section>`
}

// The chapter architecture stays recognizable, while every floor has its own lighting and landmark.
const floorThemes=[
 ['门票拱廊','#a56551','arch'],['骰盅走廊','#8a644d','dice'],['镜中牌桌','#63667e','mirror'],['炉边暗门','#a75c38','lantern'],['断桥赌局','#7a5b72','bridge'],
 ['筹码地窟','#76644b','dice'],['封蜡厅','#885b51','sigil'],['地下夜宴','#685967','lantern'],['落幕前厅','#996651','arch'],['庄家的最后一桌','#974853','crown'],
 ['回声街口','#536e79','bell'],['潮湿石巷','#52687c','bridge'],['长街封印','#61818a','sigil'],['风铃客栈','#72704e','lantern'],['停摆钟楼','#596987','bell'],
 ['暮江渡口','#47797b','bridge'],['空座步道','#54647d','mirror'],['夜车月台','#566f8f','bell'],['旧戏后台','#675c80','lantern'],['长街尽头','#5a7792','arch'],
 ['群星石阶','#66587d','crown'],['银轨廊桥','#546287','bridge'],['群星封印','#876789','sigil'],['观星旅舍','#6c627d','lantern'],['断星擂台','#835e80','mirror'],
 ['流星侧殿','#565b90','arch'],['月食长廊','#885985','sigil'],['王座前庭','#836581','crown'],['余烬星台','#74547a','fire'],['群星王座','#78608e','crown'],['倒悬的天穹','#92586b','final']
]
const landmark={
  arch:'M367 230V141Q450 27 533 141V230 M393 218V146Q450 66 507 146V218',
  dice:'M355 100l82-33 66 41-85 47Z M355 100v69l63 41v-55m85-47v67l-85 35m-47-91 18 10m54-13 13-7m-6 61 14-9m-64 0 11 6',
  mirror:'M450 36l57 74-57 107-58-107Z M450 54l43 57-43 82-43-82Z M430 109l45-38m-44 77 50-45',
  lantern:'M450 52v42m-35 11h70l-15 65h-40Z M420 106q9-18 30-17 21 0 30 17m-30 8v42m-28 17h56',
  bridge:'M326 178l248-2m-243 27 237-2m-231 20q31-46 76 0m8 0q34-50 72-2m8 0q34-46 62-1M345 157v21m49-20v19m57-24v24m55-24v23m49-24v25',
  sigil:'M450 39l79 85-79 89-78-89Z M450 59l58 66-58 65-58-65Z M393 125h115m-58-66v130m-35-36 69-55m-73 0 73 54',
  crown:'M367 80l43 34 40-66 39 65 44-33-20 101H387Z M390 196h121m-62-82 12 21-12 21-13-21Z',
  bell:'M382 146q34-23 33-52 3-31 35-43 28 9 30 43-1 29 36 52Z M389 157h118m-76 0q0 27 19 25t20-25m-20-103V31',
  fire:'M419 175q-21-24 7-57 18-18 21-51 36 21 29 62 14-7 19-25 20 39-7 66-20 25-69 5m-4 25 80-24m-71 0 67 21',
  final:'M310 55h280M325 61l31 38 26-31 39 64 29-78 50 78 27-64 22 30 25-36m-124 88 24 33-24 31-24-31Z'
}
function arenaLandscape(floor){
  const [name,light,shape]=floorThemes[floor-1]||floorThemes[0]
  const area=chapter(floor)
  const buildings=Array.from({length:11},(_,i)=>{
    const x=i*88-35,w=40+(i*19+floor*7)%53,h=46+(i*43+floor*17)%119
    const base=203+(i%3)*13,top=base-h
    const roof=area===0?`l${w*.47} -${9+i%3*8} ${w*.53} ${9+i%3*8}`:area===1?`q${w*.4} 11 ${w} -4`:`l${w*.5} -${22+i%3*9} ${w*.5} ${22+i%3*9}`
    const left=top-6
    return `<path d="M${x} ${base}V${top}${roof}L${x+w} ${base}Z"/><path d="M${x+7} ${base-7}l3 ${left-base+16}m4 12 10 -2m-8 14 5 -1" stroke="${light}" stroke-width="1.1" opacity=".35"/>`
  }).join('')
  const marks=Array.from({length:55},(_,i)=>{
    const x=(i*97+floor*19)%900,y=(i*47+25)%252,l=2+(i*7)%13
    return `<path d="M${x} ${y}l${l} ${i%2?-2:2}" opacity="${i%3===0?.4:.16}"/>`
  }).join('')
  return {name,art:`<svg class="arena-landscape" viewBox="0 0 900 290" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><radialGradient id="arena-glow"><stop stop-color="${light}"/><stop offset="1" stop-color="#151922"/></radialGradient><linearGradient id="arena-ground" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="${light}"/><stop offset="1" stop-color="#211d29"/></linearGradient></defs>
    <rect width="900" height="290" fill="url(#arena-glow)"/><g fill="none" stroke="#e8ccaa" stroke-linecap="round">${marks}</g>
    <g fill="${light}" opacity=".52"><circle cx="${floor%2?477:432}" cy="97" r="64"/><path d="M0 189Q95 129 172 169T341 149 554 144 758 154 900 156v75H0Z"/></g>
    <g fill="#211e2c" stroke="#161925" stroke-width="2.5" opacity=".75">${buildings}</g>
    <path d="M0 237q93-20 218-18 131 7 233-3 165-6 239 4 110-13 210 11v59H0Z" fill="url(#arena-ground)" stroke="#211d29" stroke-width="3"/>
    <g fill="none" stroke="#e8c5a0" opacity=".3"><path d="M0 252q219-18 449-11 188-4 451 11m-900 23q219-20 449-11 210-5 451 9M371 221l-70 69m237-69 72 69m-165-69-8 69"/><path d="M42 274l20-2m13 5 31-4m343-7 32-1m217 3 29 3m-65-34 24-1m137 28 26 2"/></g>
    <path d="${landmark[shape]}" fill="none" stroke="#211d29" stroke-width="13" stroke-linejoin="round"/><path d="${landmark[shape]}" fill="none" stroke="${light}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M0 260V39Q61 15 167 32L131 52 61 60 48 181l-9 71Zm900 0V39Q839 15 733 32l36 20 70 8 13 121 9 71Z" fill="#181926" opacity=".86"/>
    <path d="M12 243L28 62q61-18 108-18M888 243L872 62q-61-18-108-18" stroke="${light}" stroke-width="4" fill="none" opacity=".45"/>
  </svg>`}
}

const masks=['shield','sword','wheel','bag','dice','question','lamp','bolt','heart','curse','hand','scroll']
function enemyFigure(run,artPreview){
  const {room,fight}=run
  const keeper=keeperOf(room)
  if(artPreview){
    const figure=[12,13].includes(fight.id)?'dealer':room.kind==='boss'?'enemy-keeper':room.kind==='elite'?'enemy-elite':'enemy-street'
    const special=isRoses()&&(fight.id===13?rosesWorld('dealer-final'):keeper&&rosesWorld('keeper-'+keeper.id))
    const specific=keeper&&'keeper-'+keeper.id
    const pixel=isPixel()&&specific&&pixelWorld(specific)
    const mirror=isPixel()&&mirrorPixelOpponent(pixel?specific:figure)
    return `<img class="arena-portrait opponent" src="${special||pixel||worldArt(figure)}"${mirror?' data-mirror-portrait':''} alt="" width="512" height="576" draggable="false">`
  }
  if(fight.id===12||fight.id===13)return `<img class="arena-portrait dealer" src="${dealerArt}" alt="" width="320" height="330" draggable="false">`
  const seed=keeper?.id??fight.id
  const highlight=[inks.copper,inks.blue,inks.green,inks.violet,inks.gold,inks.purple][seed%6]
  const kind=keeper?masks[keeper.kind]:room.kind==='boss'?'crown':room.kind==='elite'?'skull':['lamp','bag','shield','sword','bag','curse','mirror','wheel'][seed%8]
  const crest=kind==='mirror'?'wheel':kind
  const horns=seed%3===0?'M57 52L32 31 42 67 56 74m55-22 27-21-10 34-14 10':seed%3===1?'M51 62L54 37 68 44 83 25 96 45 116 39 119 62':'M51 60Q57 35 84 30q26 6 36 30Z'
  return `<svg class="arena-portrait opponent" viewBox="0 0 170 185" aria-hidden="true">
    <g stroke="#211925" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M56 91Q42 112 23 147L37 164 66 146 82 161 106 145 133 163 149 144 115 98Z" fill="#634c64"/>
      <path d="M64 117l40 2 9 27 8 23-19 5-15-31-15 26-22 4 7-25Z" fill="#343643"/>
      <path d="M56 91l27-12 29 12 8 31-16 25-24-13-24 14-12-21Z" fill="#434354"/>
      <path d="M61 97q25 16 48-2l2 13-26 31-24-30Z" fill="${highlight}"/>
      <path d="${horns}" fill="${highlight}"/>
      <path d="M47 65Q53 43 82 47q27-5 42 17l-5 25-18 18-19 5-31-18-7-19Z" fill="#d3b895"/>
      <path d="M54 74l15-4 8 8-13 5Zm58-1-13-5-9 10 12 4Zm-30 8-6 11 12 0Z" fill="#383042"/>
      <path d="M69 95q12 7 27-1M52 68l11-10m47 10-7-9m-41 57 9 10m29-8-8 9" fill="none"/>
    </g><svg x="109" y="109" width="59" height="61" viewBox="0 0 64 64"><path d="M32 4l27 27-26 28L6 32Z" fill="#362b42" stroke="${highlight}" stroke-width="2"/><path d="${glyphs[crest]}" fill="none" stroke="${highlight}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
  </svg>`
}
export function battleStage(run,artPreview,backdrop=chapter(run.floor),surface){
  const job=roleOf(run),br=floorThemes[run.floor-1],name=roomName(run.room)
  const displayed=surface?combatArt:arenaArt
  const backdropArt=isPixel()?pixelWorld(displayed[backdrop]):worldArt(displayed[backdrop])
  const scene=artPreview?
    {name:chapters[backdrop],art:backdropArt?`<img class="${surface?'combat-painting':'arena-landscape'}" src="${backdropArt}" alt="" width="1600" height="900" draggable="false">`:''}:
    arenaLandscape(run.floor)
  const attrs=`data-chapter="${backdrop}" data-theme="${br?.[2]||'arch'}"${artPreview?` data-painted-world data-art-edition="${currentEdition()}"`:''}${artPreview&&isPixel()?' data-pixel-world':''} aria-label="第 ${run.floor} 层 · ${scene.name}"`
  const actors=`<div class="arena-unit hero"><img class="arena-portrait" src="${heroArt(job.id,artPreview)}" alt="" width="512" height="576" draggable="false">
      <button type="button" class="arena-confirm-target" data-confirm-target="hero" aria-label="对自己出牌" hidden>确认出牌</button></div>
    <div class="arena-unit enemy">${enemyFigure(run,artPreview)}
      <button type="button" class="arena-confirm-target" data-confirm-target="enemy" aria-label="对敌人出牌" hidden>确认出牌</button></div>
    ${battleHud(run,name,artPreview)}`
  return surface?`<section class="ascent-arena battle-board battle-canvas" ${attrs}>
    ${scene.art}<button type="button" class="battle-menu-toggle" data-act="combatMenu" aria-label="打开战斗菜单" aria-haspopup="dialog" aria-expanded="false">菜单</button>${surface.supplies}
    <div class="battle-zone"><p class="arena-title">${scene.name}</p>${actors}</div>
    ${surface.content}
  </section>`:`<figure class="ascent-arena" ${attrs}>${scene.art}<figcaption>${scene.name}</figcaption>${actors}</figure>`
}
