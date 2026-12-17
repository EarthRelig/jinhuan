import {rosesCardIds,rosesWorldIds,rosesRevision} from './tarot-assets.js'

const cards=new Set(rosesCardIds),world=new Set(rosesWorldIds)
export const isRoses=()=>globalThis.document?.documentElement.dataset.ascentEdition==='roses'
export const setEdition=name=>{document.documentElement.dataset.ascentEdition=name==='roses'?'roses':'bright'}
export const editionFromUrl=url=>new URL(url).searchParams.get('skin')==='roses'?'roses':'bright'
export function editionUrl(name,source=location.href){
  const url=new URL(source)
  if(name==='roses')url.searchParams.set('skin','roses')
  else url.searchParams.delete('skin')
  return url
}
export function rosesCard(id){
  if(!cards.has(id))return null
  const url=new URL(`./roses-cards/${id}.webp`,import.meta.url)
  url.searchParams.set('v',rosesRevision)
  return url
}
export function rosesWorld(name){
  if(!world.has(name))return null
  const url=new URL(`./roses-world/${name}.webp`,import.meta.url)
  url.searchParams.set('v',rosesRevision)
  return url.href
}
export const rosesReference=name=>new URL(`./roses-reference/${name}.webp`,import.meta.url).href
