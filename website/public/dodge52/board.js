export function layout(width,height,total,first,seed){
  const cells=Array.from({length:width*height},(_,i)=>{
    const around=[]
    const row=Math.floor(i/width),col=i%width
    for(let y=Math.max(0,row-1);y<=Math.min(height-1,row+1);y++){
      for(let x=Math.max(0,col-1);x<=Math.min(width-1,col+1);x++){
        if(y*width+x!==i)around.push(y*width+x)
      }
    }
    return {around,mine:false,num:0}
  })
  const pool=cells.map((_,i)=>i).filter(i=>i!==first&&!cells[first].around.includes(i))
  for(let k=0;k<total;k++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    cells[pool.splice(Math.floor(seed/4294967296*pool.length),1)[0]].mine=true
  }
  for(const c of cells)c.num=c.around.filter(i=>cells[i].mine).length
  return cells
}

// 只使用已翻开的数字。所有未知邻格都安全或都必为雷时，才允许推进。
export function solvable(cells,first,total){
  const safe=new Set([first]),flags=new Set()
  let before
  do{
    before=safe.size+flags.size
    for(const i of safe){
      const {around,num}=cells[i]
      const unknown=around.filter(j=>!safe.has(j)&&!flags.has(j))
      const remaining=num-around.filter(j=>flags.has(j)).length
      if(remaining===0||remaining===unknown.length){
        for(const j of unknown)(remaining?flags:safe).add(j)
      }
    }
  }while(before<safe.size+flags.size)
  return safe.size===cells.length-total||flags.size===total
}
