# 独立塔罗版 · 1909 Roses & Lilies

## 色彩依据

全部图像生成的视觉参考来自同一批 Pamela Colman Smith 绘、Saskia Jansen 扫描的 1909 年 Waite–Smith “Roses & Lilies” 印本。包含上一轮确切使用的《命运之轮》，不混用其他印本。原牌文件索引见 `website/public/ascent/tarot-reference.js`；原牌与画师信息也在实验室的原牌目录标注。

## 生成方式

- 卡画：imagegen CLI `edit` / `gpt-image-2`，每张单独一条任务。将 `card-tone.txt`、对应卡牌的真实机制、`../priority.txt` 或 `../other.txt` 中该牌的场景指示一起作为提示词。此前用同一张《命运之轮》生成并已供审看的「掷骰子」「格挡」「藏牌」原样留用。
- 主界面、职业、对手、守关者、场景、随从和特效：`world.jsonl` 每条记录是一条 GPT Image 提示词及其同印本参考原牌。人物只做去底、裁切和压缩；留白、标题和可操作界面由网页排版。
- 切换：实验室 `?skin=roses` 使用 `roses-cards` 与 `roses-world`；默认明亮版保留 `painted` 和 `world`，两版共同使用游戏数值、操作与存档。对照页单独显示相同牌的两个版本。
