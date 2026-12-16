import assert from 'node:assert/strict'

// Run with SHIP_IT_PLAYWRIGHT set to the Playwright package in test-abyss-chat.mjs.
export async function testShipItBrowser({address,playerCookie,watcherCookie}){
  const {chromium}=await import(process.env.SHIP_IT_PLAYWRIGHT)
  const browser=await chromium.launch({executablePath:process.env.SHIP_IT_CHROMIUM,args:['--enable-unsafe-swiftshader','--disable-gpu-watchdog']})
  const title='SHIP IT! Pinball'
  const path='/api/chat/groups/8/game-board'

  async function pageFor(cookie,mobile=false){
    const context=await browser.newContext({serviceWorkers:'block',isMobile:mobile,hasTouch:mobile,
      viewport:mobile?{width:390,height:844}:{width:1000,height:700}})
    await context.addCookies([{name:'sid',value:cookie,url:address}])
    await context.addInitScript(()=>localStorage.setItem('guideDone','1'))
    await context.route('**/*',route=>new URL(route.request().url()).origin===address?route.continue():route.abort())
    const page=await context.newPage()
    page.on('pageerror',error=>console.error(error.message))
    page.setDefaultTimeout(20000)
    await page.goto(address+'/chat/8',{waitUntil:'domcontentloaded'})
    return page
  }

  async function open(page,mobile=false){
    if(mobile)await page.locator('.cm-tools-btn:visible').first().click()
    const audio=page.waitForResponse(response=>new URL(response.url()).pathname==='/ship-it/audio/manifest.json')
    await page.getByRole('button',{name:title,exact:true}).click()
    const dialog=page.getByRole('dialog',{name:title,exact:true})
    const frame=await (await dialog.locator('iframe').elementHandle()).contentFrame()
    assert.equal((await audio).status(),200)
    await frame.waitForFunction(()=>window.__pin?.game.state.phase==='attract',null,{timeout:20000})
    return {dialog,frame}
  }

  try{
    const watcher=await pageFor(watcherCookie)
    const status=watcher.locator('.cm-game-board .cm-game-player').filter({hasText:title})
    const snapshot=async()=>(await watcher.request.get(address+path)).json()
    const originalNotices=(await snapshot()).notices
    const desktop=await pageFor(playerCookie)
    const {dialog,frame}=await open(desktop)
    assert.ok(!(await snapshot()).playing.some(row=>row.game===title))
    await desktop.bringToFront()
    await desktop.keyboard.press('Space')
    await frame.waitForFunction(()=>window.__pin.game.state.phase==='play')
    await status.waitFor({state:'attached'})
    await frame.waitForFunction(()=>window.__pin.sim.ballOnPlunger())
    await desktop.keyboard.down('Space')
    await frame.waitForTimeout(450)
    await desktop.keyboard.up('Space')
    await frame.waitForFunction(()=>!window.__pin.sim.ballOnPlunger())
    await desktop.keyboard.down('ShiftLeft')
    await frame.waitForFunction(()=>window.__pin.input.left)
    await desktop.keyboard.up('ShiftLeft')

    await desktop.keyboard.press('p')
    await status.waitFor({state:'detached'})
    await desktop.keyboard.press('p')
    await status.waitFor({state:'attached'})
    // Exhaust the last ball without waiting for the other balls to drain naturally.
    await frame.evaluate(()=>{
      const {sim,game}=window.__pin
      game.state.ball=3
      game.state.ballSave=0
      const ball=sim.balls[0]
      ball.body.setTranslation({x:0,y:-3},true)
    })
    await frame.waitForFunction(()=>['over','attract'].includes(window.__pin.game.state.phase))
    await status.waitFor({state:'detached'})
    await dialog.getByRole('button',{name:'关闭',exact:true}).click()
    await desktop.close()

    const mobile=await pageFor(playerCookie,true)
    const touch=await open(mobile,true)
    await touch.frame.locator('#t-start.on').waitFor()
    await touch.frame.locator('body > canvas').tap({position:{x:120,y:350}})
    await touch.frame.waitForFunction(()=>window.__pin.game.state.phase==='play')
    await status.waitFor({state:'attached'})
    await touch.dialog.getByRole('button',{name:'关闭',exact:true}).tap()
    await status.waitFor({state:'detached'})
    assert.deepEqual((await snapshot()).notices,originalNotices)
    console.log('Passed SHIP IT! Chromium: desktop launch and flipper, pause, end of game, mobile touch start and close, spectator presence only.')
  }finally{
    await browser.close()
  }
}
