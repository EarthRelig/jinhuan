import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {cardIds,create,practice,roles} from '../public/ascent/game.js'
import {face} from '../public/ascent/ui.js'
import {battleStage} from '../public/ascent/illustrated.js'
import {withEdition,productionEdition,pixelWorld,editionFromUrl} from '../public/ascent/art-edition.js'
import {pixelCardIds,pixelWorldIds} from '../public/ascent/pixel-assets.js'
import {combatArt} from '../public/ascent/world-art.js'

const assets=path=>readFileSync(new URL(`../public/ascent/${path}`,import.meta.url))
assert.equal(productionEdition,'pixel')
assert.equal(editionFromUrl('https://example.com/?skin=pixel'),'pixel')
assert.deepEqual([...pixelCardIds].sort((a,b)=>a-b),[...cardIds,600,601,602,603,604,605].sort((a,b)=>a-b))
const hashes=new Set()
for(const id of pixelCardIds){
  const bytes=assets(`pixel-cards/${id}.png`)
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a',String(id))
  hashes.add(createHash('sha256').update(bytes).digest('hex'))
}
assert.equal(hashes.size,pixelCardIds.length,'every card has distinct pixel art')
for(const id of [...roles.map(r=>r.id),'cover-emblem','follower-bone','follower-ghost','follower-clay','follower-raven',...combatArt]){
  assert.ok(pixelWorldIds.includes(id),id)
  assert.ok(pixelWorld(id))
  const bytes=assets(`pixel-world/${id}.${id.startsWith('combat-')?'webp':'png'}`)
  if(id.startsWith('combat-'))assert.equal(bytes.toString('ascii',8,12),'WEBP',id)
  else assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a',id)
}
assert.match(withEdition(productionEdition,()=>face(102,0,null)),/pixel-cards\/2\.png/)
assert.match(withEdition('roses',()=>face(102,0,null)),/roses-cards\/2\.webp/)
assert.match(face(102,0,null),/painted\/2-gpt\.webp/)
function drawnOpponent(state,edition='pixel'){
  return withEdition(edition,()=>battleStage(state,true)).match(/<img class="arena-portrait opponent"[^>]+>/)?.[0]
}
const practiceState=practice(create(42,'gambler'),0)
for(const id of [0,16,32,47,1])assert.match(drawnOpponent(practice(create(42,'gambler'),id)),/data-mirror-portrait/)
assert.match(drawnOpponent({...practiceState,room:{kind:'fight',id:0},fight:{...practiceState.fight,id:0}}),/enemy-street\.png.*data-mirror-portrait/)
assert.match(drawnOpponent({...practiceState,room:{kind:'boss',id:12},fight:{...practiceState.fight,id:12}}),/dealer\.png.*data-mirror-portrait/)
const elite=drawnOpponent({...practiceState,room:{kind:'elite',id:7},fight:{...practiceState.fight,id:7}})
assert.match(elite,/enemy-elite\.png/)
assert.doesNotMatch(elite,/data-mirror-portrait/)
assert.doesNotMatch(drawnOpponent(practiceState,'roses'),/data-mirror-portrait/)
console.log(`${hashes.size} unique illustrated pixel cards, all 7 careers, 4 battle scenes; pixel is the game default and other editions remain distinct.`)
