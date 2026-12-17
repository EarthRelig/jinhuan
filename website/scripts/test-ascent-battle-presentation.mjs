import assert from 'node:assert/strict'
import {act,card,cardIds,create,roles} from '../public/ascent/game.js'
import {battleState,captureBattle} from '../public/ascent/combat-events.js'
import {cardIllustration} from '../public/ascent/illustrated.js'
import {cardJobsOf,deckJobs} from '../public/ascent/tactics.js'
import {paintings} from '../public/ascent/card-paintings.js'
import {paintedPlate} from '../public/ascent/card-art.js'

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
for(const role of roles){
  const id=role.deck[0]
  assert.equal(cardIllustration(card(id),id),cardIllustration(card(id+100),id+100))
}
const artIds=[...cardIds,600,601,602,603,604,605]
const artRows=paintings.split('\n').map(row=>row.split('|'))
assert.equal(artRows.length,artIds.length)
assert.equal(new Set(artRows.map(row=>row[0])).size,artIds.length)
for(const [id,version] of [[1,3],[24,3],[32,2]]){
  const sample=cardIllustration(card(id),id)
  assert.match(sample,new RegExp(`/painted/${id}-v${version}\\.webp`))
  assert.equal(cardIllustration(card(id+100),id+100),sample)
}
const artSet=new Set()
for(const id of artIds){
  const {name}=card(id)
  const scene=paintedPlate(id,name)
  assert.ok(scene.startsWith('<svg')&&!scene.includes('undefined'),name)
  const silhouette=scene.replace(/#[0-9a-f]{6}/g,'#000000')
  assert.ok(!artSet.has(silhouette),name+' should have a distinct composition even with a fixed palette')
  artSet.add(silhouette)
  assert.equal(paintedPlate(id,name+'错'),'')
  if(id<600)assert.equal(cardIllustration(card(id),id),cardIllustration(card(id+100),id+100),name)
}
assert.deepEqual(cardJobsOf(card(0)).map(job=>job.key),['pressure'])
assert.deepEqual(cardJobsOf(card(1)).map(job=>job.key),['shelter'])
assert.deepEqual(cardJobsOf(card(4)).map(job=>job.key),['setup'])
assert.deepEqual(deckJobs([0,1,4,96]),{pressure:1,shelter:1,setup:1})
console.log('Passed seven career presentations, armor-before-HP, dice, draw, follower lifetime, final blow, stable art and replay identity.')
