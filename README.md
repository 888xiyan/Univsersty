# Univsersty

单机网页版太空探索沙盒（无限宇宙 · 嵌套空间容器 · 体素建造 · 程序化生成）。

## 文档

| 文档 | 说明 |
|------|------|
| [docs/项目需求文档.md](docs/项目需求文档.md) | 产品需求（PRD）**v1.0** · 含 §4.2.3 建造三核心 |
| [docs/项目管理文档.md](docs/项目管理文档.md) | 最小 MVP / 试验机 / 体验服 / 正式版 |
| [docs/体验服开发规划.md](docs/体验服开发规划.md) | **测试服**：太阳系+随机星系、积分/离线/沙盒/电影镜头五条验收 |
| [docs/建造玩法设计.md](docs/建造玩法设计.md) | **建造三核心**：蓝图 × 核心科技 × 稀有材料 |
| [docs/贴图与材质规范.md](docs/贴图与材质规范.md) | **贴图来源、目录、材质 ID 映射**（Alpha-8） |
| [docs/experiments/贴图碰撞实验分支.md](docs/experiments/贴图碰撞实验分支.md) | **贴图/碰撞实验 `exp/*` 分支说明** |
| [docs/experiments/体验服前打磨计划-v1.md](docs/experiments/体验服前打磨计划-v1.md) | **体验服前**：平原几何、2:8 材质、步行日志与穿模 Gate |
| [docs/experiments/步行回归路线-v1.md](docs/experiments/步行回归路线-v1.md) | ProtagonistLog 标准/陡坡回归路线 |
| [docs/更新文档-建造闭环与鉴权-2026-12.md](docs/更新文档-建造闭环与鉴权-2026-12.md) | **合并更新**：成长流、施工图编译、科技树、Steam 鉴权 |
| [docs/开发文档.md](docs/开发文档.md) | 项目结构、技术栈、核心算法、CelestialBody 多尺度 |
| [docs/世界观与角色设定.md](docs/世界观与角色设定.md) | **Nova** 与主角文明（待补充） |
| [docs/架构更新说明.md](docs/架构更新说明.md) | Delta、资产包、时空沙盒、**Boot/素材库/管理推送** |
| [docs/架构更新增量-2026-12.md](docs/架构更新增量-2026-12.md) | **草案** UPD-09～24：剧情、三核心建造、施工图、科技树、Steam 鉴权 |
| [docs/星际公民无限地图解析.md](docs/星际公民无限地图解析.md) | 概念与对话溯源 |
| [docs/feedback/](docs/feedback/) | 试验机试玩反馈记录 |

## 状态

**0.1.0-alpha.8 · `alpha`。** 木卫一有硫磺、玄武和熔岩的分色，舰体和建造块走粗糙度光照，天空挂着木星。新游戏先看坠落字幕，再站到逃生舱旁。Boot 和木卫一都有环境循环音。

```bash
pnpm install
pnpm test
pnpm dev
```

| 路由 | 验收 |
|------|------|
| `/boot` | 离线新游戏或继续，勾选 L1 母舰 / 侦查艇后进入木卫一 |
| `/scene/io` | 新游戏从逃生舱旁抬头看见木星；地表分硫磺、玄武和熔岩；Nova 台词带到修复 30% |
| `/sandbox` | 平坦白膜上放置和拆除；导出至少 50 块后，回木卫一能看见 |
| `/scene/sol` | 木卫一起飞到近地轨道再降落；父链随天体切换；探测车在坡上不悬空 |
| `/scene/starmap` | 选中 Sector 并显示坐标和种子；T/M/D 热力图在相邻格子间渐变 |
| `/scene/sector` | 「离开太阳系」后落到调试白膜星，探针停在地表之上 |
| `/demo/floating-origin` | 距原点 10⁹ 米的两个方块贴脸不抖；N 键对照 Float32 |
| `/demo/reparenting` | 滚转飞船内走动，出舱后位置与速度连续 |
| `/demo/planet-wireframe` | 六面四叉树分裂 / 合并，裙边遮住接缝 |
| `/demo/landing` | `getHeightAtDirection` 与外壳同源，俯冲停在地表之上 |

演示星球放在 x = 10⁸ 米，用来同时检查浮动原点。按 N 键只在 Stage 1 里切换对照。
