import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {once} from 'node:events'
const {chromium}=await import(process.env.ROULETTE_PLAYWRIGHT||'playwright-core')
const browser=await chromium.launch({executablePath:process.env.ROULETTE_CHROMIUM||undefined})
const server=createServer(async(req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.slice(1)
  if(!['index.html','board.js','game.js','style.css'].includes(file))return res.writeHead(404).end()
  res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html')
  res.end(await readFile(new URL('../public/dodge52/'+file,import.meta.url)))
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
  const clipped=await browser.newPage({viewport:{width:490,height:710}})
  await clipped.goto(`http://127.0.0.1:${server.address().port}/index.html?mode=animated`)
  await clipped.selectOption('#level',{index:1})
  const edges=clipped.locator('#edges')
  await edges.waitFor()
  assert.match(await edges.innerText(),/↓ 2 行/)
  await clipped.locator('.viewport').evaluate(el=>el.scrollTop=el.scrollHeight)
  await edges.filter({hasText:'↑'}).waitFor()
  assert.doesNotMatch(await edges.innerText(),/↓/)
  await clipped.reload()
  await edges.filter({hasText:'↑'}).waitFor()
  await clipped.close()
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
