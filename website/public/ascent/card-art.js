import {paintings,palettes} from './card-paintings.js'

const byCard=new Map(paintings.split('\n').map(row=>{
  const [id,name,color,strokes]=row.split('|')
  const palette=palettes[color]
  const [ink,background]=palette
  const art=strokes.split(';').filter(Boolean).map(mark=>{
    const [color,kind]=mark
    const coords=mark.slice(2)
    const paint=palette[Number(color)]
    if(kind==='e'){
      const [cx,cy,rx,ry]=coords.split(',').map(Number)
      return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${paint}"/>`
    }
    if(kind==='m')return `<path d="M${coords}" fill="none" stroke="${paint}" stroke-width="1.35"/>`
    return `<path d="M${coords}" fill="${paint}"/>`
  }).join('')
  const svg=`<svg viewBox="0 0 80 50" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <rect width="80" height="50" fill="${background}"/>
    <g stroke="${ink}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">${art}</g>
  </svg>`
  return [Number(id),{name,svg}]
}))

export function paintedPlate(id,name){
  const art=byCard.get(id)
  return art?.name===name?art.svg:''
}
