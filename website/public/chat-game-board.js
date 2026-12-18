import {gameWindow} from './game-window.js'
const endpoint=gid=>'/chat/groups/'+gid+'/game-board'
const changed='chat-game-board-change'

// 每个游戏窗口独立续期，避免一个标签页退出时清掉另一个。
export function gameReporter(api,gid,viewer,current,win,game='ascent'){
  update.viewer=viewer
  const tab=crypto.randomUUID()
  let playing=false,revision=0,timer,summary,last=0
  function report(on){
    if(!current())return
    api(endpoint(gid),{method:'POST',keepalive:!on,body:{viewer,tab,game,summary,playing:on,revision:++revision}})
      .then(()=>window.dispatchEvent(new CustomEvent(changed,{detail:gid}))).catch(()=>{})
  }
  function hide(){clearInterval(timer);report(false)}
  function start(){
    clearInterval(timer)
    report(true)
    timer=setInterval(()=>{if(current())report(true);else update(false)},15000)
  }
  function update(on,next){
    summary=next
    if(on&&playing&&Date.now()-last>2000){last=Date.now();report(true)}
    if(playing===on)return
    playing=on
    update.playing=on
    update.saveWindow?.()
    if(on){
      win.addEventListener('pagehide',hide)
      win.addEventListener('pageshow',start)
      start()
    }else{
      win.removeEventListener('pagehide',hide)
      win.removeEventListener('pageshow',start)
      hide()
    }
  }
  update.group=gid
  update.scores=body=>{
    if(!current())return Promise.reject(new Error('已切换群聊'))
    return api('/chat/groups/'+gid+'/ascent',body?{method:'POST',body,httpOnly:true}:{httpOnly:true})
  }
  return update
}

export function mountGameBoard({stage,h,api,gid,viewer,active,openTable,doc,syncProbation}){
  const win=doc.defaultView
  const key='chatGameFold:'+viewer+':'+gid
  let folded=win.matchMedia('(max-width:760px)').matches
  try{const saved=localStorage.getItem(key);if(saved!=null)folded=saved==='1'}catch{}
  const labels={ascent_crown:'登顶',roulette_open:'开桌',roulette_join:'应战',roulette_result:'战报',roulette_probation:'翻盘机会',
    roulette_probation_saved:'翻盘成功',roulette_exile_due:'放逐',roulette_exile:'放逐',roulette_seal_bonus:'狱印加赐'}
  const toggle=h('button',{type:'button',class:'cm-game-toggle'})
  const players=h('div',{class:'cm-game-players','aria-label':'正在游玩'})
  const seals=h('div',{class:'cm-game-seals','aria-label':'飞升狱印'})
  const news=h('div',{class:'cm-game-news','aria-label':'游戏播报'})
  const body=h('div',{class:'cm-game-body'},seals,players,news)
  const panel=h('section',{class:'cm-game-board','aria-label':'群游戏动态',hidden:true},toggle,body)
  stage.append(panel)
  let timer,sealsTimer,busy=false,queued=false,disposed=false,stamp='',lastOK=0
  function layout(){
    body.hidden=folded
    toggle.setAttribute('aria-expanded',String(!folded))
    toggle.title=folded?'展开游戏动态':'收起游戏动态'
    const count=players.childElementCount
    const label=count?'游戏中 '+count:news.childElementCount?'游戏播报':'飞升狱印'
    toggle.textContent=label+(folded?' ▸':' ▾')
    players.classList.toggle('scrollable',!folded&&players.scrollHeight>players.clientHeight)
    panel.hidden=!count&&!news.childElementCount&&!seals.childElementCount
  }
  news.addEventListener('toggle',e=>{
    if(e.target.open)news.scrollTop+=e.target.getBoundingClientRect().top-news.getBoundingClientRect().top
    layout()
  },true)
  toggle.onclick=()=>{
    folded=!folded
    if(folded)for(const row of news.querySelectorAll("details[open]"))row.open=false
    try{localStorage.setItem(key,folded?'1':'0')}catch{}
    layout()
  }
  let playingSnapshot=[]
  function draw({playing,notices,exileGrants=[]}){
    playingSnapshot=playing
    const signature=JSON.stringify([playing,notices,exileGrants])
    if(stamp===signature)return
    stamp=signature
    const offset=players.scrollTop
    players.replaceChildren(...playing.map(({name,game,summary})=>{
      const label=h('div',{class:'cm-game-player',title:name+' 正在游玩'+game},h('b',{dir:'auto'},name),' 正在游玩',h('span',null,game))
      if(summary){
        const [floor,,,,,,seed,role]=summary
        const marker=summary[11]??0
        const ascension=marker>=1000&&marker%100<=10?marker%100:0
        const inverse=marker%1000>=100&&marker%1000<=110&&marker>=1000
        const mapVersion=marker>=3000?3:marker>=2000?2:1
        const watch=h('button',{type:'button',onclick:async()=>{
          const {card,cardIds,roles}=await import('/ascent/game.js')
          const {openAscent}=await import('/ascent/ui.js')
          if(disposed||!active())return
          const modal=doc.createElement('dialog')
          modal.className='cm-tower-watch'
          const details=h('p'),deck=h('p')
          const refresh=()=>{
            const row=playingSnapshot.find(x=>x.name===name&&x.summary?.[6]===seed)
            if(!row){details.textContent='已离开本局';return}
            const [level,life,cap,foe,shield,round,,job,toxin,mana]=row.summary
            deck.textContent=row.summary.slice(row.summary[11]>=1000?12:11).filter(id=>cardIds.includes(id)||cardIds.includes(id-100)).map(id=>card(id).name).join(' / ')
            details.textContent='第 '+level+' 层 · '+(roles[job]?.name??'冒险者')+' · 升格 '+ascension+(inverse?' · 逆位':'')+' · 生命 '+life+'/'+cap+(round?' · 护甲 '+shield+' · 能量 '+mana+'\n第 '+round+' 回合 · 敌方生命 '+foe+' · 中毒 '+toxin:' · 探索中')
          }
          modal.append(h('b',null,name+' · 高塔观战'),details,h('details',null,h('summary',null,'查看牌组'),deck),h('button',{type:'button',onclick:()=>{
            modal.close()
            openAscent(doc,viewer,gameReporter(api,gid,viewer,active,win),{seed,role,path:summary[10]<=8?summary[10]:0,level:ascension,inverse,mapVersion})
          }},'挑战种子 '+seed),h('button',{type:'button',onclick:()=>modal.close()},'关闭'))
          doc.body.append(modal);modal.showModal();refresh()
          const timer=win.setInterval(refresh,1500)
          modal.onclose=()=>{win.clearInterval(timer);modal.remove()}
        }},'升格 '+ascension+' · '+floor+' 层 · 观战')
        label.append(watch)
      }
      return label
    }))
    players.scrollTop=offset
    // 复用已有播报行，更新名单时不打断阅读或键盘焦点。
    const previous=new Map([...news.children].map(row=>[row.dataset.id,row]))
    const rows=notices.map(item=>{
      const existing=previous.get(String(item.id))
      if(existing)return existing
      const row=h('details',{'data-id':item.id,'data-kind':item.kind,name:'game-notices-'+gid},
        h('summary',{title:item.body},
          h('span',{class:'cm-game-short'},h('b',null,(labels[item.kind]||'连胜')+' · '),item.body),
          h('span',{class:'cm-game-full'},item.body)),
        item.table_id&&h('button',{type:'button',onclick:()=>openTable(gid,item.table_id)},'查看赌桌 →'))
      return row
    })
    for(const row of previous.values())if(!rows.includes(row))row.remove()
    rows.forEach((row,i)=>{if(news.children[i]!==row)news.insertBefore(row,news.children[i]||null)})
    clearInterval(sealsTimer)
    const rowsBySeal=exileGrants.map(({name,remaining,expires_at})=>{
      const clock=h('time')
      return {expires_at,clock,row:h('div',{class:'cm-game-seal'},h('b',{dir:'auto'},name),' 狱印 '+remaining+' 次 · ',clock)}
    })
    seals.replaceChildren(...rowsBySeal.map(x=>x.row))
    function updateSeals(){
      const before=seals.childElementCount
      for(const {expires_at,clock,row} of rowsBySeal){
        const seconds=Math.ceil(expires_at-Date.now()/1000)
        if(seconds<=0)row.remove()
        else clock.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
      }
      if(!seals.childElementCount)clearInterval(sealsTimer)
      if(seals.childElementCount!==before)layout()
    }
    if(rowsBySeal.length)sealsTimer=setInterval(updateSeals,1000)
    updateSeals()
    layout()
  }
  async function refresh(){
    clearTimeout(timer)
    if(disposed||!active()||doc.hidden)return
    if(busy){queued=true;return}
    busy=true
    try{
      const data=await api(endpoint(gid),{cache:'no-store',signal:AbortSignal.timeout(8000)})
      if(!disposed&&active()){lastOK=Date.now();draw(data);syncProbation(data.probationDeadline)}
    }catch(error){
      if([401,403,404].includes(error.status)||Date.now()-lastOK>15000)draw({playing:[],notices:[]})
    }finally{
      busy=false
      if(!disposed&&active()&&!doc.hidden)timer=setTimeout(refresh,queued?0:panel.hidden?7500:3500)
      queued=false
    }
  }
  const wake=e=>{if(e.detail===gid)refresh()}
  window.addEventListener(changed,wake)
  doc.addEventListener('visibilitychange',refresh)
  void refresh()
  return ()=>{
    disposed=true
    clearTimeout(timer)
    clearInterval(sealsTimer)
    window.removeEventListener(changed,wake)
    doc.removeEventListener('visibilitychange',refresh)
    panel.remove()
  }
}

export function openShipIt(doc,report){
  const win=doc.defaultView
  const title='SHIP IT! 弹球'
  const dialog=doc.createElement('dialog')
  dialog.className='ship-it-window'
  dialog.setAttribute('aria-label',title)
  const bar=doc.createElement('header')
  bar.textContent=title
  const close=doc.createElement('button')
  close.type='button'
  close.textContent='关闭'
  close.onclick=()=>dialog.close()
  bar.append(close)
  const frame=doc.createElement('iframe')
  frame.title=title
  frame.src='/ship-it/index.html'
  frame.onload=()=>{if(dialog.open)frame.focus()}
  function receive(e){
    if(dialog.open&&e.source===frame.contentWindow&&e.origin===win.location.origin&&e.data?.type==='ship-it'&&typeof e.data.playing==='boolean')
      report(e.data.playing)
  }
  win.addEventListener('message',receive)
  dialog.onclose=()=>{
    win.removeEventListener('message',receive)
    report(false)
    dialog.remove()
  }
  dialog.append(bar,frame)
  doc.body.append(dialog)
  dialog.showModal()
}

export function openDodge52(doc,gid,report){
  const win=doc.defaultView
  gameWindow(doc,'dodge52','躲避52D',report,(dialog,minimize)=>{
    dialog.className='dodge52-window'
    const handle=doc.createElement('header')
    handle.className='dodge52-handle'
    handle.tabIndex=0
    handle.title='拖动窗口，也可用方向键移动'
    handle.setAttribute('aria-label','移动躲避52D窗口')
    handle.textContent='躲避52D'
    const frame=doc.createElement('iframe')
    frame.title='躲避52D'
    frame.src='/dodge52/index.html?'+new URLSearchParams({gid,viewer:report.viewer})
    dialog.append(handle,frame)
    const visual=win.visualViewport
    const saved=report.resume?.position
    if(Number.isFinite(saved?.x)&&Number.isFinite(saved?.y))report.position=saved
    let sizing=null,drag=null
    function place(){
      if(!dialog.open)return
      const view={x:visual?.offsetLeft??0,y:visual?.offsetTop??0,width:visual?.width??win.innerWidth,height:visual?.height??win.innerHeight}
      const sidebar=sizing?.sidebar??0
      const desiredWidth=sizing?Math.max(360,sizing.width+sidebar+16):360
      const width=Math.max(1,Math.floor(Math.min(desiredWidth,view.width-12)))
      const boardHeight=sizing?Math.min(sizing.width,width-sidebar-16)/sizing.ratio:330
      const desiredHeight=sizing?Math.max(sidebar?260:0,sizing.chrome+boardHeight+2):530
      const height=Math.max(1,Math.floor(Math.min(desiredHeight,view.height-handle.offsetHeight-12)))
      frame.style.width=width+'px'
      frame.style.height=height+'px'
      const left=report.position?.x??view.x+(view.width-dialog.offsetWidth)/2
      const top=report.position?.y??view.y+(view.height-dialog.offsetHeight)/2
      dialog.style.left=Math.round(Math.min(Math.max(view.x+6,left),Math.max(view.x+6,view.x+view.width-dialog.offsetWidth-6)))+'px'
      dialog.style.top=Math.round(Math.min(Math.max(view.y+6,top),Math.max(view.y+6,view.y+view.height-dialog.offsetHeight-6)))+'px'
    }
    function move(x,y){
      report.position={x,y}
      place()
    }
    handle.onpointerdown=e=>{
      if(e.button!==0||drag)return
      const {left,top}=dialog.getBoundingClientRect()
      drag={id:e.pointerId,x:e.clientX-left,y:e.clientY-top}
      handle.setPointerCapture(e.pointerId)
      dialog.classList.add('dragging')
    }
    handle.onpointermove=e=>{
      if(drag?.id===e.pointerId)move(e.clientX-drag.x,e.clientY-drag.y)
    }
    handle.onlostpointercapture=()=>{
      drag=null
      dialog.classList.remove('dragging')
      if(dialog.open&&report.position){
        report.position={x:dialog.offsetLeft,y:dialog.offsetTop}
        report.saveWindow?.()
      }
    }
    dialog.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();minimize();return}
      if(e.target!==handle)return
      const step={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]}[e.key]
      if(!step)return
      e.preventDefault()
      move(dialog.offsetLeft+step[0],dialog.offsetTop+step[1])
      report.saveWindow?.()
    }
    function receive(e){
      if(e.source!==frame.contentWindow||e.origin!==win.location.origin||e.data?.type!=='dodge52')return
      const {width,ratio,chrome,sidebar}=e.data
      if([width,ratio,chrome].every(v=>Number.isFinite(v)&&v>0)){
        sizing={width,ratio,chrome,sidebar:Number.isFinite(sidebar)&&sidebar>=0?sidebar:0}
        place()
      }
      if(e.data.minimize)minimize()
      else if(e.data.close)dialog.close()
      else if(typeof e.data.playing==='boolean')report(e.data.playing)
    }
    const resize=new win.ResizeObserver(place)
    resize.observe(handle)
    win.addEventListener('message',receive)
    win.addEventListener('resize',place)
    visual?.addEventListener('resize',place)
    visual?.addEventListener('scroll',place)
    return ()=>{
      resize.disconnect()
      win.removeEventListener('message',receive)
      win.removeEventListener('resize',place)
      visual?.removeEventListener('resize',place)
      visual?.removeEventListener('scroll',place)
    }
  },{floating:true})
}
