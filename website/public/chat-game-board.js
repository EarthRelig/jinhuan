const endpoint=gid=>'/chat/groups/'+gid+'/game-board'
const changed='chat-game-board-change'

// 每个游戏窗口独立续期，避免一个标签页退出时清掉另一个。
export function gameReporter(api,gid,viewer,current,win,game='ascent'){
  const tab=crypto.randomUUID()
  let playing=false,revision=0,timer
  function report(on){
    if(!current())return
    api(endpoint(gid),{method:'POST',keepalive:!on,body:{viewer,tab,game,playing:on,revision:++revision}})
      .then(()=>window.dispatchEvent(new CustomEvent(changed,{detail:gid}))).catch(()=>{})
  }
  function hide(){clearInterval(timer);report(false)}
  function start(){
    clearInterval(timer)
    report(true)
    timer=setInterval(()=>{if(current())report(true);else update(false)},15000)
  }
  function update(on){
    if(playing===on)return
    playing=on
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
  return update
}

export function mountGameBoard({stage,h,api,gid,viewer,active,openTable,doc,syncProbation}){
  const win=doc.defaultView
  const key='chatGameFold:'+viewer+':'+gid
  let folded=win.matchMedia('(max-width:760px)').matches
  try{const saved=localStorage.getItem(key);if(saved!=null)folded=saved==='1'}catch{}
  const labels={roulette_open:'开桌',roulette_join:'应战',roulette_result:'战报',roulette_probation:'翻盘机会',
    roulette_probation_saved:'翻盘成功',roulette_exile_due:'放逐',roulette_exile:'放逐'}
  const toggle=h('button',{type:'button',class:'cm-game-toggle'})
  const players=h('div',{class:'cm-game-players','aria-label':'正在游玩'})
  const news=h('div',{class:'cm-game-news','aria-label':'游戏播报'})
  const body=h('div',{class:'cm-game-body'},players,news)
  const panel=h('section',{class:'cm-game-board','aria-label':'群游戏动态',hidden:true},toggle,body)
  stage.append(panel)
  let timer,busy=false,queued=false,disposed=false,stamp='',lastOK=0
  function layout(){
    body.hidden=folded
    toggle.setAttribute('aria-expanded',String(!folded))
    toggle.title=folded?'展开游戏动态':'收起游戏动态'
    const count=players.childElementCount
    toggle.textContent=(count?'游戏中 '+count:'游戏播报')+(folded?' ▸':' ▾')
    players.classList.toggle('scrollable',!folded&&players.scrollHeight>players.clientHeight)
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
  function draw({playing,notices}){
    const signature=JSON.stringify([playing,notices])
    if(stamp===signature)return
    stamp=signature
    panel.hidden=!playing.length&&!notices.length
    const offset=players.scrollTop
    players.replaceChildren(...playing.map(({name,game})=>
      h('div',{class:'cm-game-player',title:name+' 正在游玩'+game},h('b',{dir:'auto'},name),' 正在游玩',h('span',null,game))))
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
    window.removeEventListener(changed,wake)
    doc.removeEventListener('visibilitychange',refresh)
    panel.remove()
  }
}

export function openDodge52(doc,report){
  const win=doc.defaultView
  const dialog=doc.createElement('dialog')
  dialog.className='dodge52-window'
  dialog.setAttribute('aria-label','躲避52D')
  const frame=doc.createElement('iframe')
  frame.title='躲避52D'
  frame.src='/dodge52/index.html'
  dialog.append(frame)
  function receive(e){
    if(e.source!==frame.contentWindow||e.origin!==win.location.origin||e.data?.type!=='dodge52')return
    if(typeof e.data.animated==='boolean')dialog.classList.toggle('animated',e.data.animated)
    if(e.data.close)dialog.close()
    else if(typeof e.data.playing==='boolean')report(e.data.playing)
  }
  win.addEventListener('message',receive)
  dialog.onclose=()=>{
    win.removeEventListener('message',receive)
    report(false)
    dialog.remove()
  }
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  doc.body.append(dialog)
  dialog.showModal()
}
