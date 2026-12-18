# 一体战斗界面

- 版式参考是用户提供的两张 1440×810 战斗截图（`3bab6a0a4733efceaded085a19f676b2`、`e2bd532ea88e641b803ad510148cc6d3`）。仅参考元素位置，不复用图片里的角色、标志或 UI 美术。
- 使用 imagegen 技能的 `edit` CLI、`gpt-image-2`，把两张参考截图一起传入。`concept.txt` 生成界面构图稿；四幅可玩的场景使用 `stage.txt` 加上各自的 `night/canal/stars/finale.txt`。参考截图不随游戏发布。
- `website/public/ascent/world/combat-*.webp` 是生成素材。概念图仅显示在美术实验室；可玩界面由场景图铺满单独一个战斗容器，角色和实时控件叠在同一个场景上，不把静态概念图当作可玩的界面。
- 卡面用简单的裁切几何区分下沿轮廓；插画本身保持已有 GPT Image 美术，没有重画卡图。

## 明亮版

`bright/` 保存第二轮 GPT Image 编辑提示词：输入是同名的上一版构图稿或场景图，保留机位和布局，重画色彩与明暗。把浅暖建筑、冷色地面和冷暖分明的人物／界面层分开，避免整张套同一层暗色滤镜。发布仍是 `world/combat-*.webp`，资源版本 `daylight-2`。
