const $=id=>document.getElementById(id)
let n,total,cells,start,done,flags,left,record
const elapsed=()=>Math.floor((performance.now()-start)/1000)
function clock(){$('time').textContent='◷ '+String(start===null?0:elapsed()).padStart(3,'0')}
setInterval(()=>{if(!done)clock()},250)
function near(i){
 const list=[]
 for(let y=Math.max(0,Math.floor(i/n)-1);y<=Math.min(n-1,Math.floor(i/n)+1);y++)
 for(let x=Math.max(0,i%n-1);x<=Math.min(n-1,i%n+1);x++)if(y*n+x!==i)list.push(y*n+x)
 return list
}
function stats(){
 $('count').textContent='⚑ '+String(total-flags).padStart(2,'0')
 $('best').textContent='本机最佳  '+(record===null?'—':record+' 秒')
}
let pending=null,animated=!matchMedia('(prefers-reduced-motion: reduce)').matches
const url=new URL(location.href)
if(url.searchParams.has('mode'))animated=url.searchParams.get('mode')==='animated'
else try{animated=localStorage.getItem('tide:mode')==='animated'}catch{}
const result=document.querySelector('dialog')
function face(sad=false){
 return '<div class="face '+(sad?'sad':'')+'"><i></i><strong>'+(sad?'T ︵ T':'● ᴗ ●')+'</strong></div>'
}
function renderMode(){
 if(parent!==window)parent.postMessage({type:"dodge52",animated},location.origin)
 document.body.classList.toggle('animated',animated)
 document.body.classList.toggle('text',!animated)
 $('grid').style.setProperty('--size',n*20+'px')
 $('report').hidden=animated||!done
 $('mode').textContent=animated?'切换文字版':'切换动画版'
 $('mascot').innerHTML=animated?face():'文字版'
 $('portrait').innerHTML=animated?face(!left):left?'52D ( •̀ᴗ•́ )':'52D (╥﹏╥)'
 for(const c of cells){
  if(!c.open&&!c.flag)c.el.textContent=animated?'':'·'
  if(c.flag)c.el.textContent=done&&!c.mine?'×':animated?'⚑':'F'
  if(!done||!c.mine)continue
  c.el.innerHTML=animated?face():'D'
  c.el.setAttribute('aria-label','52D')
 }
}
function clickCell(i){
 if(done)return
 if(pending){
  clearTimeout(pending.timer)
  const last=pending.i
  pending=null
  if(last===i){
   const c=cells[i]
   if(!c.flag)return openCell(i)
   for(const j of c.around)if(cells[j].open&&cells[j].num)openCell(j)
   return
  }
  mark(last)
 }
 pending={i,timer:setTimeout(()=>{pending=null;mark(i)},320)}
}
function reset(){
 sendState(false)
 clearTimeout(pending?.timer)
 pending=null
 result.close()
 ;[n,total]=[[9,10],[12,24],[16,48]][$('level').selectedIndex]
 start=record=null;done=false;flags=0;left=n*n-total
 try{record=localStorage.getItem('tide:'+n)}catch{}
 clock();stats()
 $('msg').textContent='海域藏有 '+total+' 个 52D，双击第一格安全'
 const grid=$('grid')
 grid.style.gridTemplateColumns='repeat('+n+',1fr)'
 grid.style.width='min(100%,'+(n*48+12)+'px,65dvh)'
 cells=Array.from({length:n*n},(_,i)=>{
  const el=document.createElement('button')
  el.setAttribute('aria-label', (Math.floor(i/n)+1)+'行'+(i%n+1)+'列')
  el.onclick=()=>clickCell(i)
  return {el,around:near(i)}
 })
 renderMode()
 grid.replaceChildren(...cells.map(c=>c.el))
}
function mark(i){
 const c=cells[i]
 if(done||c.open)return
 c.flag=!c.flag;flags+=c.flag?1:-1
 c.el.className=c.flag?'flag':'';c.el.textContent=c.flag?(animated?'⚑':'F'):(animated?'':'·');stats()
}
function openCell(i){
 const c=cells[i]
 if(done||c.flag)return
 if(start===null){
  const pool=cells.map((_,j)=>j).filter(j=>j!==i&&!c.around.includes(j))
  for(let k=0;k<total;k++)cells[pool.splice(Math.floor(Math.random()*pool.length),1)[0]].mine=true
  for(const a of cells)a.num=a.around.filter(j=>cells[j].mine).length
  start=performance.now()
  sendState(true)
 }
 if(c.open&&c.around.filter(j=>cells[j].flag).length!==c.num)return
 const queue=c.open?[...c.around]:[i]
 while(queue.length){
  const a=cells[queue.pop()]
  if(a.open||a.flag)continue
  if(a.mine){a.el.className='hit';return finish(false)}
  a.open=true;left--;a.el.className='open'
  a.el.textContent=a.num||''
  a.el.style.color=['','#214fc5','#007459','#c82e44','#6334af','#884607','#146885','#932463','#222'][a.num]
  if(!a.num)queue.push(...a.around)
 }
 $('msg').textContent='还有 '+left+' 个安全格'
 if(!left)finish(true)
}
function finish(win){
 sendState(false)
 done=true;clock()
 const t=elapsed()
 for(const c of cells){
  if(c.mine)c.el.className=c.el.classList.contains('hit')?'enemy hit':'enemy'
  else if(c.flag)c.el.textContent='×'
 }
 if(win){
  flags=total;record=record===null?t:Math.min(t,+record)
  try{localStorage.setItem('tide:'+n,record)}catch{}
 }
 stats()
 renderMode()
 $('msg').textContent=(win?'成功躲过 52D！':'被 52D 抓到了！')+' · '+t+' 秒'
 result.querySelector('h2').textContent=$('msg').textContent
 $('copy').textContent=win?'52D：呜……明明就差一格，怎么又让你跑掉了。':'你在与 52D 的对赌中失败了，失去了自己的唧唧，让我们用欢笑声庆祝又一个乌鸡的诞生！同时，让我们为 52D 喝彩，他赢得了你的唧唧！'
 $('report').textContent=(win?'(╥﹏╥) ':'')+$('copy').textContent
 if(animated)result.showModal()
}
$('review').onclick=()=>result.close()
$('again').onclick=reset
$('mode').onclick=()=>{animated=!animated
 try{localStorage.setItem('tide:mode',animated?'animated':'text')}catch{}
 if(url.searchParams.has('mode')){
  url.searchParams.set('mode',animated?'animated':'text')
  history.replaceState(null,'',url)
 }
 renderMode()}
$('level').onchange=$('reset').onclick=reset
reset()

function sendState(playing){
 if(parent!==window)parent.postMessage({type:'dodge52',playing},location.origin)
}
$('exit').onclick=()=>{
 if(parent===window)location.assign('/chat')
 else parent.postMessage({type:'dodge52',close:true},location.origin)
}
