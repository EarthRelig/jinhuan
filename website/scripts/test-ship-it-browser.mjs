import assert from 'node:assert/strict'

// Run with SHIP_IT_PLAYWRIGHT set to the Playwright package in test-abyss-chat.mjs.
export async function testShipItBrowser({address,playerCookie,watcherCookie,showGameNotice}){
  const {chromium}=await import(process.env.SHIP_IT_PLAYWRIGHT)
  const browser=await chromium.launch({executablePath:process.env.SHIP_IT_CHROMIUM,args:['--enable-unsafe-swiftshader','--disable-gpu-watchdog']})
  const title='SHIP IT! 弹球'
  const path='/api/chat/groups/8/game-board'

  async function pageFor(cookie,mobile=false){
    const context=await browser.newContext({serviceWorkers:'block',isMobile:mobile,hasTouch:mobile,
      viewport:mobile?{width:390,height:844}:{width:1000,height:700}})
    await context.addCookies([{name:'sid',value:cookie,url:address}])
    await context.addInitScript(()=>{
      localStorage.setItem('guideDone','1')
      localStorage.setItem('noticeSeen:8',String(Math.floor(Date.now()/1000)))
    })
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
    assert.equal(await frame.locator('html').getAttribute('lang'),'zh-CN')
    await frame.locator('#help-open').click()
    const help=frame.getByRole('dialog',{name:'弹球玩法'})
    assert.match(await help.innerText(),/电脑：.*空格/s)
    assert.match(await help.innerText(),/手机：.*蓄力/s)
    await help.getByRole('button',{name:'关闭',exact:true}).click()
    return {dialog,frame}
  }

  async function measureChat(page){
    return page.locator('.cm-stage .cm-scroll').first().evaluate(el=>{
      const {y,height}=el.getBoundingClientRect()
      return {y,height}
    })
  }

  try{
    const watcher=await pageFor(watcherCookie,true)
    const toggle=watcher.locator('.chat-bars-toggle')
    await toggle.getByText('收起顶部').waitFor()
    const notice=watcher.locator('.cm-notice-mini')
    await notice.waitFor()
    const initialChat=await measureChat(watcher)
    await toggle.click()
    await watcher.locator('.chat-head').first().waitFor({state:'hidden'})
    await watcher.locator('.topbar').first().waitFor({state:'hidden'})
    const collapsedChat=await measureChat(watcher)
    assert.ok(collapsedChat.height>initialChat.height)
    await watcher.reload({waitUntil:'domcontentloaded'})
    await toggle.getByText('展开顶部').waitFor()
    assert.equal(await toggle.getAttribute('aria-expanded'),'false')
    await toggle.click()
    await notice.waitFor()
    const beforePresence=await measureChat(watcher)
    const board=watcher.locator('.cm-game-board')
    const gameToggle=board.locator('.cm-game-toggle')
    showGameNotice()
    await watcher.getByRole('button',{name:/游戏播报/}).waitFor()
    assert.deepEqual(await measureChat(watcher),beforePresence)
    const status=board.locator('.cm-game-player').filter({hasText:title})
    const snapshot=async()=>(await watcher.request.get(address+path)).json()
    const originalNotices=(await snapshot()).notices
    const desktop=await pageFor(playerCookie)
    const {dialog,frame}=await open(desktop)
    assert.ok(!(await snapshot()).playing.some(row=>row.game===title))
    await desktop.bringToFront()
    await desktop.keyboard.press('Space')
    await frame.waitForFunction(()=>window.__pin.game.state.phase==='play')
    await frame.waitForFunction(()=>window.__pin.dmd.trace.some(event=>event.kind==='show'&&event.main==='第 1 球'))
    await status.waitFor({state:'attached'})
    await gameToggle.waitFor()
    assert.equal(await board.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)')
    assert.deepEqual(await measureChat(watcher),beforePresence)
    const [gameButtonBox,noticeBox,toolsBox]=await Promise.all([gameToggle.boundingBox(),notice.boundingBox(),watcher.locator('.cm-tools-btn:visible').first().boundingBox()])
    assert.ok(gameButtonBox.x+gameButtonBox.width<=noticeBox.x)
    assert.ok(noticeBox.x+noticeBox.width<=toolsBox.x)
    await gameToggle.click()
    await status.waitFor({state:'visible'})
    assert.deepEqual(await measureChat(watcher),beforePresence)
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
    await frame.waitForFunction(()=>window.__pin.dmd.trace.some(event=>event.kind==='show'&&/^(新纪录|本局结束)/.test(event.main)))
    await status.waitFor({state:'detached'})
    await dialog.getByRole('button',{name:'关闭',exact:true}).click()
    await desktop.close()

    const mobile=await pageFor(playerCookie,true)
    const touch=await open(mobile,true)
    await touch.frame.locator('#t-start.on').waitFor()
    assert.match(await touch.frame.locator('#t-start').textContent(),/轻触开始/)
    await touch.frame.locator('body > canvas').tap({position:{x:120,y:350}})
    await touch.frame.waitForFunction(()=>window.__pin.game.state.phase==='play')
    await status.waitFor({state:'attached'})
    await touch.dialog.getByRole('button',{name:'关闭',exact:true}).tap()
    await status.waitFor({state:'detached'})
    assert.deepEqual((await snapshot()).notices,originalNotices)
    console.log('Passed Chromium: Chinese pinball controls and scoring, desktop and touch play, presence only, small-screen chat header collapse and transparent game board.')
  }finally{
    await browser.close()
  }
}
