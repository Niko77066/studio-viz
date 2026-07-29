# Kuleshov 制片厂（studio-viz）

把这个视频生产系统做成一座可以进去逛的工厂：**Factorio 的系统逻辑 × 电影制片厂的视觉包装**（浅色晨光主题）。
这是一个**临时讲解用 UI**：自包含、零依赖、不改仓库里任何现有文件。

- 时间轴逐步拖动 = 回放一条真实片子的生产历史（默认 china-h1-2026-econ，事件最密、含评委返工完整弧线），每一步显示字段级 diff（`shots[s03].status: generated → qc_pass`）
- 空间感：十阶段 = 十间车间，传送带上跑着镜头胶片格，中央蓝图台是 film.json，预算电表实时跳字
- 点任何字段名 = 这是什么 → 做什么 → 谁写谁读 → 改它牵动什么（门、下游、铁律）

## 运行

```bash
python3 studio-viz/extract.py        # 从 projects/* 重建数据（生成 data.js）
open studio-viz/index.html           # 双击或用浏览器打开即可（file:// 直开，无需服务器）
```

校验：

```bash
node studio-viz/smoke.js                     # 重建末态与真实 film.json 收敛
python3 studio-viz/extract.py --check-dict   # 辞典覆盖 models.py 全部 schema 字段
node --check studio-viz/*.js                 # 语法
```

## 玩法

- **底部时间轴**：拖动/点击跳转；▶ 播放（0.5–4×）；←/→ 单步；⏮ 回开工前；12 个阶段按钮直达；`#k=N` 深链定位。
- **详情面板默认收起**：点房间/胶片格/蓝图台自动滑出；右上角「📖 详情」或面板内 ✕ 手动开合。
- **点房间**：阶段 SOP 卡——配方（输入→输出）、工具、质量门、失败回炉路径、本项目真实产物与事件。
- **点胶片格**：单镜卡——intent/provider/t/gen 留痕全字段/状态旅程。
- **点蓝图台**：IR 浏览器——film.json 字段树 + 当前时间点的重建值，点字段出辞典卡。
- **点字段 chip**（任何面板里）：辞典卡 + 电路视图——红线=写它的房间，绿线=读它的房间，金线=管它的门。

## 文件

| 文件 | 作用 |
|---|---|
| `extract.py` | 数据抽取：film.json 事件流重建 + gates.py 静态扫描 → `data.js` |
| `data.js` | 生成物（勿手改），file:// 友好的全局变量 |
| `dictionary.js` | 字段辞典（手工维护的内容核心：fields/contracts/tools/concepts） |
| `model.js` | 纯逻辑核：十阶段配方、事件流→任意第 k 步全厂状态重建（Node 可测） |
| `render.js` | Canvas 绘制层：厂区/机器/传送带/镜头 token/动效 |
| `app.js` | 交互层：走带/点选/面板/IR 浏览器/电路视图 |
| `smoke.js` | Node 冒烟：末态收敛断言 |

## 已知近似（刻意为之）

- ledger 只有**天粒度**日期：同日事件按 (阶段序, id) 排序，不是精确时刻。
- 历史 IR 快照不存在：各步的字段值是从 ledger/gen 留痕**重建**的推断；镜头的 QC 事件无独立时间戳，紧随其生成事件。
- 无 gen 留痕的镜头（如纯检索素材）日期回填为同阶段最大日期。
- 重型媒体（final.mp4 等）在本仓已被裁剪：产物存在性走「IR 记录 + 文件探测」双通道，缺失画 ✗。
- 辞典是手工维护内容：schema 加了新字段要同步补条目，`--check-dict` 会拦。
