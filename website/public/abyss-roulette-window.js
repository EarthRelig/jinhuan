// 保留同一块赌桌 DOM 和监听。缩小时原生对话框关闭，但节点仍连接在文档中。
export function createRouletteWindow({h,onClose,onAccepted,onCancel,onChange,resume}) {
  const host=h('div',{class:'roulette'})
  const closeButton=h('button',{type:'button',class:'btn-icon ghost','aria-label':'关闭',onclick:requestClose},'×')
  const shrink=h('button',{type:'button',class:'btn btn-ghost',hidden:true,onclick:minimize},'小窗')
  const dialog=h('dialog',{class:'abyss-modal roulette-window','aria-label':'恶魔轮盘'},
    h('header',{class:'abyss-modal-heading'},h('h2',null,'恶魔轮盘'),shrink,closeButton),host)
  const caption=h('span',null,'等待玩家应战…')
  const expand=h('button',{type:'button',class:'btn abyss-primary',onclick:restore},'展开赌桌')
  const cancel=h('button',{type:'button',class:'btn btn-ghost',onclick:async()=>{
    if(!waiting||!latest) return
    cancel.disabled=true
    try {await onCancel?.(latest)}finally {cancel.disabled=false}
  }},'撤回赌局')
  const heading=h('strong',null,'恶魔轮盘 · 等待应战')
  const mini=h('aside',{class:'roulette-mini',hidden:true,'aria-label':'恶魔轮盘等待小窗'},
    heading,caption,expand,cancel)
  let initial=true
  let waiting=false,minimized=false,disposed=false,latest=null
  function save(){
    if(!latest)return
    const active=waiting||latest.status==='playing'
    onChange?.(active?{gid:latest.group_id,table:latest.id,mini:minimized,waiting}:null)
  }
  function restore() {
    if(disposed) return
    minimized=false
    mini.hidden=true
    save()
    if(!dialog.open) dialog.showModal()
    closeButton.focus({preventScroll:true})
  }
  function minimize() {
    if(disposed||!waiting&&latest?.status!=='playing') return
    minimized=true
    mini.hidden=false
    save()
    dialog.close()
    expand.focus({preventScroll:true})
  }
  function close() {
    if(disposed) return
    disposed=true
    dialog.close()
    dialog.remove()
    mini.remove()
    onClose?.()
  }
  function requestClose() {if(waiting) minimize();else close()}
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(latest?.status==='playing')minimize();else requestClose()})
  dialog.addEventListener('close',()=>{if(!minimized&&!dialog.open) close()})
  document.body.append(dialog,mini)
  restore()
  return {host,restore,minimize,close,state(data) {
    if(disposed) return
    if(!data){
      if(initial&&resume){initial=false;return}
      resume=null
      onChange?.(null)
    }
    const wasWaiting=waiting||resume?.waiting
    latest=data
    waiting=data?.status==='waiting'&&data.seat===0&&data.mode==='pvp'
    shrink.hidden=data?.status!=='playing'
    cancel.hidden=!waiting
    heading.textContent=waiting?'恶魔轮盘 · 等待应战':'恶魔轮盘 · 对战中'
    mini.setAttribute('aria-label',waiting?'恶魔轮盘等待小窗':'恶魔轮盘对战小窗')
    if(!waiting)caption.textContent='对局计时继续，超时将按认输结算。'
    closeButton.setAttribute('aria-label',waiting?'缩成小窗':'关闭')
    if(waiting) caption.textContent=data.invitation?'等待 '+data.names[1]+' 接受，三十秒超时自动撤回。':(data.names?.[0]||'你')+' 已开桌，等待玩家应战…'+
      (data.probation?.length?' 翻盘截止 '+new Date(data.probation[0].deadline*1000).toLocaleTimeString('zh-CN',{hour12:false}):'')
    if(resume?.mini&&data?.id===resume.table&&(!wasWaiting||waiting))minimize()
    resume=null
    save()
    if(minimized&&!waiting&&(wasWaiting||data?.status!=='playing')) {
      restore()
      if(data?.status==='playing') onAccepted?.()
    }
  }}
}
