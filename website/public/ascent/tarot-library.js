import {card,cardIds,roles} from './game.js'
import {face} from './ui.js'
import {rosesLilies} from './tarot-reference.js'
import {rosesCardIds,rosesReferenceIds,rosesWorldIds} from './tarot-assets.js'
import {rosesReference,rosesWorld} from './art-edition.js'
import {keepers} from './keepers.js'

const available=new Set(rosesCardIds),scans=new Set(rosesReferenceIds)
const get=id=>document.getElementById(id)
const bossCount=rosesWorldIds.filter(name=>name.startsWith('keeper-')).length
if(rosesCardIds.length<227||bossCount<48){
  const progress=get('library-progress')
  progress.hidden=false
  progress.textContent=`试阅进度：${rosesCardIds.length}/227 张卡、${bossCount}/48 位守关者。未完成的画面暂用明亮版，不计作已重画。`
}
const picker=get('compare-print')
const ids=[...new Set([2,1,35,24,32,...cardIds,600,601,602,603,604,605])].filter(id=>available.has(id))
for(const id of ids)picker.add(new Option(card(id).name,id))
const url=new URL(location.href)
if(ids.includes(Number(url.searchParams.get('card')))&&url.searchParams.has('card'))picker.value=url.searchParams.get('card')
function editionPanel(id,roses){
  const root=get(id).attachShadow({mode:'open'})
  const use=file=>{
    const css=document.createElement('link');css.rel='stylesheet';css.href=new URL(`./${file}`,import.meta.url).href
    if(new URL(import.meta.url).searchParams.get('v')){
      const address=new URL(css.href);address.searchParams.set('v',new URL(import.meta.url).searchParams.get('v'));css.href=address
    }
    root.append(css)
  }
  use('style.css')
  if(roses)use('roses-preview.css')
  const target=document.createElement('div')
  target.className='illustrated frame-lab'+(roses?' roses-preview':'')
  root.append(target)
  return target
}
const bright=editionPanel('print-bright',false),roses=editionPanel('print-roses',true)
function showPair(){
  if(!picker.options.length)return
  for(const [el,selected] of [[bright,false],[roses,true]]){
    el.innerHTML=`<div class="comparison-card">${face(Number(picker.value),0,null,false,false,undefined,undefined,false,undefined,selected)}</div>`
  }
}
picker.addEventListener('change',showPair)
showPair()
const majorNames=['愚者','魔术师','女祭司','皇后','皇帝','教皇','恋人','战车','力量','隐者','命运之轮','正义','倒吊人','死神','节制','恶魔','高塔','星星','月亮','太阳','审判','世界']
const suitNames={wands:'权杖',cups:'圣杯',swords:'宝剑',pentacles:'星币'}
const numbers=['一','二','三','四','五','六','七','八','九','十','侍从','骑士','王后','国王']
function archive(){
  const suit=get('suit').value
  get('archive-cards').replaceChildren(...rosesLilies.flatMap(([name,title,source])=>{
    const [prefix,number]=title.split(' ')
    const group=/^\d{2}$/.test(prefix)?'arcana':prefix.toLowerCase()
    if(suit!=='all'&&group!==suit)return []
    const label=group==='arcana'?majorNames[Number(prefix)]:suitNames[group]+numbers[Number(number)-1]
    const link=document.createElement('a');link.href=new URL(`./wiki/${source}`,'https://commons.wikimedia.org/').href
    if(scans.has(name)){
      const img=document.createElement('img');img.src=rosesReference(name);img.alt='';img.width=290;img.height=505;img.loading='lazy';link.append(img)
    }
    const caption=document.createElement('span');caption.textContent=label+(scans.has(name)?'':' · 原始扫描 ↗');link.append(caption)
    return [link]
  }))
}
get('suit').addEventListener('change',archive);archive()
function tileFor(name,asset,href,caption='试战 →'){
  if(!asset)return null
  const tile=document.createElement('article');tile.className='world-tile';
  const img=document.createElement('img');img.src=asset;img.alt='';img.loading='lazy';
  const section=document.createElement('div'),title=document.createElement('h3')
  title.textContent=name;section.append(title)
  if(href){
    const link=document.createElement('a')
    link.href=href;link.textContent=caption;section.append(link)
  }
  tile.append(img,section)
  return tile
}
const cover=tileFor('草饲高塔 · 1909 塔罗版',rosesWorld('cover'),'./?skin=roses','打开封面 →')
if(cover)get('edition-cover').append(cover)
for(const r of roles){
  const tile=tileFor(`${r.name} · ${r.tarot}`,rosesWorld(r.id),`./?skin=roses&demo=roles&role=${r.id}`,'查看职业 →')
  if(tile)get('edition-roles').append(tile)
}
for(const [source,name] of [['dealer','52D · 庄家'],['dealer-final','52D · 终局庄家']]){
  const tile=tileFor(name,rosesWorld(source))
  if(tile)get('boss-art').append(tile)
}
for(const k of keepers){
  const tile=tileFor(k.title,rosesWorld('keeper-'+k.id),`./?skin=roses&demo=battle&boss=${k.id}&backdrop=${Math.floor(k.id/16)+1}`)
  if(tile)get('boss-art').append(tile)
}
