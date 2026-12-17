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
export const careerMotion=kind=>motion[kind]
