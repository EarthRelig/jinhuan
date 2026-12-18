import {rosesCardIds,rosesWorldIds,rosesRevision} from './tarot-assets.js'
import {pixelCardIds,pixelWorldIds,pixelRevision} from './pixel-assets.js'

const cards=new Set(rosesCardIds),world=new Set(rosesWorldIds)
const pixelCards=new Set(pixelCardIds),pixelSprites=new Set(pixelWorldIds)
const normalize=name=>name==='roses'||name==='pixel'?name:'bright'
export const productionEdition='pixel'
let renderingEdition
export const currentEdition=()=>renderingEdition??normalize(globalThis.document?.documentElement.dataset.ascentEdition)
export const isRoses=()=>currentEdition()==='roses'
export const isPixel=()=>currentEdition()==='pixel'
export function withEdition(name,draw){
  const prior=renderingEdition
  renderingEdition=normalize(name)
  try{return draw()}finally{renderingEdition=prior}
}
export const setEdition=name=>{document.documentElement.dataset.ascentEdition=normalize(name)}
export const editionFromUrl=url=>normalize(new URL(url).searchParams.get('skin'))
export function editionUrl(name,source=location.href){
  const url=new URL(source)
  if(normalize(name)!=='bright')url.searchParams.set('skin',name)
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
export function pixelCard(id){
  if(!pixelCards.has(id))return null
  const url=new URL(`./pixel-cards/${id}.png`,import.meta.url)
  url.searchParams.set('v',pixelRevision)
  return url
}
export function pixelWorld(name){
  if(!pixelSprites.has(name))return null
  const url=new URL(`./pixel-world/${name}.${name.startsWith('combat-')?'webp':'png'}`,import.meta.url)
  url.searchParams.set('v',pixelRevision)
  return url.href
}
