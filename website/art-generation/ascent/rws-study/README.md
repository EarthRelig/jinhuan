# 1909《命运之轮》试画

以 Wikimedia Commons 的原版韦特–史密斯塔罗扫描（RWS1909_-_10_Wheel_of_Fortune.jpeg，Pamela Colman Smith 绘、Saskia Jansen 扫描）为单张风格参考。没有把旧的项目插画传给模型。

每张调用 imagegen CLI `edit --no-augment --model gpt-image-2 --size 1024x1536 --quality medium`，输入同一张原版扫描，提示词为 `style.txt` 拼上各自的 `dice.txt`、`guard.txt` 或 `reserve.txt`。生成物只做比例裁切和 WebP 压缩；牌名、费用与描述由网页从真实游戏数据读取。

实验页为 `website/public/ascent/tarot-study.html`；三个试画只用于此页，未替换正式试玩图。
