// Presentation events are attached to one synchronous action, outside saves and replays.
const listeners=new WeakMap()

export function battleState(run){
  const f=run.fight
  if(!f)return null
  return {
    turn:f.turn, id:f.id, player:run.hp, playerMax:run.max, block:f.block,
    enemy:f.hp, enemyMax:f.max, armor:f.armor, poison:f.poison,
    energy:f.energy||0, paid:f.paid||0, chips:f.chips, fury:f.fury,
    souls:f.souls, army:f.army.map(unit=>({...unit})),
    hand:[...f.hand], draw:f.pile.length, discard:f.discard.length,
    haunts:f.haunts.length, stance:f.stance, mix:[...f.mix], sealed:f.sealed,
    debts:f.debts.map(debt=>({...debt})), sleeve:f.sleeve.length,
    str:f.str, power:f.power, weak:f.weak, mark:f.mark, stun:!!f.stun,
    fix:f.fix, raising:!!f.raising, rage:!!f.rage,
  }
}

export function battleEvent(run,type,detail={}){
  listeners.get(run)?.(type,detail)
}

export function captureBattle(run,perform){
  const start=battleState(run),events=[]
  listeners.set(run,(type,detail)=>{
    const state=battleState(run)
    if(state)events.push({type,detail,state})
  })
  try{perform()}finally{listeners.delete(run)}
  return {start,events,end:battleState(run)}
}
