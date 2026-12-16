import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {gzipSync} from 'node:zlib'
import {legacyRelease} from './legacy-assets.mjs'
import assert from 'node:assert/strict'
const client='web/dist/client', worker='web/dist/meme_hall'
const html=readFileSync(join(client,'app.html'),'utf8')
const manifest=JSON.parse(readFileSync(join(client,'.vite/manifest.json'),'utf8'))
const visited=new Set(),jsFiles=new Set()
function collectScripts(key){
  if(visited.has(key))return
  visited.add(key)
  const {file,imports=[],dynamicImports=[]}=manifest[key]
  if(file.endsWith('.js'))jsFiles.add(file)
  for(const child of [...imports,...dynamicImports])collectScripts(child)
}
collectScripts('app.html')
for(const file of jsFiles)assert.match(file,/^assets\/app-[\w-]+\.js$/,'登录页依赖了未放行的脚本 '+file)
const bytes=[...jsFiles].reduce((sum,file)=>sum+gzipSync(readFileSync(join(client,file))).length,0)
assert.ok(bytes<=130*1024,`首屏脚本超过预算：${bytes}`)
assert.match(html,/\/assets\/app-[\w-]+\.js/)
assert.ok(!existsSync(join(worker,'index.html')),'Worker 目录不应有旧 HTML')
const config=JSON.parse(readFileSync(join(worker,'wrangler.json'),'utf8'))
assert.equal(config.assets.run_worker_first,true,'站内内容必须先经过登录校验')
assert.ok(config.triggers.crons.includes('* * * * *'),'红包提醒必须保留每分钟 Cron')
assert.ok(config.triggers.crons.includes('0 1 * * *'),'账号临时记录必须保留每日清理')
assert.ok(config.triggers.crons.includes('*/5 * * * *'),'图片任务必须保留独立五分钟 Cron')
const legacy=readFileSync(join(client,'index.html'),'utf8')
const release=legacyRelease(client)
for(const file of ['app.js','style.css','chat.css','official-titles.css','title-anime.css'])assert.ok(legacy.includes(`/${file}?v=${release.version}`),`入口资源戳不匹配：${file}`)
for(const file of [...release.files,'index.html'])for(const match of readFileSync(join(client,file),'utf8').matchAll(release.pattern))assert.ok(match[0].endsWith('?v='+release.version),`延迟加载资源戳不匹配：${file} -> ${match[0]}`)
const helper=readFileSync(join(client,'meme-redpacket.user.js'),'utf8')
assert.equal(helper.replace(/\r\n/g,'\n'),readFileSync('public/meme-redpacket.user.js','utf8').replace(/\r\n/g,'\n'),'发布包红包辅助脚本与已测试源文件不同')
for(const host of ['hb.unsnow.org','credit.linux.do','hb.lafi.sh']) assert.ok(helper.includes(host))
assert.ok(helper.startsWith('// ==UserScript=='))
console.log(JSON.stringify({clientGzipBytes:bytes,limit:130*1024,legacyStamp:true,redpacketCron:true,dualEntry:true}))
