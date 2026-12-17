import {hash,sideRoom} from './ascension.js'

export const routeVersion=3
export const supportedMapVersion=version=>version===1||version===2||version===routeVersion
export const hasBranches=run=>run.mapVersion===2||run.mapVersion===routeVersion
const indices=rooms=>rooms?.map((_,index)=>index)||[]

export function availableRooms(run){
  const row=run.route[run.floor-1]
  if(!hasBranches(run)||run.floor%10===1)return indices(row)
  const previous=run.route[run.floor-2]?.[run.routeVisits[run.floor-2]]
  return previous?.next?.filter(index=>row[index])??[]
}

export function enterRoute(run,index){
  if(!availableRooms(run).includes(index))return false
  if(hasBranches(run))run.routeVisits[run.floor-1]=index
  return true
}

// Ascent moves upward through one-way branches. Lanes split at marked floors and
// share only the chapter boss. A separate hash leaves battle randomness alone.
export function branchChapter(run,start,numberOfEvents){
  const first=start===0
  const mirrored=hash(run.initialSeed,start+1,193)%2===1
  const swap=hash(run.initialSeed,start+1,197)%2===1
  const base=run.route.slice(start,start+10)
  const fight=(row,lane)=>({kind:'fight',id:(first?0:start===10?62:76)+hash(run.initialSeed,start+row+1,223+lane)%(first?8:14)})
  const event=(row,lane)=>base[row].find(room=>room.kind==='event')||{kind:'event',id:hash(run.initialSeed,start+row+1,251+lane)%numberOfEvents}
  const elite=(row,lane)=>base[row].find(room=>room.kind==='elite')||{kind:'elite',id:8+hash(run.initialSeed,start+row+1,263+lane)%3}
  const rest={kind:'rest'},shop={kind:'shop'}
  const hazard=row=>base[row].find(room=>!['fight','boss','shop','event','rest'].includes(room.kind)||room.special)||sideRoom(run.initialSeed,start+row+1)
  let rows=first?[
    base[0],
    [fight(1,0),hazard(1)],
    [elite(2,0),event(2,1),shop],
    [swap?fight(3,0):rest,swap?rest:fight(3,1),shop],
    [base[4][0],base[4][0],base[4][0]],
    [fight(5,0),base[5].find(room=>room.kind==='thief')||event(5,1),fight(5,2)],
    [fight(6,0),event(6,1),base[6][2]||elite(6,2),hazard(6)],
    [shop,elite(7,1),fight(7,2),event(7,3)],
    [rest,shop,swap?rest:fight(8,2),swap?fight(8,3):rest],
    base[9],
  ]:[
    [base[0][0],base[0][0]],
    [fight(1,0),event(1,1)],
    [base[2][0],event(2,1),event(2,2),base[2][0]],
    [swap?shop:rest,fight(3,1),rest,swap?rest:shop],
    Array(4).fill(base[4][0]),
    [fight(5,0),shop,event(5,2),fight(5,3)],
    [elite(6,0),rest,shop,hazard(6)],
    Array(4).fill(base[7][0]),
    [shop,rest,swap?shop:rest,swap?rest:shop],
    base[9],
  ]
  if(run.mapVersion===routeVersion){
    // The lower floors build the deck. The upper forks trade more combat or a side room
    // against supplies, and the last camp gives each lane a chance to prepare for the boss.
    const pick=(row,lane,...options)=>options[hash(run.initialSeed,start+row+1,281+lane)%options.length]
    const unknown=(row,lane)=>({kind:'event',id:(hash(run.initialSeed,start+row+1,277)+lane*11)%numberOfEvents})
    if(first)rows=[
      base[0],
      [fight(1,0),pick(1,1,unknown(1,1),fight(1,1))],
      [fight(2,0),pick(2,1,unknown(2,1),shop)],
      [swap?fight(3,0):rest,swap?rest:fight(3,1)],
      [base[4][0],base[4][0]],
      [shop,base[5].find(room=>room.kind==='thief')||pick(5,1,fight(5,1),unknown(5,1))],
      [pick(6,0,fight(6,0),unknown(6,0)),base[6][2]||elite(6,1),hazard(6)],
      [pick(7,0,unknown(7,0),elite(7,0)),pick(7,1,shop,unknown(7,1))],
      [rest,rest],
      base[9],
    ]
    else rows=[
      [base[0][0],base[0][0]],
      [fight(1,0),pick(1,1,fight(1,1),unknown(1,1))],
      [base[2][0],unknown(2,1),base[2][0]],
      [swap?shop:rest,swap?rest:fight(3,1),swap?rest:shop],
      [base[4][0],base[4][0]],
      [pick(5,0,fight(5,0),unknown(5,0)),pick(5,1,shop,fight(5,1))],
      [pick(6,0,elite(6,0),unknown(6,0)),rest,hazard(6)],
      [base[7][0],base[7][0]],
      [rest,rest],
      base[9],
    ]
  }
  const positions={1:[50],2:[27,74],3:[18,45,74],4:[18,41,64,87]}
  const chapter=rows.map((rooms,row)=>rooms.map((room,index)=>{
    const lane=positions[rooms.length][index]
    const nextRow=rows[row+1]
    let next
    if(!nextRow)next=[]
    else if(nextRow.length===1)next=[0]
    else if(run.mapVersion===2)next=row===1?(first?(index===0?[0,1]:[2]):[index*2,index*2+1]):first&&row===5&&index===2?[2,3]:[index]
    else if(!first&&row===1)next=index===0?[0,1]:[2]
    else if(!first&&row===3)next=[Number(index===2)]
    else if(row===5)next=index===0?[0]:[1,2]
    else if(row===6)next=[Number(index>0)]
    else next=[index]
    return {...room,lane:mirrored?100-lane:lane,next}
  }))
  run.route.splice(start,chapter.length,...chapter)
}

export function roomLinks(run,floor,index){
  const current=run.route[floor-1]?.[index],up=run.route[floor]
  if(!current||floor%10===0)return []
  return current.next??indices(up)
}

export function chapterMap(run){
  const start=Math.floor((run.floor-1)/10)*10
  const available=new Set(availableRooms(run))
  const rows=run.route.slice(start,start+10)
  return rows.map((rooms,row)=>{
    const floor=start+row+1
    const selected=run.routeVisits?.[floor-1]
    const nodes=rooms.map((room,index)=>{
      const x=room.lane??(rooms.length===1?50:19+68*index/(rooms.length-1))
      const swing=rooms.length===2?9:rooms.length===3?4:2
      const offset=rooms.length===1?0:hash(run.initialSeed,floor,313+index)%(swing*2+1)-swing+hash(run.initialSeed,floor,349)%11-5
      const dy=rooms.length===1?0:hash(run.initialSeed,floor,337+index)%25-12+(x<50?-4:4)
      return {room,index,x:x+offset,dy,
        state:floor<run.floor?(selected===index?'visited':selected==null?'past':'blocked'):
          available.has(index)?(floor===run.floor?'available':'future'):'blocked'}
    })
    if(floor>=run.floor){
      const next=nodes.flatMap(node=>available.has(node.index)?roomLinks(run,floor,node.index):[])
      available.clear()
      for(const index of next)available.add(index)
    }
    return {floor,nodes}
  })
}

export function mapTrails(run){
  const rows=chapterMap(run)
  let from=new Map()
  return rows.map(({floor,nodes},row)=>{
    if(floor===run.floor)from=new Map(nodes.filter(node=>node.state==='available').map(node=>[node.index,[node.index]]))
    const arrivals=new Map()
    const targets=rows[row+1]?.nodes||[]
    const edges=nodes.flatMap(node=>(hasBranches(run)?roomLinks(run,floor,node.index):[]).flatMap(index=>{
      const target=targets[index]
      if(!target)return []
      const options=from.get(node.index)??[]
      for(const option of options){
        const seen=arrivals.get(index)||[]
        if(!seen.includes(option))arrivals.set(index,[...seen,option])
      }
      const state=node.state==='visited'&&['visited','available'].includes(target.state)?'taken':
        node.state==='blocked'||target.state==='blocked'?'blocked':node.state==='available'?'active':'open'
      return [{from:node.x,to:target.x,fromY:node.dy,toY:target.dy,state,options}]
    }))
    const result={floor,nodes:nodes.map(node=>({...node,options:from.get(node.index)||[]})),edges}
    from=arrivals
    return result
  })
}

export function branchHighlights(run,index){
  const result=[]
  let reachable=[index]
  for(let floor=run.floor+1;floor%10!==1&&run.route[floor-1];floor++){
    reachable=[...new Set(reachable.flatMap(i=>roomLinks(run,floor-1,i)))]
    const rooms=reachable.map(i=>run.route[floor-1][i])
    for(const [kind,label] of [['rest','篝火'],['shop','夜市'],['elite','精英'],['trial','封印试炼']]){
      const count=rooms.filter(room=>kind==='trial'?room.trial:room.kind===kind).length
      if(count)result.push({floor,label,optional:count<rooms.length})
    }
  }
  // Keep the closest useful stop of each kind. The full map shows later stops.
  return result.filter(({label},i)=>!result.slice(0,i).some(item=>item.label===label))
}

export function branchLoad(run,index){
  const end=Math.ceil(run.floor/10)*10
  function count(floor,i){
    if(floor>=end)return [[0,0]]
    const next=run.route[floor]
    return roomLinks(run,floor,i).flatMap(j=>{
      const room=next[j],regular=Number(room.kind==='fight'),hard=Number(room.kind==='elite'||!!room.trial)
      return count(floor+1,j).map(([fights,elites])=>[fights+regular,elites+hard])
    })
  }
  const paths=count(run.floor,index)
  const ranges=[0,1].map(i=>[Math.min(...paths.map(path=>path[i])),Math.max(...paths.map(path=>path[i]))])
  return paths.length?ranges:[[0,0],[0,0]]
}
