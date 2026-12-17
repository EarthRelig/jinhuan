import {readFileSync} from 'node:fs'
import {card,cardIds} from '../../public/ascent/game.js'

// stdout is ImageGen CLI JSONL; redirect it to the batch input file.
const group=process.argv[2]
if(!['priority','other'].includes(group))throw new Error('Usage: node make-batch.mjs priority|other')
const all=new Set([...cardIds,600,601,602,603,604,605])
const ids=new Set()
const batches={}
for(const name of ['priority','other']){
  batches[name]=readFileSync(new URL(`./${name}.txt`,import.meta.url),'utf8').trim().split('\n').map((line,index)=>{
    const [key,...text]=line.split('|')
    const id=Number(key),direction=text.join('|').trim()
    if(!all.has(id)||ids.has(id)||!direction)throw new Error(`${name}.txt:${index+1}: ${line}`)
    ids.add(id)
    const c=card(id)
    const prompt=`Use case: illustration-story. One original full-bleed landscape fantasy deckbuilder illustration for the card concept ${c.name}; game action: ${c.text}. The following specific art direction is mandatory and overrides generic visual associations of the school or name: ${direction} Medium: painterly opaque gouache and fantasy game concept art; layered colors, solid believable forms, lively composition, crispest contrast only on the one unmistakable focal silhouette. The focal idea must read strongly as a 130×82 thumbnail; simplify or defocus minor context. Keep main event inside center 82%. No text, writing, watermark, frame, lettering, symbols resembling words, panel split, photorealism, or graphic injury. No unrequested stock objects or embellishments.`
    return JSON.stringify({prompt,out:`${id}.webp`})
  })
}
if(ids.size!==all.size)throw new Error('Missing card directions: '+[...all].filter(id=>!ids.has(id)).join(', '))
console.log(batches[group].join('\n'))
