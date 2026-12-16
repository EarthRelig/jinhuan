import assert from 'node:assert/strict'
import {roles,create,act,forecast,cardIds,card,playable,recipes} from '../public/ascent/game.js'
import {prediction,effects} from '../public/ascent/tactics.js'
import {layout,solvable} from '../public/dodge52/board.js'
for(const {id:role} of roles){
 const s=create(123,role)
 s.items.push(10,16,24)
 act(s,'enter',0)
 assert.ok(s.fight.block>=18&&s.fight.str>=1)
 Object.assign(s.fight,{mark:2,weak:1,armor:3,hp:999,max:999,double:1,energy:8,chips:10,poison:4,fix:0,scorch:2})
 assert.match(effects(s,true),/虚弱 1 回合/)
 assert.match(effects(s,false),/回火/)
 for(const id of cardIds.flatMap(id=>[id,id+100])){
  const copy=structuredClone(s)
  copy.fight.hand[0]=id
  if(!playable(copy,id))continue
  const before=structuredClone(copy)
  const options=forecast(copy,0)
  prediction(copy,0)
  assert.deepEqual(copy,before)
  act(copy,'play',0)
  assert.ok(options.some(x=>x.hit===999-copy.fight.hp&&x.guard===copy.fight.block-before.fight.block&&x.life===copy.hp-before.hp),card(id).name)
 }
}
for(const [i,[a,b,out]] of recipes.entries()){
 const s=create(1,card(out).owner);s.phase='rest';s.deck=[a,b,0,0,0]
 act(s,'fuse',i);assert.deepEqual(s.deck,[0,0,0,out]);assert.equal(s.floor,2)
}
for(const [w,h,n] of [[9,9,10],[16,16,40],[30,16,99],[30,20,145],[32,24,210],[36,24,260]]){
 const board=layout(w,h,n,w-1,17)
 assert.equal(board.length,w*h);assert.equal(board.filter(c=>c.mine).length,n)
 assert.deepEqual(board[w-1].around,[w-2,2*w-2,2*w-1]);assert.equal(board[w-1].num,0)
}
for(let i=0;i<144;i++)assert.ok(Array.from({length:100},(_,seed)=>seed).some(seed=>solvable(layout(12,12,24,i,seed),i,24)))
console.log('Card previews, state isolation, fusion, sets, board edges and logic starts passed')
for(let path=1;path<=8;path++){
 const s=create(3,'gambler',path)
 assert.equal(s.route[6][2].id,90)
 act(s,'enter',0)
 const f=s.fight
 s.borrowed=[30,25,26]
 f.hp=100;f.max=100;f.energy=10;f.hand=[1,0,9,30,27,25,26,4]
 if(path===1){f.block=24;act(s,'end');assert.equal(f.hp,97)}
 if(path===2){act(s,'play',3);assert.equal(f.poison,6)}
 if(path===3){f.attacks=2;assert.equal(forecast(s,1)[0].hit,8)}
 if(path===4){act(s,'play',4);assert.equal(f.block,3);assert.ok(f.stun);act(s,'end');assert.equal(f.weak,0)}
 if(path===5){act(s,'end');assert.equal(f.hp,98)}
 if(path===6){act(s,'play',6);assert.equal(f.block,10)}
 if(path===7){act(s,'play',5);assert.equal(f.block,1)}
 if(path===8)assert.equal(f.str,3)
}
{
 const s=create(7)
 act(s,'enter')
 const f=s.fight
 Object.assign(f,{hand:[0,100,2,1,152],hp:100,max:100,str:4,mark:1,fix:0,armor:0})
 const text=i=>prediction(s,i).replace(/<[^>]+>/g,'')
 assert.match(text(0),/伤 6 → 15 ↑/)
 assert.match(text(1),/伤 10 → 21 ↑/)
 assert.match(text(2),/伤 2～13 → 9～25 ↑/)
 f.armor=30
 assert.match(text(0),/伤 6 → 0 ↓/)
 f.block=27
 assert.match(text(3),/甲 6 → 1 ↓/)
 s.hp=20;f.turnHeal=5
 assert.match(text(4),/生命 7 → 1 ↓/)
}
{
 const {diceFace}=await import('../public/ascent/tactics.js')
 const {jackpotOdds}=await import('../public/ascent/game.js')
 const s=create(14)
 act(s,'enter')
 const f=s.fight
 Object.assign(f,{hand:[43],fix:0,hp:100,max:100,armor:0})
 const face=()=>diceFace(card(43),forecast(s,0),s)
 assert.match(face().details,/实扣 5 点　50%\n实扣 10 点　37.5%\n实扣 30 点　12.5%/)
 f.hp=12
 assert.match(face().caption,/斩杀 12.5%/)
 for(const raising of [false,true])for(const cup of [false,true])for(let fix=0;fix<=3;fix++){
   s.items=cup?[26]:[]
   Object.assign(f,{raising,fix})
   const options=forecast(s,0)
   const sum=rows=>rows.reduce((n,x)=>n+x.probability,0)
   assert.ok(Math.abs(sum(options)-1)<1e-8)
   assert.equal(Math.round(sum(options.filter(x=>!x.dice.includes('反')))*1000)/10,jackpotOdds(s))
   if(!cup)assert.equal((face().strip.match(/data-side="必"/g)||[]).length,Math.min(fix,raising?2:3))
 }
}
