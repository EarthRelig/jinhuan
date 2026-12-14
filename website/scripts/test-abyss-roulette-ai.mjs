import assert from 'node:assert/strict'
import {behavior,estimate,DecisionTree} from '../src/services/abyss-roulette-search.ts'
import {features} from '../src/services/abyss-roulette-value.ts'
import {weights} from '../src/services/abyss-roulette-weights.ts'
import {startBoard,boardView,computerMove,play,AI_LEVELS} from '../src/services/abyss-roulette-game.ts'
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32}}
{
 const b=fixedBoard(rng(40),'death')
 b.turn=0
 b.deck=[false,false,true,true]
 b.hands=[['lens','probe','barrel'],['invert','barrel']]
 const before=behavior()
 assert.ok(play(b,0,'lens',rng(5)))
 assert.ok(play(b,0,'self',rng(6)))
 const measured=boardView(b,1).opponentHabits
 assert.equal(measured.risks,0,'a checked blank is not a blind gamble')
 assert.ok(behavior(measured).inspect>before.inspect)
 assert.equal(boardView(b,null).opponentHabits,undefined)
 assert.ok(play(b,0,'self',rng(7)))
 const style=behavior(boardView(b,1).opponentHabits)
 assert.ok(style.hold>before.hold && style.risk>before.risk)
 const restored=JSON.parse(JSON.stringify(b))
 assert.deepEqual(behavior(boardView(restored,1).opponentHabits),style)
 assert.deepEqual(behavior(boardView(startBoard(rng(40),'death'),1).opponentHabits),before)
 const v=boardView(b,0)
 assert.equal(features(v).length,weights.length)
 assert.ok(estimate(v,0)>0 && estimate(v,0)<1)
 assert.equal(estimate(v,0)+estimate(v,1),1)
 // 同一盘面只换公开行为记录，验证预测会实际参与决策。
 const sample=startBoard(rng(2654435761),'death')
 sample.turn=1
 sample.hp=[3,2]
 sample.hands=[['cuffs','barrel','lens'],['barrel','invert']]
 const choose=opponentHabits=>computerMove({...boardView(sample,1),opponentHabits},rng(17))
 assert.notEqual(
   choose({shots:15,held:0,checks:10,risks:0,blind:5}),
   choose({shots:15,held:12,checks:0,risks:5,blind:15}))
 const tree=new DecisionTree()
 let good=0
 for(let i=0;i<48;i++) {
   const move=tree.choose(v,['barrel','opponent'])
   if(move==='opponent') good++
   tree.backpropagate(move==='opponent'?1:0)
 }
 assert.ok(good>=40)
}
// 固定题面需要清除发牌时的私有读数，避免新题沿用上一副牌的信息。
function fixedBoard(random,level) {
 const b=startBoard(random,level)
 delete b.priorHints
 return b
}
function testSeriesDecisions(level) {
 const b=fixedBoard(rng(21),level)
 b.turn=1
 b.hp=[2,1]
 b.shield=[0,0]
 b.deck=[true,false]
 b.hands=[[],['heal']]
 const decide=()=>computerMove(boardView(b,1),rng(42),level)
 assert.equal(decide(),'opponent','never risk the last HP on expired serum or an unknown shell')
 b.hands[1]=['serum','lens','barrel']
 for(const move of ['serum','lens','barrel','opponent']) {
   assert.equal(decide(),move)
   assert.ok(play(b,1,move,rng(42)))
 }
 const c=fixedBoard(rng(12),level)
 c.turn=1
 c.hp=[2,1]
 c.shield=[0,0]
 c.deck=[false,true]
 c.hints=[null,{index:1,live:true}]
 c.hands=[[],[]]
 const choose=()=>computerMove(boardView(c,1),rng(2),level)
 assert.equal(choose(),'self','phone rules out the only live shell')
 c.hands[1]=['invert','barrel']
 assert.equal(choose(),'invert')
 assert.ok(play(c,1,'invert',rng(42)))
 assert.equal(choose(),'barrel','account for inversion before choosing the target')
 c.invertNext=false
 c.hints=[null,null]
 c.hands=[['lens'],['steal','cuffs']]
 assert.equal(choose(),'steal')
 c.hands[1]=['cuffs']
 assert.equal(choose(),'cuffs')
}
for(const seat of [0,1]) {
 for(let seed=1;seed<=100;seed++) {
   const b=startBoard(rng(seed*7919),'death',seat)
   const secret=boardView(b,seat).priorHints
   assert.equal(secret.length,1)
   const [{index,live}]=secret
   assert.ok(index>=1 && index<b.deck.length)
   assert.equal(b.deck[index],live)
   assert.deepEqual(boardView(b,1-seat).priorHints,[])
   assert.deepEqual(boardView(b,null).priorHints,[])
   assert.equal(boardView(b,seat).phoneReadout,null)
   b.turn=seat
   b.hands[seat]=['probe']
   assert.ok(play(b,seat,'probe',()=> (index-.5)/(b.deck.length-1)))
   assert.equal(boardView(b,seat).priorHints.length,0)
   assert.deepEqual(boardView(b,seat).hint,{index,live})
 }
}
for(const level of [undefined,'easy','keeper']) {
 const b=startBoard(rng(10),level)
 for(const seat of [0,1]) assert.deepEqual(boardView(b,seat).priorHints,[])
}
{
 const normal=fixedBoard(rng(18),'keeper')
 normal.turn=1;normal.hp=[1,2];normal.deck=[false,true]
 normal.hands=[[],['lens','serum','invert']]
 assert.equal(computerMove(boardView(normal,1),rng(8)),'serum','normal keeps the original recovery priority')
 const b=fixedBoard(rng(18),'death')
 b.turn=1;b.hp=[1,2];b.deck=[false,true]
 b.hands=[[],['lens','serum','invert']]
 for(const expected of ['lens','invert','opponent']) {
   assert.equal(computerMove(boardView(b,1),rng(8)),expected)
   assert.ok(play(b,1,expected,rng(8)))
 }
 assert.equal(b.series.wins[1],1)
 assert.equal(b.priorHints[1].length,1)
 assert.ok(b.priorHints[1][0].index>0)
 b.turn=1;b.deck=[false];b.priorHints=[[],[]]
 assert.ok(play(b,1,'self',rng(48)))
 assert.equal(b.round,2)
 assert.equal(b.priorHints[1].length,1)
 assert.ok(b.priorHints[1][0].index>0)
}
assert.deepEqual(AI_LEVELS.map(x=>x.name),['教学关','普通','困难'])
for(const level of AI_LEVELS) {
 const b=startBoard(rng(19),level.id)
 assert.deepEqual(b.series.initialShield,[0,0])
 assert.deepEqual(b.hands,startBoard(rng(19)).hands)
 assert.deepEqual(b.deck,startBoard(rng(19)).deck)
}
{
 const b=fixedBoard(rng(1),'death')
 b.turn=1
 b.hp=[3,2]
 b.deck=[false]
 b.hands=[[],['invert']]
 assert.equal(computerMove(boardView(b,1),rng(3)),'self','retain initiative into the next phase')
 b.hp[0]=1
 assert.equal(computerMove(boardView(b,1),rng(3)),'invert','take guaranteed win before planning a refill')
 b.hp=[3,2]
 b.deck=[true,false,true]
 b.hands=[['cuffs'],['steal','lens']]
 assert.equal(computerMove(boardView(b,1),rng(3)),'steal','deny a counter before spending the lens')
 const memory=structuredClone(b)
 memory.deck=[false,true,true,false]
 memory.hands=[[],['probe','probe','probe']]
 for(const roll of [0,.4,0]) {
   assert.ok(play(memory,1,'probe',()=>roll))
   if(roll===0 && memory.hands[1].length===2)
     assert.equal(computerMove(boardView(memory,1),rng(3)),'probe')
 }
 assert.deepEqual(boardView(memory,0).priorHints,[])
 assert.deepEqual(boardView(memory,null).priorHints,[])
 assert.equal(boardView(memory,1).priorHints.length,1,'a repeated phone slot must not count twice')
 assert.equal(computerMove(boardView(memory,1),rng(3)),'self','both live slots are accounted for')
 assert.ok(play(memory,1,'self',rng(3)))
 assert.equal(computerMove(boardView(memory,1),rng(3)),'opponent')
 assert.ok(play(memory,1,'opponent',rng(3)))
 assert.deepEqual(boardView(memory,1).priorHints,[{index:0,live:true}])
 memory.turn=1
 assert.equal(computerMove(boardView(memory,1),rng(3)),'opponent')
 assert.ok(play(memory,1,'opponent',rng(3)))
 assert.deepEqual(boardView(memory,1).priorHints,[])
 const last=structuredClone(b)
 last.hp=[3,1]
 last.deck=[true]
 last.hands=[[],['invert']]
 for(const move of ['invert','self']) {
   assert.equal(computerMove(boardView(last,1),rng(4)),move)
   assert.ok(play(last,1,move,rng(4)))
 }
 assert.equal(last.turn,1)
 assert.equal(last.round,2)
 assert.equal(last.hp[1],1)
 const two=structuredClone(b)
 two.deck=[true,false]
 two.hands=[[],['lens','probe']]
 assert.equal(computerMove(boardView(two,1),rng(3)),'probe','preserve the lens when a phone solves both slots')
 const chain=structuredClone(b)
 chain.deck=[true,true,true]
 chain.hands=[[],['cuffs','cuffs','serum']]
 for(const step of ['cuffs','opponent','cuffs','opponent','opponent']) {
   assert.equal(computerMove(boardView(chain,1),rng(3)),step)
   assert.ok(play(chain,1,step,rng(4)))
 }
 assert.equal(chain.series.wins[1],1)
 // 电话确认第 3 发是实弹。前两发未知时先保留加倍，不管哪种顺序都能赢。
 for(const first of [false,true]) {
   const forced=structuredClone(b)
   forced.hp=[2,1]
   forced.deck=[first,!first,true]
   forced.hints=[null,{index:2,live:true}]
   forced.hands=[['steal'],['cuffs','barrel']]
   const actions=[]
   while(!forced.series.wins[1] && actions.length<6) {
     assert.equal(forced.turn,1)
     const action=computerMove(boardView(forced,1),rng(5))
     actions.push(action)
     assert.ok(play(forced,1,action,rng(6)))
   }
   assert.deepEqual(actions.slice(0,2),['cuffs','opponent'])
   assert.equal(forced.series.wins[1],1)
 }
 const combo=structuredClone(b)
 combo.deck=[false,true]
 combo.hands=[[],['invert','cuffs','barrel']]
 combo.hints=[null,{index:1,live:true}]
 for(const step of ['cuffs','invert','barrel','opponent','opponent']) {
   assert.equal(computerMove(boardView(combo,1),rng(3)),step)
   assert.ok(play(combo,1,step,rng(4)))
 }
 assert.equal(combo.series.wins[1],1)
 b.hands=[[],['barrel','invert']]
 const twin=structuredClone(b)
 twin.deck=[false,true,true]
 assert.equal(computerMove(boardView(b,1),rng(3)),computerMove(boardView(twin,1),rng(3)),'hidden order cannot affect the plan')
}
for(const profile of AI_LEVELS) {
 testSeriesDecisions(profile.id)
 const b=startBoard(rng(21));delete b.series;b.turn=0;b.hands=[['lens','break','double'],['lens','ward','swap']];b.reading[0]=null
 b.traps[1]={card:'mirage',turns:2,preset:true}
 const twin=structuredClone(b);twin.deck.reverse();twin.hands[1]=['heal','pawn','pass'];twin.traps[1]={card:'puppet',turns:2,preset:null}
 const view=boardView(b,0),before=structuredClone(view)
 assert.deepEqual(boardView(twin,0),view)
 assert.equal(computerMove(view,rng(42),profile.id),computerMove(boardView(twin,0),rng(42),profile.id))
 assert.deepEqual(view,before,'search cannot mutate a delivered view')
 const lethal=startBoard(rng(21));delete lethal.series;lethal.turn=0;lethal.hp=[1,1];lethal.hands[0]=['break'];lethal.reading[0]=true
 lethal.deck=[true,false];lethal.traps[1]={card:'puppet',turns:2,preset:null}
 if(profile.tactical) assert.equal(computerMove(boardView(lethal,0),rng(12),profile.id),'break','advanced AI secures a lethal hit against a possible damage trap')
}
console.log('Passed all AI levels: private-world invariance, immutable views and advanced trap-safe lethal planning.')
const pairs=Number(process.env.AI_TEST_PAIRS||60)
assert.ok(Number.isInteger(pairs)&&pairs>0)
for(const level of AI_LEVELS.slice(1)) {
 let wins=0,total=0,ms=0
 for(let seed=1;seed<=pairs;seed++)for(const seat of [0,1]){
  const deal=rng(seed*2654435761),think=rng(seed^0xff123),base=rng(seed^0xabc123),b=startBoard(deal,level.id,seat)
  let steps=0
  while(b.winner===null&&steps++<300){const s=b.turn,t=Date.now();const m=computerMove(boardView(b,s),s===seat?think:base,s===seat?level.id:'keeper');ms=Math.max(ms,Date.now()-t);if(!play(b,s,m,deal))throw Error('illegal')}
  if(b.winner===null)throw Error('unfinished')
  assert.ok(b.hp.every(h=>h>=0&&h<=b.series.maxHp))
  assert.equal(b.series.wins[b.winner],2)
  total++;wins+=b.winner===seat
 }
 console.log(level.id,{wins,total,maxMs:ms})
}
