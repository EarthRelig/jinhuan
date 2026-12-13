import {create,act,preview,roomName,card,relics,intent,playable,restGain,events,eventAllowed} from './game.js'

export function openAscent(doc,uid) {
  const dialog=doc.createElement('dialog')
  dialog.setAttribute('aria-label','登神长阶')
  dialog.style.cssText='box-sizing:border-box;width:min(1120px,96%);height:min(870px,96dvh);max-width:100vw;max-height:100dvh;border:1px solid #6a5a40;padding:0;background:#101416;color:#efe6d4;border-radius:10px;box-shadow:0 0 0 100vmax #000b'
  const host=doc.createElement('div')
  dialog.append(host)
  doc.body.append(dialog)
  dialog.addEventListener('close',()=>dialog.remove(),{once:true})
  mount(host,uid,()=>dialog.close())
  dialog.showModal()
}
const kinds={fight:'遭遇',elite:'精英',boss:'关主',shop:'商店',event:'奇遇',rest:'休息'}
const hints={fight:'赢得 22 枚筹码，三选一收牌',elite:'高危战斗 · 额外获得一件遗物',shop:'购买卡牌、遗物或精简牌组',rest:'恢复生命或永久强化一张牌',event:'两种选择，代价各不相同',boss:'击败守桥人，夺取遗物并恢复 15 点生命'}
const icons={fight:'♠',elite:'♣',boss:'♛',shop:'♦',rest:'♥',event:'?'}
const button=(a,name,i=0,cls='',disabled=false)=>`<button class="${cls}" data-act="${a}" data-i="${i}" ${disabled?'disabled':''}>${name}</button>`
const title=(tag,name,line)=>`<div class="title"><small>${tag}</small><h2>${name}</h2><p>${line}</p></div>`
function face(id,i,action,disabled=false,compare=false) {
  const c=card(id)
  const value=compare?`<em class="upgrade-diff">${c.base} → <strong>${c.v}</strong></em>`:`<strong>${c.v}</strong>`
  const effect=id>=100?c.template.replace('#',value):c.text
  const copy=`<span class="cost">${c.cost}</span><b>${c.name}</b><span>${effect}</span>`
  return action?button(action,copy,i,'card',disabled):'<div class="card">'+copy+'</div>'
}
const list=(ids,fn)=>'<div class="cards">'+ids.map(fn).join('')+'</div>'
function bar(hp,max,armor,label) {
  const badge=armor>0?`<b class="armor"><span aria-hidden="true"></span>护甲 ${armor}</b>`:''
  return `<div class="life-bar${armor>0?' armored':''}">
    <meter aria-label="${label}" min="0" max="${max}" value="${hp}"></meter>${badge}
  </div>`
}
function battle(s){
  const f=s.fight,a=intent(s)
  const damage=f.stun?0:Math.max(0,(a.attack||0)-f.block)
  const tags=[['易伤',f.mark],['虚弱',f.weak],['欠款',f.poison],['狂怒',f.rage?4:0]]
  const mine=[['力量',f.str],['必胜',f.fix],['双倍',f.double],['鸿运',f.lucky],['蓄能',f.reserve]]
  const stats=arr=>arr.filter(([,v])=>v).map(([k,v])=>k+' '+v).join('　')
  const playableNow=f.hand.some(id=>playable(s,id))
  return `<div class="encounter">
    <div><small>第 ${f.turn} 回合　/　${kinds[s.room.kind]}</small><h2>${roomName(s.room)}</h2>
    <b class="red">生命 ${f.hp} / ${f.max}</b>　${stats(tags)}${bar(f.hp,f.max,f.armor,'敌人生命')}</div>
    <div class="intent"><small>敌人意图</small><h3>${f.stun?'跳过行动':a.text}</h3>
    <span>${f.poison>=f.hp?'欠款将在行动前击败敌人':damage?'若现在结束，将损失 '+damage+' 点生命':'本回合预计不会受伤'}</span></div></div>
    <section class="player${s.hp*4<=s.max?' danger':''}" aria-label="我的状态">
      <div class="health"><b aria-live="polite">♥ 我的生命　${s.hp} / ${s.max}</b>${bar(s.hp,s.max,f.block,'我的生命')}</div>
      <div class="resources"><b class="gold">能量 ${f.energy}</b></div>
      ${button('end','结束回合',0,playableNow?'':'primary')}
      ${stats(mine)?'<div class="buffs">'+stats(mine)+'</div>':''}
    </section>
    <p class="sub">点击手牌直接打出 · 判定 ${f.fix?'必胜':s.items.includes(5)?'70%':'50%'}　抽牌堆 ${f.pile.length} / 弃牌堆 ${f.discard.length}</p>
    ${list(f.hand,(id,i)=>face(id,i,'play',!playable(s,id)))}
    ${playableNow?'':'<p class="gold">暂无可用手牌，请结束回合。</p>'}
    ${f.id===12?'<p>52D 在回合末生命不超过一半时进入狂怒，之后进攻 +4。</p>':''}`
}
function scene(s){
  switch(s.phase){
    case 'route':return title('第 '+s.floor+' 层　/　选择去处',s.floor===10?'最后一把':s.floor===1?'入场券只有半张':'长阶上的岔路',
      s.floor===1?'「另一半，赢了我就给你。」52D 把硬币推过桌沿。挑一个对手，往第十层走。':
      s.floor===10?'52D 把发卡摘下，压在那半张入场券上。「你想押什么？」':'生命、筹码、遗物和牌组会带到下一层。只能选一条路。')+
      '<div class="choices">'+s.route[s.floor-1].map((r,i)=>button('enter',
        '<small>'+icons[r.kind]+'　'+kinds[r.kind]+'</small><h3>'+roomName(r)+'</h3>'+(r.kind==='fight'||r.kind==='elite'||r.kind==='boss'?'<span>'+preview(s,r.id)+'</span>':'')+'<p>'+(s.floor===10?'终局 · 半血后提升攻击':r.kind==='fight'&&s.items.includes(3)?'赢得 34 枚筹码，三选一收牌':hints[r.kind])+'</p><strong>进入　→</strong>',i,'choice '+r.kind)).join('')+'</div>'
    case 'battle':return battle(s)
    case 'reward':return title('战斗胜利','带走一张牌',s.prize!=null?'获得遗物「'+relics[s.prize].join('」 · '):'点击收下，也可以保持精简的牌组。')+
      list(s.offer,(id,i)=>face(id,i,'take'))+button('skip','跳过奖励 →')
    case 'event':{
      const [name,line,...choices]=events[s.room.id]
      if(choices.every(c=>c.card!==undefined))return title('奇遇 · 选一张加入牌组',name,line)+
        list(choices,(c,i)=>face(c.card,i,'event',!eventAllowed(s,i)))
      return title('奇遇',name,line)+'<div class="choices">'+choices.map((label,i)=>button('event',label,i,'choice',!eventAllowed(s,i))).join('')+'</div>'
    }
    case 'rest':return title('休息','炉边客栈','牌桌旁的火还没熄。你只有时间做一件事。')+
      '<div class="choices">'+button('rest','休息 · 恢复 '+restGain(s)+' 点生命',0,'choice')+button('upgrade','强化一张牌',0,'choice',!s.deck.some(id=>id<100))+'</div>'
    case 'upgrade':case 'remove':{
      const up=s.phase==='upgrade'
      return title('牌组调整',up?'强化一张牌':'移除一张牌',up?'箭头右侧是强化后的数值。点击牌面强化，每张牌限一次。':'点击牌面永久移除，至少保留三张牌。')+
        list(s.deck,(id,i)=>up&&id>=100?'':face(up?id+100:id,i,'choose',false,up))+button('back','返回')
    }
    case 'shop':return title('夜市','筹码换命','购买后可以继续挑选。筹码仅在本局有效。')+
      '<div class="choices">'+s.stock.map(({kind,id,price,sold},i)=>{
        const [name,text]=kind==='relic'?relics[id]:kind==='card'?[card(id).name+' · '+card(id).cost+' 费',card(id).text]:
          kind==='heal'?['热汤','恢复 18 点生命。']:['剪刀','移除一张牌。']
        return button('buy','<b>'+name+'</b><p>'+text+'</p><strong>'+(sold?'售罄':price+' 筹码')+'</strong>',i,'choice',sold||price>s.cash||kind==='heal'&&s.hp===s.max||kind==='remove'&&s.deck.length<=3)
      }).join('')+'</div>'+button('leave','离开夜市 →')
    case 'won':case 'lost':{
      const win=s.phase==='won'
      return title(win?'通关 · 第十层':'止步于第 '+s.floor+' 层',win?'半张票，终于合上了':'桌上又空了一个位置',
        win?'52D 沉默了很久。「这一局，你赢了。下一次，还押命吗？」':'「知足是凡人的美德，胆怯是赌徒的禁忌。」')+
        '<p>击败 '+s.wins+' 位对手 · '+s.items.length+' 件遗物 · '+s.deck.length+' 张牌 · '+s.cash+' 枚筹码</p>'+button('new','再赌一局',0,'primary')
    }
  }
}
const rules=`<h2>赌桌规矩</h2>
<p>选路登上十层，击败 52D。每场抽五张牌，每回合基础能量为 3。牌面数字是费用，点击立即使用，目标只有当前对手。</p>
<p>结束回合后敌人按意图行动。护甲先抵伤，下回合清空。手牌进入弃牌堆，抽牌堆用尽时重新洗牌。标记限用的牌打出后本场移除。</p>
<p>判定基础成功率为 50%。只有写着判定的牌消耗必胜次数。力量提高每段伤害，易伤增加一半攻击伤害，虚弱令敌方攻击减半。欠款无视护甲。</p>
<p>每场战斗结束清空临时状态。精英和守桥人掉落遗物。生命归零本局结束。进度仅存本机，不涉及站内 D 币。</p>`
export function mount(host,uid,close) {
  const root=host.attachShadow({mode:'open'})
  const doc=host.ownerDocument
  const css=doc.createElement('link')
  css.rel='stylesheet';css.href=new URL('./style.css',import.meta.url).href
  const panel=doc.createElement('article')
  root.append(css,panel)
  const key='52dmeme.ascent.1.'+uid
  const fresh=()=>create(crypto.getRandomValues(new Uint32Array(1))[0])
  let s,view='',saved=true
  try{
    s=JSON.parse(localStorage.getItem(key),(_,value)=>{
      if(typeof value==='string'&&/[<>&"']/.test(value))throw Error('无效存档')
      return value
    })
  }catch{}
  if(!s||s.version!==1||!Array.isArray(s.route))s=fresh()
  function save(){
    try{localStorage.setItem(key,JSON.stringify(s));saved=true}catch{saved=false}
  }
  function render(){
    const deck=view==='deck',help=view==='help',reset=view==='reset'
    const main=deck?title('本局牌组','全部 '+s.deck.length+' 张','按获得顺序排列，⁺ 表示已经强化。')+list(s.deck,(id,i)=>face(id,i)):
      help?rules:reset?title('重新开始','放弃本局？','当前进度将被新的一局覆盖。')+button('new','确认重开',0,'primary'):scene(s)
    panel.innerHTML=`<header><div><small>52D MEME　 /　文字试玩版</small><h1>登神长阶 <em>地狱赌城</em></h1></div>
      <nav>${button('deck','牌组 '+s.deck.length)}${button('help','规则')}${button('reset','重开')}${close?button('close','退出'):''}</nav></header>
      <section class="status"><b>♠　赌徒</b><b class="red">生命 ${s.hp} / ${s.max}</b><b class="gold">筹码 ${s.cash}</b><span class="${saved?'':'warning'}">${saved?'已保存至本机':'无法保存，退出会丢失进度'}</span></section>
      <div class="track">${s.route.map((rooms,i)=>'<span class="'+(i+1===s.floor?'current':i+1<s.floor?'done':'')+'">'+(i+1<s.floor?'✓':i===4||i===9?'♛':i+1)+'</span>').join('')}</div>
      <div class="layout"><main>${view?button('backView','← 回到本局'):''}${main}</main>
      <aside><section><h3>随身遗物 · ${s.items.length}</h3>${s.items.map(id=>'<p><b class="gold">'+relics[id][0]+'</b>　'+relics[id][1]+'</p>').join('')}</section>
      <section><h3>牌桌记录</h3><ol aria-live="polite">${s.log.map(line=>'<li>'+line+'</li>').join('')}</ol></section></aside></div>`
  }
  panel.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(!b||b.disabled)return
    const a=b.dataset.act,old=s.phase,prior=view
    if(a==='close')return close?.()
    if(['deck','help','reset'].includes(a))view=view===a?'':a
    else if(a==='backView')view=''
    else {
      if(a==='new'){s=fresh();view=''}
      else act(s,a,Number(b.dataset.i))
      save()
    }
    render()
    if(old!==s.phase||prior!==view)host.scrollIntoView({block:'start'})
  })
  save()
  render()
}
