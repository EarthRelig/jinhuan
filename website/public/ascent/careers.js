// 第一位是原职业，第二位是共用这张牌的职业。强化沿用同一归属。
const families={
  gambler:[2,3,14,15,17,29,38,40,41,42,43,44,45,46,82,83,84,85,86,87,88,200,201,212,213],
  berserker:[16,21,22,24,25,47,48,49,50,51,53,202,203],
  sentinel:[20,68,69,70,71,72,73,74,208,209],
  alchemist:[30,31,54,55,56,57,58,59,60,204,205],
  pact:[89,91,92,93,94,95,214,215],
  magician:[26,32,36,37,63,66,67,75,76,77,78,79,80,81,210,211],
}
export const owners=new Map(Object.entries(families).flatMap(([role,ids])=>ids.map(id=>[id,role])))
export const partner={46:'alchemist',49:'alchemist',79:'alchemist',214:'alchemist',95:'gambler',22:'sentinel'}
export const colors={gambler:'#efbf59',berserker:'#fa7378',sentinel:'#79bce7',alchemist:'#5cdbab',pact:'#cb8aff',magician:'#9898ff',reaper:'#a7c7b5'}
// Pamela Colman Smith, public domain. Wikimedia Commons: File:RWS Tarot <art>.jpg
export const careers=[
  {id:'sentinel',name:'铁卫',arcana:'IV',tarot:'皇帝',art:'04_Emperor.jpg',hp:84,cash:25,items:[81],deck:[0,0,1,1,8,20,74,209,69,33],
    motto:'我的盾后，就是国境。',tip:'切到反击挡住攻击，或先叠甲再用破阵强化攻击。',
    talent:{name:'三军令',text:'每回合可换一次架势。坚守保留一半护甲，反击完防造成 7 伤，破阵每次攻击消耗至多 4 甲，首段每点 +2。'}},
  {id:'alchemist',name:'炼金术士',arcana:'XIV',tarot:'节制',art:'14_Temperance.jpg',hp:67,cash:32,items:[82],deck:[0,0,1,1,13,30,54,57,56,205],
    motto:'只差一滴，毒药就能变成解药。',tip:'用毒术牌装入毒素，再注入火焰引爆。凑齐三色可以同时攻防。',
    talent:{name:'三相蒸馏',text:'每回合免费注入一种材料。主动施毒也注入毒素。三瓶满时自动反应，清空试剂槽。'}},
  {id:'pact',name:'契约者',arcana:'XV',tarot:'恶魔',art:'15_Devil.jpg',hp:77,cash:36,items:[83],deck:[0,0,1,1,89,92,94,96,215,13],
    motto:'你只需要在这里签字。',tip:'手中噩梦即使打出也会反噬。用厄运转嫁或赎契处理它。',
    talent:{name:'赊账',text:'每回合可借 1 能量，两回合后扣 2 能量，每欠 1 点失去 4 生命。或花 1 能量移除最早一道附身并造成 10 伤。'}},
  {id:'magician',name:'魔术师',arcana:'I',tarot:'魔术师',art:'01_Magician.jpg',hp:65,cash:30,items:[84],deck:[0,0,1,1,26,76,80,81,36,211],
    motto:'猜猜我的另一只手里有什么？',tip:'把关键牌藏到下回合，避免被换手弃掉，或送回手中凑连击。',
    talent:{name:'袖里乾坤',text:'每回合可袖藏一张手牌，最多存三张。随时取回，隔回合取回首张时下一张非 X 费牌减 1 费。'}},
  {id:'reaper',name:'送葬者',arcana:'XIII',tarot:'死神',art:'13_Death.jpg',hp:66,cash:26,items:[85],deck:[0,0,1,1,13,6],
    motto:'钟声响过三遍，他们就会回来。',tip:'骷髅输出，怨灵死亡施毒，傀儡护身。献祭可提前触发死亡效果。',
    talent:{name:'引魂灯',text:'每回合可花 1 魂召唤或免费献祭一次，最多三位随从。随从行动两次后死亡，返还 1 魂。主动献祭也会返魂。'}},
]
export const awakenings={
  gambler:[['千王之王','每回合首次非保底普通判定失败时重掷一次。'],['赌场大亨','判定成功多得 1 筹码，每回合可兑换两次。'],['命运赌徒','加注的收益与失败惩罚均翻倍。']],
  berserker:[['嗜血之王','每回合首次主动失血额外 +2 血怒，狂击只需 3 血怒。'],['不死之躯','每战首次致命伤保留 1 生命并获得 15 甲。'],['猩红暴君','生命上限降低四分之一，每回合首次主动失血后，下一次攻击多一段。']],
  sentinel:[['不落王城','坚守保留全部护甲，最多 15 点。'],['荆棘王冠','反击伤害翻倍，穿透敌甲。'],['铁骑奔袭','破阵每消耗 1 甲额外 +1 伤害。']],
  alchemist:[['腐化','每次反应增加 1 层中毒。'],['焰心','反应含火时额外造成 4 伤害。'],['初雪','反应恰含一瓶霜时获得 1 甲并抽 1 张。']],
  pact:[['拒付','所有到期债务减少 1 能量，最低为零。'],['以咒养咒','每次附身获得 7 护甲。'],['收债人','每回合首次借款使敌人失去 9 生命。']],
  magician:[['千面','每回合可袖藏两次，首次取回隔回合的牌额外获得 3 甲。'],['飞花','每回合前 3 张主动弃牌各造成 2 伤害。'],['谢幕','每回合第三张牌使你抽 1 张，奇数回合再获得 1 能量。']],
  reaper:[['白骨军团','每只骷髅每次行动额外造成 5 伤害。'],['安息','每个随从死亡时获得 2 甲。'],['挽歌','每个随从死亡时额外造成 5 伤害。']],
}
export const stanceNames=['坚守','反击','破阵']
export const materials=['毒素','火焰','寒霜']
export const spirits=['骷髅','怨灵','傀儡']
export const gifts=['开战获得 1 次必胜并抽 1 张','半血及以下每段攻击 +1','回合开始获得 2 甲','每回合首次攻击施加 1 层中毒','开战每层诅咒获得 1 力量，最多 3','每回合首次主动弃牌抽 1 张','每回合结束令敌方失去 2 生命']

// 每张牌的文字和结算共用同一组效果。编号按追加顺序持久化。
export const verbs={
  strike:'造成 # 点伤害',guard:'获得 # 甲',draw:'抽 # 张',energy:'获得 # 能量',power:'本场力量 +#',
  bleed:'失去 # 生命',fury:'获得 # 血怒',rageHit:'造成 # 加当前血怒的伤害',lowHit:'造成 # 伤，半血及以下翻倍',heal:'恢复 # 生命',
  command:'军令 # 点。坚守获得等量甲，反击本回合反伤增加等量，破阵消耗至多等量甲造成双倍伤害',
  thorn:'本回合完防反伤 +#',keep:'下回合保留至多 # 甲',shieldHit:'造成 # 加一半护甲的伤害',
  flame:'注入 # 瓶火焰',ice:'注入 # 瓶寒霜',toxin:'施加 # 层中毒',brew:'造成 # 伤，每瓶试剂再加 3',
  debt:'两回合后偿还 # 能量',waive:'减免最早一笔债务至多 # 能量',curse:'加入 # 张噩梦并附身',
  hexHit:'造成 # 伤，每层诅咒再加 3（最多 9）',transfer:'移除一道附身，成功追加 # 伤',
  pitch:'弃掉最左侧 # 张',sleeveHit:'造成 # 伤，每张袖藏再加 4',discount:'下一张非 X 费牌减 # 费',
  combo:'造成 # 伤，此前每出一张再加 2（最多 12）',returnAll:'取回全部袖藏，下一张非 X 费牌减 # 费',
  soul:'获得 # 魂',bone:'召唤 # 只骷髅',ghost:'召唤 # 只怨灵',golem:'召唤 # 只傀儡',
  bury:'献祭最早的随从，成功追加 # 伤',army:'造成 # 伤，每位随从再加 3',requiem:'造成 # 伤，每名亡者再加 2（最多 16）',
  sacrifice:'生命降至 1，按失去量获得护甲，本回合每段攻击 +#',
}
const entries=[]
function series(role,school,rows){
  for(const [name,cost,normal,plus,effects,tier='普通',tag=''] of rows){
    const description=Object.entries(effects).map(([key,n])=>verbs[key].replace('#',n)).join('，')
    entries.push([name,cost,'career',normal,plus,description,tag,school,tier,role,effects])
  }
}
series('berserker','卖血',[
  ['向死而生',1,3,5,{sacrifice:'#'},'稀有','消耗'],['怒火中烧',0,3,5,{bleed:1,fury:'#'},'罕见','消耗'],
  ['破面',1,6,9,{rageHit:'#'}],['夺命',2,14,19,{lowHit:'#'},'罕见'],['撕咬',1,7,10,{strike:'#',heal:1}],
  ['血鼓',1,2,3,{bleed:3,power:'#'},'罕见','消耗'],['负伤突围',1,8,12,{bleed:1,guard:'#',draw:1}],
  ['战吼',0,2,3,{fury:'#',draw:1},'罕见','消耗'],['赤潮',2,15,21,{bleed:2,rageHit:'#'},'稀有'],
  ['绝境',1,7,10,{lowHit:'#',fury:1}],['血债血偿',2,12,17,{lowHit:'#',heal:2},'稀有'],
])
series('sentinel','叠甲',[
  ['帝国军令',1,10,14,{command:'#'},'罕见'],['塔盾',2,14,19,{guard:'#',keep:8}],['列阵',1,6,9,{guard:'#',thorn:4}],
  ['枪林',1,6,9,{thorn:'#',draw:1}],['回马枪',1,7,10,{strike:'#',thorn:5}],['护旗',1,6,10,{guard:'#',keep:6}],
  ['冲城锤',2,14,19,{shieldHit:'#'},'罕见'],['军需官',0,3,5,{guard:'#',draw:1},'罕见','消耗'],
  ['固若金汤',1,11,15,{guard:'#',keep:15},'稀有','消耗'],['钢铁洪流',2,10,14,{guard:'#',shieldHit:6},'稀有'],
  ['矛尖',0,2,4,{shieldHit:'#'},'罕见','消耗'],['军团步伐',1,5,8,{shieldHit:'#',keep:5}],
  ['铁蒺藜',0,5,8,{thorn:'#'}],['御驾亲征',2,12,17,{command:'#',draw:2},'稀有','消耗'],['持盾突进',1,4,7,{guard:4,shieldHit:'#'}],
])
series('alchemist','蒸馏',[
  ['火种',1,7,11,{strike:'#',flame:1}],['冰晶',1,7,10,{guard:'#',ice:1}],['烈性试剂',2,14,19,{strike:'#',flame:2},'罕见'],
  ['冷凝',0,3,6,{guard:'#',ice:1},'罕见','消耗'],['烧瓶',1,6,9,{brew:'#',flame:1}],['低温萃取',1,3,5,{toxin:'#',ice:1}],
  ['霜火',1,6,10,{strike:'#',ice:1,flame:1},'罕见'],['沸点',1,5,8,{toxin:'#',flame:1},'稀有','消耗'],
  ['结晶术',2,14,19,{guard:'#',ice:2}],['催化剂',0,1,2,{draw:'#',flame:1},'罕见','消耗'],
  ['爆裂蒸气',2,16,21,{brew:'#',draw:1}],['禁忌配方',1,4,7,{toxin:'#',flame:1,ice:1},'稀有','消耗'],
  ['余烬',0,3,5,{strike:'#',flame:1},'普通','消耗'],['冰锥',1,8,12,{strike:'#',ice:1}],
])
series('pact','诅咒',[
  ['高利贷',0,3,4,{energy:'#',debt:5},'稀有','消耗'],['恶魔的馈赠',0,2,3,{curse:1,energy:2,draw:'#'},'稀有','消耗'],
  ['替罪羔羊',1,14,20,{transfer:'#',guard:6},'罕见'],['撕毁借据',1,7,10,{strike:'#',waive:2}],['缓刑',0,1,2,{waive:'#',draw:1},'罕见','消耗'],
  ['抵押',0,10,14,{guard:'#',debt:1}],['索命',1,6,10,{hexHit:'#'}],['深渊低语',0,2,3,{draw:'#',debt:1},'普通','消耗'],
  ['收据',1,6,10,{guard:'#',waive:1}],['沉沦',1,14,19,{hexHit:'#',curse:1},'罕见'],['告解',1,6,9,{guard:'#',transfer:8}],
  ['出卖灵魂',0,3,4,{power:'#',curse:1},'稀有','消耗'],['追偿',2,15,20,{hexHit:'#',waive:2},'罕见'],
  ['血字',0,8,12,{strike:'#',debt:1}],['催款函',1,8,12,{strike:'#',draw:1}],['免罪',1,8,12,{transfer:'#',draw:2},'罕见','消耗'],
  ['恶意清算',2,14,19,{hexHit:'#',transfer:10},'稀有'],['背约',1,8,11,{hexHit:'#',debt:1,draw:1}],['失信',1,15,20,{guard:'#',curse:1}],
])
series('magician','弃牌',[
  ['大变活人',1,2,3,{pitch:12,returnAll:'#',draw:2},'稀有','消耗'],['掌心雷',1,6,10,{sleeveHit:'#'}],
  ['无影手',0,1,2,{discount:'#',draw:1},'罕见','消耗'],['彩带',1,6,9,{guard:'#',draw:1}],['飞刀',1,9,13,{strike:'#'},'普通','弃置打 5，袖藏取回减 1 费'],
  ['切牌',0,4,7,{pitch:1,strike:'#',draw:1}],['镜中花',2,14,19,{sleeveHit:'#',returnAll:1},'罕见'],
  ['终场秀',1,7,10,{combo:'#'},'稀有'],['幕布',1,9,13,{pitch:1,guard:'#',draw:1}],['追光',1,5,8,{combo:'#',draw:1},'罕见'],
])
series('reaper','引魂',[
  ['白骨哨',1,5,8,{strike:'#',bone:1}],['招魂幡',1,5,8,{guard:'#',ghost:1}],['守墓',1,5,8,{guard:'#',golem:1}],['送终',1,6,10,{strike:'#',bury:7}],
  ['渡鸦',0,3,5,{strike:'#',soul:1},'普通','消耗'],['归途',1,6,9,{guard:'#',soul:1}],['葬礼',2,13,18,{requiem:'#'},'罕见'],
  ['死者行军',2,10,14,{army:'#',bone:1}],['丧钟',1,6,10,{requiem:'#'}],['冥河',1,1,2,{draw:'#',soul:1},'罕见','消耗'],
  ['墓碑',2,12,17,{guard:'#',golem:2}],['招魂曲',1,1,2,{bone:'#',draw:1},'罕见'],['亡者国度',2,7,11,{bone:1,ghost:1,golem:1,army:'#'},'稀有','消耗'],
  ['引渡',1,11,16,{bury:'#',draw:1}],['骨墙',1,9,13,{guard:'#',bury:5}],['殉葬',0,6,9,{bury:'#',energy:1},'罕见','消耗'],
  ['纸钱',0,2,3,{soul:'#',draw:1},'普通','消耗'],['夜巡',1,5,8,{army:'#',guard:3}],['安魂曲',2,13,18,{requiem:'#',heal:2},'稀有','消耗'],
  ['百鬼夜行',2,10,15,{ghost:2,army:'#'},'罕见'],['冥灯',1,5,8,{strike:'#',ghost:1}],['摆渡人',1,6,9,{army:'#',soul:1}],
  ['亡语',0,3,5,{requiem:'#'},'稀有','消耗'],['缝合',1,6,9,{strike:'#',golem:1}],['骨笛',1,5,8,{guard:'#',bone:1}],
])
export const careerCards=entries
