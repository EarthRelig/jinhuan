import type { boardView } from './abyss-roulette-game.ts'

type View = ReturnType<typeof boardView>

// 统一以当前行动方为观察者。训练和搜索使用同一个可见信息投影。
export function features(v:View) {
  const s=v.turn, f=1-s
  const a=v.visibleHands![s], b=v.visibleHands![f]
  const mine=v.hp[s], theirs=v.hp[f]
  const count=v.live+v.blanks
  const known=v.next??(v.hint?.index===0?v.hint.live:v.priorHints.find(h=>h.index===0)?.live)
  let live=v.live, unknown=count
  for(const hint of v.hint?[...v.priorHints,v.hint]:v.priorHints) {
    if(hint.index>0) { live-=Number(hint.live); unknown-- }
  }
  const raw=known==null?live/unknown:Number(known)
  const p=v.invertNext?1-raw:raw
  const damage=v.doubleDamage[s]?2:1
  const x=[1,(mine-theirs)/2,Number(mine===1),Number(theirs===1),Number(theirs===2),
    (v.maxHp-4),count/8,p,Number(p===0),Number(p===1),Number(count===1),
    Number(count===1)*(1-p),Number(v.doubleDamage[s])*p,Number(v.skipTurns[f]>0),
    Number(theirs<=damage)*p,Number(v.hint!=null),Number(a.includes('invert'))*(1-p),
    Number(a.includes('barrel'))*p,Number(a.includes('steal') && b.length>0),
    Number(a.includes('serum') && mine<v.maxHp),Number(b.includes('serum') && theirs<v.maxHp),
    Number(a.includes('lens') && p>0 && p<1),Number(a.includes('cuffs') && a.includes('barrel'))]
  for(const hand of [a,b]) {
    for(const item of ['lens','probe','heal','serum','cuffs','barrel','steal','invert'] as const) {
      let n=0
      for(const card of hand) if(card===item) n++
      x.push(n)
    }
  }
  const ready=Number(v.skipTurns[f]>0 || a.includes('cuffs'))
  x.push(ready*p,ready*Number(a.includes('barrel')),Number(a.includes('invert') && a.includes('barrel'))*(1-p),
    Number(theirs<=2 && a.includes('barrel'))*p,Number(a.includes('invert') && theirs<=damage)*(1-p),
    Number(b.includes('steal') && a.length>0),Number(b.includes('barrel') && mine<=2),
    Number(mine===1 && count===1),Number(count===1 && ready===1),Number(unknown===1),
    Number(theirs===1 && a.includes('lens')),Number(p===0 && count===1),
    Number(mine===1 && b.includes('cuffs')),Number(mine===1 && v.maxHp===3))
  return x
}

export function probability(x:number[],weights:readonly number[]) {
  let z=0
  for(let i=0;i<x.length;i++) z+=x[i]*weights[i]
  return 1/(1+Math.exp(-z))
}
