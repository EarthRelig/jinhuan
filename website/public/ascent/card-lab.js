import {card,cardIds,roles} from './game.js'
import {face} from './ui.js'
import {generatedArtIds} from './generated-art.js'

const frames=[['brass','赤铜铭牌'],['ceramic','青瓷釉边'],['lacquer','朱漆金线']]
const ids=[...cardIds,600,601,602,603,604,605]
const available=new Set(generatedArtIds)
const get=id=>document.getElementById(id)
function option(select,value,label){select.add(new Option(label,value))}
const picker=get('compare-card'),framePicker=get('gallery-frame'),jobPicker=get('gallery-job')
for(const id of ids)option(picker,id,card(id).name)
for(const [key,label] of frames)option(framePicker,key,label)
for(const [id,label] of [['all','全部'],['public','公共'],...roles.map(role=>[role.id,role.name]),['pollution','污染']])option(jobPicker,id,label)
picker.value=1

function attach(host){
  const root=host.attachShadow({mode:'open'})
  const style=document.createElement('link')
  style.rel='stylesheet'
  style.href=new URL('./style.css',import.meta.url).href
  const content=document.createElement('div')
  content.className='illustrated frame-lab'
  root.append(style,content)
  return content
}
const gallery=attach(get('gallery'))
const compare=frames.map(([key,label])=>{
  const column=document.createElement('article')
  const caption=document.createElement('h3')
  caption.textContent=label
  const slot=document.createElement('div')
  slot.className='card-slot'
  const play=document.createElement('a')
  play.href='./'
  play.textContent='用这个牌框试玩'
  play.addEventListener('click',()=>{try{localStorage.setItem('ascent.card-frame',key)}catch{}})
  column.append(caption,slot,play)
  get('compare').append(column)
  const root=attach(slot)
  root.dataset.frame=key
  return root
})
const currentFrame=get('current-frame')
try{
  const selected=localStorage.getItem('ascent.card-frame')
  if(frames.some(([key])=>key===selected))currentFrame.textContent='试玩牌框：'+frames.find(([key])=>key===selected)[1]
}catch{}
get('reset-frame').addEventListener('click',()=>{
  try{localStorage.removeItem('ascent.card-frame')}catch{}
  currentFrame.textContent='试玩牌框：默认'
})
function changeCard(){
  const id=Number(picker.value)
  const upgrade=get('compare-upgrade')
  upgrade.disabled=id>=600
  const preview=face(id+(upgrade.checked&&!upgrade.disabled?100:0),0,null)
  for(const root of compare)root.innerHTML=`<div class="comparison-card">${preview}</div>`
}
function drawGallery(){
  const query=get('gallery-query').value.trim().toLocaleLowerCase('zh-CN')
  const job=jobPicker.value
  const results=ids.filter(id=>{
    const c=card(id)
    return c.name.toLocaleLowerCase('zh-CN').includes(query)&&(job==='all'||(job==='public'?!c.owner&&!c.pollution:job==='pollution'?c.pollution:c.owner===job||c.partner===job))
  })
  get('gallery-count').textContent=`显示 ${results.length} 张 · 已重画 ${available.size} / ${ids.length} 张`
  gallery.innerHTML=results.length?'<div class="cards art-grid">'+results.map(id=>face(id,0,null)).join('')+'</div>':'<p>没有符合条件的牌。</p>'
}
for(const input of [picker,get('compare-upgrade')])input.addEventListener('change',changeCard)
framePicker.addEventListener('change',()=>{gallery.dataset.frame=framePicker.value})
jobPicker.addEventListener('change',drawGallery)
get('gallery-query').addEventListener('input',drawGallery)
gallery.dataset.frame=framePicker.value
changeCard()
drawGallery()
