# 肉鸽模型本地验收

从项目根目录执行。脚本通过 Playwright 的请求拦截直接读取本地文件，屏蔽外部请求，仅在浏览器响应中去掉 D1 标记以加载 data.json 和 plots.json。等待街区首帧后点击「★ 通缉肉鸽」，上下车、推进一帧，通过真实生成函数创建敌人和卡牌奖励。随后暂停、隐藏血条和玩家、在街道摆位、用游戏相机和渲染器拍摄。截图采用游戏调试时钟 15 时。退出时检查场景环境、肉鸽根节点与资源释放事件。

```sh
node --check roguelike.js
node --check rogue-models.js
node roguelike-review/verify.mjs
NODE_PATH=/tmp/world-check/node_modules node roguelike-review/check.mjs
```

可用 CHROME 指定 Chromium 路径，默认 /opt/google/chrome/chrome。可在命令末尾追加图片名（不含扩展名）仅更新指定图。有桌面环境时，在截图命令前加 MANUAL=1 可直接进入肉鸽试玩，关闭窗口结束，或在已有本地 D1 开发环境点击「★ 通缉肉鸽」。纯静态服务器直接访问带 D1 标记的首页会请求 /api/state。

## 本地缓存构建

```sh
python3 - <<'PY'
import build_cache as b, shutil
for name in (*b.ASSETS, 'index.html'):
    target = b.SITE / name
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(name, target)
PY
python3 build_cache.py
```

输出在 .test/d1/site/street-static。此步骤只构建浏览器缓存依赖。

## 实测

对同一入口下生成的对象递归统计 Mesh 和三角面，排除血条、光柱、街景与临时特效，包含新增接地阴影。网格数不能直接换算为每帧绘制调用数，透明双面材质、视锥裁剪会影响实际调用。

|单个模型|原网格|现网格|原三角面|现三角面|
|---|---:|---:|---:|---:|
|改装车|23|7|628|9702|
|警车|23|7|628|10590|
|治安员|10|13|11540|4074|
|特警|10|13|11540|4154|
|防暴兵|11|13|11552|4934|
|队长|10|13|11540|4434|
|无人机|3|7|36|2392|
|机甲|8|4|96|5986|
|战猫|10|5|120|4046|
|初始枪|2|2|24|900|
|补给箱|1|3|12|1002|
|各一件合计|111|87|47716|52214|
|开局五台改装车、四名治安员和初始枪|157|89|49324|65706|

四款升级枪分别为 900、900、880、980 面，均为 2 个网格。开局车辆共享几何体和材质。verify.mjs 检查四类追兵各 120 帧站立和跑步姿态、重复生成的资源复用及几何坐标。以上数据不代表设备帧率。
