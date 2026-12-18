import {mount} from './ui.js'
import {editionFromUrl,editionUrl,setEdition} from './art-edition.js'
import {rosesCardIds,rosesWorldIds} from './tarot-assets.js'
import {pixelCardIds} from './pixel-assets.js'
const params=new URLSearchParams(location.search)
const edition=editionFromUrl(location.href)
setEdition(edition)
const screen=params.get('demo')
const backdrop=Number(params.get('backdrop')??0)
const boss=params.has('boss')?Number(params.get('boss')):undefined
const demo=['roles','battle'].includes(screen)?{screen,role:params.get('role'),backdrop:[0,1,2,3].includes(backdrop)?backdrop:0,boss:Number.isInteger(boss)&&boss>=0&&boss<48?boss:undefined}:undefined
for(const name of ['bright','roses','pixel']){
  const link=document.getElementById('edition-'+name)
  const dest=editionUrl(name)
  link.href=dest
  if(name===edition&&params.get('skin')!=='classic')link.setAttribute('aria-current','page')
  link.addEventListener('click',()=>{
    if(document.querySelector('main').shadowRoot?.querySelector('.in-battle')&&!demo){
      dest.searchParams.set('resume','1');link.href=dest
    }
  })
}
document.getElementById('edition-gallery').href=editionUrl(edition,new URL('./card-lab.html',location.href))
if(edition==='roses'){
  const bosses=rosesWorldIds.filter(name=>name.startsWith('keeper-')).length
  if(rosesCardIds.length<227||bosses<48){
    const status=document.getElementById('edition-progress')
    status.hidden=false
    status.textContent=`试阅：${rosesCardIds.length}/227 张卡 · ${bosses}/48 位守关者`
  }
}
if(edition==='pixel'){
  const status=document.getElementById('edition-progress')
  if(pixelCardIds.length<227){
    status.hidden=false
    status.textContent=`${pixelCardIds.length}/227 张像素插画，未重画的牌暂沿用明亮版插画`
  }
}
mount(document.querySelector('main'),'preview',undefined,undefined,undefined,{artPreview:params.get('skin')!=='classic',demo,resume:params.get('resume')==='1'})
