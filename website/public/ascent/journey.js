import {card,roles,roleOf,relics} from './game.js'
import {levels,inversions,traits,rooms,rules,daily,dayOf,hasTrait,legendary} from './ascension.js'

const button=(action,name,i=0,disabled=false)=>`<button data-act="${action}" data-i="${i}" ${disabled?'disabled':''}>${name}</button>`
function affixes(list){
  return list.map(name=>`<details class="affix ${legendary[name]?'legend':''}"><summary>${name}</summary>${traits[name]}</details>`).join('')
}
export function challengeInfo(s){
  const f=s.fight
  const notes=[]
  if(f.judge)notes.push('审判 · 本轮禁忌为'+f.judge+'牌')
  if(f.bridge===f.turn+1)notes.push('阿渡举盾 · 下回合发动重击')
  if(f.rule)notes.push('庄家改规 · '+rules[f.rule])
  if(f.finalTurn)notes.push('最后的赌局 · 双方逐轮 +2 力量，每轮额外 1 能量，治疗递减，第五轮起疲劳')
  if(f.sealed!=null)notes.push('封印 · '+relics[f.sealed][0]+'，第 '+f.release+' 回合解封')
  if(f.pollutes&&f.turn<=10)notes.push('污染 · 第 1、4、7、10 回合各向弃牌堆加入一张临时牌')
  if(hasTrait(f,'倒悬')&&f.turn%3!==1)notes.push((f.turn%3?'下':'本')+'回合敌人行动前交换护甲')
  if(!notes.length&&!f.traits?.length&&!f.stage)return ''
  return `<section class="tower-rules ${f.finalTurn?'last-bet':''}">${f.stage?'<b>第 '+(1+f.stage)+' 阶段</b>':''}${affixes(f.traits||[])}${notes.map(x=>'<p>'+x+'</p>').join('')}</section>`
}
export function risk(s,face){
  const kind=s.room.kind,[name,tip]=rooms[kind]
  let body=''
  if(kind==='market')body='<div class="choices">'+s.bids.map((id,i)=>`<div class="shop-item">${face(id)}${button('gold','72 金币',i,s.cash<72)}${button('blood','18 生命',i,s.hp<=18)}</div>`).join('')+'</div>'
  if(kind==='altar')body='<div class="cards">'+s.bids.map((id,i)=>face(id,i,'claim',s.max<=8)).join('')+'</div>'
  if(kind==='casino')body=button('stake','下注 20 金币',0,s.cash<20)
  if(kind==='chest')body=button('claim','接受噩梦并开箱')
  return `<div class="title"><small>险境</small><h2>${name}</h2><p>${tip}</p></div>${body}`
}
export function selector(job,cleared,level,inverse){
  const cap=Math.min(10,cleared+1)
  return `<section class="rank-choice"><label>升格 <select id="level">${levels.map(([name],n)=>`<option value="${n}" ${n===level?'selected':''} ${n>cap?'disabled':''}>${n} · ${name}${n>cap?'　锁定':''}</option>`).join('')}</select></label>
    <p>${levels[level][1]}${level>1?' · 叠加此前规则':''}</p>
    <details><summary>查看升格规则</summary>${levels.slice(1).map(([name,text],i)=>`<p>${i+1} · ${name}　${text}</p>`).join('')}</details>
    <label class="inverse"><input type="checkbox" id="inverse" ${inverse?'checked':''} ${cleared<0?'disabled':''}>逆位塔罗${cleared<0?' · 本职业通关后解锁':''}</label>
    <p>${inversions[job.id]}</p></section>`
}
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function records(progress,remote,online){
  const today=daily(remote?.day??dayOf())
  const board=rows=>rows?.length?rows.map((r,i)=>`<p>${i+1}. ${escape(r.name)} · ${roles[r.job].name}${r.inverse?'（逆位）':''} · 升格 ${r.level} · ${r.floor} 层${r.won?'通关':''} · ${r.moves} 步</p>`).join(''):'暂无记录'
  const history=progress.history.map(r=>`<details><summary>${roleOf(r).name} · 升格 ${r.level} · 第 ${r.floor} 层${r.won?'通关':'止步'}</summary>种子 ${r.seed} · ${r.awake||'尚未觉醒'} · ${r.deck.map(id=>card(id).name).join(' / ')}</details>`).join('')
  return `<h2>每日挑战</h2><p>北京时间零点换题 · ${roles[today.role].name} · 升格 ${today.level} · 种子 ${today.seed}</p>
  ${button('daily','开始或继续今日挑战')}<p>与普通局分开保存，可重复挑战，保留最佳成绩。</p>
  ${online?'<h3>今日群榜</h3>'+board(remote?.today)+'<h3>升格群榜</h3>'+board(remote?.best)+'<p>通关优先，其次比较升格、楼层和操作步数。</p>':'<p>在群聊进入高塔可参与群榜。</p>'}
  <h3>职业成就</h3>${roles.map(r=>`<p>${r.name}　${progress.best[r.id]==null?'等待首胜':'最高通关 '+progress.best[r.id]+' 阶 · 逆位已解锁'}${progress.best[r.id]===10?' · 高塔征服者':''}</p>`).join('')}
  <h3>本机最近 20 局</h3>${history||'暂无记录'}`
}
