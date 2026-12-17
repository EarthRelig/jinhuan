import {card} from './game.js'
import {cardPurpose,purposeNames} from './tactics.js'

const comparison=document.getElementById('comparison')
const size=document.getElementById('hand-size')
const samples=[[2,'dice','赌徒扬手掷出一枚象牙骰子'],[1,'guard','持朱红盾的守卫挡住斜砍'],[35,'reserve','旅人把一张牌藏进蓝色袖口']]
for(const [id,asset,description] of samples){
  const data=card(id)
  const figure=document.createElement('figure')
  figure.className='sample';figure.dataset.purpose=cardPurpose(data)
  const caption=document.createElement('figcaption');caption.textContent=`新画 · ${purposeNames[figure.dataset.purpose]}`
  const body=document.createElement('article');body.className='tarot-sample'
  const cost=document.createElement('b');cost.className='cost';cost.textContent=data.cost;cost.setAttribute('aria-label',`费用 ${data.cost}`)
  const art=document.createElement('img');art.className='printed-art';art.src=new URL(`./tarot-study/${asset}.webp`,import.meta.url).href;art.alt=description;art.width=640;art.height=860
  const name=document.createElement('h2');name.textContent=data.name
  const effect=document.createElement('p');effect.className='effect';effect.textContent=data.text
  body.append(art,cost,name,effect);figure.append(caption,body);comparison.append(figure)
}
size.addEventListener('click',()=>{
  const small=comparison.classList.toggle('hand-size')
  size.setAttribute('aria-pressed',String(small))
  size.textContent=small?'恢复对照大小':'切换到手牌大小'
})
