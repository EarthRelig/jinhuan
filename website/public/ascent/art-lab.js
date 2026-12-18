import {roles} from './game.js'
import {chapters} from './keepers.js'
import {worldArt,combatArt} from './world-art.js'

const card=(name,image,description,links)=>`<article class="world-tile"><img src="${worldArt(image)}" alt="" loading="lazy" decoding="async"><div><h3>${name}</h3>${description?`<p>${description}</p>`:''}${links||''}</div></article>`
const gallery=(name,html)=>{document.getElementById(name).innerHTML=html}
gallery('roster',roles.map(r=>card(r.name,r.id,`${r.arcana} · ${r.tarot}`,`<a href="./?demo=roles&role=${r.id}">职业页</a> <a href="./?demo=battle&role=${r.id}">试战</a>`)).join(''))
gallery('stages',combatArt.map((asset,i)=>card(chapters[i],asset,'',`<a href="./?demo=battle&backdrop=${i}">在此场景试战 →</a>`)).join(''))
const effects=[['筹码加注','chips'],['血怒','fury'],['坚守','guard'],['反击','parry'],['破阵','break'],['注入材料','ingredient'],['蒸馏','brew'],
  ['签订契约','contract'],['解除契约','redeem'],['藏牌入袖','stash'],['袖牌回手','retrieve'],['引魂','soul'],['献祭','bury']]
gallery('effects',effects.map(([name,id])=>card(name,'fx-'+id,'',`<button type="button" data-fx="${id}" aria-label="回放${name}">回放</button>`)).join(''))
document.getElementById('effects').addEventListener('click',event=>{
  const button=event.target.closest('button[data-fx]')
  if(!button)return
  const art=button.closest('article').querySelector('img')
  art.getAnimations().forEach(animation=>animation.cancel())
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  art.animate([{scale:.62,opacity:.45,translate:'0 10px'},{scale:1.1,opacity:1,translate:'0 -5px',offset:.53},{scale:1,opacity:1,translate:'0 0'}],{duration:450,easing:'ease-out'})
})
