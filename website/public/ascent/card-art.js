// Original plates, drawn as an inked foreground against a painted landscape.
const palettes={
  attack:['#492738','#b45948','#eac28b','#6d3b40'],guard:['#253749','#507790','#ccdbc5','#364a60'],
  toxin:['#263743','#568478','#b7d488','#3e5b60'],blood:['#46273c','#a94b56','#eb9878','#72384d'],
  curse:['#322741','#8a507a','#e0a6ca','#543754'],luck:['#3e304b','#987e58','#f2ce78','#615059'],
  skill:['#2e304e','#695e92','#ded0eb','#4e4874'],
}
const scenes={
  blade:`<path fill="shade" d="M13 91 34 72 57 75l17 18 20-11 32 11-11 7H4Z"/>
    <path fill="paper" d="m54 73 56-59 24-7-8 24-56 53Z"/><path fill="tone" d="m68 75 61-64-8 18-51 51Z"/>
    <path fill="shade" d="m48 62 33 28-5 6L41 70Z m2 17 10 10-8 10H32Z"/>
    <path d="M43 47q27-24 58-31M79 91q43-16 68-46m-45-4 25-19" fill="none" stroke="paper"/>`,
  ward:`<path fill="shade" d="m3 98 19-29 23 10 36-9 21 13 44-14 14 31Z"/>
    <path fill="paper" d="M83 10q17 14 40 16l-7 30Q104 79 83 90 55 78 46 54L40 26q27-4 43-16Z"/>
    <path fill="tone" d="M83 20q14 11 28 13l-6 24-22 22-24-21-7-26q18-2 31-12Z"/>
    <path fill="paper" d="m83 31 7 13 13 6-13 6-7 12-7-12-13-6 13-6Z"/><path d="m30 31 9 13m82 17 15-8m-104 4 10 6" fill="none" stroke="paper"/>`,
  dice:`<path fill="shade" d="m25 57 50-21 45 12-20 42-54 1Z"/><path fill="paper" d="m31 45 27-14 24 13-28 16Z m0 0v27l23 13V60m28-16v26L54 85"/>
    <path fill="tone" d="m77 25 25-14 28 15-28 18Z m0 0v23l25 15V44m28-18v20l-28 17"/>
    <path d="m43 45 3-2m16 6 3-2m-16 20 0 3m45-42 3-2m15 3 4-2m-15 22 0 3m13-7 4-2" fill="none" stroke-width="3"/>
    <path d="m18 47 7 3m90 19 26 2m-68 16 15 2" stroke="paper"/>`,
  potion:`<path fill="shade" d="m19 100 16-17 25-8 48 7 14 18Z"/><path fill="paper" d="M68 14h23l-5 13v16l24 30q7 14-10 18H57q-18-2-8-18l24-30V27Z"/>
    <path fill="tone" d="M52 71q13-7 28 1t27-2l7 11-10 6H55l-10-6Z"/><path fill="shade" d="m71 12 18-4 3 15-23 1Z"/>
    <g fill="paper"><circle cx="46" cy="36" r="5"/><circle cx="103" cy="33" r="4"/><circle cx="65" cy="60" r="3"/><circle cx="91" cy="80" r="4"/></g>
    <path d="M42 70q-14-16-2-26m76 16q16-16 10-30" stroke="paper" fill="none"/>`,
  blood:`<path fill="shade" d="m0 90 40-16 23 9 32-12 65 18v11H0Z"/><path fill="tone" d="M55 69q-8-24 9-42 14-10 25 7 16-17 29-2 12 19-14 37L86 87Z"/>
    <path fill="paper" d="M8 72q17-6 30-20l13-9 17 1 11-6 8 7-7 8-17 7 2 6 23-2 11 7-7 8-30-3-19 5-23 15Z"/>
    <path d="m56 53 13-4m-20 20 12-3m61-40 10-11m-19 63 13 3" fill="none" stroke="paper"/>`,
  spell:`<path fill="shade" d="M26 99 43 85l30-13 24 8 38 19Z"/><path fill="paper" d="m29 73 9-33q13-5 36 4 20-19 44-14l13 33q-22-2-48 14-26-9-54-4Z"/>
    <path d="m74 44 9 33M43 50q10-3 23 4m-27 5q13-3 30 4m15-16 25-9m-21 17 24-8" fill="none"/>
    <path fill="tone" d="M80 0l8 14 14 3-13 7-5 13-7-14-14-4 13-6Z M25 20l4 7 8 1-7 4-2 6-3-6-7-2Z"/>`,
  curse:`<path fill="shade" d="M13 100q17-20 45-21l34-7 31 16 26 12Z"/><path fill="tone" d="M45 81q-23-42 9-65 27-19 56 4 21 26 2 65l-15-12-20 15-16-13Z"/>
    <path fill="paper" d="M52 34q30-15 57 0l-7 21-12 17-9-7-10 7-11-16Z"/><path fill="shade" d="m60 41 17 5-5 9-8-4m35-10-13 6 3 8 7-3m-15 3-5 10 9-3"/>
    <path d="m27 29 13 5m88 4 15-10m-117 36 13-5m83 9 15 10" stroke="paper"/>`,
  wheel:`<path fill="shade" d="M9 100 38 69l15 19 36-10 38 9 22 13Z"/><circle cx="80" cy="50" r="35" fill="paper"/><circle cx="80" cy="50" r="26" fill="tone"/>
    <path d="M80 24v52m-26-26h52M62 32l36 36m-35-1 35-35" fill="none" stroke="paper"/><path fill="shade" d="m80 39 10 11-10 11-10-11Z"/>
    <path d="m22 57 13-8m100 0 12 8m-27-34 12-10m-87 12-12-9" stroke="paper"/>`,
  thunder:`<path fill="shade" d="m6 79 39-8 20 17 22-6 22 8 39-19 12 29H0Z"/>
    <path fill="paper" d="M80 3 45 48l32-5-17 50 60-56-33 5 20-33Z"/><path fill="tone" d="m76 45 26-4-40 48Z"/>
    <path d="m43 32-12-7m89 2 16-12m-16 48 17 6m-101-4-16 7" fill="none" stroke="paper"/>`,
  gravestone:`<path fill="shade" d="M5 96q31-24 65-17t86 17Z"/><path fill="tone" d="M53 85V34q0-23 28-32 28 12 28 34v49Z"/>
    <path fill="paper" d="M67 44q-4-16 14-17 19 0 15 17l-5 7-2 9h-14l-3-9Z"/><path d="m73 41 4 2m8 0 5-3m-13 14v5m6-5v5m5-5v5"/>
    <path d="m30 85 7-8m85-4 6 9m-64-9h35" stroke="paper" fill="none"/>`,
  flame:`<path fill="shade" d="M9 100 40 74l23 13 29-8 37 4 22 17Z"/><path fill="tone" d="M54 81q-15-19 2-41 10-11 14-32 22 10 23 33 8-5 9-16 26 18 10 46-13 18-32 20Z"/>
    <path fill="paper" d="M65 74q-7-12 10-29-1 15 6 18 14-5 16-17 12 23-8 39Z"/><path d="m33 38 10 7m78-7 18-8m-17 38 11 7" fill="none" stroke="paper"/>`,
  sigil:`<path fill="shade" d="m6 90 57-15 47 6 37-9 13 25v3H0Z"/><path fill="tone" d="m49 69 13-37 28-17 28 21-1 41-34 15Z"/>
    <path fill="paper" d="m84 22 16 25-16 27-16-27Z"/><path fill="tone" d="m83 33 8 13-7 14-9-14Z"/>
    <path d="M60 62l-18-7m78-16 14-12m-71-6-12-10m65 58 15 7" stroke="paper" fill="none"/>`,
}
const themes={sword:'blade',shield:'ward',dice:'dice',flask:'potion',heart:'blood',curse:'curse',scroll:'spell',wheel:'wheel',hand:'spell',bolt:'thunder',lamp:'flame',skull:'gravestone',crown:'sigil',fire:'flame',bag:'dice'}
const angles=[-8,2,7,-3,5,-6]
export function paintedPlate(motif,kind,id){
  const [shade,tone,paper,hill]=palettes[kind]||palettes.skill
  const angle=angles[Math.floor(id/3)%angles.length]
  const variation=id%3
  const art=scenes[themes[motif]||'sigil'].replace(/"(shade|tone|paper)"/g,(_,part)=>`"${({shade,tone,paper})[part]}"`)
  return `<svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice"><rect width="160" height="100" fill="${tone}"/>
    <circle cx="${30+variation*49}" cy="24" r="21" fill="${paper}" opacity=".65"/>
    <path d="M0 49q${31+variation*8} -22 62 6t98-15v60H0Z" fill="${hill}"/><path d="M0 74q40-19 80-8t80-12v46H0Z" fill="${shade}" opacity=".69"/>
    <path d="m5 50 17-7m-13 16 18-8m108-3 16-5m-13 12 17-5m-135 31 14-2m-4 7 14-2m99-16 10-2" fill="none" stroke="${paper}" stroke-width="1" opacity=".38"/>
    <g transform="rotate(${angle} 80 50)" stroke="${shade}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${art}</g>
  </svg>`
}
