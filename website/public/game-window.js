// 同一标签页恢复窗口位置。各游戏的进度由棋盘、爬塔存档或服务端赌桌持有。
const windowKey=uid=>'chat:game-windows:'+uid
export function gameWindows(win,uid){
  try{return JSON.parse(win.sessionStorage.getItem(windowKey(uid)))||{}}catch{return {}}
}
export function rememberGame(win,uid,kind,state){
  if(!uid)return
  const windows=gameWindows(win,uid)
  if(state)windows[kind]=state
  else delete windows[kind]
  try{win.sessionStorage.setItem(windowKey(uid),JSON.stringify(windows))}catch{}
}
const sessions=new WeakMap()
export function gameWindow(doc,kind,title,report,build,{floating=false}={}){
  if(!sessions.has(doc))sessions.set(doc,new Map())
  const active=sessions.get(doc)
  const existing=active.get(kind)
  if(existing){existing.restore();return}
  const win=doc.defaultView
  const dialog=doc.createElement('dialog')
  dialog.setAttribute('aria-label',title)
  const mini=doc.createElement('button')
  mini.type='button'
  mini.textContent='继续'+title
  mini.className='game-restore'
  let dock=doc.querySelector('.game-window-dock')
  if(!dock){
    dock=doc.createElement('div')
    dock.className='game-window-dock'
    doc.body.append(dock)
  }
  dock.append(mini)
  doc.body.append(dialog)
  const save=()=>rememberGame(win,report?.viewer,kind,{gid:report?.group,mini:!mini.hidden,playing:report?.playing,daily:report?.daily,
    ...(floating&&report?.position?{position:report.position}:{})})
  if(report)report.saveWindow=save
  function restore(){
    mini.hidden=true
    if(!dialog.open){
      if(floating)dialog.show()
      else dialog.showModal()
    }
    save()
  }
  function minimize(){
    mini.hidden=false
    dialog.close()
    save()
  }
  dialog.oncancel=e=>{e.preventDefault();minimize()}
  mini.onclick=restore
  active.set(kind,{restore})
  const dispose=build(dialog,minimize)
  dialog.onclose=()=>{
    if(!mini.hidden||dialog.open)return
    active.delete(kind)
    if(report)delete report.saveWindow
    rememberGame(win,report?.viewer,kind,null)
    dispose?.()
    report?.(false)
    mini.remove()
    if(!dock.childElementCount)dock.remove()
    dialog.remove()
  }
  if(report?.resume?.mini)minimize()
  else restore()
}
