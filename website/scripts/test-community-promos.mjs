import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {D1Database} from '../server/d1.mjs'
import {initializeChatRealtimeTestDb} from './chat-realtime-test-db.mjs'
import worker from '../server/dist/app.mjs'

const origin='https://fixture.example', foreign='https://elsewhere.example'
const siteOwner=201, publisher=202, viewer=203, admin=204, level3=205, group8=206
const db=new D1Database(':memory:'), sessions=new Map(), pending=[]
const env={DB:db,MAIN_ACTIVATION:'off',RATE_LIMIT:'off',ADMIN_USER_IDS:String(siteOwner)}
const context={waitUntil(p){pending.push(p)},passThroughOnException(){}}
const now=Math.floor(Date.now()/1000)
const run=(sql,...params)=>db.sqlite.prepare(sql).run(...params)
const loginRequired=[401,403,503], forbidden=[403,404], unavailable=[403,404,409]
const friend={kind:'friend',title:'图书馆',url:'https://books.example.com/read',description:'每周书单',theme:'friend'}
const image='data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'
const webp=Buffer.from(image.split(',')[1],'base64')

async function request(path,uid,body,expected=200,source=origin){
  const headers={origin:source}
  if(uid) headers.cookie='sid='+sessions.get(uid)
  if(body) headers['content-type']='application/json'
  const r=await worker.fetch(new Request(origin+'/api/community-promos/'+path,{
    method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined
  }),env,context)
  if(![].concat(expected).includes(r.status)){
    assert.fail(`${path} ${body?.action??''} as ${uid} expected ${expected}, got ${r.status} ${(await r.text()).slice(0,180)}`)
  }
  if(!r.ok){
    await r.arrayBuffer()
    return
  }
  assert.match(r.headers.get('cache-control')||'',/no-store/)
  if(path.startsWith('image/')){
    assert.match(r.headers.get('content-type')||'',/^image\/webp\b/)
    assert.deepEqual(Buffer.from(await r.arrayBuffer()),webp)
    return
  }
  const data=await r.json()
  if(body) assert.equal(data.ok,true)
  return data
}
const manage=uid=>request('manage',uid)
const feed=uid=>request('feed',uid)
const ref=({id,revision})=>({id,revision})
const save=(uid,body,expected)=>request('save',uid,body,expected)
const control=(uid,row,action,expected,note)=>request('control',uid,{...ref(row),action,note},expected)
const click=(uid,row,expected)=>request('click',uid,ref(row),expected)
const item=async(uid,row)=>(await feed(uid)).items.find(r=>r.id===row.id)
const imagePath=({id,revision})=>'image/'+encodeURIComponent(id)+'?v='+encodeURIComponent(revision)
function picture(uid,row,expected=200){
  const path=imagePath(row)
  assert.equal(new URL(row.image,origin).href,origin+'/api/community-promos/'+path)
  return request(path,uid,undefined,expected)
}
async function mine(uid,status,kind='friend'){
  const rows=(await manage(uid)).mine.filter(r=>r.kind===kind)
  assert.equal(rows.length,1,`user ${uid} should have one ${kind} promo`)
  const [row]=rows
  assert.ok(row.id && row.revision!=null)
  assert.equal(row.status,status)
  return row
}

try{
  initializeChatRealtimeTestDb(db.sqlite)
  for(const uid of [siteOwner,publisher,viewer,admin,level3,group8]){
    const sid=randomUUID()
    sessions.set(uid,sid)
    run("INSERT INTO users(id,username,kind,created_at,updated_at,is_admin) VALUES(?,?,'user',?,?,?)",
      uid,'member-'+uid,now-45*86400,now,Number(uid===admin))
    run('INSERT INTO sessions(id,user_id,expires_at,created_at,seen_at) VALUES(?,?,?,?,?)',
      createHash('sha256').update(sid).digest('hex'),uid,now+300,now,now)
  }
  for(const path of ['feed','manage']) await request(path,null,undefined,loginRequired)
  await request('save',null,friend,loginRequired)
  await request('save',publisher,friend,403,foreign)
  assert.equal((await manage(publisher)).auto,false)
  assert.equal((await feed(viewer)).moderator,false)
  for(const uid of [siteOwner,admin]){
    assert.equal((await manage(uid)).moderator,true)
    assert.equal((await feed(uid)).moderator,true)
  }

  // Chrome canvas 默认包含 ICCP 色彩配置。第二张模拟没有 WebP 编码器的 JPEG 回退。
  const chromeWebp='data:image/webp;base64,UklGRjwCAABXRUJQVlA4WAoAAAAwAAAAAwAAAgAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZBTFBIDQAAAAD//wAA//8AAAAAAAAAVlA4IDgAAACQAQCdASoEAAMAAMASJQBdhaFAQAAA/ve0H5/Xl/+dfev/5yQj43L8AMdaCYNx9+/pOF40QmkAAA=='
  const canvasJpeg='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAADAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAjEAABAwMCBwAAAAAAAAAAAAACAAQGAQMSBRMHERUhIkFR/8QAFQEBAQAAAAAAAAAAAAAAAAAAAgP/xAAbEQEBAAIDAQAAAAAAAAAAAAABAgADESFBMf/aAAwDAQACEQMRAD8AmNN5vrfEeUPZFInvUdZeYb7naC1ngA2x8QERpyEBp2p6+oiKevXGmJ165JmTgDoA+AeBiu62U3byvavuf//Z'
  for (const url of [chromeWebp,canvasJpeg]) {
    const type=url.split(';')[0].slice(5)
    const input=Buffer.from(url.split(',')[1],'base64')
    await save(publisher,{...friend,image:url})
    const entry=await mine(publisher,'pending')
    const r=await worker.fetch(new Request(origin+entry.image,{headers:{cookie:'sid='+sessions.get(publisher)}}),env,context)
    assert.equal(r.headers.get('content-type'),type)
    assert.deepEqual(Buffer.from(await r.arrayBuffer()),input)
    await control(publisher,entry,'delete')
    const corrupt=Buffer.from(input)
    if(type==='image/webp'){
      assert.ok(corrupt.includes('ICCP') && corrupt.includes('acsp'))
      corrupt[corrupt.indexOf('acsp')]=0
    }else{
      assert.ok(corrupt.indexOf(Buffer.from([255,192]))>0)
      corrupt.writeUInt16BE(3000,corrupt.indexOf(Buffer.from([255,192]))+5)
    }
    await save(publisher,{...friend,image:'data:'+type+';base64,'+corrupt.toString('base64')},400)
  }

  // 输入无效时不应产生友链记录。
  for(const url of ['http://books.example.com/','https://user:pass@books.example.com/','https://localhost/',
    'https://127.0.0.1/','https://192.168.1.5/','https://[::1]/']){
    await save(publisher,{...friend,url},400)
  }
  for(const invalid of ['https://books.example.com/pic.webp','data:image/png;base64,iVBORw0KGgo=',
    'data:image/webp;base64,aGVsbG8=','data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCd']){
    await save(publisher,{...friend,image:invalid},[400,415])
  }
  // 保留原图的 VP8 帧头与 RIFF 长度，避免因为伪造文件头而提前被拒。
  const oversized=Buffer.alloc(500*1024+2)
  webp.copy(oversized)
  oversized.writeUInt32LE(oversized.length-8,4)
  oversized.writeUInt32LE(oversized.length-20,16)
  await save(publisher,{...friend,image:'data:image/webp;base64,'+oversized.toString('base64')},[400,413])
  assert.deepEqual((await manage(publisher)).mine,[])

  await save(publisher,{...friend,image})
  const submitted=await mine(publisher,'pending')
  assert.equal(submitted.appId,null)
  await picture(publisher,submitted)
  await picture(admin,submitted)
  await picture(viewer,submitted,forbidden)
  await picture(null,submitted,loginRequired)
  assert.deepEqual((await feed(viewer)).items,[])
  const other=await manage(viewer)
  assert.equal(other.moderator,false)
  assert.deepEqual(other.mine,[])
  assert.deepEqual(other.review,[])
  assert.ok((await manage(admin)).review.some(r=>r.id===submitted.id && r.status==='pending' && r.owner))
  await request('control',null,{...ref(submitted),action:'approve'},loginRequired)
  await request('control',admin,{...ref(submitted),action:'approve'},403,foreign)
  await control(publisher,submitted,'approve',forbidden)
  await control(viewer,submitted,'delete',forbidden)
  await save(viewer,{...friend,...ref(submitted)},forbidden)
  await click(viewer,submitted,unavailable)
  await control(admin,submitted,'approve')
  const active=await mine(publisher,'active')
  assert.notEqual(active.revision,submitted.revision)
  const published=await item(viewer,active)
  assert.deepEqual(ref(published),ref(active))
  for(const [key,value] of Object.entries({...friend,image:active.image,clicks:0})) assert.equal(published[key],value,key)
  await picture(viewer,published)
  await picture(null,published,loginRequired)
  for(const field of ['owner','appId','note','status']) assert.ok(!(field in published),field)
  await request('click',null,ref(active),loginRequired)
  await request('click',viewer,ref(active),403,foreign)
  await click(viewer,submitted,[404,409])
  const realNow=Date.now, start=realNow()
  try{
    Date.now=()=>start
    assert.equal((await click(viewer,active)).clicks,1)
    assert.equal((await click(viewer,active)).clicks,1)
    assert.equal((await click(level3,active)).clicks,2)
    Date.now=()=>start+29000
    assert.equal((await click(viewer,active)).clicks,2)
    Date.now=()=>start+31000
    assert.equal((await click(viewer,active)).clicks,3)
    assert.equal((await item(viewer,active)).clicks,3)
  }finally{Date.now=realNow}

  // 编辑重新送审，过期的审核、保存和点击都不能修改当前记录。
  const edit={...friend,title:'新版图书馆',theme:'locker'}
  await save(publisher,{...edit,...ref(active)})
  const revised=await mine(publisher,'pending')
  assert.notEqual(revised.revision,active.revision)
  await picture(publisher,revised)
  await picture(siteOwner,revised)
  await picture(viewer,revised,forbidden)
  await picture(viewer,published,unavailable)
  await save(publisher,{...friend,...ref(active)},409)
  await control(admin,submitted,'approve',409)
  assert.equal(await item(viewer,revised),undefined)
  await control(siteOwner,revised,'reject',200,'请补充说明')
  const rejected=await mine(publisher,'rejected')
  assert.equal(rejected.note,'请补充说明')
  await save(publisher,{...edit,...ref(rejected),description:'每周精选十本新书',image:null})
  const resubmitted=await mine(publisher,'pending')
  assert.equal(resubmitted.image,null)
  await request(imagePath(resubmitted),publisher,undefined,forbidden)
  await picture(publisher,rejected,unavailable)
  await control(siteOwner,resubmitted,'approve')
  const approved=await mine(publisher,'active')
  assert.equal((await item(viewer,approved)).image,null)
  await click(viewer,active,[404,409])
  assert.equal((await item(viewer,approved)).clicks,approved.clicks)
  await control(viewer,approved,'disable',forbidden)
  await control(admin,approved,'disable',200,'暂停展示')
  const disabled=await mine(publisher,'disabled')
  assert.equal(disabled.note,'暂停展示')
  await control(publisher,disabled,'enable',forbidden)
  await save(publisher,{...friend,...ref(disabled)},unavailable)
  assert.equal(await item(viewer,disabled),undefined)
  await control(admin,disabled,'enable')
  const enabled=await mine(publisher,'active')
  await control(publisher,enabled,'hide')
  const hidden=await mine(publisher,'hidden')
  assert.equal(await item(viewer,hidden),undefined)
  await click(viewer,hidden,unavailable)
  await control(publisher,hidden,'delete')
  assert.deepEqual((await manage(publisher)).mine,[])

  // 免审按当前资格判断。8 群成员被封禁后，即使成员记录仍在也不再免审。
  const day=Math.floor((now+28800)/86400)
  for(let i=0;i<15;i++) run('INSERT OR IGNORE INTO site_activity_login_days VALUES(?,?)',level3,day-i)
  run('INSERT OR REPLACE INTO site_activity_chat_totals(user_id,messages) VALUES(?,251)',level3)
  assert.equal((await manage(level3)).auto,false)
  run('UPDATE site_activity_chat_totals SET messages=252 WHERE user_id=?',level3)
  run("INSERT OR IGNORE INTO chat_groups(id,name,created_at) VALUES(8,'八群',?)",now)
  run('INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(8,?,?)',group8,now)
  for(const uid of [siteOwner,level3,group8]){
    assert.equal((await manage(uid)).auto,true)
    await save(uid,{...friend,url:friend.url+'/'+uid})
    assert.ok(await item(viewer,await mine(uid,'active')))
  }
  run('INSERT INTO chat_bans(group_id,user_id,created_at) VALUES(8,?,?)',group8,now)
  assert.equal((await manage(group8)).auto,false)
  await save(group8,{...edit,...ref(await mine(group8,'active'))})
  assert.equal(await item(viewer,await mine(group8,'pending')),undefined)

  // 仅已启用应用自动展示，标题和地址跟随应用。调整授权条件不影响广告展示和点击。
  const appId='jh_'+'a'.repeat(24), homepage='https://app.example.com/home', name='听书应用'
  run(`INSERT INTO oauth_clients(client_id,owner_id,name,homepage,description,redirect_uris,client_type,status,created_at,updated_at)
    VALUES(?,?,?,?,?,'["https://app.example.com/cb"]','public','pending',?,?)`,
    appId,level3,name,homepage,'每周有声书',now,now)
  assert.ok(!(await feed(viewer)).items.some(r=>r.kind==='oauth'))
  run("UPDATE oauth_clients SET status='active' WHERE client_id=?",appId)
  const oauth=await mine(level3,'active','oauth')
  assert.equal(oauth.appId,appId)
  assert.ok((await manage(level3)).apps.some(a=>a.id===appId && a.status==='active'))
  assert.deepEqual((await manage(viewer)).apps,[])
  assert.equal((await item(viewer,oauth)).url,homepage)
  const custom={...friend,...ref(oauth),kind:'oauth',appId,theme:'cloud',description:'听书精选'}
  await save(viewer,custom,forbidden)
  await save(level3,custom)
  const updated=await mine(level3,'active','oauth')
  const card=await item(viewer,updated)
  assert.equal(card.title,name)
  assert.equal(card.url,homepage)
  assert.equal(card.description,custom.description)
  assert.equal(card.theme,custom.theme)
  run("UPDATE oauth_clients SET access_admin='site' WHERE client_id=?",appId)
  assert.equal((await item(viewer,updated)).url,homepage)
  assert.equal((await click(viewer,updated)).clicks,1)
  const restricted=await item(admin,updated)
  assert.equal((await click(admin,restricted)).clicks,2)
  run("UPDATE oauth_clients SET status='disabled' WHERE client_id=?",appId)
  assert.equal(await item(admin,updated),undefined)
  await click(admin,restricted,unavailable)
  run("UPDATE oauth_clients SET status='active',access_admin='none' WHERE client_id=?",appId)
  await control(level3,await mine(level3,'active','oauth'),'hide')
  assert.equal(await item(viewer,updated),undefined)
  await mine(level3,'hidden','oauth')

  // 同一成员可发布超过三条友链，其他人不可代删。
  const another=n=>({...friend,title:'书店'+n,url:'https://shop'+n+'.example.com/'})
  const first=await mine(level3,'active')
  const links=async()=> (await manage(level3)).mine.filter(r=>r.kind==='friend')
  for(let n=2;n<=8;n++)await save(level3,another(n))
  assert.equal((await links()).length,8)
  const fourth=(await links()).find(r=>r.url===another(4).url)
  assert.equal((await item(viewer,fourth)).title,another(4).title)
  await control(viewer,fourth,'delete',forbidden)
  await save(level3,{...another(4),...ref(fourth),title:'第四家书店'})
  assert.equal((await item(viewer,fourth)).title,'第四家书店')
  await control(level3,first,'delete')
  assert.equal(await item(viewer,first),undefined)
  assert.equal((await links()).length,7)
  await save(level3,another(9))
  assert.equal((await links()).length,8)
  run('UPDATE users SET disabled=1 WHERE id=?',level3)
  await request('manage',level3,undefined,loginRequired)
  assert.ok(!(await feed(viewer)).items.some(r=>r.url===another(4).url))
  console.log('Passed: community promo access, validation, moderation, revisions, clicks, eligibility, OAuth restrictions and multi-link management.')
}finally{
  await Promise.allSettled(pending)
  db.close()
}
