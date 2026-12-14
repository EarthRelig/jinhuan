import type { Move, boardView } from './abyss-roulette-game.ts'
import {features,probability} from './abyss-roulette-value.ts'
import {weights as normalWeights} from './abyss-roulette-normal-weights.ts'
import {weights} from './abyss-roulette-weights.ts'

type View=ReturnType<typeof boardView>
type Edge={move:Move,visits:number,total:number}
export type Habits={shots:number,held:number,checks:number,risks:number,blind:number,checked:boolean}

// 只记录本局公开动作，不保存身份、私下读数或实际弹序。
export function observe(h:Habits|undefined,move:Move,items:number,uncertain:boolean):Habits {
  const next={shots:0,held:0,checks:0,risks:0,blind:0,checked:false,...h}
  if(move==='probe'||move==='lens') {
    next.checks++
    next.checked=true
  }
  if(move==='self'||move==='opponent') {
    next.shots++
    if(items>=2) next.held++
    if(uncertain && !next.checked) {
      next.blind++
      if(move==='self') next.risks++
    }
    next.checked=false
  }
  return next
}

// 少量观察时向普通打法收缩，避免把一次试探当成固定习惯。
export function behavior(h?:Habits) {
  const shots=h?.shots??0
  return {
    hold:(1+(h?.held??0))/(6+shots),
    inspect:(2+(h?.checks??0))/(5+shots+(h?.checks??0)),
    risk:(.25+(h?.risks??0))/(6+(h?.blind??0)),
  }
}

// 单观察者 ISMCTS。只在庄家决策处建节点，对手由其自己的视图和行为模型驱动。
export class DecisionTree {
  private nodes=new Map<string,Edge[]>()
  private path:Edge[]=[]

  choose(v:View,choices:Move[]):Move {
    const key=JSON.stringify([v.round,v.hp,v.live,v.blanks,v.visibleHands,
      v.doubleDamage,v.skipTurns,v.invertNext,v.next,v.hint,v.priorHints])
    let edges=this.nodes.get(key)
    if(!edges) {
      edges=choices.map(move=>({move,visits:0,total:0}))
      this.nodes.set(key,edges)
    }
    let best=edges[0], high=-Infinity
    const exploration=Math.log(1+edges.reduce((n,e)=>n+e.visits,0))
    for(const e of edges) {
      const score=e.visits?e.total/e.visits+.7*Math.sqrt(exploration/e.visits):Infinity
      if(score>high) { best=e; high=score }
    }
    this.path.push(best)
    return best.move
  }

  backpropagate(value:number) {
    for(const e of this.path) {e.total+=value;e.visits++}
    this.path.length=0
  }
}

export function estimate(v:View,seat:number,normal=v.intuitionSeat===undefined) {
  const p=probability(features(v),normal?normalWeights:weights)
  return seat===v.turn?p:1-p
}
