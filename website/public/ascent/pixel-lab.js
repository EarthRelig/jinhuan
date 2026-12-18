import {card,roles} from './game.js'
import {pixelCard,pixelWorld} from './art-edition.js'
import {pixelCardIds} from './pixel-assets.js'
import {combatArt} from './world-art.js'
import {chapters} from './keepers.js'
const find=id=>document.getElementById(id)
function tile(title,src,href,label='用这个职业试战 →'){
  const item=document.createElement('article');item.className='world-tile'
  const img=document.createElement('img');img.src=src;img.alt='';img.loading='lazy';img.decoding='async'
  const body=document.createElement('div'),h=document.createElement('h3');h.textContent=title;body.append(h)
  if(href){const a=document.createElement('a');a.href=href;a.textContent=label;body.append(a)}
  item.append(img,body);return item
}
const mascot=pixelWorld('cover-emblem')
if(mascot){const img=document.createElement('img');img.src=mascot;img.alt='';find('pixel-hero').prepend(img)}
for(const r of roles){const art=pixelWorld(r.id);if(art)find('pixel-roles').append(tile(r.name,art,`./?skin=pixel&demo=battle&role=${r.id}`))}
combatArt.forEach((name,i)=>{
  const art=pixelWorld(name)
  if(art)find('pixel-scenes').append(tile(chapters[i],art,`./?skin=pixel&demo=battle&backdrop=${i}`,'在此场景试战 →'))
})
find('pixel-total').textContent=`${pixelCardIds.length} 张 GPT Image 像素插画。`
for(const id of [...new Set([2,1,24,32,35,280,...pixelCardIds])]){const art=pixelCard(id);if(art)find('pixel-cards').append(tile(card(id).name,art))}
