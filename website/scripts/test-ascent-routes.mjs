import assert from 'node:assert/strict'
import {act,create,restore} from '../public/ascent/game.js'
import {availableRooms,branchHighlights,chapterMap,enterRoute,mapTrails,roomLinks,routeVersion} from '../public/ascent/routes.js'

for(let seed=0;seed<100;seed++){
  const run=create(seed)
  assert.equal(run.mapVersion,routeVersion)
  const baseline=create(seed,'gambler',0,0,false,1)
  assert.equal(run.seed,baseline.seed,'drawing the branch layout does not spend combat randomness')
  for(const start of [0,10,20]){
    if(start){run.phase='pass';run.floor=start;act(run,'ascend')}
    const rows=run.route.slice(start,start+10)
    assert.equal(rows.at(-1).length,1)
    assert.equal(rows.at(-1)[0].kind,'boss')
    assert.equal(rows[0].length,2)
    const reach=(floor,index)=>floor===start+10?[[index]]:
      roomLinks(run,floor,index).flatMap(next=>reach(floor+1,next).map(path=>[index,...path]))
    const [left,right]=rows[0].map((_,index)=>reach(start+1,index))
    for(const paths of [left,right]){
      assert.ok(paths.length>=2)
      for(const path of paths){
        assert.equal(path.length,10)
        assert.equal(path.at(-1),0)
      }
    }
    for(let row=0;row<9;row++)for(const a of left)for(const b of right){
      assert.notEqual(a[row],b[row],'separate entrances share only the chapter boss')
    }
    const features=new Set([...left,...right].map(path=>path.map((i,row)=>rows[row][i].kind).join(',')))
    assert.ok(features.size>2)
    for(const path of [...left,...right]){
      assert.ok(path.some((i,row)=>rows[row][i].kind==='rest')||path.some((i,row)=>rows[row][i].kind==='shop'))
    }
    if(start)for(const paths of [left,right]){
      assert.ok(paths.some(path=>rows[2][path[2]].trial))
      assert.ok(paths.some(path=>!rows[2][path[2]].trial))
    }
  }
  run.phase='pass';run.floor=30;act(run,'ascend')
  assert.deepEqual(availableRooms(run),[0])
  assert.equal(run.route[30][0].id,13)
}
{
  const run=create(1638577082)
  const trails=mapTrails(run)
  assert.deepEqual(trails[0].nodes.map(node=>node.options),[[0],[1]])
  for(const row of trails.slice(0,-1))assert.ok(row.edges.every(edge=>edge.options.length===1))
  assert.deepEqual(trails.at(-1).nodes[0].options,[0,1])
  const routes=branchHighlights(run,0)
  assert.ok(routes.some(room=>room.label==='篝火'))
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
  assert.deepEqual(availableRooms(saved),[0,1])
  assert.equal(enterRoute(saved,2),false)
}
{
  const a=create(52),b=create(52)
  a.seed+=991;b.seed+=8391
  for(const run of [a,b]){run.phase='pass';run.floor=10;act(run,'ascend')}
  assert.deepEqual(a.route,b.route,'chapter map uses the starting seed regardless of battle rolls')
  const old=create(52,'gambler',0,0,false,1)
  const copy=restore(JSON.parse(JSON.stringify(old)))
  assert.equal(copy.mapVersion,undefined)
  copy.floor=2
  assert.equal(availableRooms(copy).length,copy.route[1].length)
}
console.log('300 chapter maps, no cross-lane jumps or dead ends, varied room routes, both seal choices, and compatible saves passed.')
