import {layout,solvable} from './board.js'
const $=id=>document.getElementById(id)
let won=false,n,total,cells,start,done,flags,left,record
const elapsed=()=>Math.floor((performance.now()-start)/1000)
let rows,rule,stage=1,recordKey,run=null,waiting=false,version=0,offset=0
const gid=Number(new URL(location.href).searchParams.get('gid'))
const online=()=>rule==='daily'||rule==='race'
const remaining=()=>60+Math.floor((rows*n-total-left)/5)*2-elapsed()
function clock(){
 const seconds=start===null?0:elapsed()
 $('time').textContent=rule==='speed'?Math.max(0,start===null?60:remaining())+' 秒':'◷ '+String(seconds).padStart(3,'0')
 if(rule==='speed'&&start!==null&&!done&&remaining()<=0)finish(false,'时间耗尽')
}
setInterval(()=>{if(!done)clock()},250)
function stats(){
 $('count').textContent='⚑ '+String(total-flags).padStart(2,'0')
 $('best').textContent='本机最佳  '+(record===null?'—':record+' 秒')
}
const position=i=>`${Math.floor(i/n)+1}行${i%n+1}列`
let pending=null,animated=!matchMedia('(prefers-reduced-motion: reduce)').matches
const url=new URL(location.href)
if(url.searchParams.has('mode'))animated=url.searchParams.get('mode')==='animated'
else try{animated=localStorage.getItem('tide:mode')==='animated'}catch{}
const saveKey=`dodge52:board:1:${url.searchParams.get('viewer')||'local'}:${gid}`
let first=null,seed=null,completedSeconds=0,completedReason=null,exiting=false
const result=document.querySelector('dialog')
const viewport=$('grid').parentElement
let scrollTarget=null
function showEdges(){
 if(!viewport.clientWidth||!viewport.clientHeight||!cells?.length)return
 if(scrollTarget){
  viewport.scrollTo(scrollTarget.x,scrollTarget.y)
  scrollTarget=null
 }
 const box=viewport.getBoundingClientRect()
 const origin=cells[0].el
 const pitchX=(cells[n-1].el.offsetLeft-origin.offsetLeft)/(n-1)
 const pitchY=(cells[cells.length-n].el.offsetTop-origin.offsetTop)/(rows-1)
 if(!pitchX||!pitchY)return
 const grid=$('grid').getBoundingClientRect()
 const padX=(grid.width-(n-1)*pitchX-origin.offsetWidth)/2
 const padY=(grid.height-(rows-1)*pitchY-origin.offsetHeight)/2
 const edges=[]
 function add(direction,hidden,pitch,unit){
  if(hidden>1)edges.push(direction+' '+Math.ceil((hidden-1)/pitch)+' '+unit)
 }
 add('↑',box.top-grid.top-padY,pitchY,'行')
 add('↓',grid.bottom-box.top-viewport.clientHeight-padY,pitchY,'行')
 add('←',box.left-grid.left-padX,pitchX,'列')
 add('→',grid.right-box.left-viewport.clientWidth-padX,pitchX,'列')
 $('edges').hidden=!edges.length
 $('edges').textContent=edges.length?'滑动查看　'+edges.join('　'):''
}
viewport.addEventListener('scroll',showEdges,{passive:true})
const observer=new ResizeObserver(showEdges)
observer.observe(viewport)
observer.observe($('grid'))
function face(sad=false){
 return '<div class="face '+(sad?'sad':'')+'"><i></i><strong>'+(sad?'T ︵ T':'● ᴗ ●')+'</strong></div>'
}
function renderMode(){
 if(parent!==window)parent.postMessage({type:"dodge52",animated},location.origin)
 document.body.classList.toggle('animated',animated)
 document.body.classList.toggle('text',!animated)
 $('grid').style.setProperty('--size',n*20+'px')
 $('report').hidden=animated||!done
 $('legend').hidden=!done||won
 $('mode').textContent=animated?'切换文字版':'切换动画版'
 $('mascot').innerHTML=animated?face():'文字版'
 $('portrait').innerHTML=animated?face(won):!won?'52D ( •̀ᴗ•́ )':'52D (╥﹏╥)'
 for(const c of cells){
  if(!c.open&&!c.flag)c.el.textContent=animated?'':'·'
  if(c.flag)c.el.textContent=done&&!c.mine?'×':animated?'⚑':'F'
  if(!done||!c.mine||c.flag)continue
  const hit=c.el.classList.contains('hit')
  c.el.innerHTML=animated?face():hit?'!':'D'
  c.el.setAttribute('aria-label',position(c.index)+(hit?' 踩中 52D':' 52D'))
 }
}
function clickCell(i){
 if(done||waiting)return
 if(pending){
  clearTimeout(pending.timer)
  const last=pending.i
  pending=null
  if(last===i){
   const c=cells[i]
   if(!c.flag)return openCell(i)
   // 先固定本次手势可见的数字，避免刚翻出的数字继续触发连开。
   const numbers=c.around.filter(j=>cells[j].open&&cells[j].num)
   for(const j of numbers)openCell(j)
   return
  }
  mark(last)
 }
 pending={i,timer:setTimeout(()=>{pending=null;mark(i)},320)}
}
function clearBoard(){
 try{sessionStorage.removeItem(saveKey)}catch{}
}
function saveBoard(){
 if(exiting||done&&start===null)return
 const state=cells.map(c=>c.flag?'F':c.open?'O':c.el.classList.contains('hit')?'!':'.').join('')
 const since=start===null?null:Date.now()-Math.floor(performance.now()-start)
 const data={rule,level:$('level').selectedIndex,stage,seed,first,state,since,run:done?null:run,
   result:done?{won,seconds:completedSeconds,reason:completedReason,review:!result.open}:null,
   room:$('room').value,x:scrollTarget?.x??viewport.scrollLeft,y:scrollTarget?.y??viewport.scrollTop}
 try{sessionStorage.setItem(saveKey,JSON.stringify(data))}catch{}
}
function reveal(c){
 c.open=true;left--;c.el.className='open'
 c.el.textContent=c.num||''
 c.el.style.color=['','#214fc5','#007459','#c82e44','#6334af','#884607','#146885','#932463','#222'][c.num]
}
function resumeBoard(){
 const saved=JSON.parse(sessionStorage.getItem(saveKey))
 if(!saved)return false
 $('rule').value=saved.rule
 $('level').selectedIndex=saved.level
 if(!$('rule').value||$('level').selectedIndex<0||!Number.isSafeInteger(saved.stage)||saved.stage<1)return false
 stage=saved.stage
 reset(false,true)
 if(saved.state.length!==cells.length||!/^[.FO!]+$/.test(saved.state))return false
 if(online()&&!saved.run&&!saved.result)return false
 if(saved.since!==null){
  if(!Number.isFinite(saved.since)||!Number.isInteger(saved.first)||!cells[saved.first]||!Number.isInteger(saved.seed))return false
  first=saved.first;seed=saved.seed
  const board=layout(n,rows,total,first,seed)
  if(board.some((c,i)=>c.mine&&saved.state[i]==='O'||!c.mine&&saved.state[i]==='!'))return false
  cells.forEach((c,i)=>Object.assign(c,board[i]))
  start=performance.now()-Math.max(0,Date.now()-saved.since)
 }
 cells.forEach((c,i)=>{
  if(saved.state[i]==='O')reveal(c)
  if(saved.state[i]==='F'){c.flag=true;c.el.className='flag';flags++}
  if(saved.state[i]==='!')c.el.className='hit'
 })
 renderMode();stats()
 scrollTarget={x:saved.x,y:saved.y}
 showEdges()
 if(saved.result&&start!==null){
  const {won,seconds,reason,review}=saved.result
  finish(won,reason,seconds)
  if(review){result.close();saveBoard()}
  return true
 }
 if(start!==null){$('msg').textContent='还有 '+left+' 个安全格';sendState(true)}
 if(online()){
  run=saved.run
  $('room').value=saved.room
  $('room').disabled=$('start').disabled=true
  waiting=true
  $('network').textContent='正在恢复挑战…'
  void poll()
 }
 clock()
 return true
}
function reset(next=false,restoring=false){
 if(!restoring){clearBoard();first=seed=null}
 if(run&&rule==='race'&&!done)void request('leave',run).catch(()=>{})
 run=null
 version++
 rule=$('rule').value
 waiting=online()
 if(!restoring&&next!==true)stage=1
 $('room').hidden=rule!=='race'
 $('room').disabled=false
 $('start').hidden=!online()
 $('start').disabled=false
 $('start').textContent=rule==='daily'?'开始今日挑战':'加入同群配对'
 $('network').textContent=online()?'固定 12×12，从中心开局，限时 15 分钟。':''
 $('level').disabled=online()||rule==='endless'||rule==='logic'
 $('level').hidden=$('level').disabled
 $('reset').textContent=online()?'退出挑战':'重新开始'
 scrollTarget=null
 viewport.scrollTo(0,0)
 $('again').textContent='再来一局'

 sendState(false)
 clearTimeout(pending?.timer)
 pending=null
 result.close()
 const levels=[[9,9,10],[16,16,40],[30,16,99],[30,20,145],[32,24,210],[36,24,260]]
 ;[n,rows,total]=levels[$('level').selectedIndex]
 if(online()||rule==='logic')[n,rows,total]=[12,12,24]
 if(rule==='endless'){
  n=rows=Math.min(24,8+stage)
  total=Math.floor(n*n*Math.min(.27,.10+.02*stage))
 }
 recordKey='dodge52:'+rule+':'+n+':'+total
 won=false;start=record=null;done=false;flags=0;left=n*rows-total
 try{record=localStorage.getItem(recordKey)}catch{}
 clock();stats()
 $('msg').textContent=({speed:'60 秒起步，每开 5 格加 2 秒',blind:'无法插旗，双击开启',logic:'推理验证 · 12×12，24 个 52D',endless:'第 '+stage+' 关 · '+total+' 个 52D',daily:'全站每日同图 · 北京时间零点更新，每人一次',race:'与群友填相同约战码，留空随机配对。退出或断线 30 秒算弃赛。'})[rule]||'藏有 '+total+' 个 52D，双击第一格安全'
 const grid=$('grid')
 grid.style.gridTemplateColumns='repeat('+n+',1fr)'
 grid.style.width='min(100%,'+(n*44+12)+'px)'
 grid.style.setProperty('--cols',n)
 cells=Array.from({length:n*rows},(_,i)=>{
  const el=document.createElement('button')
  el.setAttribute('aria-label',position(i))
  el.onclick=()=>clickCell(i)
  return {el,index:i,around:[]}
 })
 renderMode()
 grid.replaceChildren(...cells.map(c=>c.el))
 showEdges()
}
function mark(i){
 const c=cells[i]
 if(done||c.open||rule==='blind')return
 c.flag=!c.flag;flags+=c.flag?1:-1
 c.el.className=c.flag?'flag':'';c.el.textContent=c.flag?(animated?'⚑':'F'):(animated?'':'·');stats();saveBoard()
}
function openCell(i){
 if(rule==='speed'&&start!==null&&remaining()<=0&&!done)return finish(false,'时间耗尽')
 const c=cells[i]
 if(done||c.flag||waiting)return
 if(start===null){
  let board
  for(let attempt=0;attempt<200;attempt++){
   seed=run?.seed??crypto.getRandomValues(new Uint32Array(1))[0]
   board=layout(n,rows,total,i,seed)
   if(rule!=='logic'||solvable(board,i,total))break
   if(attempt===199){$('msg').textContent='生成超时，请重新双击';return}
  }
  first=i
  cells.forEach((c,j)=>Object.assign(c,board[j]))
  start=performance.now()-(run?Math.max(0,Date.now()+offset-run.start):0)
  sendState(true)
 }
 if(c.open&&c.around.filter(j=>cells[j].flag).length!==c.num)return
 const queue=c.open?[...c.around]:[i]
 while(queue.length){
  const a=cells[queue.pop()]
  if(a.open||a.flag)continue
  if(a.mine){a.el.className='hit';return finish(false)}
  reveal(a)
  if(!a.num)queue.push(...a.around)
 }
 $('msg').textContent='还有 '+left+' 个安全格'
 if(!left)finish(true)
 else saveBoard()
}
function finish(win,reason,restoredSeconds){
 if(done)return
 clearTimeout(pending?.timer)
 pending=null
 if(online()&&!reason&&restoredSeconds===undefined){
  waiting=true
  saveBoard()
  $('msg').textContent='正在确认结果…'
  void sync('move')
  return
 }
 sendState(false)
 won=win;done=true
 const t=restoredSeconds??elapsed()
 completedSeconds=t;completedReason=reason
 if(restoredSeconds!==undefined)start=performance.now()-1000*t
 clock()
 for(const c of cells){
  if(c.flag){
   c.el.className=c.mine?'flag correct':'wrong'
   c.el.setAttribute('aria-label',position(c.index)+(c.mine?' 标记正确':' 误标，安全格'))
  }else if(c.mine)c.el.className=c.el.classList.contains('hit')?'enemy hit':'enemy'
 }
 if(win&&!left){
  flags=total
  if(restoredSeconds===undefined){
   record=record===null?t:Math.min(t,+record)
   try{localStorage.setItem(recordKey,record)}catch{}
  }
 }
 stats()
 renderMode()
 if(rule==='endless'&&win){
  $('again').textContent=$('reset').textContent='下一关'
 }
 const hit=cells.find(c=>c.el.classList.contains('hit'))
 const outcome=hit&&!win?'踩中 52D · '+position(hit.index):(reason|| (win?'成功躲过 52D！':'被 52D 抓到了！'))
 $('msg').textContent=outcome+' · '+t+' 秒'
 result.querySelector('h2').textContent=$('msg').textContent
 $('copy').textContent=win?'52D：呜……明明就差一格，怎么又让你跑掉了。':'你在与 52D 的对赌中失败了，失去了自己的唧唧，让我们用欢笑声庆祝又一个乌鸡的诞生！同时，让我们为 52D 喝彩，他赢得了你的唧唧！'
 $('report').textContent=(win?'(╥﹏╥) ':'')+$('copy').textContent
 if(animated)result.showModal()
 saveBoard()
}
$('review').onclick=()=>{result.close();saveBoard()}
$('mode').onclick=()=>{animated=!animated
 try{localStorage.setItem('tide:mode',animated?'animated':'text')}catch{}
 if(url.searchParams.has('mode')){
  url.searchParams.set('mode',animated?'animated':'text')
  history.replaceState(null,'',url)
 }
 renderMode()}
$('level').onchange=$('rule').onchange=()=>reset()
$('again').onclick=$('reset').onclick=()=>reset(rule==='endless'&&done&&!left)
function sendState(playing){
 if(parent!==window)parent.postMessage({type:'dodge52',playing},location.origin)
}
$('mini').hidden=parent===window
$('mini').onclick=()=>parent.postMessage({type:'dodge52',minimize:true},location.origin)
$('exit').onclick=()=>{
 if(!done)suspend()
 exiting=true
 if(done)clearBoard()
 else if(run&&rule==='race'){
  void request('leave',run).catch(()=>{})
  done=true;clearBoard()
 }
 if(parent===window)location.assign('/chat')
 else parent.postMessage({type:'dodge52',close:true},location.origin)
}
async function request(action,session){
 const opened=[]
 cells.forEach((c,i)=>{if(c.open||c.el.classList.contains('hit'))opened.push(i)})
 const response=await fetch('/api/chat/groups/'+gid+'/dodge52',{method:'POST',keepalive:action==='leave',headers:{'content-type':'application/json'},body:JSON.stringify({mode:rule,id:session.id,room:session.room,action,opened})})
 const data=await response.json()
 if(!response.ok)throw Object.assign(Error(data.error||'挑战不可用'),{status:response.status})
 return data
}
let reading=false
async function sync(action){
 const current=version
 try{
  const data=await request(action,run)
  if(current!==version||!run||data.now<(run.now||0))return
  if(start!==null&&data.state==='playing'&&data.seed!==seed){
   clearBoard();start=null;done=true;run=null;sendState(false)
   $('network').textContent='挑战已更换，请重新开始'
   return
  }
  run=data
  offset=data.now-Date.now()
  let line=''
  if(data.state==='waiting')line='等待同群玩家加入，60 秒后取消配对…'
  else if(data.state==='playing'){
   if(data.start>data.now)line='还有 '+Math.ceil((data.start-data.now)/1000)+' 秒开局'
   else if(waiting&&start===null){waiting=false;openCell(65)}
   else if(start!==null){
    if(waiting)start=performance.now()-Math.max(0,data.now-data.start)
    waiting=!left||cells.some(c=>c.el.classList.contains('hit'))
   }
   if(rule==='race'&&data.paired&&data.rival){
    const r=data.rival
    line+=' 对手已开 '+r.progress+'/120'
   }
  }else{
   waiting=false
   if(!done&&start!==null)finish(data.state==='won',data.state==='won'?(left?'对手弃赛或失误，竞速获胜':'成功躲过 52D！'):'挑战失败')
   else if(!done){done=true;$('msg').textContent=data.state==='won'?'挑战已完成':'本次挑战结束';sendState(false)}
   if(data.state==='won')line='用时 '+(Math.max(0,data.finish-data.start)/1000).toFixed(1)+' 秒'
   if(rule==='daily')line+=' 今日榜 '+data.ranks.map((r,i)=>`${i+1}. ${r.mine?'我':'玩家'+r.alias} ${(r.ms/1000).toFixed(1)}s`).join(' · ')
   run=null
   if(start===null)clearBoard()
  }
  if(run&&start===null)saveBoard()
  $('network').textContent=line
 }catch(e){
  if(current!==version)return
  $('network').textContent=e.message
  if([400,401,403,404,409].includes(e.status)){
   $('start').disabled=false
   $('room').disabled=false
   waiting=true
   run=null;clearBoard()
   sendState(false)
   if(start!==null){start=null;done=true;$('start').disabled=true}
  }
 }
}
$('start').onclick=()=>{
 if(!gid){$('network').textContent='从群工具进入后可参加';return}
 $('start').disabled=true
 $('room').disabled=true
 run={id:crypto.randomUUID(),room:rule==='race'?$('room').value.trim().toUpperCase():''}
 saveBoard()
 void poll()
}
async function poll(){
 if(reading||!run)return
 reading=true
 try{await sync(!run.now?'start':start===null?'poll':'move')}finally{reading=false}
}
setInterval(poll,1000)
function suspend(){
 if(exiting)return
 if(pending){clearTimeout(pending.timer);mark(pending.i);pending=null}
 saveBoard()
}
window.addEventListener('pagehide',suspend)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)suspend()
 else if(run)void poll()
 else if(!done)clock()
})
try{if(!resumeBoard())reset()}catch{clearBoard();reset()}
