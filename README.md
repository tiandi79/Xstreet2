# X中文街区2

> ## 🎮 在线体验：https://x2.tiandiyoyo.com
>
> 直连地址：https://x-street-2.tiandi-zhang.workers.dev/ （短链 x2.tiandiyoyo.com 会 301 跳转到这里）

**X中文街区2** 是一个在浏览器里直接打开的 3D 街区：X 上的邻居各自有一栋房子，按粉丝量决定房屋等级，分布在田字路网和外围各区里。你可以以角色 **Kaya** 的视角在街上漫步，找到自己和邻居的房子，撸猫、坐观光车，或者从菜单进入小游戏「吃鸡」。不需要登录，点开即玩。

本仓库保存的是 **COD-129 线上基准版**（2026-12-23 构建并上线的版本）。

![街区全景：Kaya、街猫与 01 号观光车](docs/images/01-street-overview.jpg)

## 核心特色

### 🏘️ 3D 邻居街区
- 每位邻居一栋房子，房屋外观按粉丝量分等级；房子上挂着邻居的头像、昵称、用户名和粉丝数。
- 输入 X 昵称或用户名，点「直达」，角色会沿路走到对方家门口。
- 可以「设为自己的家」，下次进来从自家门口出发。
- 右上角小地图显示田字路网和各区：红箭头是自己，圆点是已加载的住户，菱形是公共设施；点小地图可打开「全区地图」。

### 🐱 撸猫与街猫图鉴
- 街上共有 **12 只猫**：橘猫、黑白猫、灰猫、三花猫、暹罗猫、孟加拉猫、银虎斑、白狮子猫、玳瑁猫、蓝重点布偶、孟买猫、奶牛猫，分布在不同的区。
- 猫会在附近走动。走近猫会出现「撸猫」按钮，撸完后猫的头顶会冒出爱心。
- 撸过的猫会点亮「街猫图鉴」；12 只全部点亮后，在图鉴里点「获得荣誉」，即可获得「撸猫达人」。

![撸猫：猫头顶冒出爱心](docs/images/02-pet-cat.jpg)

### 🍗 小游戏「吃鸡」
- 从菜单点「吃鸡」进入。开局跳伞降落，落地前可以微调落点。
- 对手是街区里的 X 邻居，加上自己共 10 人。
- 落地后拾取武器（手枪、冲锋枪、步枪），按住「攻击」开火；安全区会分 3 次缩小，待在安全区外会持续掉血。
- 存活到最后即「大吉大利，今晚吃鸡！」，并自动获得「今晚吃鸡」荣誉。
- 吃鸡后可以查看「吃鸡用时榜 · 前 10 名」，按完成吃鸡的最短用时排名；也可以「保存战绩图」。

![吃鸡战绩图](docs/images/04-battle-card.jpg)

### 🚋 街区观光车
- 街上有 **1–5 号**共 5 辆观光车，各走各的线路，站点牌会标出「几号车 · 几站 · 几区」。
- 走到车门踏步处即可上车；上车后能在车厢里走动，走到座位旁会出现「坐」，坐下后可以「站起」。

![01 号街区观光车车厢内](docs/images/03-tram.jpg)

### 🌗 昼夜与街区时间
- 街区默认跟随上海的实际时间，呈现清晨、白天、傍晚和夜间的不同光影；夜里路灯亮起、窗户透出灯光。
- 菜单里的「街区时间 · 上海」滑杆可以拖到一天中的任意时刻查看效果，点「恢复跟随实际时间」回到实时。
- 吃鸡也跟随街区时间，晚上会在夜色里开局。

### 👗 Kaya 双皮肤与旋转观赏
- 菜单「Kaya 皮肤」可在 **日常毛衣** 和 **紫色内衣** 两套之间切换。
- 在街区漫游、站定时，拖动画面可以绕着 Kaya 360° 自由转动视角，进入旋转观赏；此时用鼠标滚轮或双指捏合可以拉近、拉远，拉近后可以看全身或细节。开始移动后恢复正常跟随视角。

| 日常毛衣 | 紫色内衣 · 夜间 |
| --- | --- |
| ![Kaya 日常毛衣皮肤](docs/images/05-kaya-daily.jpg) | ![Kaya 紫色内衣皮肤，夜间](docs/images/06-kaya-purple-night.jpg) |

### 🏅 荣誉墙
- 菜单「荣誉墙」里有两枚勋章：**撸猫达人**（点亮全部 12 只猫的图鉴后领取）和 **今晚吃鸡**（吃鸡一局排名第 1 自动获得）。
- 点击勋章可以查看获得条件和获得时间。

### ⚙️ 特效设置
- 菜单「特效」可调整像素比上限、可视距离、实时阴影、阴影图尺寸、湿路面倒影、水面倒影、抗锯齿，以及吃鸡里的高对比迷彩和脚步音效。

## 实机演示与更新记录（X）

- [来《X中文街区2》看看你的房子](https://x.com/tiandi_zhang/status/2133108336900129237)（视频）
- [第一个小游戏「吃鸡」](https://x.com/tiandi_zhang/status/2133815608886317495)（视频）
- [漫游模式迎来 01 号观光车](https://x.com/tiandi_zhang/status/2134184793789104202)（视频）
- [1220 更新：12 只街猫与图鉴、1 号观光车、吃鸡排行榜、荣誉墙](https://x.com/tiandi_zhang/status/2134487194303860763)
- [1222 更新：新增 2–5 号观光车，新增时间概念，街区有早晚夜间](https://x.com/tiandi_zhang/status/2135195870589231495)
- [街区里一天的效果，晚上抹黑吃鸡](https://x.com/tiandi_zhang/status/2135279924407669046)（视频）

## 操作指南

| 操作 | 电脑 | 手机 / 触屏 |
| --- | --- | --- |
| 移动 | WASD 或方向键 | 左下角圆盘 |
| 加速 | 按住 Shift | 「跑步」按钮 |
| 转向 / 绕看角色 | 拖动画面 | 滑动画面 |
| 观赏时缩放 | 滚轮 | 双指捏合 |
| 找邻居 | 左上角输入昵称或用户名，点「直达」 | 同左 |
| 撸猫 | 靠近猫，点「撸猫」 | 同左 |
| 坐观光车 | 走到车门踏步处上车，靠近座位后点「坐」 | 同左 |
| 皮肤、荣誉墙、图鉴、特效、吃鸡、时间 | 右下角「菜单」 | 同左 |

## 技术栈

- 前端：原生 JavaScript + [Three.js](https://threejs.org/) r169（WebGL），角色为 GLB 模型（`assets/models/Kaya_clean.glb`、`Kaya_purple.glb`）。
- 服务端：Cloudflare Workers（`worker.js`）+ 静态资源，D1 数据库保存街区住户、头像缓存和吃鸡用时榜（表结构见 `schema.sql`、`schema-cod84-leaderboard.sql`）。
- 接口：`/api/state`、`/api/portrait`、`/api/add/:handle`、`/api/refresh/:handle`、`/api/battle/home`、`/api/battle/result`。
- 分享预览：爬虫访问首页时由 Worker 返回带预览图的卡片页（`/card`）。

## 本地运行

需要支持 WebGL 2 的浏览器。

```bash
python3 -m http.server 8722 --bind 127.0.0.1
# 打开 http://127.0.0.1:8722/
```

`python3 build.py` 可生成单文件离线版 `街区2.html`（使用本地快照数据，不含线上接口）。

## 部署（Cloudflare Workers + D1）

`wrangler.toml` 中静态资源目录为 `.test/d1/site`，构建命令为 `python3 build_cache.py`，它会把脚本和模型加上内容哈希，输出到 `street-static/`。

```bash
# 1. 准备静态站点目录 .test/d1/site（该目录不入库）
python3 prepare-online.py   # 复制 app.js、debug-log.js、street-rules.js、models.js、three.module.js，并给 index.html 加上 street-d1 标记
#    再把其余运行文件同步进去：kaya.js、battle.js、battle-soldier.js、battle-card.js、
#    street-animals.js、tram.js、assets/，以及 card.html、robots.txt、share*.jpg 等分享预览文件
# 2. 生成带内容哈希的 street-static/
python3 build_cache.py
# 3. 发布
npx wrangler deploy
```

首次部署需先创建 D1 数据库并执行 `schema.sql`。

## 目录说明

| 路径 | 说明 |
| --- | --- |
| `index.html` / `app.js` | 页面与主逻辑（漫游、菜单、昼夜、荣誉墙、图鉴、观赏镜头） |
| `kaya.js` | Kaya 角色、皮肤切换与动作 |
| `street-animals.js` | 12 只街猫、撸猫与爱心 |
| `tram.js` | 1–5 号观光车 |
| `battle.js` / `battle-soldier.js` / `battle-card.js` | 吃鸡玩法、对手小兵、战绩图 |
| `models.js` / `street-rules.js` / `expansion.js` | 住宅与公共设施模型、地块与分区规则 |
| `worker.js` | Cloudflare Worker 接口与分享预览 |
| `data.json` / `plots.json` / `avatars.json` | 街区快照、固定地址表、头像缓存 |
| `docs/images/` | README 实机截图 |
