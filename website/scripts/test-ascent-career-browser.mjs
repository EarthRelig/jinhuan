// Serve public/ and set ASCENT_BROWSER_URL when using a different preview address.
import assert from 'node:assert/strict'
import {act,create} from '../public/ascent/game.js'

const {chromium}=await import(process.env.ASCENT_PLAYWRIGHT||'playwright-core')
const preview=new URL(process.env.ASCENT_BROWSER_URL||'http://127.0.0.1:8317/ascent/index.html')
preview.searchParams.set('skin','pixel')
const address=preview.href
const profile=process.env.ASCENT_TEST_PROFILE||'preview'
const browser=await chromium.launch()
const examples=[
  ['gambler','raise',0,'chips',f=>{f.hand=[2]}],
  ['berserker','burst',0,'fury',f=>{f.fury=4}],
  ['sentinel','stance',1,'stance'],
  ['sentinel','stance',2,'stance'],
  ['sentinel','stance',0,'stance',f=>{f.stance=1}],
  ['alchemist','mix',2,'brew',f=>{f.mix=[0,1]}],
  ['pact','borrow',0,'contract'],
  ['magician','stashCard',0,'sleeve'],
  ['reaper','summon',0,'soul'],
]
async function open(page,run,dialog){
  await page.goto(address)
  const user=dialog?'career-browser':profile
  await page.evaluate(([user,run])=>localStorage.setItem('52dmeme.ascent.1.'+user,JSON.stringify(run)),[user,run])
  if(dialog)await page.evaluate(async user=>{
    const entry=document.querySelector('script[src*="preview.js"]').src
    const {openAscent}=await import(entry.replace('preview.js','ui.js'))
    openAscent(document,user)
  },user)
  else await page.reload()
  const scope=page.locator(dialog?'dialog':'body > main')
  await scope.locator('[data-act="resume"]').click()
  return scope
}
try{
  for(const [width,height,dialog] of [[1280,720,false],[390,667,true]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:width<500})
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    page.on('console',line=>{if(line.type()==='error'&&line.text().includes('高塔战斗演出'))errors.push(line.text())})
    for(const [role,action,index,effect,setup] of examples){
      const run=create(52,role)
      act(run,'enter');setup?.(run.fight)
      const scope=await open(page,run,dialog)
      if(dialog&&role==='gambler'){
        const toggle=scope.getByRole('button',{name:'打开战斗菜单'})
        await toggle.click()
        const menu=scope.getByRole('dialog',{name:'战斗菜单'})
        await menu.getByText('战斗详情与记录').click()
        assert.equal(await menu.locator('.battle-details').isVisible(),true)
        await menu.getByRole('button',{name:'返回战斗'}).click()
        assert.equal(await toggle.getAttribute('aria-expanded'),'false')
      }
      const controls=scope.locator(`.battle-board .battle-career[data-career="${role}"]`)
      const controlBox=await controls.boundingBox()
      assert.ok(controlBox.y>=0&&controlBox.y+controlBox.height<=height,`${role} actions should start within view`)
      if(role==='magician')await controls.getByText('选择手牌藏入袖中').click()
      const input=controls.locator(`[data-act="${action}"][data-i="${index}"]`)
      assert.equal(await scope.locator(`.battle-details [data-act="${action}"]`).count(),0)
      await input.click()
      const cue=scope.locator(`[data-career-effect="${effect}"]`).first()
      await cue.waitFor()
      // Pixel mode animates the caption and hero without a separate effect sprite.
      const moving=await cue.evaluate(el=>!!el.closest('[data-pixel-world]')&&!!el.textContent.trim()&&
        el.getAnimations().some(animation=>animation.playState==='running'&&
          animation.effect.getKeyframes().some(frame=>frame.translate)))
      assert.equal(moving,true,role)
      const movement=await scope.locator('.arena-unit.hero .arena-portrait').evaluate(el=>
        el.getAnimations().find(animation=>animation.effect.getKeyframes().some(frame=>frame.transform?.includes('rotate')))?.effect.getKeyframes().map(frame=>frame.transform).join('|'))
      assert.ok(movement,`${role}/${action}/${index} should move the actual character`)
      if(role==='sentinel')assert.match(movement,[/13%/,/-16%/,/25%/][index])
      await scope.locator('[data-resolving]').waitFor({state:'detached'})
      const end=scope.getByRole('button',{name:'结束回合',exact:true})
      const track=await end.evaluate(el=>{
        const root=el.getRootNode(),host=root.host.closest('dialog')||document.scrollingElement
        const controls=el.closest('.combat-right')
        const offset=()=>el.getBoundingClientRect().y-controls.getBoundingClientRect().y
        const before=offset()
        host.scrollBy(0,180)
        const after=el.getBoundingClientRect(),win=el.ownerDocument.defaultView
        return {stable:Math.abs(before-offset())<1,visible:after.top>=0&&after.bottom<=win.innerHeight&&after.left>=0&&after.right<=win.innerWidth}
      })
      assert.deepEqual(track,{stable:true,visible:true},role)
      if(role==='alchemist'){
        const art=scope.locator('.battle-hand [data-pixel-card] img').first()
        assert.ok(await art.evaluate(async el=>{
          await el.decode()
          return el.naturalWidth>0&&el.naturalHeight>0&&el.getBoundingClientRect().width>0
        }))
      }
    }
    assert.deepEqual(errors,[])
    console.log(`${width}×${height}: seven career controls, distinct motion, pixel cards and right-side end-turn control passed`)
    await page.close()
  }
}finally{await browser.close()}
