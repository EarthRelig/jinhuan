const drawings={
  chips:'<ellipse cx="23" cy="28" rx="13" ry="7"/><ellipse cx="43" cy="40" rx="13" ry="7"/><ellipse cx="22" cy="45" rx="11" ry="6"/><path d="M12 28q10 9 23 0m-3 12q10 8 22 0M19 27l8 2m13 11 7 1"/>',
  fury:'<path d="M31 6q10 18 0 30 14-4 18-16 17 32-10 40C13 67 4 45 19 29q-2 11 5 14 12-17 7-37Z"/><path d="M31 50q6-9 8 0-1 8-8 7-5-2 0-7Z"/>',
  stance:'<path d="M32 7q12 10 23 10l-3 22q-5 14-20 20-17-9-21-21L9 17q12 0 23-10Z M16 22l16-7 16 7-3 16-13 13-13-13Z M25 32h15m-8-8v17"/>',
  brew:'<path d="M24 8h16m-13 1v18L12 48q-3 9 7 10h26q10-1 7-10L37 27V9M17 44q10-6 16 0t13 0"/><circle cx="24" cy="49" r="3"/><circle cx="38" cy="43" r="2"/><path d="M45 15q7-5 6 3m-35 8q-8-6-1-11"/>',
  contract:'<path d="m14 13 32-4 8 7-7 32-32 8-6-8Zm7 13 21-5m-23 13 15-4m-16 12 9-3"/><circle cx="42" cy="45" r="8"/><path d="m39 53-1 8 6-6 5 3 1-10"/>',
  sleeve:'<path d="m8 46 11-23 25 4 12 18-19 6-6 9L8 54Z m15-20 2-20 23 3-4 20m-14-8 6-7 6 7-6 7Z"/>',
  soul:'<path d="M33 6q21 22 18 34-3 14-22 15-19-3-18-18 1-11 11-18-3 13 5 18 8-12 6-31Z M23 60h21"/><path d="m36 29 9 7-9 8-6-8Z"/>',
}
export function careerGlyph(kind){
  return `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${drawings[kind]}</svg>`
}

const motion={
  chips:[{rotate:'-35deg',translate:'-20px 16px'},{rotate:'15deg',translate:'4px -10px',offset:.52},{rotate:'0deg',translate:'0 0'}],
  fury:[{scale:.68,translate:'0 8px'},{scale:1.3,translate:'0 -7px',offset:.52},{scale:1.02,translate:'0 -3px'}],
  stance:[{scale:.75,translate:'-15px 0'},{scale:1.16,translate:'3px 0',offset:.55},{scale:1,translate:'0 0'}],
  brew:[{rotate:'-20deg',scale:.72},{rotate:'12deg',scale:1.18,offset:.68},{rotate:'0deg',scale:1}],
  contract:[{scale:'.22 1',rotate:'-8deg'},{scale:'1.14 1',rotate:'3deg',offset:.62},{scale:'1 1',rotate:'0deg'}],
  sleeve:[{rotate:'28deg',translate:'-18px 9px'},{rotate:'-14deg',translate:'4px -6px',offset:.57},{rotate:'0deg',translate:'0 0'}],
  soul:[{translate:'0 18px',scale:.48},{translate:'0 -14px',scale:1.17,offset:.65},{translate:'0 -4px',scale:1}],
}
const paintedMotion={
  guard:[{scale:'1 .52',translate:'0 -22px'},{scale:'1.1 1.08',translate:'0 5px',offset:.48},{scale:1,translate:'0 0'}],
  parry:[{rotate:'-42deg',translate:'-26px 9px'},{rotate:'17deg',translate:'9px -6px',offset:.42},{rotate:'9deg',translate:'17px -10px'}],
  break:[{scale:.67,translate:'-26px 5px'},{scale:1.21,translate:'16px -5px',offset:.45},{scale:.99,translate:'29px -7px'}],
  ingredient:[{scale:.63,translate:'0 -24px'},{scale:1.04,translate:'0 2px',offset:.57},{scale:.89,translate:'0 9px'}],
  redeem:[{rotate:'-18deg',scale:.64},{rotate:'8deg',scale:1.2,offset:.46},{rotate:'14deg',scale:.76,translate:'15px -7px'}],
  stash:[{rotate:'-17deg',translate:'22px -7px'},{rotate:'6deg',translate:'-3px 0',offset:.47},{rotate:'17deg',translate:'-11px 6px',scale:.71}],
  retrieve:[{rotate:'12deg',translate:'-17px 12px',scale:.58},{rotate:'-14deg',translate:'10px -9px',scale:1.17,offset:.53},{rotate:'-9deg',translate:'23px -15px'}],
  bury:[{scale:1.08,translate:'0 -12px'},{scale:.98,translate:'0 2px',offset:.53},{scale:.6,translate:'0 22px'}],
}
export const careerMotion=(kind,variant)=>paintedMotion[variant]||motion[kind]

const pose=(x,y,angle,sx=1,sy=1)=>`translate3d(${x}%,${y}%,0) rotate(${angle}deg) scale(${sx},${sy})`
const actorMoves={
  chips:[[0,0,0],[-5,4,-10,.97,.96],[11,-11,12,1.02,1.06],[2,-2,3],[0,0,0]],
  fury:[[0,0,0],[-6,8,-5,1.16,.84],[4,-9,5,1.03,1.16],[3,-3,1],[0,0,0]],
  drain:[[0,0,0],[15,6,13,.97,.91],[19,-4,8,1.1,1.05],[-3,1,-5],[0,0,0]],
  stance0:[[0,0,0],[3,9,5,1.13,.85],[5,13,4,1.16,.81],[1,9,1,1.14,.88],[0,0,0]],
  stance1:[[0,0,0],[-16,8,-13,.92,.93],[12,-4,12,1.06,1.01],[-5,2,-4],[0,0,0]],
  stance2:[[0,0,0],[-5,7,-8,1,.87],[25,-6,17,1.13,1.02],[18,-2,13],[0,0,0]],
  ingredient:[[0,0,0],[3,-4,-8,.97,1.05],[10,4,14,1,.94],[5,3,5],[0,0,0]],
  brew:[[0,0,0],[-7,7,-7,1.08,.86],[10,-13,10,1.1,1.12],[5,-4,-5],[0,0,0]],
  contract:[[0,0,0],[-5,7,-11,.95,.91],[13,-8,7,1.1,1.07],[6,-4,9],[0,0,0]],
  redeem:[[0,0,0],[7,9,6,.95,.88],[22,-10,17,1.04,1.09],[6,-1,4],[0,0,0]],
  stash:[[0,0,0],[-11,3,-10,.85,1],[6,8,9,.95,.94],[-3,1,-3],[0,0,0]],
  retrieve:[[0,0,0],[7,5,8,.92,.97],[-10,-9,-13,1.11,1.07],[-4,-2,-3],[0,0,0]],
  summon:[[0,0,0],[4,11,5,1.08,.82],[-4,-14,-11,1.04,1.14],[5,-5,5],[0,0,0]],
  expire:[[0,0,0],[-8,6,-9,.94,.93],[9,-8,6,1.05,1.11],[4,-4,3],[0,0,0]],
}
export function actorMotion(move){
  return actorMoves[move].map((values,i)=>({transform:pose(...values),offset:[0,.24,.52,.77,1][i]}))
}
