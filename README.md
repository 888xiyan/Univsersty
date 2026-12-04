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
| [docs/星际公民无限地图解析.md](docs/星际公民无限地图解析.md) | 概念与对话溯源 |

## 状态

**0.1.0-alpha.2 · `alpha`。** 试验机 Alpha-2：木卫一上可以放下一整块直角基地（Greedy Meshing、选面放置/拆除、localStorage）。Alpha-1 的硫磺地形、坠毁母舰和教程矿石仍在。行走碰撞和剧情还没做。

```bash
pnpm install
pnpm test
pnpm dev
```

| 路由 | 验收 |
|------|------|
| `/scene/io` | 俯冲木卫一，着陆后看见母舰白模和至少一种矿石；B 打开建造，放置后刷新仍在；同一 `ioSeed` 地形不变 |
| `/demo/floating-origin` | 距原点 10⁹ 米的两个方块贴脸不抖；N 键对照 Float32 |
| `/demo/reparenting` | 滚转飞船内走动，出舱后位置与速度连续 |
| `/demo/planet-wireframe` | 六面四叉树分裂 / 合并，裙边遮住接缝 |
| `/demo/landing` | `getHeightAtDirection` 与外壳同源，俯冲停在地表之上 |

演示星球放在 x = 10⁸ 米，用来同时检查浮动原点。按 N 键只在 Stage 1 里切换对照。
