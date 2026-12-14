// 预合成短音效。独立的效果声道让最后一发的尾音在结算时自然结束。
export function makeTableSounds(ctx) {
  const rate=ctx.sampleRate
  const tau=2*Math.PI
  function sample(seconds,write) {
    const buffer=ctx.createBuffer(1,Math.ceil(rate*seconds),rate)
    const data=buffer.getChannelData(0)
    write(data)
    for(let i=0;i<data.length;i++) data[i]=Math.tanh(data[i])*.74
    return buffer
  }
  function burst(data,start,level,decay,cutoff) {
    const a=1-Math.exp(-tau*cutoff/rate)
    let low=0
    for(let i=Math.floor(start*rate);i<data.length;i++) {
      const t=i/rate-start
      if(t>decay*7) break
      low+=a*(Math.random()*2-1-low)
      data[i]+=level*low*Math.exp(-t/decay)
    }
  }
  function strike(data,start,level,decay,hz,bend=0) {
    for(let i=Math.ceil(start*rate);i<data.length;i++) {
      const t=i/rate-start
      if(t>decay*7) break
      data[i]+=level*Math.sin(tau*(hz*t+bend*.024*(1-Math.exp(-t/.024))))*Math.exp(-t/decay)*Math.min(1,t*900)
    }
  }
  const live=sample(1.25,d=>{
    burst(d,0,3.1,.019,9500)
    burst(d,.006,4.5,.079,1560)
    strike(d,.004,1.35,.092,57,145)
    strike(d,.01,.47,.083,129,82)
    for(const delay of [.067,.117,.194,.286]) {
      burst(d,delay,.85*Math.exp(-delay*5),.09,1850)
    }
    burst(d,.065,1.25,.236,510)
  })
  const blank=sample(.32,d=>{
    for(const [at,k] of [[0,1],[.048,.67],[.084,.22]]) {
      burst(d,at,1.3*k,.009,8500)
      strike(d,at,.67*k,.018,740,90)
      strike(d,at,.36*k,.024,2140)
      strike(d,at,.61*k,.016,231)
    }
  })
  const heart=sample(.49,d=>{
    for(const [at,k] of [[0,1],[.167,.76]]) {
      strike(d,at,.96*k,.066,58,59)
      strike(d,at,.56*k,.048,119,86)
      strike(d,at,.26*k,.042,193,52)
      burst(d,at,.92*k,.057,310)
    }
  })
  return {live,blank,heart}
}

// 仅按人机对局实际打完的比分评级。认输和超时不发放完胜结算。
export function dealerVerdict(data) {
  const wins=data.board?.series?.wins
  if(data.mode!=='pc' || data.status!=='finished' || wins?.[data.winner]!==2) return null
  if(data.winner===0) return wins[1]===0?'完美征服':'险胜庄家'
  return wins[0]===0?'任人宰割':'功败垂成'
}

const taunts=[
  '真可惜，你输掉了自己的唧唧，可爱的小男娘',
  '可爱的小男娘，给我草一下',
  '真可惜，你输掉了自己的唧唧',
  '来，屁股撅好',
  '握把手感不错嘛，小可爱',
  '想让我当俘虏？小可爱，你坐错位置了。',
  '小可爱，嘴还挺硬，手怎么抖了？',
  '说好愿赌服输的，怎么脸先红了？',
]

// 赌桌 ID 来自随机 UUID，同局刷新、切换视图和观战都使用同一句。
export function defeatLine(id) {
  const draw=Number.parseInt(id?.slice(-8),16)||0
  return '「'+taunts[draw%taunts.length]+'」'
}

// 只读取当前已演出的快照，不能从后续事件或私密弹序推断胜负。
export function createDealer(h) {
  const portrait=h('img',{class:'roulette-opponent-dealer',alt:'',src:'/roulette-art/dealer.webp'})
  const speech=h('div',{class:'roulette-whisper',hidden:true,role:'status'})
  const faces={}
  for(const name of ['idle','think','cold','grin','mad','final']) {
    const img=new Image()
    img.src='/roulette-art/dealer'+(name==='idle'?'':'-'+name)+'.webp'
    faces[name]=img
  }
  let audio,master,hum,beat,breath,sounds,muteUntil=0,seat=0
  let previous=null,key='',warned=false,waited=false,cooldown=0,hide,consecutive=0,active=false
  let audible=true
  try {audible=localStorage.getItem('rouletteSound')!=='off'} catch {}
  const toggle=h('button',{class:'roulette-mode',type:'button',onclick:toggleSound})
  if(!window.AudioContext) toggle.hidden=true
  function label() {
    toggle.setAttribute('aria-pressed',String(audible))
    toggle.textContent=audible?'音效 开':'音效 关'
  }
  label()
  function playSound(kind,volume) {
    if(!audio || !audible || document.hidden) return
    const source=audio.createBufferSource(),gain=audio.createGain()
    source.buffer=sounds[kind]
    gain.gain.value=volume
    source.connect(gain).connect(kind==='heart'?master:audio.destination)
    source.start()
  }
  function shot(kind) {
    playSound(kind,kind==='live'?.81:.67)
  }
  function tone(hz,end,length,volume,delay=0) {
    if(!audio || !active || document.hidden) return
    const start=audio.currentTime+delay
    const voice=audio.createOscillator(),gain=audio.createGain()
    voice.frequency.setValueAtTime(hz,start)
    voice.frequency.exponentialRampToValueAtTime(end,start+length)
    gain.gain.setValueAtTime(.0001,start)
    gain.gain.exponentialRampToValueAtTime(volume,start+.012)
    gain.gain.exponentialRampToValueAtTime(.0001,start+length)
    voice.connect(gain).connect(master)
    voice.start(start)
    voice.stop(start+length)
  }
  function pulse() {
    clearTimeout(beat)
    if(!audio || !active || !previous) return
    const low=previous.hp[seat]<=2
    const critical=previous.hp[seat]===1
    const quiet=document.hidden || performance.now()<muteUntil
    master.gain.setTargetAtTime(quiet?0:.51,audio.currentTime,.07)
    hum.gain.setTargetAtTime(critical?.009:.023,audio.currentTime,.3)
    breath.gain.setTargetAtTime(critical?.13:0,audio.currentTime,.45)
    if(low && !quiet) {
      playSound('heart',critical?1.12:.78)
    }
    beat=setTimeout(pulse,critical?565:low?805:1400)
  }
  function stopSound() {
    clearTimeout(beat)
    if(audio) master.gain.setTargetAtTime(0,audio.currentTime,.04)
  }
  function toggleSound() {
    audible=!audible
    try {localStorage.setItem('rouletteSound',audible?'on':'off')} catch {}
    label()
    if(!audible) {
      stopSound()
      if(audio) void audio.close()
      audio=sounds=null
    } else unlock()
  }
  function unlock() {
    if(!audible || !window.AudioContext) return
    if(audio) {
      if(audio.state==='suspended') void audio.resume()
      return
    }
    try {
      audio=new AudioContext()
      sounds=makeTableSounds(audio)
      void audio.resume()
      master=audio.createGain()
      master.gain.value=0
      master.connect(audio.destination)
      hum=audio.createGain()
      hum.connect(master)
      for(const hz of [50,99.7,101.2]) {
        const osc=audio.createOscillator()
        osc.frequency.value=hz
        osc.connect(hum)
        osc.start()
      }
      const buffer=audio.createBuffer(1,Math.floor(audio.sampleRate*3.2),audio.sampleRate)
      const noise=buffer.getChannelData(0)
      for(let i=0;i<noise.length;i++) noise[i]=(Math.random()-.5)*Math.sin(i/noise.length*Math.PI*2)**4
      const source=audio.createBufferSource(),filter=audio.createBiquadFilter()
      source.buffer=buffer
      source.loop=true
      filter.type='bandpass'
      filter.frequency.value=670
      breath=audio.createGain()
      breath.gain.value=0
      source.connect(filter).connect(breath).connect(master)
      source.start()
      pulse()
    } catch {
      if(audio) void audio.close()
      audio=sounds=null
      audible=false
      label()
    }
  }
  function face(name) {
    if(portrait.dataset.mood===name) return
    portrait.dataset.mood=name
    portrait.src=faces[name].src
  }
  function clearLine() {
    clearTimeout(hide)
    speech.hidden=true
  }
  function say(line,priority=false) {
    if(!active || (!priority && performance.now()<cooldown)) return
    clearLine()
    speech.textContent=line
    speech.hidden=false
    cooldown=performance.now()+8500
    hide=setTimeout(clearLine,priority?3200:2400)
  }
  function pause() {
    active=false
    clearLine()
    stopSound()
  }
  function reset() {
    pause()
    key=''
    previous=null
    consecutive=cooldown=muteUntil=0
    face('idle')
  }
  function update(stage,state,data) {
    const pc=data.mode==='pc'
    const duel=state.series?.duel??state.duel
    const current=[data.id,state.pact,duel].join('/')
    seat=data.seat??0
    const running=!document.hidden && !stage.hidden && state.hp.every(n=>n>0) && (state.kind || data.status==='playing')
    const changed=key!==current
    const start=!active
    if(changed) {
      key=current
      warned=waited=false
      consecutive=0
      previous=null
      clearLine()
      muteUntil=0
    }
    if(!running) pause()
    else active=true
    stage.dataset.pact=state.pact||0
    stage.toggleAttribute('data-last-duel',duel===3)
    stage.toggleAttribute('data-low-light',pc && state.hp[0]<=2)
    const [mine,hers]=state.hp
    const last=previous?.hp[seat]
    previous=state
    if(active && (start || changed || last!==state.hp[seat])) pulse()
    if(!pc) {face('idle');return}
    const hunting=data.board.intuitionSeat===1 && mine===1 && hers>0
    face(!mine?'final':hers===1?'mad':hunting?'grin':hers<mine?'cold':hers>mine?'grin':'idle')
    if(!active) return
    if(state.kind==='live') {
      if(last>mine) tone(2080,1800,1.1,.038,.06)
    }
    if(mine===1 && !warned) {
      warned=true
      say('你的生命已如风中残烛',true)
    } else if(changed && duel===1 && state.pact===3) {
      say('你已经赢了两次。可惜，你只需要输一次。',true)
    } else if(changed && duel===3) say('最后一回合。可别眨眼。')
    else if(state.kind==='live' && hers===1 && mine>1) say('呵……这才有意思。')
    else if(state.kind==='blank' && state.actor===0 && state.target===0) say('运气不错。')
    else if(state.kind==='item' && state.actor===1 && state.log.some(l=>l.effect==='steal')) say('这个，先借我用用。')
  }
  function begin(stage,event,data) {
    if(data.mode!=='pc') return
    consecutive=event.actor===1?consecutive+1:0
    stage.toggleAttribute('data-pressure',consecutive>=2)
    if(event.actor!==1) return
    if(event.kind==='item') face('think')
    if(event.target===0 && previous && ['live','blank'].includes(event.kind)) {
      const lethal=previous.hp[seat]<=(previous.doubleDamage?.[1]?2:1)
      const certain=previous.invertNext?previous.live===0:previous.blanks===0
      if(lethal && certain) {
        face('final')
        say('啊……结束了。')
        muteUntil=performance.now()+550
        pulse()
      }
    }
  }
  function clock(seconds) {
    if(active && !waited && seconds>12 && seconds<=22) {
      waited=true
      say('怎么，舍不得了？')
    }
  }
  return {portrait,speech,toggle,unlock,shot,update,begin,clock,pause,reset,
    dispose(){reset();if(audio) void audio.close()}}
}
