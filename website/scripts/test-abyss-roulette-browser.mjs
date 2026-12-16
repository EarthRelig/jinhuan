import assert from 'node:assert/strict'

// Run with ROULETTE_BROWSER=1 node scripts/test-abyss-chat.mjs, using an installed Playwright Chromium.
export async function rouletteBrowser({address,tickets,admin,feeder,watcher,hero,outsider}) {
  const {chromium}=await import(process.env.ROULETTE_PLAYWRIGHT||'playwright-core')
  const browser=await chromium.launch({executablePath:process.env.ROULETTE_CHROMIUM||undefined})
  const pageErrors=[]
  const button=(scope,name)=>scope.getByRole('button',{name,exact:true})
  const modal=page=>page.getByRole('dialog',{name:'恶魔轮盘',exact:true})
  async function login(uid,path,mobile=false) {
    const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},
      isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'})
    await context.route('**/*',route=>new URL(route.request().url()).origin===address?route.continue():route.abort())
    await context.addCookies([{name:'sid',value:tickets.get(uid).slice(4),url:address}])
    await context.addInitScript(()=>localStorage.setItem('guideDone','1'))
    const page=await context.newPage()
    page.on('pageerror',error=>pageErrors.push(error.message))
    page.setDefaultTimeout(12000)
    await page.goto(address+path,{waitUntil:'domcontentloaded'})
    return page
  }
  async function arena(page) {
    if(page.viewportSize().width<760) await page.locator('.cm-tools-btn:visible').first().click()
    await button(page,'恶魔轮盘').first().click()
    await modal(page).getByRole('heading',{name:'当前赌桌'}).waitFor()
    return modal(page)
  }
  try {
    const host=await login(admin,'/chat/8'),guest=await login(feeder,'/chat/8',true),audience=await login(watcher,'/chat/8')
    // 验证在玩状态、升格、每日挑战提交与结算后离线。
    const players=audience.locator('.cm-game-board').first().locator('.cm-game-player')
    const climbing=players.filter({hasText:'草饲高塔'})
    await guest.locator('.cm-tools-btn:visible').first().click()
    await button(guest,'躲避52D').first().click()
    const mines=guest.frameLocator('.dodge52-window iframe')
    const cells=mines.locator('#grid button')
    await cells.nth(40).tap();await cells.nth(40).tap()
    await mines.locator('#grid .open').first().waitFor()
    await mines.locator('#grid button:not(.open)').first().tap()
    await mines.locator('#grid .flag').waitFor()
    const board=()=>cells.evaluateAll(nodes=>nodes.map(n=>[n.className,n.innerText]))
    const original=await board()
    await mines.locator('#mini').click()
    await button(guest,'继续躲避52D').waitFor()
    await guest.reload({waitUntil:'domcontentloaded'})
    await button(guest,'继续躲避52D').click()
    await mines.locator('#grid .flag').waitFor()
    assert.deepEqual(await board(),original)
    await mines.locator('#exit').click()
    await guest.locator('.dodge52-window').waitFor({state:'detached'})
    await button(host,'草饲高塔').first().click()
    const ascent=host.getByRole('dialog',{name:'草饲高塔'})
    await ascent.locator('[data-act="roles"]').first().click()
    await ascent.locator('[data-act="new"]:enabled').first().click()
    await ascent.locator('[data-act=enter]').first().click()
    await ascent.locator('[data-act=end]').click()
    const status=await ascent.locator('.status').innerText()
    await button(ascent,'小窗').click()
    await button(host,'继续草饲高塔').waitFor()
    await host.reload({waitUntil:'domcontentloaded'})
    await button(host,'继续草饲高塔').click()
    await ascent.locator('[data-act=end]').waitFor()
    assert.equal(await ascent.locator('.status').innerText(),status)
    await climbing.first().waitFor()
    assert.match(await climbing.first().innerText(),/升格 0/)
    await ascent.locator("[data-act=home]").click()
    await ascent.locator("[data-act=records]").click()
    await ascent.locator("[data-act=daily]").click()
    await ascent.locator("[data-act=enter]").first().click()
    await host.reload({waitUntil:'domcontentloaded'})
    await ascent.locator('[data-act=end]').waitFor()
    assert.match(await ascent.locator('.status').innerText(),/每日/)
    for(let i=0;i<24&&await ascent.locator("[data-act=end]").count();i++)await ascent.locator("[data-act=end]").click()
    await ascent.getByText(/成绩已核验/).waitFor()
    await ascent.locator('[data-act="close"]').first().click()
    await climbing.first().waitFor({state:'detached'})
    const hostTable=await arena(host)
    await hostTable.getByRole('checkbox').check()
    await button(hostTable,'开桌等人应战').click()
    await button(hostTable,'撤回赌局').waitFor()
    const guestTable=await arena(guest)
    await button(guestTable,'查看邀请').click()
    assert.equal(await button(guestTable,'接受赌局').isEnabled(),false)
    await guestTable.getByRole('checkbox').check()
    await button(guestTable,'接受赌局').click()
    await button(guestTable,'认输').waitFor()
    const watchTable=await arena(audience)
    await button(watchTable,'进入赌桌').click()
    const comment='前排围观，守门人今天坐哪边？'
    await watchTable.getByRole('textbox',{name:'观战发言'}).fill(comment)
    await button(watchTable,'发送').click()
    await hostTable.getByRole('log').getByText(comment,{exact:false}).waitFor()
    await guestTable.getByRole('log').getByText(comment,{exact:false}).waitFor()
    assert.equal(await guestTable.getByRole('textbox').count(),0)
    assert.equal(await hostTable.getByRole('textbox').count(),0)
    await button(guestTable,'😈').click()
    await watchTable.getByRole('log').getByText('😈',{exact:false}).waitFor()
    await button(hostTable,'认输').click()
    await button(host.getByRole('dialog',{name:'确认',exact:true}),'确定').click()
    await hostTable.getByText('abyss-fixture-'+feeder+' 获胜',{exact:true}).waitFor()
    await button(guestTable,'排行榜').click()
    await guestTable.getByRole('heading',{name:'胜者榜'}).waitFor()
    await guestTable.getByRole('heading',{name:'败者榜'}).waitFor()
    await guestTable.getByRole('cell',{name:'abyss-fixture-'+feeder+'（我）',exact:true}).first().waitFor()

    // 连胜播报只进原群游戏栏，不打断其他页面。
    await audience.goto(address+'/gallery',{waitUntil:'domcontentloaded'})
    await guest.goto(address+'/me/account',{waitUntil:'domcontentloaded'})
    const otherGroup=await login(outsider,'/me/account')
    const champion=await login(hero,'/chat/8')
    const championTable=await arena(champion)
    await championTable.getByText(/本次结算连胜 5 位不同对手/).waitFor()
    return {
      depart:()=>button(championTable,'离开地狱').click(),
      async checkCrown() {
        await champion.locator('.cm-game-news [data-kind="roulette_leave_5"]').filter({hasText:'abyss-fixture-1001'}).first().waitFor()
        for(const page of [champion,audience,guest])assert.equal(await page.locator('dialog.roulette-crown').count(),0)
        assert.equal(await otherGroup.locator('dialog.roulette-crown').count(),0)
        const [seen,excluded]=await Promise.all([guest,otherGroup].map(async page=>
          (await (await page.request.get(address+'/api/chat/roulette/crowns')).json()).items))
        assert.deepEqual(seen,[])
        assert.deepEqual(excluded,[])
        await guest.reload({waitUntil:'domcontentloaded'})
        await guest.waitForLoadState('networkidle')
        assert.equal(await guest.locator('dialog.roulette-crown').count(),0)
        assert.deepEqual(pageErrors,[])
        console.log('Passed Chromium: desktop and mobile tables, spectator text, player emoji, ranks, five-win departure in group game board without interrupting gallery/account.')
      },
      async exileMember(uid) {
        await button(champion,'群设置').first().click()
        await button(champion,'群成员').click()
        const person=champion.locator('.gp-mem').filter({hasText:'abyss-fixture-'+uid})
        const response=champion.waitForResponse(r=>r.url()===address+'/api/chat/groups/8/exile'&&r.request().method()==='POST')
        await button(person,'狱印放逐').click()
        assert.equal((await response).status(),200)
      },
      close:()=>browser.close(),
    }
  } catch(error) {
    await browser.close()
    throw error
  }
}
