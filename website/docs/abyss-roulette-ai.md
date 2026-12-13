# 恶魔轮盘困难 AI

三档使用相同的生命、发牌和道具规则。困难档保留旧标识 `death`，默认普通档用 `keeper`。玩家对战不运行搜索。

## 决策

1. 从庄家自己的 `boardView` 读取手牌、公开的弹型总数和自己使用道具查到的弹位。对于重复的电话结果，每个位置只扣除一次。
2. 尝试找到当前阶段内能保证结束回合的连招。未确认的弹位按两种结果检查。只有确定是空弹才允许庄家选择自己。
3. 若有多个候选动作，每个动作比较 192 个配对样本。搜索树按庄家的可见信息共享访问次数和分数。模拟中的对手根据自己的视图行动。对手持有道具时的出手次数、查验次数和冒险倾向只在本局内统计，不按账号跨局跟踪。
4. 每条路径最多模拟 28 步或两次换阶段。当回合分出胜负就使用实际结果，否则用训练出的逻辑回归模型估计当前回合胜率。每次道具生效后再读盘面。

## 复现

在 `website` 下使用 Node.js 24。权重文件位于源码目录，运行游戏无需训练服务。以下命令会重新生成 `src/services/abyss-roulette-weights.ts`，然后运行测试。

```powershell
node scripts/train-abyss-roulette.mjs
node scripts/test-abyss-roulette-game.mjs
node scripts/test-abyss-roulette-ai.mjs
```

训练使用六个独立种子，每个种子 38,000 局训练、2,000 局验证。双方使用同一组候选规则并随机探索。训练目标是单回合胜负，权重取六个模型的均值。脚本输出的 Brier 分数按各子模型留出的验证样本汇总，越小越好。变更特征或候选策略后需要一并更新权重。

以下命令以普通 AI 代替玩家，使用 50 个种子交换座位，共测试 100 局。每局三局两胜。修改偏移量可换用独立样本，`winRate` 表示模拟玩家的胜率。

```powershell
$env:BALANCE_LEVELS = 'death'
$env:BALANCE_PLAYER = 'keeper'
$env:BALANCE_PAIRS = '50'
$env:BALANCE_OFFSET = '211000'
node scripts/test-abyss-roulette-balance.mjs
```

将 `BALANCE_PLAYER` 设为 `heuristic` 可比较固定规则策略。模拟胜率不能直接推断真人玩家的通过率。
