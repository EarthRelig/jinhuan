// Serve public/ and set ASCENT_BROWSER_URL if the site is not at the default address.
import assert from 'node:assert/strict'
import {act,create} from '../public/ascent/game.js'

const {chromium}=await import(process.env.ASCENT_PLAYWRIGHT||'playwright-core')
const url=process.env.ASCENT_BROWSER_URL||'http://127.0.0.1:8317/ascent/index.html'
const profile=process.env.ASCENT_TEST_PROFILE||'preview'
const initial=create(1638577082)
act(initial,'enter')
Object.assign(initial.fight,{hand:[0,1,2,0,1],max:80,hp:80,armor:3,energy:6,fix:1,pile:[],discard:[0,1,8,33]})
initial.moves=[]
const browser=await chromium.launch()

async function start(width,height,dialog){
  const p=await browser.newPage({viewport:{width,height},hasTouch:width<500})
  const errors=[]
  p.on('pageerror',error=>errors.push(error.message))
  p.on('console',message=>{if(message.type()==='error'&&message.text().includes('高塔战斗演出'))errors.push(message.text())})
  await p.goto(url)
  const user=dialog?'scroll-test':profile,key='52dmeme.ascent.1.'+user
  await p.evaluate(([initial,key])=>localStorage.setItem(key,JSON.stringify(initial)),[initial,key])
  if(dialog)await p.evaluate(async user=>{
    const script=document.querySelector('script[src*="preview.js"]').src
    const {openAscent}=await import(script.replace('preview.js','ui.js'))
    openAscent(document,user)
  },user)
  else await p.reload()
  const scope=p.locator(dialog?'dialog':'body > main')
  await scope.locator('[data-act="resume"]').click()
  return {p,scope,errors,key}
}
async function record(control,dialog){
  await control.evaluate((el,dialog)=>{
    const root=el.getRootNode(),scrollHost=dialog?root.host.closest('dialog'):document.scrollingElement
    const scroll=()=>[scrollHost.scrollTop,document.scrollingElement.scrollTop]
    window.battleTrace={start:scroll(),frames:[],done:false}
    const trace=window.battleTrace
    function sample(){
      trace.frames.push({scroll:scroll(),cards:[...root.querySelectorAll('[data-card-motion]')].map(card=>{
        const {x,y}=card.getBoundingClientRect()
        return [card.dataset.cardMotion,Math.round(x),Math.round(y)]
      })})
      if(!trace.done)requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  },dialog)
}
async function stop(page){
  return page.evaluate(()=>{window.battleTrace.done=true;return window.battleTrace})
}
async function point(page,element,touch){
  const {x,y,width,height}=await element.boundingBox()
  await (touch?page.touchscreen.tap(x+width/2,y+height/2):page.mouse.click(x+width/2,y+height/2))
}
const moves=(p,key)=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)).moves,key)
const pending=scope=>scope.locator('[data-resolving]')
function checkScroll(trace){
  for(const {scroll} of trace.frames)assert.deepEqual(scroll,trace.start,'combat must not move the document or the dialog')
}
function checkFlight(trace,type){
  const points=trace.frames.flatMap(frame=>frame.cards.filter(card=>card[0]===type))
  assert.ok(new Set(points.map(point=>point.slice(1).join(','))).size>=3,`expected ${type} card travel across multiple frames`)
}
try{
  for(const [width,height,dialog] of [[1280,720,false],[390,667,false],[900,650,true]]){
    const {p,scope,errors,key}=await start(width,height,dialog)
    const hand=scope.locator('.battle-hand button[data-act="play"]')
    for(let index=0;index<3;index++){
      const card=hand.first()
      await card.scrollIntoViewIfNeeded()
      await record(card,dialog)
      await point(p,card,width<500)
      assert.equal(await card.getAttribute('aria-pressed'),'true')
      assert.equal((await moves(p,key)).length,index)
      assert.equal(await scope.locator('button[data-confirm-target]:visible').count(),1)
      await point(p,card,width<500)
      await pending(scope).waitFor({state:'detached'})
      await p.waitForTimeout(55)
      const trace=await stop(p)
      checkScroll(trace)
      checkFlight(trace,'play')
      checkFlight(trace,'discard')
      assert.equal((await moves(p,key)).length,index+1)
    }
    const end=scope.locator('[data-act="end"]')
    await end.scrollIntoViewIfNeeded()
    await record(end,dialog)
    await point(p,end,width<500)
    await pending(scope).waitFor({state:'detached'})
    await p.waitForTimeout(55)
    const trace=await stop(p)
    checkScroll(trace)
    for(const action of ['discard','shuffle','draw'])checkFlight(trace,action)
    const phases=trace.frames.flatMap(frame=>frame.cards.map(card=>card[0]))
    assert.ok(phases.indexOf('discard')<phases.indexOf('shuffle')&&phases.indexOf('shuffle')<phases.indexOf('draw'))
    assert.equal(await scope.locator('[data-card-motion]').count(),0)
    assert.deepEqual(errors,[])
    console.log(`${width}×${height}${dialog?' dialog':''}: select, play, discard, shuffle, draw and steady viewport passed`)
    await p.close()
  }
  const {p,scope,key}=await start(1100,820,false)
  const attack=scope.locator('.battle-hand button[data-aim="enemy"]').first()
  await attack.click()
  await p.keyboard.press('Escape')
  assert.equal(await attack.getAttribute('aria-pressed'),'false')
  assert.equal((await moves(p,key)).length,0)
  await attack.click()
  await scope.getByRole('button',{name:'对敌人出牌'}).click()
  await pending(scope).waitFor({state:'detached'})
  assert.deepEqual(await moves(p,key),[['play',0]])
  console.log('Cancel and explicit enemy confirmation passed')
}finally{await browser.close()}
