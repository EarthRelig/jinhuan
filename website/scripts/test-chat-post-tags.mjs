// Run after building the server. Set TAG_PLAYWRIGHT to a playwright-core module URL for desktop and mobile tests.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { initializeChatRealtimeTestDb } from './chat-realtime-test-db.mjs'

const site = fileURLToPath(new URL('../', import.meta.url))
const root = mkdtempSync(join(tmpdir(),'chat-post-tags-'))
mkdirSync(join(root,'data/db'),{recursive:true})
const db = new DatabaseSync(join(root,'data/db/meme-hall.sqlite'))
const envFile = join(root,'settings.env')
writeFileSync(envFile,'RATE_LIMIT=off\nMAIN_ACTIVATION=off\n')
const sessions = new Map()
let server
try {
  initializeChatRealtimeTestDb(db)
  for (const id of [91,92]) {
    const sid = randomUUID()
    sessions.set(id,sid)
    db.prepare('INSERT INTO users(id,username,trust_level,created_at,updated_at) VALUES(?,?,2,unixepoch()-8640000,unixepoch())').run(id,'fixture'+id)
    db.prepare('INSERT INTO sessions(id,user_id,expires_at,created_at,seen_at) VALUES(?,?,unixepoch()+3600,unixepoch(),unixepoch())').run(createHash('sha256').update(sid).digest('hex'),id)
  }
  db.exec(`INSERT INTO chat_groups(id,name,created_at) VALUES(8,'天上人间',1),(15,'测试群',1);
    INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(8,92,1),(15,91,1),(15,92,1)`)
  const seed = (author,tags,count=1,days=0,hidden=0) => {
    for (let i=0;i<count;i++) {
      const {lastInsertRowid} = db.prepare("INSERT INTO memes(author_id,title,kind,created_at,hidden) VALUES(?,'test','image',unixepoch()-?,?)").run(author,days*86400,hidden)
      for (const tag of tags) db.prepare('INSERT INTO meme_tags(meme_id,tag) VALUES(?,?)').run(lastInsertRowid,tag)
    }
  }
  seed(91,['本人常用'],2)
  seed(92,['站内常用'],8)
  seed(92,['历史热门'],12,45)
  seed(92,['！xx','限定圈'],3)
  seed(92,['死如秋叶','限定秋叶'],3)
  seed(92,['隐藏测试'],8,0,1)
  seed(92,['第一期','梗图合集'])
  for(let i=0;i<30;i++) seed(92,['其他'+i],2,45)
  seed(92,['闺me','NSFW'])
  const chatId = db.prepare(`INSERT INTO chat_messages(group_id,user_id,body,image_key,width,height,created_at,updated_at)
    VALUES(15,91,'转帖用图','sample.png',90,90,unixepoch()-1,unixepoch()-1)`).run().lastInsertRowid
  const listener = createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  const port=listener.address().port, origin='http://127.0.0.1:'+port
  await new Promise(resolve=>listener.close(resolve))
  server=spawn(process.execPath,['server/main.mjs'],{cwd:site,stdio:['ignore','ignore','inherit'],env:{
    ...process.env,HOST:'127.0.0.1',PORT:String(port),MEME_ROOT:root,ENV_FILE:envFile,CLIENT_DIR:join(site,'web/dist/client'),DISABLE_CRON:'1'
  }})
  for(let i=0;i<140 && server.exitCode===null;i++){
    if(await fetch(origin+'/api/me').then(r=>r.ok).catch(()=>false))break
    await delay(60)
  }
  const read = async (id,path='/tags/chat-post') => {
    const res=await fetch(origin+'/api'+path,{headers:{cookie:'sid='+sessions.get(id)}})
    assert.equal(res.status,200)
    if(path.startsWith('/tags/chat-post'))assert.match(res.headers.get('cache-control'),/private.*no-store/)
    return (await res.json()).tags
  }
  const tags=await read(91)
  assert.deepEqual(tags.slice(0,2),['本人常用','站内常用'])
  assert(tags.includes('闺me') && tags.includes('历史热门') && tags.length>24)
  for(const hidden of ['！xx','限定圈','死如秋叶','限定秋叶','隐藏测试','第一期','梗图合集'])assert(!tags.includes(hidden),hidden)
  assert(!(await read(91,'/tags/chat-post?nsfw=0')).includes('闺me'))
  const other=await read(92)
  assert(other.includes('！xx') && other.includes('死如秋叶') && other[0]==='站内常用')
  const gallery=await read(91,'/tags')
  assert(gallery.length<=24 && gallery[0].tag==='历史热门' && !gallery.some(row=>row.tag==='闺me'))
  seed(91,['新增测试'],3)
  assert.equal((await read(91))[0],'新增测试')
  console.log('PASS personalized ranking, recent tags, refresh, gallery limit and visibility')
  if (process.env.TAG_PLAYWRIGHT) {
    const {chromium}=await import(process.env.TAG_PLAYWRIGHT)
    const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
    try {
      for(const width of [1366,390]) {
        const ctx=await browser.newContext({viewport:{width,height:800},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block'})
        await ctx.addCookies([{name:'sid',value:sessions.get(91),url:origin}])
        await ctx.addInitScript(()=>localStorage.setItem('guideDone','1'))
        const page=await ctx.newPage()
        page.setDefaultTimeout(6500)
        const posted=[]
        await page.route('**/*',route=>{
          const u=new URL(route.request().url())
          if(u.origin!==origin)return route.abort()
          if(u.pathname.endsWith('/to-post')){
            posted.push(route.request().postDataJSON())
            return route.fulfill({status:200,json:{id:123}})
          }
          return route.continue()
        })
        await page.goto(origin+'/chat/15',{waitUntil:'domcontentloaded'})
        const open=async()=>{
          await page.locator('[data-msg="'+chatId+'"]').last().click({button:'right',position:{x:5,y:5}})
          await page.getByRole('button',{name:'转成帖子',exact:true}).click()
          const chips=page.locator('.to-post .chip')
          await chips.first().waitFor()
          return chips
        }
        const chips=await open()
        const labels=await chips.allTextContents()
        assert.deepEqual(labels.slice(0,4),['#闺me','#新增测试','#本人常用','#站内常用'])
        assert.equal(new Set(labels).size,labels.length)
        assert(!labels.includes('#死如秋叶') && !labels.includes('#！xx'))
        await chips.last().scrollIntoViewIfNeeded()
        assert(await chips.last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
        await page.locator('.to-post .tag-pick').evaluate(el=>{el.scrollTop=0})
        await page.mouse.click(4,4)
        await page.route('**/api/tags/chat-post*',route=>route.abort())
        const fallback=await open()
        assert.equal(await fallback.first().textContent(),'#闺me')
        assert.equal(await fallback.last().textContent(),'不加标签')
        await Promise.all([page.waitForResponse(r=>r.url().endsWith('/to-post')),chips.first().click()])
        await page.waitForSelector('.to-post',{state:'detached'})
        assert.deepEqual(posted.map(p=>p.tags),[['闺me']])
        await ctx.close()
        console.log('PASS',width,'single-click tag payload, order, scrolling and fallback')
      }
    }finally{await browser.close()}
  }
} finally {
  if(server && server.exitCode===null){const exit=once(server,'exit');server.kill();await exit}
  db.close()
  rmSync(root,{recursive:true,force:true})
}
