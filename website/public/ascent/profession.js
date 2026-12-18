import {inverted,detach,hasTrait} from './ascension.js'
import {materials,spirits} from './careers.js'
import {battleEvent} from './combat-events.js'

export function professionState(){
  return {stance:0,thorn:0,sleeve:[],mix:[],debts:[],army:[],souls:1,dead:0}
}
function direct(f,n){f.hp=Math.max(0,f.hp-n)}
export function infuse(s,kind,count=1){
  const f=s.fight
  for(let i=0;i<count;i++){
    f.mix.push(kind)
    battleEvent(s,'ingredient',{kind})
    if(f.mix.length<3)continue
    const batch=f.mix.splice(0)
    const [poison,fire,ice]=materials.map((_,id)=>batch.filter(x=>x===id).length)
    f.poison+=poison
    if(s.awake==='腐化'){
      f.poison++
      if(poison&&!f.corroded){f.poison+=2;f.corroded=true}
    }
    if(f.fortune&&f.fortuneProcs<3){f.poison+=f.fortune;f.fortuneProcs++}
    direct(f,fire*3+(fire&&s.awake==='焰心'?4:0))
    f.block+=ice*2
    if(ice===1&&s.awake==='初雪'){f.block++;f.bonusDraw++}
    if(poison&&fire){const n=Math.min(8,f.poison);direct(f,Math.ceil(1.5*n));f.poison-=n}
    if(fire&&ice&&!f.steam){f.steam=true;f.weak=Math.max(f.weak,1)}
    if(ice===3&&!f.frozen){f.stun=true;f.frozen=true}
    if(fire===3)direct(f,6)
    if(inverted(s,'alchemist')){
      f.poison+=Math.floor(poison/2)
      direct(f,Math.floor(fire*1.5))
      f.block+=ice
      f.backlash=(f.backlash||0)+1
    }
    s.log.unshift('蒸馏 · '+batch.map(k=>materials[k]).join(' + '))
    battleEvent(s,'brew',{batch})
  }
}
export function summon(s,kind,count=1){
  const f=s.fight
  while(count-->0&&f.army.length<3){
    f.army.push({kind,life:2})
    battleEvent(s,'summon',{kind,index:f.army.length-1})
  }
}
function die(s,i){
  const f=s.fight
  const [unit]=f.army.splice(i,1)
  f.souls=Math.min(9,f.souls+1)
  f.dead++
  if(hasTrait(f,'噬魂')&&!f.triggered.feast){f.hp=Math.min(f.max,f.hp+3);f.triggered.feast=true}
  const times=inverted(s,'reaper')?2:1
  if(unit.kind===0)direct(f,times)
  if(unit.kind===1)f.poison+=times
  if(unit.kind===2)f.block+=3*times
  if(s.awake==='安息')f.block+=3
  if(s.awake==='挽歌')direct(f,4)
  battleEvent(s,'expire',{index:i,kind:unit.kind})
}
export function followers(s){
  const f=s.fight
  for(let i=f.army.length-1;i>=0;i--){
    const unit=f.army[i]
    if(unit.kind===0)direct(f,s.awake==='白骨军团'?5:1)
    if(unit.kind===1)direct(f,1)
    if(unit.kind===2)f.block+=3
    unit.life--
    battleEvent(s,'follower',{index:i,kind:unit.kind})
    if(!unit.life)die(s,i)
  }
  if(s.gift===6){direct(f,2);battleEvent(s,'follower',{kind:3})}
}
function retrieve(s,i){
  const f=s.fight
  if(!f.sleeve[i]||f.hand.length>=12)return
  const [slot]=f.sleeve.splice(i,1)
  if(inverted(s,'magician')&&!f.triggered.freeSleeve){f.freeIndex=f.hand.length;f.triggered.freeSleeve=true}
  f.hand.push(slot.id)
  battleEvent(s,'retrieve',{id:slot.id,index:i})
  if(slot.knife)f.discount++
  if(slot.turn<f.turn&&!f.triggered.returned){
    f.discount++
    f.triggered.returned=true
    if(s.awake==='千面')f.block+=s.inverse?5:3
  }
}
export function borrow(s,n){
  const f=s.fight
  f.debts.push({due:f.turn+(inverted(s,'pact')?1:2),n})
  if(s.awake==='收债人'&&!f.triggered.borrow){direct(f,9);f.triggered.borrow=true}
  battleEvent(s,'contract')
}
export function jobAction(s,action,i,card){
  const f=s.fight
  if(!Number.isInteger(i)||i<0||f.used>=24)return false
  if(s.role==='magician'){
    if(action==='stashCard'&&f.hand[i]!=null&&f.sleeve.length<3&&f.stashed<(s.awake==='千面'?2:1)){
      const [id]=detach(f,i)
      f.sleeve.push({id,turn:f.turn,knife:card(id).name.startsWith('飞刀')})
      battleEvent(s,'stash',{id,index:i})
      if(!f.stashed&&f.sealed!==84&&s.items.includes(84))f.block++
      f.stashed++
    }else if(action==='retrieve')retrieve(s,i)
    else return false
    return true
  }
  if(f.jobUsed)return false
  if(s.role==='sentinel'&&action==='stance'&&i<3&&i!==f.stance)f.stance=i
  else if(s.role==='alchemist'&&action==='mix'&&i<3)infuse(s,i)
  else if(s.role==='pact'&&action==='borrow'&&f.energy+f.paid<10){f.energy+=s.inverse?2:1;borrow(s,2)}
  else if(s.role==='pact'&&action==='redeem'&&f.haunts.length&&f.energy){
    f.energy--;f.paid++;f.haunts.shift();direct(f,9)
  }else if(s.role==='reaper'&&action==='summon'&&i<spirits.length&&f.souls&&f.army.length<3){
    if(s.inverse)f.backlash=1
    f.souls--;summon(s,i)
  }else if(s.role==='reaper'&&action==='bury'&&f.army[i])die(s,i)
  else return false
  f.jobUsed=true
  return true
}
export function careerEffect(s,effects,value,{draw,charge,heal,receive,bleed,gainFury,hexCount,discard}){
  const f=s.fight
  let damage=0
  for(const [verb,amount] of Object.entries(effects)){
    const n=amount==='#'?value:amount
    switch(verb){
      case 'strike':damage+=n;break
      case 'guard':f.block+=n;break
      case 'draw':draw(s,n);break
      case 'power':f.str+=n;break
      case 'energy':f.energy+=n;break
      case 'fury':gainFury(s,n);break
      case 'bleed':bleed(s,n);break
      case 'heal':heal(s,n);break
      case 'sacrifice':{
        const lost=s.hp-1
        if(lost){bleed(s,lost);f.block+=lost}
        f.redPower+=n
        break
      }
      case 'rageHit':damage+=n+f.fury;break
      case 'lowHit':damage+=n*(s.hp*2<=s.max?2:1);break
      case 'command':{
        if(!f.stance)f.block+=n
        else if(f.stance===1)f.thorn+=n
        else {const used=Math.min(f.block,n);f.block-=used;damage+=2*used}
        break
      }
      case 'thorn':f.thorn+=n;break
      case 'keep':f.retain=Math.max(f.retain,n);break
      case 'shieldHit':damage+=n+Math.floor(f.block/2);break
      case 'flame':infuse(s,1,n);break
      case 'ice':infuse(s,2,n);break
      case 'toxin':charge(s,n);break
      case 'brew':damage+=n+3*f.mix.length;break
      case 'debt':borrow(s,n);break
      case 'waive':if(f.debts.length&&(f.debts[0].n-=n)<=0)f.debts.shift();break
      case 'curse':receive(s,96);f.extraHex=(f.extraHex||0)+1;break
      case 'hexHit':damage+=n+3*Math.min(3,hexCount(s));break
      case 'transfer':if(f.haunts.length){f.haunts.shift();damage+=n}break
      case 'pitch':discard(s,n);break
      case 'sleeveHit':damage+=n+4*f.sleeve.length;break
      case 'returnAll':while(f.sleeve.length&&f.hand.length<12)retrieve(s,0);f.discount+=n;break
      case 'discount':f.discount+=n;break
      case 'combo':damage+=n+Math.min(12,2*f.used);break
      case 'soul':f.souls=Math.min(9,f.souls+n);break
      case 'bone':summon(s,0,n);break
      case 'ghost':summon(s,1,n);break
      case 'golem':summon(s,2,n);break
      case 'bury':if(f.army.length){die(s,0);damage+=n}break
      case 'army':damage+=n+3*f.army.length;break
      case 'requiem':damage+=n+Math.min(16,2*f.dead);break
      default:throw Error('未知职业效果 '+verb)
    }
    if(!s.hp)break
  }
  return damage
}
