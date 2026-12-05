# Univsersty

单机网页版太空探索沙盒（无限宇宙 · 嵌套空间容器 · 体素建造 · 程序化生成）。

## 文档

| 文档 | 说明 |
|------|------|
| [docs/项目需求文档.md](docs/项目需求文档.md) | 产品需求（PRD） |
| [docs/项目管理文档.md](docs/项目管理文档.md) | 最小 MVP / 试验机 / 体验服 / 正式版 |
| [docs/开发文档.md](docs/开发文档.md) | 项目结构、技术栈、核心算法、CelestialBody 多尺度 |
| [docs/世界观与角色设定.md](docs/世界观与角色设定.md) | **Nova** 与主角文明（待补充） |
| [docs/架构更新说明.md](docs/架构更新说明.md) | Delta、资产包、时空沙盒、**Boot/素材库/管理推送** |
| [docs/架构更新增量-2026-12.md](docs/架构更新增量-2026-12.md) | **草案** UPD-09～20：统一剧情（含 `storyId` 盒子调度）、资源/建造/地貌、账号与离线等 |
| [docs/星际公民无限地图解析.md](docs/星际公民无限地图解析.md) | 概念与对话溯源 |
| [docs/feedback/](docs/feedback/) | 试验机试玩反馈记录 |

## 状态

**0.1.0-alpha.7 · `alpha`。** 木卫一第一幕由 `io_awakening.story.html` 按 storyId 触发。`/sandbox` 是一块平坦白膜，导出的格子会挂回木卫一。

```bash
pnpm install
pnpm test
pnpm dev
```

| 路由 | 验收 |
|------|------|
| `/boot` | 离线新游戏或继续，勾选 L1 母舰 / 侦查艇后进入木卫一 |
| `/scene/io` | 俯冲时全程是体素块；着陆后 Nova 占位按着陆、采矿、建造、修复 +10% 出现；沙盒导出的格子在着陆点旁 |
| `/sandbox` | 平坦白膜上放置和拆除；导出至少 50 块后，回木卫一能看见 |
| `/scene/sol` | 木卫一起飞到近地轨道再降落；父链随天体切换；探测车在坡上不悬空 |
| `/scene/starmap` | 选中 Sector 并显示坐标和种子；T/M/D 热力图在相邻格子间渐变 |
| `/scene/sector` | 「离开太阳系」后落到调试白膜星，探针停在地表之上 |
| `/demo/floating-origin` | 距原点 10⁹ 米的两个方块贴脸不抖；N 键对照 Float32 |
| `/demo/reparenting` | 滚转飞船内走动，出舱后位置与速度连续 |
| `/demo/planet-wireframe` | 六面四叉树分裂 / 合并，裙边遮住接缝 |
| `/demo/landing` | `getHeightAtDirection` 与外壳同源，俯冲停在地表之上 |

演示星球放在 x = 10⁸ 米，用来同时检查浮动原点。按 N 键只在 Stage 1 里切换对照。
