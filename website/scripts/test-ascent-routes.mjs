import assert from 'node:assert/strict'
import {act,create,restore} from '../public/ascent/game.js'
import {routeSheet} from '../public/ascent/illustrated.js'
import {availableRooms,branchHighlights,branchLoad,chapterMap,enterRoute,mapTrails,roomLinks,routeVersion} from '../public/ascent/routes.js'

const editions=new Set()
for(let seed=0;seed<100;seed++){
  const run=create(seed)
  assert.equal(run.mapVersion,routeVersion)
  const baseline=create(seed,'gambler',0,0,false,1)
  assert.equal(run.seed,baseline.seed,'drawing the branch layout does not spend combat randomness')
  for(const start of [0,10,20]){
    if(start){run.phase='pass';run.floor=start;act(run,'ascend')}
    const rows=run.route.slice(start,start+10)
    editions.add(rows.map(row=>row.map(room=>room.kind).join(' ')).join('/'))
    assert.equal(rows.at(-1).length,1)
    assert.equal(rows.at(-1)[0].kind,'boss')
    assert.equal(rows[0].length,2)
    assert.ok(rows.every(row=>row.length<=3))
    assert.deepEqual(rows.slice(-3).map(row=>row.length),[2,2,1])
    assert.ok(rows[8].every(room=>room.kind==='rest'))
    if(!start)assert.ok(rows.slice(0,5).every(row=>row.length===2&&row.every(room=>room.kind!=='elite')))
    for(let row=0;row<9;row++){
      assert.ok(rows[row].every(room=>room.next.length>=1&&room.next.length<=2))
      assert.ok(rows[row+1].every((_,i)=>rows[row].filter(room=>room.next.includes(i)).length<=2))
    }
    const reach=(floor,index)=>floor===start+10?[[index]]:
      roomLinks(run,floor,index).flatMap(next=>reach(floor+1,next).map(path=>[index,...path]))
    const [left,right]=rows[0].map((_,index)=>reach(start+1,index))
    for(const paths of [left,right]){
      assert.ok(paths.length>=1&&paths.length<=2)
      for(const path of paths){
        assert.equal(path.length,10)
        assert.equal(path.at(-1),0)
      }
    }
    for(let row=0;row<9;row++)for(const a of left)for(const b of right){
      assert.notEqual(a[row],b[row],'separate entrances share only the chapter boss')
    }
    const features=new Set([...left,...right].map(path=>path.map((i,row)=>rows[row][i].kind).join(',')))
    assert.ok(features.size>=2)
    for(const path of [...left,...right]){
      assert.ok(path.some((i,row)=>rows[row][i].kind==='rest')||path.some((i,row)=>rows[row][i].kind==='shop'))
    }
    if(start){
      assert.ok(left.some(path=>rows[2][path[2]].trial))
      assert.ok(left.some(path=>!rows[2][path[2]].trial))
      assert.ok(right.every(path=>rows[2][path[2]].trial))
    }
  }
  run.phase='pass';run.floor=30;act(run,'ascend')
  assert.deepEqual(availableRooms(run),[0])
  assert.equal(run.route[30][0].id,13)
}
assert.ok(editions.size>30)
{
  const run=create(1638577082)
  const trails=mapTrails(run)
  assert.deepEqual(trails[0].nodes.map(node=>node.options),[[0],[1]])
  for(const row of trails.slice(0,-1))assert.ok(row.edges.every(edge=>edge.options.length===1))
  assert.deepEqual(trails.at(-1).nodes[0].options,[0,1])
  const edges=trails[0].edges
  for(const edge of edges){
    assert.ok(trails[0].nodes.some(node=>node.x===edge.from&&node.dy===edge.fromY))
    assert.ok(trails[1].nodes.some(node=>node.x===edge.to&&node.dy===edge.toY))
  }
  assert.notEqual(trails[0].nodes[0].dy,trails[0].nodes[1].dy)
  const routes=branchHighlights(run,0)
  assert.ok(routes.some(room=>room.label==='篝火'))
  assert.ok(branchLoad(run,0).every(([min,max])=>min>=0&&max>=min))
  act(run,'enter',0)
  run.fight.hp=1;run.fight.armor=0;run.fight.hand=[0]
  act(run,'play');act(run,'skip')
  assert.equal(run.floor,2)
  assert.deepEqual(availableRooms(run),[0])
  const saved=restore(JSON.parse(JSON.stringify(run)))
  assert.deepEqual(availableRooms(saved),[0])
  const before=structuredClone(saved)
  act(saved,'enter',1)
  assert.deepEqual(saved,before,'jumping to a different branch changes neither state nor RNG')
  assert.equal(chapterMap(saved)[0].nodes[0].state,'visited')
  assert.equal(chapterMap(saved)[1].nodes[1].state,'blocked')
  assert.equal(chapterMap(saved).at(-1).nodes[0].state,'future')
  const selected=mapTrails(saved)
  assert.deepEqual(selected.at(-1).nodes[0].options,[0])
  assert.ok(selected[0].edges.some(edge=>edge.state==='taken'))
  assert.ok(selected[1].edges.some(edge=>edge.state==='blocked'))
  act(saved,'enter',0)
  assert.deepEqual(saved.routeVisits,[0,0])
  saved.floor=3
  assert.deepEqual(availableRooms(saved),[0])
  assert.equal(enterRoute(saved,1),false)
}
{
  const a=create(52),b=create(52)
  a.seed+=991;b.seed+=8391
  for(const run of [a,b]){run.phase='pass';run.floor=10;act(run,'ascend')}
  assert.deepEqual(a.route,b.route,'chapter map uses the starting seed regardless of battle rolls')
  const old=create(52,'gambler',0,0,false,1)
  const copy=restore(JSON.parse(JSON.stringify(old)))
  assert.equal(copy.mapVersion,undefined)
  assert.match(routeSheet(copy),/<path class="open" d="M/)
  assert.match(routeSheet(copy),/旧路线 · 每层任选/)
  copy.floor=2
  assert.equal(availableRooms(copy).length,copy.route[1].length)
  const previous=create(52,'gambler',0,0,false,2)
  previous.routeVisits=[0,0]
  previous.floor=3
  assert.deepEqual(availableRooms(restore(JSON.parse(JSON.stringify(previous)))),[0,1])
}
console.log('300 chapter maps, three-node/two-edge cap, visible trail endpoints, seeded rooms, both seal choices, and compatible saves passed.')
