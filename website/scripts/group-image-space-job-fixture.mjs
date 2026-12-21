import {fileURLToPath} from 'node:url'
import { readFileSync } from 'node:fs'
import { initializeChatRealtimeTestDb } from './chat-realtime-test-db.mjs'
import { build } from 'esbuild'
import { Hono } from 'hono'
import { D1Database } from '../server/d1.mjs'
import { PNG } from './group-image-space-image-fixtures.mjs'

const compiled=await build({
  stdin:{contents:`export {imageSpaceRoutes} from './src/routes/image-space.ts'; export {siteAccess} from './src/services/site-access.ts'; export * from './src/routes/image-providers.ts'; export * from './src/services/image-space-providers.ts'; export {dispatchImageJobs,claimImageJob,runImageSpaceCron} from './src/services/image-space-scheduler.ts'; export * from './src/routes/image-bots.ts'; export {listPersonas} from './src/services/image-space-personas.ts'`,resolveDir:fileURLToPath(new URL('../',import.meta.url))},
  bundle:true,write:false,platform:'node',format:'esm',logLevel:'silent',
  plugins:[{name:'boundary',setup(b){
    b.onLoad({filter:/image-space-image\.ts$/},args=>({contents:readFileSync(args.path,'utf8').replace("const SHARP_MODULE_NAME = 'sharp'",`const SHARP_MODULE_NAME = ${JSON.stringify(import.meta.resolve('sharp'))}`),loader:'ts'}))
    b.onResolve({filter:/^sharp$/},()=>({path:import.meta.resolve('sharp'),external:true}))
    b.onLoad({filter:/[\\/]legacy[\\/]live-app\.js$/},()=>({contents:`export async function b33Internal(){return false}`,loader:'js'}))
  }}]
})
const api=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'))
const master=Buffer.alloc(32,9).toString('base64')
const image=()=>Response.json({data:[{b64_json:Buffer.from(PNG).toString('base64')}]})

function fixture(t){
  const DB=new D1Database(':memory:');t.after(()=>DB.close());initializeChatRealtimeTestDb(DB.sqlite)
  DB.sqlite.exec(`
    INSERT INTO users(id,username,created_at,updated_at) VALUES(601,'owner',1,1),(604,'member',1,1);
    INSERT INTO chat_groups(id,name,created_at) VALUES(101,'private',1),(102,'public',1);
    INSERT INTO image_spaces(group_id,policy,enabled,updated_by,created_at,updated_at) VALUES(101,'members_only',1,601,1,1),(102,'public_media',1,601,1,1);
    INSERT INTO chat_members(group_id,user_id,joined_at) VALUES(101,604,10);
    CREATE TABLE IF NOT EXISTS abyss_roulette_matches(id TEXT,status TEXT,invited_user INTEGER,expires_at INTEGER,version INTEGER,group_id INTEGER,turn_deadline INTEGER,board TEXT,invite_state TEXT);
    CREATE TABLE IF NOT EXISTS abyss_roulette_live(id TEXT);
    CREATE TABLE IF NOT EXISTS abyss_roulette_entries(group_id INTEGER,user_id INTEGER);
    CREATE TABLE IF NOT EXISTS abyss_chat(group_id INTEGER);
    CREATE TABLE IF NOT EXISTS abyss_roulette_rooms(group_id INTEGER);
    CREATE TABLE IF NOT EXISTS abyss_roulette_probation(match_id TEXT,group_id INTEGER,user_id INTEGER,deadline INTEGER,penalty_seconds INTEGER,attempts INTEGER,active_match TEXT);
    CREATE TABLE IF NOT EXISTS abyss_roulette_probation_due(match_id TEXT,group_id INTEGER,user_id INTEGER,label TEXT,penalty_seconds INTEGER,due_at INTEGER);
    CREATE TABLE IF NOT EXISTS chat_exile_mutes(group_id INTEGER,user_id INTEGER,until_at INTEGER,PRIMARY KEY(group_id,user_id));
  `)
  const objects=new Map()
  const BUCKET={
    async head(key){return objects.get(key)??null},
    async get(key){const obj=objects.get(key);return obj?{...obj,body:new Response(obj.bytes).body}:null},
    async put(key,bytes,options){const obj={bytes,...options};objects.set(key,obj);return obj},
    async delete(key){objects.delete(key)},
  }
  const env={IMAGE_SPACE_ENABLED:'1',DB,BUCKET,ADMIN_USER_IDS:'601',LDC_ENCRYPTION_KEY:master}
  const tasks=[]
  const app=new Hono();app.use('*',async(c,next)=>{c.set('user',DB.sqlite.prepare('SELECT * FROM users WHERE id=604').get());await next()});app.route('/',api.createImageProviderRoutes())
  const request=(path,method='GET',body)=>app.request('https://site.example/api/image-providers'+path,{method,headers:{origin:'https://site.example','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)},env,{waitUntil:task=>tasks.push(task)})
  const context={env,req:{url:'https://site.example',method:'POST',header(){}},get:()=>DB.sqlite.prepare('SELECT * FROM users WHERE id=604').get()}
  const space=new Hono()
  space.onError((error,c)=>error.status ? c.json({error:error.message},error.status) : (()=>{throw error})())
  space.use('*',async(c,next)=>{
    const user=c.req.header('test-user')
    if (!user) return api.siteAccess(c,next)
    c.set('user',DB.sqlite.prepare('SELECT * FROM users WHERE id=?').get(Number(user)))
    await next()
  })
  space.route('/',api.imageSpaceRoutes)
  const visit=(uid,path,method='GET',body)=>space.request('https://site.example/api'+path,{
    method,headers:{origin:'https://site.example','content-type':'application/json',...(uid?{'test-user':String(uid)}:{})},
    body:body===undefined?undefined:JSON.stringify(body),
  },env,{waitUntil:task=>tasks.push(task)})
  const visitForm=(uid,path,body)=>space.request('https://site.example/api'+path,{method:'POST',headers:{origin:'https://site.example',...(uid?{'test-user':String(uid)}:{})},body},env,{waitUntil:task=>tasks.push(task)})
  const bots=new Hono()
  bots.use('*',api.siteAccess)
  bots.route('/',api.createImageBotRoutes())
  const botReply=(installation,token,jobId,action,{event,body,type}={})=>bots.request(`https://site.example/api/chat-bots/${installation}/image-jobs/${jobId}/${action}`,{method:'POST',
    headers:{authorization:`Bearer ${token}`,...(event?{'x-jinhuan-event':event}:{}),...(type?{'content-type':type}:{})},body},env)
  return {DB,env,request,context,objects,visit,visitForm,tasks,botReply}

}


export {api,fixture,image,PNG}
