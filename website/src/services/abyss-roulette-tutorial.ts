import { boardView, play, startTableBoard, type Move } from './abyss-roulette-game.ts'

// 固定发牌和抽取结果，其余全部沿用正式对局的状态转换与演出。
// 开局先手和生命上限之后，每阶段依次抽取弹数、比例、洗牌位置、双方道具。
function fixed(...values:number[]) {
  let index=0
  return ()=>{
    if(index===values.length) throw Error('教学发牌序列不足')
    return values[index++]
  }
}

export function tutorialSteps() {
  const lens=.05, phone=.18, expired=.3, serum=.43, cuffs=.55, barrel=.68, glove=.8, invert=.93
  const b=startTableBoard('easy',false,fixed(
    .1,.5, 0,.9,0,.9, lens,phone,cuffs,barrel, lens,phone,expired,serum))
  const refill=fixed(0,0,.9,.9, expired,serum,glove,invert)
  const second=fixed(.2,.95,0,.9,.9, cuffs,barrel,barrel,lens, lens,phone,expired,serum)
  const steps:unknown[]=[]
  let cursor=0
  function snapshot(title:string,tip:string,move:Move|null) {
    const scene=b.scene!.filter(e=>e.seq>cursor)
    cursor=scene.at(-1)?.seq??cursor
    const board=boardView(b,0)
    // 每步只保留新增的日志；客户端合并为最近八条。
    steps.push(JSON.parse(JSON.stringify({title,tip,move,scene,board:{...board,log:scene.flatMap(e=>e.log),legal:move?[move]:[]}})))
  }
  function teach(move:Move,title:string,tip:string,rng=()=>0) {
    snapshot(title,tip,move)
    if(!play(b,0,move,rng)) throw Error('教学步骤无效 '+move)
  }
  function dealer(move:Move) {
    if(!play(b,1,move,()=>0)) throw Error('庄家教学步骤无效 '+move)
  }
  teach('lens','先看弹槽','一局先赢两回合就获胜。这局双方各 4 点生命。灰色表示未知，红色是实弹，蓝色是空弹。点透镜看第一发。')
  teach('probe','记住后面的弹位','透镜确认第一发是空弹。电话能随机查一发非首发弹药，至少剩两发才能打。试着拨一次。')
  teach('self','用空弹保留行动权','第 1 发蓝色，第 2 发红色。确认是空弹时选自己，不扣生命，还能继续行动。')
  teach('cuffs','让对手跳过一次','第 1 发消失，第 2 发移到最前面。用手铐让庄家下次轮到行动时跳过。')
  teach('barrel','把伤害加倍','双方的道具都摆在桌上。额外的枪管只对下一发生效，实弹造成 2 点伤害，空弹也会消耗加倍效果。')
  teach('opponent','试试连招','弹槽最前面是已确认的实弹。选对手，看看加倍和手铐怎样一起生效。')
  teach('opponent','算出最后一发','庄家少了两点生命，手铐让你继续。剩余 1 实 0 空，选对手。弹舱打空后会补给，接着轮到庄家。',refill)
  dealer('opponent')
  teach('heal','辨认过期的血清','换阶段只补弹和道具，不回血。刚才庄家打掉你 1 点。过期血清有 60% 扣 1 点、30% 回 1 点、10% 回 2 点。本次固定演示扣血。')
  teach('serum','安全恢复','刚才又少了 1 点生命。普通血清稳定回复 1 点，满血时不能用。')
  teach('steal','从对面拿道具','手套会随机偷取对方一件道具。这次会拿到透镜。持有上限等于本局的生命上限。')
  teach('lens','检查偷来的透镜','你拿到了庄家的透镜。看看现在排在第一位的弹药。')
  teach('invert','改变这一发的效果','蓝色是空弹。逆转器能让空弹变实弹、实弹变空弹。弹数仍按原来的类型扣除。')
  teach('opponent','拿下第一回合','这一发已被反转，足以带走庄家最后 1 点生命。新回合双方满血、重发道具，先手对调。',second)
  dealer('self')
  dealer('opponent')
  teach('cuffs','实战练习 · 抢先手','比分 1∶0。庄家先行动后还剩两发实弹。想在庄家再行动前赢下比赛，先用手铐。')
  teach('barrel','实战练习 · 计算伤害','庄家有 4 点生命。两次加倍正好够用。先用一件额外的枪管，同一发不能叠加。')
  teach('opponent','实战练习 · 第一次命中','两发都是实弹。选对手，手铐会帮你保住下一次行动。')
  teach('barrel','实战练习 · 再次加倍','刚才的加倍已消耗。庄家还剩 2 点生命，使用最后一件额外的枪管。')
  teach('opponent','实战练习 · 结束对局','最后一发是实弹。选对手，以 2∶0 完成教学。正式对局中每次行动限时 60 秒，用道具不会重置计时。')
  if(b.winner!==0) throw Error('教学未完成')
  snapshot('教学完成','已练习全部 8 种道具。正式对局随机发牌，普通 52D 会记住你的习惯。教学不计战绩，也不影响已有处罚。',null)
  return steps
}
