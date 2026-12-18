import {card,cardIds,roles} from './game.js'
import {face} from './ui.js'
import {cardIllustration} from './illustrated.js'
import {editionFromUrl,editionUrl,setEdition} from './art-edition.js'
import {rosesCardIds} from './tarot-assets.js'
import {pixelCardIds} from './pixel-assets.js'

const edition=editionFromUrl(location.href)
const roses=edition==='roses'
const pixel=edition==='pixel'
setEdition(edition)
const frames=['基础','普通','罕见','稀有','传说','诅咒']
const ids=[...cardIds,600,601,602,603,604,605]
const get=id=>document.getElementById(id)
function option(select,value,label){select.add(new Option(label,value))}
const picker=get('compare-card'),viewPicker=get('gallery-view'),jobPicker=get('gallery-job'),schoolPicker=get('gallery-school')
for(const id of ids)option(picker,id,card(id).name)
for(const [id,label] of [['all','全部'],['public','公共'],...roles.map(role=>[role.id,role.name]),['pollution','污染']])option(jobPicker,id,label)
for(const school of new Set(ids.map(id=>card(id).school)))option(schoolPicker,school,school)
option(schoolPicker,'checks','含判定')
const schoolLink=new URLSearchParams(location.search).get('school')
if([...schoolPicker.options].some(item=>item.value===schoolLink))schoolPicker.value=schoolLink
get('gallery-query').value=new URLSearchParams(location.search).get('q')||''
picker.value=1
const switcher=get('switch-card-edition')
switcher.textContent=roses||pixel?'切换明亮版':'切换 1909 塔罗版'
switcher.href=editionUrl(roses||pixel?'bright':'roses')
get('play-card-edition').href=editionUrl(edition,new URL('./',location.href))
switcher.addEventListener('click',()=>{
  const next=editionUrl(roses||pixel?'bright':'roses')
  const query=get('gallery-query').value.trim()
  if(query)next.searchParams.set('q',query)
  else next.searchParams.delete('q')
  if(schoolPicker.value)next.searchParams.set('school',schoolPicker.value)
  else next.searchParams.delete('school')
  switcher.href=next
})

function attach(host){
  const root=host.attachShadow({mode:'open'})
  const style=document.createElement('link')
  style.rel='stylesheet'
  style.href=new URL('./style.css',import.meta.url).href
  const content=document.createElement('div')
  content.className='illustrated frame-lab'+(roses?' roses-preview':pixel?' pixel-preview':'')
  root.append(style,content)
  if(roses||pixel){
    const paper=document.createElement('link')
    paper.rel='stylesheet';paper.href=(pixel?new URL('./pixel-preview.css',import.meta.url):new URL('./roses-preview.css',import.meta.url)).href
    style.after(paper)
  }
  return content
}
const gallery=attach(get('gallery'))
const samples=attach(get('purpose-compare'))
samples.innerHTML=`<div class="cards art-grid">${[0,1,4,33,96].map(id=>face(id,0,null)).join('')}</div>`
const compare=frames.map(tier=>{
  const column=document.createElement('article')
  const slot=document.createElement('div')
  slot.className='card-slot'
  column.setAttribute('aria-label',tier+'牌框')
  column.append(slot)
  get('compare').append(column)
  return attach(slot)
})
function changeCard(){
  const id=Number(picker.value)
  const upgrade=get('compare-upgrade')
  upgrade.disabled=id>=600
  const selected=id+(upgrade.checked&&!upgrade.disabled?100:0)
  frames.forEach((tier,i)=>{
    compare[i].innerHTML=`<div class="comparison-card">${face(selected,0,null,false,false,undefined,undefined,false,tier)}</div>`
  })
}
function drawGallery(){
  const query=get('gallery-query').value.trim().toLocaleLowerCase('zh-CN')
  const job=jobPicker.value,school=schoolPicker.value
  const results=ids.filter(id=>{
    const c=card(id)
    const matchesSchool=!school||(school==='checks'?c.checks>0:c.school===school)
    const matchesJob=job==='all'||(job==='public'?!c.owner&&!c.pollution:job==='pollution'?c.pollution:c.owner===job||c.partner===job)
    return matchesSchool&&matchesJob&&c.name.toLocaleLowerCase('zh-CN').includes(query)
  })
  get('gallery-count').textContent=`${roses?'1909 塔罗版':pixel?'像素动漫版':'明亮版'} · 显示 ${results.length} / ${ids.length} 张`+
    (roses&&rosesCardIds.length<ids.length?` · 已重画 ${rosesCardIds.length} 张，其余暂用明亮版`:pixel&&pixelCardIds.length<ids.length?` · 已重画 ${pixelCardIds.length} 张，其余暂用明亮版`:'')
  if(!results.length){gallery.innerHTML='<p>没有符合条件的牌。</p>';return}
  const artOnly=viewPicker.value==='art'
  gallery.innerHTML='<div class="cards art-grid'+(artOnly?' art-only':'')+'">'+results.map(id=>artOnly?
    `<figure>${cardIllustration(id)}<figcaption>${card(id).name}</figcaption></figure>`:face(id,0,null)).join('')+'</div>'
}
for(const input of [picker,get('compare-upgrade')])input.addEventListener('change',changeCard)
for(const input of [viewPicker,jobPicker,schoolPicker])input.addEventListener('change',drawGallery)
get('gallery-query').addEventListener('input',drawGallery)
changeCard()
drawGallery()
