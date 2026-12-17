// Matched, deterministic stress tests. The probe simulates each legal play once.
// Its scores compare builds under the same policy; they aren't human win rates.
import assert from 'node:assert/strict'
import {recipes,cardIds,incoming,canRemove,act,create,eventAllowed,playable,cards,relics,card,actualCost} from '../public/ascent/game.js'
import {keepers} from '../public/ascent/keepers.js'
import {upgraded,builds,schoolOf} from '../public/ascent/expansion.js'
import {availableRooms} from '../public/ascent/routes.js'

const buildRoles=['gambler','berserker','alchemist','magician','sentinel','magician','gambler','pact']
const runs=Number(process.env.ASCENT_SAMPLES||16)
const decks=[
  [2,3,14,15,41,42,43,46],[25,16,21,47,48,49,50,51],[30,31,54,55,56,57,58,60],
  [4,12,13,37,61,62,63,66],[1,20,33,68,69,70,72,74],[26,32,75,76,77,78,79,81],
  [82,83,84,85,86,87,88,19],[89,90,91,92,94,95,96,97],
]
const all=decks.map(d=>[100,0,101,1,1,6,...d])
const neutral=process.env.ASCENT_MIX?[100,5,76,87,82,96,1,101,2,3,4,12,33]:[100,0,0,1,101,1,2,4,10,12,33,37,57]
const lost=s=>s.phase==='lost'
function value(s){
  if(lost(s))return -10000
  if(s.phase!=='battle')return 10000+s.hp
  const f=s.fight
  return s.hp*1.4-incoming(s)*1.18-f.hp-f.armor*.38+f.energy*2.35+f.hand.length*.72+
    Math.min(25,f.poison)*2.4+f.str*4+f.mark*2+f.weak*2+f.reserve*4+f.fix*2.2+f.double*8+
    f.discount*2+f.installment*4+f.lucky+f.fortune*2+f.painPower+f.forge*2+f.pact*2+f.scrap*2+f.whirl+f.profit
}
function choose(s){
  let best=-3,pick=-1
  const tried=new Set()
  for(const [i,id] of s.fight.hand.entries()){
    if(tried.has(id)||!playable(s,id))continue
    tried.add(id)
    const t={...s,log:[],items:[...s.items],trophies:[...s.trophies],fight:structuredClone(s.fight)}
    act(t,'play',i)
    const cost=actualCost(s,id)
    const score=(value(t)-value(s))/(1+(cost==='X'?s.fight.energy:cost)*.34)
    if(score>best){best=score;pick=i}
  }
  return pick
}
let maxPlays=0,maxTurn=0
function fight(s){
  const hp=s.hp,max=s.fight.max
  const f=s.fight
  for(let step=0;s.phase==='battle'&&step<400;step++){
    const i=choose(s)
    if(i<0)act(s,'end');else act(s,'play',i)
    maxPlays=Math.max(maxPlays,f.used)
    maxTurn=Math.max(maxTurn,f.turn)
    assert.ok(Number.isFinite(f.hp)&&f.energy>=0&&f.block>=0&&f.hand.length<=12&&s.hp>=0&&s.hp<=s.max&&s.cash>=0)
  }
  assert.notEqual(s.phase,'battle','stalled '+JSON.stringify(s.room))
  return {win:Number(!lost(s)),score:Math.round((hp-s.hp)*-1+100*(1-f.hp/max)),turns:f.turn}
}
const init=(seed,deck,role='gambler')=>{
  const s=create(Math.imul(seed+577,2654435761)>>>0,role,0,0,false,1)
  s.cash=55;s.deck=deck.map(id=>card(id).owner&&card(id).owner!==role&&card(id).partner!==role?0:id)
  return s
}
const mean=values=>Math.round(values.reduce((n,m)=>n+m,0)/values.length*10)/10
const stats=arr=>[mean(arr.map(v=>100*v.win)),mean(arr.map(v=>v.score)),mean(arr.map(v=>v.turns))]
function report(label,rows){
  const rates=rows.map(r=>r[1])
  console.log(label,'win range',Math.min(...rates),Math.max(...rates))
  const sorted=rows.sort((a,b)=>a[2]-b[2])
  console.log(label,'lowest / highest [name, win%, score, turns]',JSON.stringify(sorted.length<=10?sorted:[...sorted.slice(0,5),...sorted.slice(-5)]))
}
if(process.env.ASCENT_FUSIONS){
  for(const [a,b,out] of recipes){
    const rates=[]
    for(const added of [[a,b],[out]]){
      const trials=[]
      for(const k of keepers)for(let seed=0;seed<runs;seed++){
        const s=init(seed+Number(process.env.ASCENT_OFFSET||0),[...(process.env.ASCENT_POISON?all[2]:neutral),...added],card(out).owner||'alchemist')
        s.max=72
        s.hp=48
        s.floor=20
        s.route[19]=[{kind:'boss',keeper:k.id,id:14+k.id}]
        act(s,'enter')
        trials.push(fight(s))
      }
      rates.push(stats(trials)[0])
    }
    console.log(card(out).name,runs*keepers.length,...rates)
  }
  process.exit(0)
}
if(process.env.ASCENT_CURSES){
  const candidates=[[],[96],[97],[98],[99],[96,97],[98,99],[96,97,98,99]]
  for(const [name,deck] of [['通用',neutral],...all.map((d,i)=>[builds[i],i===7?d.slice(0,-2):d])]){
    for(const added of candidates){
      const trials=[]
      for(let seed=0;seed<runs;seed++)for(const k of keepers){
        const s=init(seed+Number(process.env.ASCENT_OFFSET||100),[...deck,...added],buildRoles[builds.indexOf(name)])
        s.hp=48;s.floor=20
        s.route[19]=[{kind:'boss',keeper:k.id,id:14+k.id}]
        act(s,'enter')
        trials.push(fight(s))
      }
      console.log(name,added.join('+')||'无',trials.length,stats(trials))
    }
  }
  process.exit(0)
}
const bosses=keepers.map(()=>[]),groups=all.map(()=>[])
for(const k of keepers)for(const [i,deck] of all.entries())for(let seed=0;seed<runs;seed++){
  const s=init(seed+Number(process.env.ASCENT_OFFSET||0),deck,buildRoles[i])
  s.hp=48
  s.floor=20
  s.route[19]=[{kind:'boss',keeper:k.id,id:14+k.id}]
  act(s,'enter')
  const result=fight(s)
  bosses[k.id].push(result)
  groups[i].push(result)
}
report('Boss matchup',bosses.map((arr,i)=>[keepers[i].name,...stats(arr)]))
report('Deck matchup',groups.map((arr,i)=>[builds[i],...stats(arr)]))
if(process.env.ASCENT_MATCHUPS){
  for(const count of [0,1,2,3,4]){
    const trials=[]
    for(const k of keepers)for(let seed=0;seed<runs;seed++){
      const s=init(seed+Number(process.env.ASCENT_OFFSET||0),[...all[7].slice(0,-2),...[96,97,98,99].slice(0,count)],'pact')
      s.hp=48;s.floor=20
      s.route[19]=[{kind:'boss',keeper:k.id,id:14+k.id}]
      act(s,'enter')
      trials.push(fight(s))
    }
    console.log('Curse count',count,trials.length,stats(trials))
  }
  process.exit(0)
}
function compare(pool,category){
  return pool.map((e,i)=>{
    const trials=[]
    for(let seed=0;seed<runs*4;seed++){
      // 狂战士专属牌必须在可使用血怒的职业上测，混合牌组也只取本职业能用的牌。
      const role=category==='card'&&card(cardIds[i]).owner||'gambler'
      const s=init(seed,neutral.map(id=>card(id).owner&&card(id).owner!==role?0:id),role)
      if(category==='card'){
        s.deck.push(cardIds[i])
        assert.ok(s.deck.every(id=>!card(id).owner||card(id).owner===role))
      }
      if(category==='relic'&&i>0)s.items.push(i)
      if(category==='gift')s.trophies.push(i)
      s.cash=[0,25,55,100][seed%4]
      s.hp=52
      s.floor=10
      act(s,'enter')
      trials.push(fight(s))
    }
    return [e.item||e[0],...stats(trials)]
  })
}
report('Card vs 52D',compare(cards,'card'))
report('Relic vs 52D',compare(relics,'relic'))
report('Gift vs 52D',compare(keepers,'gift'))
const totals=builds.map((school,idx)=>{
  let passed=0,second=0,win=0,final=0
  for(let seed=0;seed<runs*8;seed++){
    const s=create(Math.imul(seed+986,2654435761)>>>0,buildRoles[idx])
    const weight=id=>Number(schoolOf(id)===school)*6+Number(card(id).rarity==='稀有')*2+Number(card(id).cost===0)
    for(let n=0;n<200&&!['lost','won'].includes(s.phase);n++){
      switch(s.phase){
        case 'awakening':act(s,'awaken',seed%3);break
        case 'thief':act(s,'leave');break
        case 'route':{
          const options=availableRooms(s)
          const event=s.floor%10!==3&&seed%2?options.find(i=>s.route[s.floor-1][i].kind==='event'):undefined
          act(s,'enter',event??options[0]);break
        }
        case 'battle':fight(s);break
        case 'shop':{
          act(s,'buy',3)
          if(s.hp<=s.max-15)act(s,'buy',4)
          for(let i=0;i<3;i++)if(weight(s.stock[i].id)>=6)act(s,'buy',i)
          act(s,'leave')
          break
        }
        case 'reward':{
          const best=Math.max(...s.offer.map(weight))
          if(best>=2||s.deck.length<12||s.items.includes(29))act(s,'take',s.offer.findIndex(id=>weight(id)===best))
          else act(s,'skip')
          break
        }
        case 'pass':
          if(s.floor===10)passed++
          if(s.floor===20)second++
          act(s,'ascend');break
        case 'event':act(s,eventAllowed(s,0)||eventAllowed(s,1)?'event':'leave',eventAllowed(s,0)&&seed%3===0?0:eventAllowed(s,1)?1:0);break
        case 'rest':act(s,s.hp>s.max-17&&s.deck.some(id=>!upgraded(id))?'upgrade':'rest');break
        case 'upgrade':act(s,'choose',s.deck.findIndex(id=>!upgraded(id)));break
        case 'remove':act(s,'choose',s.deck.findIndex((_,i)=>canRemove(s,i)));break
        case 'risk':act(s,'leave');break
        case 'duplicate':act(s,'skip');break
        default:assert.fail(s.phase)
      }
    }
    assert.ok(['lost','won'].includes(s.phase))
    if(s.phase==='won'){win++;if(s.floor===31)final++}
  }
  return [school,passed,second,win,final]
})
console.log('Runs per preference',runs*8,'[school, chapter 1, chapter 2, win incl hidden, hidden win]',JSON.stringify(totals),{maxPlays,maxTurn})
