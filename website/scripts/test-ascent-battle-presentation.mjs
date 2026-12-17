import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {act,card,cardIds,create,roles} from '../public/ascent/game.js'
import {battleState,captureBattle} from '../public/ascent/combat-events.js'
import {cardIllustration} from '../public/ascent/illustrated.js'
import {cardJobsOf,deckJobs,cardPurpose,purposeNames} from '../public/ascent/tactics.js'
import {generatedArtIds} from '../public/ascent/generated-art.js'
import {face} from '../public/ascent/ui.js'

function start(role){
  const run=create(52,role)
  act(run,'enter',0)
  return run
}
function perform(run,action,index=0){
  const reference=structuredClone(run)
  act(reference,action,index)
  const tape=captureBattle(run,()=>act(run,action,index))
  assert.deepEqual(run,reference,'Recording must not change the game or its save format')
  assert.deepEqual(tape.end,battleState(run))
  return tape
}
const names=tape=>tape.events.map(e=>e.type)
{
  const run=start('gambler')
  Object.assign(run.fight,{hand:[0,0],armor:3,energy:3})
  const tape=perform(run,'play')
  assert.deepEqual(names(tape).filter(type=>type!=='note'),['play','impact','life','resolve'])
  const impact=tape.events.find(e=>e.type==='impact').state
  const life=tape.events.find(e=>e.type==='life').state
  assert.equal(impact.armor,0)
  assert.equal(impact.enemy,tape.start.enemy)
  assert.ok(life.enemy<impact.enemy)
  assert.equal(life.energy,2)
  assert.equal(tape.start.hand.length,2)
  assert.equal(tape.end.hand.length,1)
}
{
  const run=start('gambler')
  Object.assign(run.fight,{hand:[2],fix:1})
  const tape=perform(run,'play')
  assert.equal(tape.events.find(e=>e.type==='roll').detail.result,'必')
  assert.ok(names(tape).indexOf('roll')<names(tape).indexOf('impact'))
  const turn=perform(run,'end')
  assert.ok(names(turn).includes('draw'))
  assert.ok(names(turn).includes('enemyTurn'))
  assert.ok(names(turn).indexOf('enemyTurn')<names(turn).indexOf('turn'))
  assert.ok(names(turn).indexOf('turn')<names(turn).indexOf('draw'))
}
{
  const run=start('gambler')
  Object.assign(run.fight,{block:8,stun:true,weak:1,mark:1})
  const tape=perform(run,'end')
  const clearing=tape.events.find(event=>event.type==='guardReset')
  assert.equal(clearing.detail.keep,0)
  assert.equal(clearing.state.block,8)
  assert.equal(tape.end.block,0)
  assert.equal(tape.end.weak,0)
}
{
  const run=start('alchemist')
  run.fight.mix=[0,1]
  const tape=perform(run,'mix',2)
  assert.deepEqual(tape.events.find(e=>e.type==='brew').detail.batch,[0,1,2])
  assert.deepEqual(tape.end.mix,[])
  assert.ok(tape.events.find(e=>e.type==='ingredient').state.mix.length===3)
}
{
  const run=start('reaper')
  const summoned=perform(run,'summon',0)
  assert.deepEqual(summoned.events.find(e=>e.type==='summon').state.army,[{kind:0,life:2}])
  assert.ok(names(perform(run,'end')).includes('follower'))
  const final=perform(run,'end')
  assert.ok(names(final).indexOf('follower')<names(final).indexOf('expire'))
  assert.equal(final.end.army.length,0)
  assert.ok(final.end.souls>final.start.souls)
}
{
  const run=start('pact')
  const tape=perform(run,'borrow')
  assert.equal(tape.events.find(e=>e.type==='contract').state.debts.length,1)
  assert.equal(tape.end.energy,tape.start.energy+1)
}
{
  const run=start('magician')
  const id=run.fight.hand[0]
  assert.equal(perform(run,'stashCard').events.find(e=>e.type==='stash').detail.id,id)
  assert.equal(perform(run,'retrieve').events.find(e=>e.type==='retrieve').detail.id,id)
}
{
  const run=start('sentinel')
  assert.equal(perform(run,'stance',1).end.stance,1)
}
{
  const run=start('berserker')
  run.fight.fury=4
  assert.equal(perform(run,'burst').end.fury,0)
}
{
  const run=start('gambler')
  Object.assign(run.fight,{hand:[0],hp:1,armor:0})
  const tape=perform(run,'play')
  assert.equal(run.phase,'reward')
  assert.equal(tape.end,null)
  assert.ok(names(tape).indexOf('resolve')<names(tape).indexOf('defeat'))
}
const artIds=[...cardIds,600,601,602,603,604,605]
assert.deepEqual([...generatedArtIds].sort((a,b)=>a-b),[...artIds].sort((a,b)=>a-b))
const fingerprints=new Set()
for(const id of generatedArtIds){
  const sample=cardIllustration(id)
  assert.match(sample,new RegExp(`/painted/${id}-gpt\\.webp`))
  const image=readFileSync(new URL(`../public/ascent/painted/${id}-gpt.webp`,import.meta.url))
  assert.equal(image.toString('ascii',8,12),'WEBP',card(id).name)
  fingerprints.add(createHash('sha256').update(image).digest('hex'))
  assert.ok(face(id,0,null).includes('tier-'+card(id).rarity))
  assert.doesNotMatch(face(id,0,null),/<span class="rank"|data-tier=/)
  if(id<600)assert.equal(cardIllustration(id+100),sample)
}
assert.equal(fingerprints.size,artIds.length,'each card must have its own image')
assert.doesNotMatch(face(96,0,null),/>[^<]*诅咒[^<]*<\/span>/)
const frameStyle=readFileSync(new URL('../public/ascent/style.css',import.meta.url),'utf8')
const frames=['basic','common','uncommon','rare','legend','curse']
const localArt=path=>readFileSync(new URL(`../public/ascent/${path}`,import.meta.url))
for(const asset of [...frames.flatMap(frame=>[`frames/${frame}-ranked.webp`,`frames/${frame}-cost-ranked.webp`]),
  ...['rare','legend','curse'].map(frame=>`frames/crest-${frame}.webp`)]){
  assert.ok(frameStyle.includes(`./${asset}`),asset)
  assert.equal(localArt(asset).toString('ascii',8,12),'WEBP',asset)
}
const edges=new Set()
for(const purpose of Object.keys(purposeNames)){
  const shape=frameStyle.match(new RegExp(`\\.window-${purpose}\\{--lower-edge:(polygon\\([^\\)]+\\))`))?.[1]
  assert.ok(shape?.startsWith('polygon(0 0,100% 0,100% '),purpose)
  edges.add(shape)
}
assert.equal(edges.size,Object.keys(purposeNames).length,'each card purpose has its own bottom profile')
for(const scene of ['concept','night','canal','stars','finale']){
  assert.equal(localArt(`world/combat-${scene}.webp`).toString('ascii',8,12),'WEBP',scene)
}
const paintedManifest=readFileSync(new URL('../art-generation/ascent/world-preview-v2.jsonl',import.meta.url),'utf8').trim().split('\n').map(JSON.parse)
for(const {out} of paintedManifest){
  assert.equal(localArt(`world/${out.replace(/\.png$/,'.webp')}`).toString('ascii',8,12),'WEBP',out)
}
assert.deepEqual([0,1,4,33,96].map(id=>cardPurpose(card(id))),['pressure','shelter','setup','hybrid','hazard'])
assert.match(face(19,0,null),/class="cost">X<\/span>/)
assert.match(face(0,0,null,false,false,0),/class="cost reduced">0<\/span>/)
assert.match(face(101,0,null),/data-upgraded/)
const sample=face(1,0,null)
for(const tier of ['基础','普通','罕见','稀有','传说','诅咒']){
  assert.equal(face(1,0,null,false,false,undefined,undefined,false,tier),sample.replace('tier-基础','tier-'+tier))
}
assert.deepEqual(cardJobsOf(card(0)).map(job=>job.key),['pressure'])
assert.deepEqual(cardJobsOf(card(1)).map(job=>job.key),['shelter'])
assert.deepEqual(cardJobsOf(card(4)).map(job=>job.key),['setup'])
assert.deepEqual(deckJobs([0,1,4,96]),{pressure:1,shelter:1,setup:1})
console.log('Passed seven career presentations, armor-before-HP, dice, draw, follower lifetime, final blow, stable art and replay identity.')
