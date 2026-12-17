import {isRoses,rosesWorld} from './art-edition.js'

// Lab-only sprite kit. Card art has its own content-hash manifest.
export const worldArt=name=>{
  const roses=isRoses()&&rosesWorld(name)
  if(roses)return roses
  const url=new URL(`./world/${name}.webp`,import.meta.url)
  if(name.startsWith('combat-'))url.searchParams.set('v','daylight-2')
  return url.href
}
export const arenaArt=['arena-night','arena-canal','arena-stars','arena-finale']
export const combatArt=['combat-night','combat-canal','combat-stars','combat-finale']
