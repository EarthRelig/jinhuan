import assert from 'node:assert/strict'
import {AI_LEVELS,isAiLevel,heuristicMove,startBoard,boardView,computerMove,play} from '../src/services/abyss-roulette-game.ts'
const rng=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32}
const pairs=Number(process.env.BALANCE_PAIRS||60)
const offset=Number(process.env.BALANCE_OFFSET||0)
assert.ok(Number.isSafeInteger(offset)&&offset>=0)
const results=[]
const playerLevel=process.env.BALANCE_PLAYER||'keeper'
assert.ok(playerLevel==='heuristic'||isAiLevel(playerLevel));assert.ok(Number.isInteger(pairs)&&pairs>0)
const levels=AI_LEVELS.filter(p=>p.id!=='easy' && (!process.env.BALANCE_LEVELS||process.env.BALANCE_LEVELS.split(',').includes(p.id)))
for(const level of levels){
 let playerWins=0,playerSweeps=0,aiSweeps=0,stepsTotal=0,maxMs=0
 for(let seed=offset+1;seed<=offset+pairs;seed++)for(const aiSeat of [0,1]){
  const deal=rng(Math.imul(seed,2654435761)),think=rng(seed^0xff123),human=rng(seed^0xabc123)
  const b=startBoard(deal,level.id,aiSeat),player=1-aiSeat
  const {maxHp}=b.series
  assert.ok(maxHp>=3&&maxHp<=5)
  assert.deepEqual(b.hp,[maxHp,maxHp])
  assert.equal(b.shield[player],level.shield);assert.equal(b.shield[aiSeat],0)
  let steps=0
  while(b.winner===null&&steps++<400){
   const s=b.turn,v=boardView(b,s),at=Date.now()
   const move=s===aiSeat?computerMove(v,think,level.id):playerLevel==='heuristic'?heuristicMove(v,human):computerMove(v,human,playerLevel)
   maxMs=Math.max(maxMs,Date.now()-at)
   assert.ok(play(b,s,move,deal))
   assert.ok(b.hp.every((hp,i)=>hp>=0&&hp<=boardView(b,null).maxHps[i]))
   assert.ok(b.shield.every((n,i)=>n>=0&&n<=(i===player?level.shield:0)))
  }
  assert.notEqual(b.winner,null,'matches must finish')
  assert.equal(b.series.wins[b.winner],2)
  if(b.series.wins[aiSeat]===0) playerSweeps++
  if(b.series.wins[player]===0) aiSweeps++
  playerWins+=b.winner===player;stepsTotal+=steps
 }
 const row={playerPolicy:playerLevel,id:level.id,name:level.name,hpCapRange:[3,5],playerShield:level.shield,playerWins,playerSweeps,aiSweeps,games:2*pairs,winRate:playerWins/(2*pairs),averageActions:Math.round(stepsTotal/(2*pairs)),maxDecisionMs:maxMs}
 results.push(row);console.log(JSON.stringify(row))
}
console.log('Player policy: '+playerLevel+'; fixed deals, swapped seats, independent thinking streams.')
