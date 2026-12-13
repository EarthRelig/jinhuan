import {keepers,keeperOf,chapter,chapters} from './keepers.js'
import {eventText,schools,relicTier} from './expansion.js'
import {hexCount,fatigueDamage,fatigueStart,roles,roleOf,canRemove,actualCost,curseDamage,cards,activeKeeper,restore,practice,create,act,preview,roomName,card,relics,intent,playable,restGain,events,eventAllowed} from './game.js'

export function openAscent(doc,uid,onPlaying) {
  const dialog=doc.createElement('dialog')
  dialog.setAttribute('aria-label','草饲高塔')
  dialog.style.cssText='box-sizing:border-box;width:min(1120px,96%);height:min(870px,96dvh);max-width:100vw;max-height:100dvh;border:1px solid #6a5a40;padding:0;background:#101416;color:#efe6d4;border-radius:10px;box-shadow:0 0 0 100vmax #000b'
  const host=doc.createElement('div')
  dialog.append(host)
  doc.body.append(dialog)
  dialog.addEventListener('close',()=>{onPlaying?.(false);dialog.remove()},{once:true})
  mount(host,uid,()=>dialog.close(),onPlaying)
  dialog.showModal()
}
const kinds={fight:'遭遇',elite:'精英',boss:'关主',shop:'商店',event:'奇遇',rest:'休息'}
const hints={fight:'赢得 22 枚筹码，三选一收牌',elite:'高危战斗 · 额外获得一件遗物',shop:'购买卡牌、遗物或精简牌组',rest:'恢复生命或永久强化一张牌',event:'两种选择，代价各不相同',boss:'击败守桥人，夺取遗物并恢复 15 点生命'}
const icons={fight:'♠',elite:'♣',boss:'♛',shop:'♦',rest:'♥',event:'?'}
const button=(a,name,i=0,cls='',disabled=false)=>`<button class="${cls}" data-act="${a}" data-i="${i}" ${disabled?'disabled':''}>${name}</button>`
const title=(tag,name,line)=>`<div class="title"><small>${tag}</small><h2>${name}</h2><p>${line}</p></div>`
function face(id,i,action,disabled=false,compare=false,cost) {
  const c=card(id)
  const value=compare?`<em class="upgrade-diff">${c.base} → <strong>${c.v}</strong></em>`:`<strong>${c.v}</strong>`
  const effect=id>=100?c.template.replace('#',value):c.text
  const label=[c.school,c.rarity,c.tag].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ')
  const copy=`<span class="cost${cost!=null&&cost!==c.cost?' reduced':''}">${cost??c.cost}</span><b>${c.name}</b><small data-tier="${c.rarity}">${label}</small><span>${effect}</span>`
  return action?button(action,copy,i,'card',disabled):'<div class="card">'+copy+'</div>'
}
const list=(ids,fn)=>'<div class="cards">'+ids.map(fn).join('')+'</div>'
function bar(hp,max,armor,label) {
  const badge=armor>0?`<b class="armor"><span aria-hidden="true"></span>护甲 ${armor}</b>`:''
  return `<div class="life-bar${armor>0?' armored':''}">
    <meter aria-label="${label}" min="0" max="${max}" value="${hp}"></meter>${badge}
  </div>`
}
function hallmark(k){
  return `<div class="signature"><b>${k.skill}</b>　${k.rule}</div>`
}
function collection(){
  return title(cards.length+' 张卡牌　/　'+relics.length+' 件遗物','构筑图鉴','按流派查看卡牌。箭头右侧是强化后的数值。守关信物收录在守关者名录。')+
    schools.map(school=>{
      const ids=cards.map((_,i)=>i).filter(i=>card(i).school===school)
      return '<details><summary>'+school+' · '+ids.length+' 张</summary>'+list(ids,id=>face(id+100,0,null,false,true))+'</details>'
    }).join('')+
    ['初始','普通','罕见','稀有'].map(tier=>{
      const group=relics.filter((_,i)=>relicTier(i)===tier)
      return '<details><summary>'+tier+'遗物 · '+group.length+' 件</summary>'+group.map(([name,text])=>'<p><strong>'+name+'</strong>　'+text+'</p>').join('')+'</details>'
    }).join('')
}
function codex(s){
  return title('天上人间　/　48 席','守关者名录','以当前牌组满血试战，难度按第 11 层计算。试战不影响主线进度，不掉落奖励。')+
    '<label class="lookup">查找守关者<input type="search" placeholder="昵称、称号、技能或信物"></label><p class="empty" hidden>没有匹配的守关者。</p>'+
    '<div class="roster">'+keepers.map(k=>`<section>
      <small>${k.title}${s.trophies.includes(k.id)?'　✓ 已击败':''}</small><h3>${k.name}</h3>
      ${hallmark(k)}<p><strong>${k.item}</strong>　${k.boon}</p>
      ${button('practice','试战 →',k.id)}</section>`).join('')+'</div>'
}
function route(s){
  const rooms=s.route[s.floor-1],k=keeperOf(rooms[0])
  const label=s.floor===1?'入场券只有半张':s.floor===10?'赌城最后一桌':s.floor===31?'半张票的背面':k?(rooms[0].trial?'封印试炼':k.title):'高塔里的岔路'
  const line=s.floor===1?'「另一半，赢了我就给你。」52D 把硬币推过桌沿。挑一个对手，往第十层走。':
    s.floor===10?'52D 把发卡摘下，压在半张入场券上。「你想押什么？」':
    s.floor===31?'「你还记得吗？我们赌的，从来就不是这张票。」':k?'「'+k.quote+'」':'生命、筹码、遗物和牌组会带到下一层。只能选一条路。'
  return title('第 '+s.floor+' 层　/　'+chapters[chapter(s.floor)],label,line)+
    '<div class="choices">'+rooms.map((r,i)=>{
      const boss=keeperOf(r)
      const desc=boss?hallmark(boss)+'<p>信物 · '+boss.item+'　'+boss.boon+'</p>'+
        (r.trial?'<strong>胜利可得一枚封印。绕行会错过隐藏终章。</strong>':''):
        '<p>'+(s.floor===10?'半血后提升攻击':s.floor===31?'每回合逆序借用一件信物原主的技能。第 4 张牌起每张使本回合进攻 +4，半血后狂怒。':
        r.kind==='fight'&&s.items.includes(3)?'赢得 34 枚筹码，三选一收牌':hints[r.kind])+'</p>'
      return button('enter','<small>'+icons[r.kind]+'　'+kinds[r.kind]+'</small><h3>'+roomName(r)+'</h3>'+
        (['fight','elite','boss'].includes(r.kind)?'<span>'+preview(s,r.id)+'</span>':'')+desc+'<strong>进入　→</strong>',i,'choice '+r.kind)
    }).join('')+'</div>'
}
function battle(s){
  const f=s.fight,a=intent(s)
  const damage=fatigueDamage(s)+curseDamage(s)+(f.stun?0:Math.max(0,(a.attack||0)-f.block))
  const tags=[['易伤',f.mark],['虚弱',f.weak],['欠款',f.poison],['狂怒',f.rage?4:0]]
  const mine=[['力量',f.str],['必胜',f.fix],['双倍',f.double],['鸿运',f.lucky],['蓄能',f.reserve],['减费',f.discount],['长红',f.fortune],['红线',f.painPower],['分期',f.installment],['铸甲',f.forge],['诅咒层数',hexCount(s)],[f.triggered.shuffle?'本回合已洗牌 · 累计':'累计洗牌',f.shuffles],['本回合弃牌',f.dropped],['黑契',f.pact],['分红',f.profit],['败中求胜',f.scrap],['返场',f.whirl]]
  const stats=arr=>arr.filter(([,v])=>v).map(([k,v])=>k+' '+v).join('　')
  const playableNow=f.hand.some(id=>playable(s,id))
  return `<div class="encounter">
    <div><small>第 ${f.turn} 回合　/　${kinds[s.room.kind]}</small><h2>${roomName(s.room)}</h2>
    <b class="red">生命 ${f.hp} / ${f.max}</b>　${stats(tags)}${bar(f.hp,f.max,f.armor,'敌人生命')}</div>
    <div class="intent"><small>敌人意图</small><h3>${f.stun?'跳过行动':a.text}</h3>
    <span>${f.poison>=f.hp?'欠款将在行动前击败敌人':damage?'若现在结束，将损失 '+damage+' 点生命':'本回合预计不会受伤'}</span></div></div>
    ${f.turn>=fatigueStart-3&&f.poison<f.hp?'<p class="red">'+(fatigueDamage(s)?'疲劳 · 本回合结束失去 '+fatigueDamage(s)+' 点生命，之后每回合多失去 1 点。':'第 '+fatigueStart+' 回合起将受到递增的疲劳伤害。')+'护甲无法抵挡。</p>':''}
    ${keeperOf(s.room)?hallmark(keeperOf(s.room)):f.id===13?hallmark(activeKeeper(s))+
      '<p class="echo">下回合 · '+activeKeeper(s,1).skill+'　'+activeKeeper(s,1).rule+'</p><p class="echo">终局加注 · 第 4 张牌起每张使本回合进攻 +4。回合末若生命不超过一半，狂怒 +4。</p>':''}
    <section class="player${s.hp*4<=s.max?' danger':''}" aria-label="我的状态">
      <div class="health"><b aria-live="polite">♥ 我的生命　${s.hp} / ${s.max}</b>${bar(s.hp,s.max,f.block,'我的生命')}</div>
      <div class="resources"><b class="gold">能量 ${f.energy}</b></div>
      ${button('end','结束回合',0,playableNow?'':'primary')}
      ${stats(mine)?'<div class="buffs">'+stats(mine)+'</div>':''}
    </section>
    <p class="sub">点击手牌直接打出 · 判定 ${f.fix?'必胜':s.items.includes(5)?'70%':'50%'}　抽牌堆 ${f.pile.length} / 弃牌堆 ${f.discard.length}</p>
    ${s.items.includes(21)?'<p class="sub">义眼 · '+(f.pile.slice(-3).reverse().map(id=>card(id).name).join(' → ')||'抽牌堆已空')+'</p>':''}
    ${f.hand.some(id=>id%100>=96)?'<p class="red">回合末将触发手中剩余的诅咒。</p>':''}
    ${list(f.hand,(id,i)=>face(id,i,'play',!playable(s,id),false,actualCost(s,id)))}
    ${f.used>=16?'<p>本回合已出 '+f.used+' / 24 张牌。</p>':''}
    ${playableNow?'':'<p class="gold">暂无可用手牌，请结束回合。</p>'}
    ${f.id===12?'<p>52D 在回合末生命不超过一半时进入狂怒，之后进攻 +4。</p>':''}`
}
function scene(s){
  if(s.practice&&s.phase!=='battle')return title('图鉴试战 · '+keeperOf(s.room).name,s.phase==='won'?'试战胜利':'试战落败','主线进度未变。')+button('return','返回名录',0,'primary')
  switch(s.phase){
    case 'route':return route(s)
    case 'battle':return battle(s)
    case 'pass':{
      const n=chapter(s.floor),hidden=s.floor===30
      return title(chapters[n]+' · 已攻克',hidden?'两枚封印，一张旧票':'下一站 · '+chapters[n+1],
        ['52D 把另一半票推过来。接缝处浮出四十八个名字。','长街的灯逐盏熄灭。尽头的王座，正等着下一位挑战者。','票背的两枚封印亮了起来。你可以带着胜利离开，也可以再赌一次。'][n])+
        (keeperOf(s.room)?'<p>获得信物 · '+keeperOf(s.room).item+'　'+keeperOf(s.room).boon+'</p>':'')+
        '<p>保留当前构筑和筹码，继续时恢复 '+(hidden?30:26)+' 点生命。第 13 和 23 层的试炼各有一枚封印。</p>'+
        button('ascend',hidden?'进入隐藏终章':'继续登阶 →',0,'primary')+(hidden?button('finish','收下胜利'):'')
    }
    case 'reward':return title('战斗胜利',s.items.includes(29)?'贪婪之冠 · 还需选 '+s.picks+' 张':'带走一张牌',keeperOf(s.room)?'信物 · '+keeperOf(s.room).item+'　'+keeperOf(s.room).boon+(s.room.trial?' 已获得一枚封印。':''):s.prize!=null?'获得遗物「'+relics[s.prize].slice(0,2).join('」 · '):s.items.includes(29)?'本次必须选择两张牌。':'点击收下，也可以保持精简的牌组。')+
      list(s.offer,(id,i)=>face(id,i,'take'))+(s.items.includes(29)?'':button('skip','跳过奖励 →'))
    case 'event':{
      const [name,line,...choices]=events[s.room.id]
      if(!eventAllowed(s,0)&&!eventAllowed(s,1))return title('奇遇',name,'当前无法达成任何条件。')+button('leave','离开')
      if(choices.every(c=>c.card!==undefined))return title('奇遇 · 选一张加入牌组',name,line)+
        list(choices,(c,i)=>face(c.card,i,'event',!eventAllowed(s,i)))
      return title('奇遇',name,line)+'<div class="choices">'+choices.map((label,i)=>button('event',eventText(label)+(label.curse?'<p>'+card(label.curse).text+'</p>':''),i,'choice',!eventAllowed(s,i))).join('')+'</div>'
    }
    case 'rest':return title('休息',roomName(s.room),s.trophies.some(id=>keepers[id].name==='麦麦')?'麦麦认出了你衣领上的麦穗扣。「老朋友，面包给你留着呢。」':'麦麦往炉里添了把柴。「火还够烤一炉面包，或者淬一张牌。」')+
      '<div class="choices">'+button('rest','休息 · 恢复 '+restGain(s)+' 点生命',0,'choice')+button('upgrade','强化一张牌',0,'choice',!s.deck.some(id=>id<100))+'</div>'
    case 'upgrade':case 'remove':{
      const up=s.phase==='upgrade'
      return title('牌组调整',up?'强化一张牌':'移除一张牌',up?'箭头右侧是强化后的数值。点击牌面强化，每张牌限一次。':'至少保留三张牌，其中一张须能反复造成伤害或施加欠款，且不依赖额外条件。')+
        list(s.deck,(id,i)=>up&&id>=100?'':face(up?id+100:id,i,'choose',!up&&!canRemove(s,i),up))+button('back','返回')
    }
    case 'shop':return title('夜市','筹码换命','购买后可以继续挑选。筹码仅在本局有效。')+
      '<div class="choices">'+s.stock.map(({kind,id,price,sold},i)=>{
        const [name,text]=kind==='relic'?[relics[id][0]+' · '+relicTier(id),relics[id][1]]:kind==='card'?[card(id).name+' · '+card(id).cost+' 费',card(id).school+' · '+card(id).rarity+'　'+card(id).text]:
          kind==='heal'?['热汤','恢复 18 点生命。']:['剪刀','移除一张牌。']
        const buy=button('buy','<b>'+name+'</b><p>'+text+'</p><strong>'+(sold?'售罄':price+' 筹码')+'</strong>',i,'choice',sold||price>s.cash||kind==='heal'&&s.hp===s.max||kind==='remove'&&s.deck.length<=3)
        const hp=Math.ceil(price/4)
        return s.items.includes(25)&&!sold&&['card','relic'].includes(kind)?'<div class="barter">'+buy+button('barter','改付 '+hp+' 生命',i,'',s.hp<=hp)+'</div>':buy
      }).join('')+'</div>'+button('leave','离开夜市 →')
    case 'won':case 'lost':{
      const win=s.phase==='won'
      return title(win?'通关 · 第 '+s.floor+' 层':'止步于第 '+s.floor+' 层',win?(s.floor===31?'最后的庄家':'高塔之巅'):'桌上又空了一个位置',
        win?(s.floor===31?'52D 把座位让给了你。「下次有人来，记得把票撕成两半。」':'你登上了王座。集齐第 13、23 层的封印，还可以挑战隐藏终章。'):'「知足是凡人的美德，胆怯是赌徒的禁忌。」')+
        '<p>击败 '+s.wins+' 位对手 · '+s.items.length+' 件遗物 · '+s.deck.length+' 张牌 · '+s.cash+' 枚筹码</p>'+button('roles','再赌一局',0,'primary')
    }
  }
}
const rules=`<h2>赌桌规矩</h2>
<p>手牌上限 12 张，每回合最多打出 24 张。单场战斗从第 ${fatigueStart} 回合起，回合末因疲劳失去 1 点生命，之后每回合多失去 1 点，无视护甲。能力牌打出后本场持续生效，消耗牌打出后本场移除。主动弃牌不包括回合结束时的自动弃牌。诅咒会在回合末触发，提前打出或丢弃即可避开。诅咒层数按永久牌组中的诅咒张数加上本场「代价」生成的噩梦计算。净化只移除本场手牌，不扣层数。</p>
<p>第一张奖励更容易匹配已有的流派，精英与守关者提高稀有牌的出现权重。商店出售普通、罕见和稀有卡牌。选牌前可以在主菜单查看构筑图鉴。</p>
<p>三章共 30 层。第 10 层击败 52D 后，群友守关者登场。击败第 13 和 23 层试炼守关者可开启第 31 层。每回合抽五张牌，每回合基础能量为 3。牌面数字是费用，点击立即使用，目标只有当前对手。</p>
<p>结束回合后敌人按意图行动。护甲先抵伤，下回合清空。手牌进入弃牌堆，抽牌堆用尽时重新洗牌。减费效果会在打出下一张非 X 费牌时用掉，包括原本就是零费的牌。</p>
<p>判定基础成功率为 50%。只有写着判定的牌消耗必胜次数。力量提高每段伤害，易伤增加一半攻击伤害，虚弱令敌方攻击减半。欠款无视护甲。</p>
<p>每场战斗结束清空临时状态。精英和守桥人掉落遗物。群友守关者掉落信物并恢复 8 点生命。生命归零本局结束。进度仅存本机，不涉及站内 D 币。</p>`
function coverArt(){
  // Pamela Colman Smith, The Tower (1909), public domain.
  // https://commons.wikimedia.org/wiki/File:RWS_Tarot_16_Tower.jpg
  const ticks=Array.from({length:120},(_,i)=>
    `<path transform="rotate(${3*i})" d="M0 -292v${i%5?5:16}"/>`).join('')
  const stars=Array.from({length:84},(_,i)=>
    `<circle cx="${(i*739)%997}" cy="${(i*i*137+31)%641}" r="${.4+i%4*.23}"/>`).join('')
  return `<svg class="sky" aria-hidden="true" viewBox="0 0 1000 650" preserveAspectRatio="none" fill="#f3d693">${stars}</svg>
    <div class="spread" aria-hidden="true">
      <svg class="orbit" viewBox="-330 -330 660 660" fill="none" stroke="currentColor">
        <circle r="314"/><circle r="297"/><circle r="266"/><circle r="260"/>${ticks}
        <path d="M0 -260 225 130H-225Z M0 260 225 -130H-225Z"/>
        ${Array.from({length:12},(_,i)=>`<path transform="rotate(${i*30})" fill="#ffdc91" d="M0 -328 3 -317 10 -314 3 -311 0 -300 -3 -311 -10 -314 -3 -317Z"/>`).join('')}
      </svg>
      <img class="cover-card wheel" alt="" src="/ascent/wheel-of-fortune.webp">
      <svg class="cover-card reverse" viewBox="0 0 180 312" stroke="#dbb574" fill="none">
        <rect x="6" y="6" width="168" height="300" rx="4"/><rect x="11" y="11" width="158" height="290"/>
        <path d="M90 12 169 156 90 300 11 156Z M11 11 169 301M11 301 169 11"/>
        <g transform="translate(90 156)">
          ${Array.from({length:16},(_,i)=>`<ellipse transform="rotate(${i*11.25})" rx="19" ry="69"/>`).join('')}
          <circle r="34" fill="#581f26"/><path d="M-28 0Q0 -32 28 0Q0 32 -28 0Z"/><circle r="10" fill="#dbb574"/>
        </g>
        <circle cx="90" cy="53" r="14"/><circle cx="90" cy="259" r="14"/>
      </svg>
      <img class="cover-card tower" alt="" src="/ascent/tower.webp">
    </div>`
}
function chooseRole(r,active,home){
  const counts=new Map()
  for(const id of r.deck)counts.set(id,(counts.get(id)||0)+1)
  return `<main class="role-page">
    <div class="role-top">${button('backView',home?'← 返回主菜单':'← 返回结算')}<small>草饲高塔　/　职业选择</small></div>
    <div class="role-grid">
      <section class="role-art"><img src="${new URL(r.art,import.meta.url).href}" alt="韦特塔罗 · ${r.tarot}" width="736" height="1280">
        <p>「${r.motto}」</p>
      </section>
      <section class="role-info">
        <h2>选择职业</h2>
        <div class="arcana">${r.arcana}　·　${r.tarot}</div>
        <div class="role-options">${roles.map((job,i)=>`<button data-act="role" data-i="${i}" aria-pressed="${r===job}">${job.name}${r===job?'　✓':''}</button>`).join('')}</div>
        <div class="role-stats"><b class="red">♥ 生命 ${r.hp}</b><b class="gold">筹码 ${r.cash}</b><b>牌组 ${r.deck.length} 张</b></div>
        ${r.talent?`<h3><small>职业天赋</small>${r.talent.name}</h3><p>${r.talent.text}</p>`:''}
        ${r.items.map(id=>`<h3><small>初始遗物</small>${relics[id][0]}</h3><p>${relics[id][1]}</p>`).join('')}
        <details><summary>初始牌组 · ${r.deck.length} 张</summary>
          ${[...counts].map(([id,n])=>`<p><strong>${card(id).name} ×${n}</strong>　${card(id).cost} 费　${card(id).text}</p>`).join('')}
        </details>
        <p class="role-tip">${r.tip}</p>
        ${active?'<p class="red">出发后将覆盖第 '+active.floor+' 层的存档。</p>':''}
        ${button('new',active?'确认重开 · '+r.name:'以'+r.name+'身份出发　→',0,'primary')}
      </section>
    </div></main>`
}
function homePage(s,started,saved,close){
  const finished=['won','lost'].includes(s.phase)
  const active=started&&!finished
  const status=active?chapters[chapter(s.floor)]+'　·　第 '+s.floor+' 层　·　生命 '+s.hp+' / '+s.max:
    finished?(s.phase==='won'?'上局通关':'上局止步')+'　·　第 '+s.floor+' 层':'三章旅程　◆　四十八位守关者'
  return `<section class="cover">
    <div class="cover-top"><small>52D MEME　 /　文字版</small>${close?button('close','退出'):''}</div>
    ${coverArt()}
    <div class="home-body">
      <div class="arcana-title" aria-hidden="true">XVI　✦　THE TOWER</div>
      <h1>草饲高塔</h1>
      <p class="motto">知足是凡人的美德，胆怯是赌徒的禁忌。</p>
      <div class="home-actions">
        <p class="progress">${status}</p>
        ${active?button('resume','继续游戏',0,'primary')+button('roles','开始新局'):button('roles','开始游戏',0,'primary')}
        <div class="books">${button('codex','守关者名录')}${button('collection','构筑图鉴')}</div>${button('help','玩法说明')}
        ${finished?button('resume','查看上局结算'):''}
      </div>
      <p class="save-note">${saved?'进度自动保存在本机':'本机存档不可用，退出后进度将丢失'}</p>
    </div>
  </section>`
}
export function mount(host,uid,close,onPlaying) {
  const root=host.attachShadow({mode:'open'})
  const doc=host.ownerDocument
  const css=doc.createElement('link')
  css.rel='stylesheet';css.href=new URL('./style.css',import.meta.url).href
  const panel=doc.createElement('article')
  root.append(css,panel)
  const key='52dmeme.ascent.1.'+uid
  let selected=roles[0]
  const fresh=()=>create(crypto.getRandomValues(new Uint32Array(1))[0],selected.id)
  let s,mainRun,view='',saved=true,home=true
  try{
    s=JSON.parse(localStorage.getItem(key),(_,value)=>{
      if(typeof value==='string'&&/[<>&"']/.test(value))throw Error('无效存档')
      return value
    })
  }catch{}
  let started=!!s&&s.version===1&&Array.isArray(s.route)
  if(!started)s=fresh()
  restore(s)
  function save(){
    if(s.practice)return
    try{localStorage.setItem(key,JSON.stringify(s));saved=true}catch{saved=false}
  }
  function render(){
    onPlaying?.((!home||!!s.practice)&&!['won','lost'].includes(s.phase))
    const deck=view==='deck',help=view==='help',role=roleOf(s)
    if(view==='roles'){
      panel.classList.remove('on-cover')
      panel.innerHTML=chooseRole(selected,started&&!['won','lost'].includes(s.phase)?s:null,home)
      return
    }
    if(home&&!s.practice){
      const body=view==='collection'?collection():help?rules:view==='codex'?codex(s):''
      panel.classList.toggle('on-cover',!body)
      panel.innerHTML=body?button('backView','← 返回主菜单')+'<main class="menu-view">'+body+'</main>':homePage(s,started,saved,close)
      return
    }
    panel.classList.remove('on-cover')
    const start=chapter(s.floor)*10
    const main=view==='codex'?codex(s):deck?title('本局牌组','全部 '+s.deck.length+' 张','按获得顺序排列，⁺ 表示已经强化。')+list(s.deck,(id,i)=>face(id,i)):
      help?rules:scene(s)
    panel.innerHTML=`<header><div><small>52D MEME　 /　文字试玩版</small><h1>草饲高塔 <em>${s.practice?'图鉴试战':chapters[chapter(s.floor)]}</em></h1></div>
      <nav>${button('deck','牌组 '+s.deck.length)}${button('help','规则')}${s.practice?button('return','结束试战'):button('codex','名录')+button('home','主菜单')}${close?button('close','退出'):''}</nav></header>
      <section class="status"><b>${role.name}</b><b class="red">生命 ${s.hp} / ${s.max}</b><b class="gold">筹码 ${s.cash}</b>${s.practice?'试战 · 不存档':'<b>封印 '+s.seals+'/2</b>'}<span class="${saved?'':'warning'}">${s.practice?'':saved?'已保存至本机':'无法保存，退出会丢失进度'}</span></section>
      ${s.practice?'':'<div class="track">'+s.route.slice(start,start+10).map((rooms,i)=>{
        const floor=start+i+1
        return '<span title="第 '+floor+' 层" class="'+(floor===s.floor?'current':floor<s.floor?'done':'')+'">'+(floor<s.floor?'✓':rooms[0].trial?'◆':rooms[0].kind==='boss'?'♛':floor)+'</span>'
      }).join('')+'</div>'}
      <div class="layout"><main>${view?button('backView','← 回到本局'):''}${main}</main>
      <aside>${role.talent?`<section><h3>职业天赋 · ${role.talent.name}</h3><p>${role.talent.text}${s.fight&&role.talent.when==='firstFail'&&s.fight.failures?'（本场已触发）':''}</p></section>`:''}${s.trophies.length?'<section><h3>守关信物 · '+s.trophies.length+'</h3>'+s.trophies.map(id=>'<p><strong>'+keepers[id].item+'</strong>　'+keepers[id].boon+'</p>').join('')+'</section>':''}<section><h3>随身遗物 · ${s.items.length}</h3>${s.items.map(id=>'<p><b class="gold">'+relics[id][0]+'</b>　'+relics[id][1]+'</p>').join('')}</section>
      <section><h3>牌桌记录</h3><ol aria-live="polite">${s.log.map(line=>'<li>'+line+'</li>').join('')}</ol></section></aside></div>`
  }
  let query=''
  function filterRoster(){
    const input=panel.querySelector('.lookup input')
    if(!input)return
    input.value=query
    const term=query.trim().toLowerCase()
    let shown=0
    for(const row of panel.querySelectorAll('.roster section')){
      row.hidden=!row.textContent.toLowerCase().includes(term)
      if(!row.hidden)shown++
    }
    panel.querySelector('.empty').hidden=shown>0
  }
  panel.addEventListener('input',e=>{
    if(e.target.matches('.lookup input')){query=e.target.value;filterRoster()}
  })
  panel.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(!b||b.disabled)return
    const a=b.dataset.act,old=s.phase,prior=view,wasHome=home
    if(a==='close')return close?.()
    if(a==='home'){home=true;view=''}
    else if(a==='resume'){home=false;view=''}
    else if(a==='practice'){mainRun=s;s=practice(s,Number(b.dataset.i));view=''}
    else if(a==='return'){s=mainRun;mainRun=null;view='codex'}
    else if(a==='roles'){selected=roleOf(s);view='roles'}
    else if(a==='role')selected=roles[Number(b.dataset.i)]
    else if(['deck','help','codex','collection'].includes(a))view=view===a?'':a
    else if(a==='backView')view=''
    else {
      if(a==='new'){s=fresh();started=true;home=false;view='';query=''}
      else act(s,a,Number(b.dataset.i))
      save()
    }
    render()
    if(view==='codex')filterRoster()
    if(old!==s.phase||prior!==view||wasHome!==home)host.scrollIntoView({block:'start'})
  })
  render()
}
