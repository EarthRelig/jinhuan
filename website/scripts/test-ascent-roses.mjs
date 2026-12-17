import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {cardIds,roles} from '../public/ascent/game.js'
import {face} from '../public/ascent/ui.js'
import {rosesCardIds,rosesWorldIds,rosesReferenceIds} from '../public/ascent/tarot-assets.js'
import {rosesLilies} from '../public/ascent/tarot-reference.js'
import {editionUrl,rosesCard,rosesWorld} from '../public/ascent/art-edition.js'

const all=[...cardIds,600,601,602,603,604,605]
const images=(folder,ids)=>ids.map(id=>{
  const bytes=readFileSync(new URL(`../public/ascent/${folder}/${id}.webp`,import.meta.url))
  assert.equal(bytes.toString('ascii',8,12),'WEBP',String(id))
  return createHash('sha256').update(bytes).digest('hex')
})
assert.equal(rosesLilies.length,78)
assert.equal(new Set(rosesLilies.map(([id])=>id)).size,78)
assert.ok(rosesLilies.every(([, , source])=>source.startsWith('File:RWS1909_')))
assert.ok(rosesReferenceIds.includes('wheel'))
assert.equal(new Set(images('roses-reference',rosesReferenceIds)).size,rosesReferenceIds.length)
assert.ok(rosesCardIds.every(id=>all.includes(id)))
assert.equal(new Set(images('roses-cards',rosesCardIds)).size,rosesCardIds.length)
assert.equal(new Set(images('roses-world',rosesWorldIds)).size,rosesWorldIds.length)
for(const role of roles)assert.ok(rosesWorld(role.id),role.id)
for(const scene of ['cover','tarot-spread','combat-night','combat-canal','combat-stars','combat-finale','dealer','dealer-final'])assert.ok(rosesWorld(scene),scene)
assert.match(face(2,0,null),/painted\/2-gpt\.webp/)
assert.match(face(2,0,null,false,false,undefined,undefined,false,undefined,true),/roses-cards\/2\.webp/)
assert.match(face(102,0,null,false,false,undefined,undefined,false,undefined,true),/roses-cards\/2\.webp/)
assert.equal(rosesCard(999),null)
assert.equal(editionUrl('roses','https://example.com/?demo=battle&role=gambler').searchParams.get('demo'),'battle')
assert.equal(editionUrl('bright','https://example.com/?skin=roses').searchParams.has('skin'),false)
if(process.argv.includes('--complete')){
  assert.equal(rosesCardIds.length,all.length)
  assert.equal(rosesWorldIds.filter(id=>id.startsWith('keeper-')).length,48)
}
console.log(`${rosesCardIds.length} separately generated cards, ${rosesWorldIds.length} world pieces, 78 verified same-edition reference records; bright art is independent.`)
