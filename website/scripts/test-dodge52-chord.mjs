import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {once} from 'node:events'
const {chromium}=await import(process.env.ROULETTE_PLAYWRIGHT||'playwright-core')
const browser=await chromium.launch({executablePath:process.env.ROULETTE_CHROMIUM||undefined})
const demo=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/chat.css"><button id="launch">开棋盘</button><button id="chat">聊天</button>
<script type="module">
import {openDodge52} from '/chat-game-board.js'
import {gameWindows} from '/game-window.js'
const report=()=>{}
report.viewer=42
report.group=8
document.querySelector('#launch').onclick=()=>openDodge52(document,8,report)
report.resume=gameWindows(window,42).dodge52
if(report.resume)document.querySelector('#launch').click()
</script>`
const server=createServer(async(req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.slice(1)
  if(file==='chat'){
    res.setHeader('content-type','text/html')
    return res.end(demo)
  }
  const base=file.replace(/^dodge52\//,'')
  const shell=['chat.css','chat-game-board.js','game-window.js'].includes(file)
  if(!shell&&!['index.html','board.js','game.js','style.css'].includes(base))return res.writeHead(404).end()
  res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html')
  res.end(await readFile(new URL('../public/'+(shell?file:'dodge52/'+base),import.meta.url)))
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
try{
  for(const mode of ['text','animated']){
    const mobile=mode==='animated'
    const page=await browser.newPage({viewport:{width:mobile?390:1280,height:900},hasTouch:mobile,isMobile:mobile})
    await page.addInitScript(()=>{crypto.getRandomValues=array=>{array[0]=1;return array}})
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?mode=${mode}`)
    const cell=i=>page.locator('#grid button').nth(i)
    const double=async i=>{
      if(!mobile)return cell(i).dblclick()
      await cell(i).tap();await cell(i).tap()
    }
    await double(40)
    // 43 是雷，53 是误标。数字 42 能开出 52，但 52 此时仍不可见。
    await cell(43).click();await cell(53).click()
    await page.locator('#grid .flag').nth(1).waitFor()
    assert.equal(await cell(52).getAttribute('class'),null)
    await page.reload()
    assert.equal(await page.locator('#grid .flag').count(),2)
    await double(43)
    assert.equal(await cell(52).textContent(),'2')
    assert.equal(await page.locator('#grid .hit').count(),0)
    assert.equal(await cell(43).getAttribute('class'),'flag')
    // 主动双击新数字时，两面旗中有一面错了，真正踩中的是 60。
    await double(52)
    if(mobile)await page.click('#review')
    await page.reload()
    assert.equal(await page.locator('dialog[open]').count(),0)
    for(let i=0;i<2;i++){
      assert.equal(await cell(43).getAttribute('class'),'flag correct')
      assert.equal(await cell(53).textContent(),'×')
      assert.equal(await cell(60).getAttribute('class'),'enemy hit')
      assert.match(await page.locator('#msg').textContent(),/7行7列/)
      await page.click('#mode')
    }
    await page.click('#reset');await double(40);await double(43)
    assert.match(await page.locator('#msg').textContent(),/5行8列/)
    await page.close()
    console.log(mode,'flag chord, number chord, review and direct hit passed')
  }
  for(const {width,height} of [{width:1280,height:900},{width:490,height:710},{width:320,height:568},{width:800,height:360}]){
    const mobile=width<500
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile})
    page.setDefaultTimeout(10000)
    await page.goto(`http://127.0.0.1:${server.address().port}/chat`)
    await page.click('#launch')
    const floating=page.locator('.dodge52-window[open]')
    const iframe=floating.locator('iframe')
    const frame=await (await iframe.elementHandle()).contentFrame()
    const cells=frame.locator('#grid button')
    await cells.first().waitFor()
    assert.equal(await page.locator('dialog:modal').count(),0)
    const fit=()=>frame.waitForFunction(()=>{
      const grid=document.querySelector('#grid')
      const first=grid.firstElementChild.getBoundingClientRect(), last=grid.lastElementChild.getBoundingClientRect()
      const board=grid.getBoundingClientRect()
      return first.x>=0&&first.y>=0&&last.right<=innerWidth&&last.bottom<=innerHeight&&
        board.right<=innerWidth&&board.bottom<=innerHeight&&grid.scrollWidth<=grid.clientWidth+1&&grid.scrollHeight<=grid.clientHeight+1
    },null,{timeout:10000})
    for(const mode of ['text','animated']){
      if(mode==='animated')await frame.click('#mode')
      for(const [level,count] of [[0,81],[1,256],[2,480],[3,600],[4,768],[5,864]]){
        await frame.selectOption('#level',{index:level})
        assert.equal(await cells.count(),count)
        await fit()
        assert.equal(await frame.evaluate(()=>window.scrollY),0)
      }
    }
    await frame.selectOption('#level',{index:0})
    await frame.click('#mode')
    await fit()
    await page.locator('#chat').focus()
    assert.equal(await page.evaluate(()=>document.activeElement.id),'chat')
    if(width>=1024)await page.click('#chat')
    const title=floating.locator('.dodge52-handle')
    const initial=await floating.boundingBox()
    if(mobile){
      const session=await page.context().newCDPSession(page)
      const box=await title.boundingBox()
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+50,y:box.y+15}]})
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:box.x+90,y:box.y+48}]})
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }else{
      const box=await title.boundingBox()
      await page.mouse.move(box.x+50,box.y+15)
      await page.mouse.down()
      await page.mouse.move(box.x+90,box.y+48,{steps:4})
      await page.mouse.up()
    }
    const moved=await floating.boundingBox()
    assert.ok(moved.y>initial.y,JSON.stringify({initial,moved}))
    assert.ok(moved.x>=0&&moved.y>=0&&moved.x+moved.width<=width&&moved.y+moved.height<=height)
    if(mobile){await cells.nth(40).tap();await cells.nth(40).tap()}
    else await cells.nth(40).dblclick()
    await frame.locator('#grid button:not(.open)').first().click()
    await frame.locator('#grid .flag').first().waitFor()
    const savedPosition=await floating.boundingBox()
    await frame.click('#mini')
    await page.getByRole('button',{name:'继续躲避52D'}).click()
    await frame.locator('#grid .flag').first().waitFor()
    await page.reload()
    await floating.waitFor()
    const restored=await (await floating.locator('iframe').elementHandle()).contentFrame()
    await restored.locator('#grid .flag').first().waitFor()
    await page.waitForFunction(({x,y})=>{
      const box=document.querySelector('.dodge52-window').getBoundingClientRect()
      return box.x===x&&box.y===y
    },savedPosition)
    await restored.click('#exit')
    await page.locator('.dodge52-window').waitFor({state:'detached'})
    await page.close()
    console.log(`${width}×${height}: all cells fit in both modes, floating chat access, drag, minimize, reload and close passed.`)
  }
  const race=await browser.newPage()
  const requests=[]
  const start=Date.now()-12000
  await race.route('**/api/chat/groups/8/dodge52',async route=>{
    const body=route.request().postDataJSON()
    requests.push(body)
    await route.fulfill({json:{state:'playing',id:body.id,seed:11,start,now:Date.now()}})
  })
  await race.goto(`http://127.0.0.1:${server.address().port}/index.html?gid=8&viewer=42`)
  await race.selectOption('#rule','race');await race.click('#start')
  await race.locator('#grid .open').first().waitFor()
  await race.locator('#grid button:not(.open)').first().click()
  await race.locator('#grid .flag').waitFor()
  const snapshot=()=>race.locator('#grid button').evaluateAll(nodes=>nodes.map(node=>[node.className,node.textContent]))
  const saved=await snapshot()
  await Promise.all([race.waitForResponse(r=>r.url().endsWith('/dodge52')),race.reload()])
  assert.deepEqual(await snapshot(),saved)
  assert.equal(new Set(requests.map(r=>r.id)).size,1)
  assert.ok(!requests.some(r=>r.action==='leave'))
  await race.locator('#grid .flag').click()
  await race.locator('#grid .flag').waitFor({state:'detached'})
  await race.click('#reset');await race.reload()
  assert.equal(await race.locator('#grid .open').count(),0)
  console.log('Race reconnect preserved board, flag and server session. Explicit reset cleared progress.')
}finally{server.close();await browser.close()}
