// BOT 空间 · 云端来信 / 3840×2160 at 24 frames per second.
// The background plates are distinct anime paintings. Animated geometry, lens
// effects, floating UI and particles are projected onto the UHD canvas.
const c=document.querySelector('canvas').getContext('2d',{alpha:false})
const {sin,cos,PI,floor,min,max,exp,pow,abs}=Math, tau=2*PI
const W=1920,H=1080
const art={}
window.loadPlates=async sources=>{
  for (const [name,src] of Object.entries(sources)) {
    const img=new Image()
    img.src=src
    await img.decode()
    art[name]=img
  }
}
const sat=x=>max(0,min(1,x))
const soft=x=>sat(x)**2*(3-2*sat(x))
const ease=x=>1-(1-sat(x))**3
const mix=(a,b,r)=>a+(b-a)*r
const fract=x=>x-floor(x)
const r=n=>fract(sin(76.431*n+23.541)*6172.888)
const white='#fffdf4',blue='#bafffb',gold='#ffdf98',dark='#073646'
let time
function group(x,y,z,rot,alpha,fn){
  if(alpha<=0||!z)return
  c.save()
  c.globalAlpha*=sat(alpha);c.translate(x,y);c.rotate(rot);c.scale(z,z)
  fn();c.restore()
}
function ink(x,y,msg,size,color=white,align='center',weight=700,tracking=0){
  c.textBaseline='middle';c.textAlign=align
  c.font=weight+' '+size+'px "Noto Sans SC","Microsoft YaHei",sans-serif'
  c.letterSpacing=tracking+'px'
  c.fillStyle=color
  c.fillText(msg,x,y)
}
function light(x,y,w,h,tint,power=1){
  if(power<=0)return
  group(x,y,1,0,power,()=>{
    c.scale(w,h)
    c.globalCompositeOperation='screen'
    const g=c.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,tint);g.addColorStop(.19,tint+'9f');g.addColorStop(.5,tint+'43');g.addColorStop(1,tint+'00')
    c.fillStyle=g;c.fillRect(-1,-1,2,2)
  })
}
function line(x,y,x1,y1,color,width=2) {
  c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.lineWidth=width;c.strokeStyle=color;c.stroke()
}
function flare(x,y,f,scale=1,tint='#ffc163'){
  light(x,y,345*scale,228*scale,tint,.47*f)
  light(x,y,480*scale,7*scale,tint,.69*f)
  light(x,y,46*scale,55*scale,'#fffbeb',.96*f)
  light(x,y,6*scale,76*scale,'#fffbeb',.68*f)
  light(1780-.72*x,975-.71*y,70*scale,72*scale,'#36c6d7',.15*f)
}
function wash(x1,y1,x2,y2,color,alpha=1){
  c.save();c.globalAlpha=alpha
  const g=c.createLinearGradient(x1,y1,x2,y2)
  g.addColorStop(0,color);g.addColorStop(.32,color+'c5');g.addColorStop(1,color+'00')
  c.fillStyle=g;c.fillRect(0,0,W,H);c.restore()
}
function sparks(t,amount,wind=32,glitter=false){
  c.save();c.globalCompositeOperation='screen'
  for(let i=0;i<amount;i++){
    const d=fract(r(i*7+5)+t*.057)
    const x=fract(r(i+214)+wind*(1+2.5*d)*t/W)*2140-100+sin(t*1.2+i)*17
    const y=fract(r(3*i)-t*(.015+.097*d))*1200-64+32*sin(2*t+i*18)
    const z=pow(d,5)*19+.75+1.2*sin(t+i)**2
    const alpha=(.36+.24*sin(i*21+t*2.9))*(1-.65*d)*sin(d*PI)
    if(glitter&&i%6===0){
      group(x,y,1,t*2+i,alpha+.18,()=>{
        c.scale(sin(t*5+i),1)
        c.fillStyle=i%18===0?'#f57753':'#ffde7d'
        c.fillRect(-z,-2*z,z*2+7,z*3+9)
      })
    }else if(z>4)light(x,y,z*1.47,z*1.43,i%5?'#ffd78e':'#a1fffb',alpha+.065)
    else{
      c.globalAlpha=alpha
      c.beginPath();c.arc(x,y,z,0,tau);c.fillStyle=i%3?'#ffefac':'#a7f9f4';c.fill()
      c.globalAlpha=1
    }
  }
  c.restore()
}
// Folded paper mesh. Translate a banked aircraft in perspective, then depth-sort
// the faces. Each crease has separate illumination as it rolls.
function aircraft(x,y,size,bank,pitch,yaw,alpha){
  const mesh=[[1.32,0,0],[-.8,-.12,-.95],[-.66,.03,-.08],[-.76,.45,0],[-.66,.03,.08],[-.8,-.12,.95]]
  const world=mesh.map(([px,py,pz])=>{
    const h=py*cos(bank)-pz*sin(bank),l=pz*cos(bank)+py*sin(bank)
    const a=px*cos(yaw)-l*sin(yaw),depth=l*cos(yaw)+px*sin(yaw)
    const f=900/(900+size*depth*.44)
    return [x+size*(a*cos(pitch)-h*sin(pitch))*f,y+size*(h*cos(pitch)+a*sin(pitch))*f,depth]
  })
  const faces=[[0,1,2],[0,2,3],[0,3,4],[0,4,5]]
  c.save();c.globalAlpha*=alpha
  const color=[['#ffbda3','#f26759'],['#b54239','#ff7f5f'],['#da6653','#8b332c'],['#ffdfb3','#fc7059']]
  const elements=faces.map(([i,j,k],n)=>({p:world[i],q:world[j],s:world[k],n}))
  elements.sort((a,b)=>b.q[2]+b.s[2]-a.q[2]-a.s[2])
  for(const {p,q,s,n} of elements){
    const g=c.createLinearGradient(p[0],p[1],q[0],q[1])
    g.addColorStop(0,color[n][0]);g.addColorStop(1,color[n][1])
    c.beginPath();c.moveTo(p[0],p[1]);c.lineTo(q[0],q[1]);c.lineTo(s[0],s[1]);c.closePath()
    c.fillStyle=g;c.fill();c.lineWidth=max(.65,size*.008);c.strokeStyle='#ffe0a899';c.stroke()
  }
  light(world[0][0],world[0][1],size*.53,size*.49,'#ffc061',.85)
  c.restore()
}
function fly(u,track){
  if(u<0||u>1)return
  c.save();c.globalCompositeOperation='screen'
  for(let j=1;j<50;j++){
    const q=u-j*.0044
    if(q<0)continue
    const [x,y,s]=track(q)
    const [lx,ly]=track(q+.005)
    c.globalAlpha=.53*(1-j/50)
    line(x,y,lx,ly,'#ffbe56',s*.028)
    const jitter=(j+.2)*.88
    c.fillStyle='#ffe7a1'
    c.fillRect(x+jitter*cos(43*j+time*3),y+jitter*sin(37*j+time*4),2.5,2.5)
  }
  c.restore()
  aircraft(...track(u),1)
}
function title(x,y,str,size,color,progress,delay=.065){
  const letters=[...str]
  const font='900 '+size+'px "Microsoft YaHei","Noto Sans SC",sans-serif'
  c.save();c.font=font;c.letterSpacing='0px'
  let offset=0
  for (let i=0;i<letters.length;i++) {
    const s=letters[i],q=ease((progress-i*delay)/.52)
    const w=c.measureText(s).width
    group(x+offset,y+55*(1-q),1,0,q,()=>{
      c.shadowColor='#112e38a0';c.shadowBlur=26;c.shadowOffsetY=5
      c.font=font;c.fillStyle=color;c.textAlign='left';c.textBaseline='middle'
      c.fillText(s,0,0)
    })
    offset+=w+size*.03
  }
  c.restore()
}
function caption(text,u,end){
  if(!text)return
  const a=soft(u/.2)*soft((end-u)/.22)
  wash(0,H,0,H-310,'#081d26',a*.78)
  group(960,921+14*(1-a),1,0,a,()=>{
    c.shadowColor='#13313d';c.shadowBlur=12
    ink(0,0,text,48,white,'center',700,2)
  })
}
function label(x,y,word,u){
  const a=soft(u/.4)
  group(x,y,1,0,a,()=>{
    line(0,0,74*a,0,gold,4)
    ink(98,-3,word,31,gold,'left',700,5)
  })
}
function tick(x,y,radius,progress,tint=blue){
  if(progress<0)return
  c.save();c.translate(x,y);c.globalCompositeOperation='screen'
  for (let i=0;i<3;i++){
    const q=sat(progress*1.8-i*.14)
    if(!q)continue
    c.globalAlpha=sin(PI*q)*.78
    c.beginPath();c.ellipse(0,0,radius*q,radius*q*.42,-.14,0,tau);c.lineWidth=4-i;c.strokeStyle=tint;c.stroke()
  }
  c.restore()
}

function catchDetails(u){
  flare(382,95,.7+.2*cos(u*7),.51)
  flare(1258,371,exp(-abs(u-1)*3.5),.8)
  light(394,441,98,87,'#ff7418',.55+.32*sin(10*u))
  c.save()
  c.globalCompositeOperation='screen'
  for(let j=0;j<35;j++){
    const q=fract(u*.64+r(j)),x=1236+274*q+17*cos(j*3),y=412-75*q-74*q*q+31*sin(j*17+q*2)
    c.globalAlpha=sin(q*PI)*.88
    c.fillStyle=gold;c.beginPath();c.arc(x,y,1+r(j)*2,0,tau);c.fill()
  }
  c.restore()
}
function winkDetails(u){
  const k=exp(-abs(u-.98)*4)
  flare(1113,441,k,.72)
  flare(1730,57,.63+.19*sin(u*7),.5)
  light(1739,592,132,140,'#ff7a43',.47+.32*cos(9*u))
  for(let j=0;j<3;j++){
    const q=sat((u-.69-j*.17)/1.28)
    const px=1110-108*q-30*j+17*sin(q*6.3),py=436-291*q
    if(q>0&&q<1)group(px,py,.69+q,-.1+.18*sin(q*9),sin(q*PI),()=>{
      c.shadowBlur=32;c.shadowColor='#ff6a61'
      c.fillStyle='#fff1ce'
      c.fill(new Path2D('M0 16C-50 -17 -12 -30 0 -10C15 -33 49 -16 0 16'))
    })
  }
}
function replies(u,d,ttl){
  wash(1920,590,1210,590,'#061b24',ttl*.83)
  group(0,0,1,0,ttl,()=>{
    label(1378,281,'BOT 空间',u)
    title(1372,405,'收到啦！',92,white,u-.14,.055)
    group(1602,582,1,0,soft((u-.55)/.33),()=>{
      c.shadowBlur=18;c.shadowColor='#001924'
      ink(0,0,'@机器人 或回复消息',42,white,'center',650)
      if(u<1.8){
        for(let i=0;i<3;i++)light(-44+i*44,115+14*cos(8*u+i),19,19,blue,1)
      }else{
        const q=soft((u-1.8)/.32)
        group(0,110+24*(1-q),1,0,q,()=>ink(0,0,'接着聊下去',56,blue))
      }
    })
  })
}
function screens(u){
  for(let n=0;n<2;n++){
    const x=n?1506:414, q=ease((u-.16*n)/.55)
    if(q<=0)continue
    group(x+45*(n?1:-1)*(1-q),235,1,0,q,()=>{
      const tint=n?blue:gold
      c.shadowColor='#99ffce77';c.shadowBlur=24
      ink(0,0,n?'BOT 空间':'群 聊',64,tint,'center',800,4)
      line(-236,75,236,75,tint+'8a',2)
      const messages=n?['/help','查看可用指令','试着 @ 我吧！']:['周末去哪玩？','去公园野餐吧','我带小蛋糕！']
      for(let i=0;i<3;i++){
        const t=u-.46-n*.26-i*.75, f=ease(t/.45)
        if(f>0)group(0,169+130*i+(1-f)*38,1,0,f,()=>{
          ink(-202,-31,i%2?'回复':'消息',23,tint,'left',500,4)
          ink(-204,21,messages[i],47,white,'left',700)
        })
      }
      if(u<2.96)light(-241+488*fract(u*.56),75,69,12,tint,.85)
    })
  }
}

// Camera moves from a wide establishing view to close focus. No facial morphs.
const shots=[
 [0,1.75,'sky',1.025,1.185,.35,.46],
 [1.75,4,'hero',1.085,1.012,.71,.28],
 [4,4.84,'hands',1.02,1.13,.44,.62],
 [4.84,7.5,'terminal',1.02,1.085,.33,.52],
 [7.5,8.48,'eye',1.26,1.025,.6,.44],
 [8.48,11.92,'catch',1.11,1.015,.29,.38],
 [11.92,15.88,'split',1.012,1.058,.5,.45],
 [15.88,17.66,'run',1.017,1.155,.52,.42],
 [17.66,20,'wink',1.085,1.011,.71,.43]
]
function plate(shot,u,p){
  const [start,end,k,z1,z2,f1,f2]=shot
  const z=mix(z1,z2,p*.69+.31*soft(p))
  const px=(1-z)*W*f1, py=(1-z)*H*f2
  c.save()
  c.translate(px,py);c.scale(z,z)
  c.drawImage(art[k],0,0,W,H)
  if(k==='sky') flare(212,194,.6+.29*sin(5*u),1.2)
  if(k==='hero'){
    flare(1655,52,.7+.27*cos(5*u),.63)
    light(1743,515,108,87,'#ff8448',.49+.38*sin(u*9))
    flare(1284,820,.42+.38*sin(u*6),.37)
  }
  if(k==='hands'){
    for(const [x,y,start] of [[478,566,.06],[820,663,.34],[581,603,.58],[854,683,.75]]){
      const a=exp(-abs(u-start)*11)
      flare(x,y,a,1.1)
      tick(x,y,132,u-start)
    }
  }
  if(k==='terminal'){
    for (const q of [.15,.65,1.95,2.49]) tick(1066,615,124,u-q)
    light(1062,610,119,100,blue,.32+.25*sin(6*u))
    group(516,504,.96,-.003,1,()=>{
      c.transform(1,.018,-.04,1,0,0)
      const count=1+[.08,.21,.35,.49].filter(n=>n<u).length
      const str='/help'.slice(0,count)
      c.shadowColor='#69fdf1';c.shadowBlur=36
      ink(-300,-73,str,154,blue,'left',700)
      const width=c.measureText(str).width
      if(u<2.31&&sin(u*13)>-.25)line(-283+width,-126,-283+width,-1,blue,7)
      line(-298,42,-298+673*ease(u/.61),42,'#a2ffe595',2)
      const info='查看本群机器人的指令'
      ink(-298,108,info.slice(0,Math.floor(ease((u-.25)/1.4)*info.length)),46,white,'left',600)
      if(u>1.96)group(-298,208,1,0,soft((u-1.96)/.3),()=>ink(0,0,'发送成功  ✓',37,gold,'left',650))
    })
  }
  if(k==='eye'){
    flare(856,434,.37+.48*sin(PI*p),.76)
    light(1165-210*p,526-34*sin(u*5),145,134,'#59ebff',.45)
  }
  if(k==='split') screens(u)
  if(k==='catch') catchDetails(u)
  if(k==='wink') winkDetails(u)
  c.restore()
}
function sequence(k,u,d,p){
  const ttl=soft(u/.31)*soft((d-u)/.18)
  if(k==='sky'){
    fly((u+.03)/1.83,q=>[-460+2660*q,940-460*q-151*sin(q*PI*2),205-140*sin(q*PI),-.9+.68*sin(q*PI*2),-.37-.46*cos(q*tau),.4*cos(q*5)])
    caption('云端有一封给你的来信',u,d)
  }
  if(k==='hero'){
    wash(-60,500,1120,500,'#071f2d',.88*ttl)
    group(0,0,1,0,ttl,()=>{
      label(135,321,'尽欢群聊',u)
      title(122,479,'BOT 空间',136,white,u-.06,.066)
      group(137,654-16*ease((u-.38)/.5),1,0,soft((u-.38)/.43),()=>ink(0,0,'嗨！我是小啵',57,blue,'left',680,4))
    })
  }
  if(k==='terminal'){
    fly((u-2.3)/.43,q=>[533+1663*q,679-354*q-96*sin(q*tau),32+150*q,-.85-.47*sin(q*PI),-.2-.33*cos(tau*q),-.25])
  }
  if(k==='catch'){
    replies(u,d,ttl)
  }
  if(k==='split')caption('机器人消息留在这里，群聊照常继续',u,d)
  if(k==='run'){
    caption('跟我来！',u,d)
    fly((u-.12)/1.73,q=>[-440+2800*q,875-540*q-158*sin(q*tau),122+63*cos(q*tau),1.22-.58*sin(q*tau),-.32-.4*cos(q*tau),.32])
  }
  if(k==='wink'){
    wash(0,560,1110,520,'#061c2c',ttl*.79)
    group(0,0,1,0,ttl,()=>{
      label(142,304,'轮到你啦',u)
      title(132,460,'来 BOT 空间',110,white,u,.049)
      title(132,609,'说声嗨！',112,gold,u-.16,.049)
      group(144,760,1,0,soft((u-.48)/.48),()=>ink(0,0,'群聊「工具」里也能找到我',41,white,'left',600,1.5))
    })
  }
}
window.renderBotFrame=t=>{
  time=t
  const s=shots.find(q=>t>=q[0]&&t<q[1])||shots.at(-1)
  const [a,b,k]=s,u=t-a,d=b-a,p=sat(u/d)
  c.setTransform(c.canvas.width/W,0,0,c.canvas.height/H,0,0)
  c.lineCap='round';c.lineJoin='round';c.imageSmoothingQuality='medium'
  plate(s,u,p)
  sparks(t,92,k==='run'?145:29,k==='run'||k==='wink')
  sequence(k,u,d,p)
  for(const at of [1.75,7.5,8.48,11.92,15.88,17.66]){
    const delta=t-at
    if(abs(delta)<.22) {
      const w=exp(-abs(delta)*18),x=960+delta*6400
      light(x,520,1450,1010,at===11.92?'#75ffed':'#fff2c9',w*.95)
      light(x,410,1990,68,'#ffeaa7',w*.53)
    }
  }
  if(t>19.84){
    c.fillStyle='rgba(7,23,31,'+soft((t-19.84)/.16)+')';c.fillRect(0,0,W,H)
  }
}
