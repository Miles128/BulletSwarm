# AGENTS.md

面向在此仓库工作的 AI 编码代理。改动前先读本文件与 `README.md`。

## 项目

Phaser 3 + TypeScript + Vite 的浏览器割草幸存者游戏；纯前端、零后端、零外部美术 / 音频资源。

## 命令与验收

```bash
npm install     # 运行时仅 phaser
npm run dev     # http://127.0.0.1:5173
npm test        # vitest 单元测试
npm run lint    # ESLint 检查 src
npm run build   # tsc --noEmit + vite build
```

- 验收标准：`npm test` / `npm run lint` / `npm run build` 全部零错误。
- **不要开浏览器做验收**：只做单测、类型检查、构建与数值推导；用户当次明确要求看画面时才允许启动开发服或截图。
- 刷怪 / Boss / 结算 / 武器等机制改动必须补纯逻辑单测，不要靠试玩代替验证。保留 `window.game` 调试入口。
- **发布**：push 到 `main` 会触发 `.github/workflows/deploy.yml`，自动 `npm ci` → `npm run build` → `wrangler pages deploy dist` 发布到 https://bullet-swarm.pages.dev；也可 `gh workflow run deploy.yml` 手动触发，或本地 `npm run build && npx wrangler pages deploy dist --project-name bullet-swarm`。
- 部署依赖仓库 Secrets `CLOUDFLARE_API_TOKEN`（`Account` · `Cloudflare Pages` · `Edit`）与 `CLOUDFLARE_ACCOUNT_ID`；Pages 项目是 Direct Upload 类型，Cloudflare 不支持事后改成面板 Git 集成（API 报 `You cannot update the source object in a Direct Uploads project`），不要尝试走那条路。

## 代码地图

| 文件                                        | 职责                                                                                                                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`                               | 创建 `Phaser.Game`，注册 `Ui`，暴露 `window.game`                                                                                                                                            |
| `src/scenes/BootScene.ts`                   | 用 `Graphics` 生成当前主题贴图；`ensureTheme()` 按需补其他主题                                                                                                                               |
| `src/scenes/GameScene.ts`                   | 主循环编排、玩家、掉落/金币、升级、复活、结算、皮肤切换                                                                                                                                      |
| `src/scenes/sceneInput.ts`                  | 键盘 / 触屏方向输入、浮动虚拟摇杆显示与 HUD 避让、暂停键与切后台自动暂停（`InputHost` 注入）                                                                                                 |
| `src/scenes/runFlow.ts`                     | 单局生命周期（清场 / 复位 / 局外加成）与死亡 / 复活 / 结算流程（`RunFlowHost` 注入）                                                                                                         |
| `src/scenes/sceneCards.ts`                  | 升级卡域：卡池抽取、四选一面板、属性 / 稀有 / 诅咒结算、开局与额外抽卡（`CardsHost` 注入）                                                                                                   |
| `src/game/cardQueue.ts`                     | 卡牌面板结算后的下一步判定纯函数：自选即时卡 → 宝箱自动翻面 → 首领奖励抽卡 → 开局抽卡 → 额外抽卡 → 溢出升级                                                                                  |
| `src/scenes/combatFlow.ts`                  | 伤害 / 击杀 / 吸血 / 连杀 / 击杀特效与首领倒地编排（`CombatHost` 注入）                                                                                                                      |
| `src/scenes/startDemo.ts`                   | 开始页背景的开局演示：玩家自动躲怪 + 自动开火，刷怪节奏恒定、怪无伤害、无升级；由 `GameScene.update()` 在未开局时驱动，切阅读分页时冻结                                                      |
| `src/game/runState.ts`                      | 单局数值 / 进度 / 面板状态 `RunState`，重开时整体替换                                                                                                                                        |
| `src/game/rules/`                           | 纯规则目录：`combat`（伤害 / 吸血 / 连杀）、`progression`（经验 / 威胁 / 升级）、`spawn`（刷怪 / 缩放）、`boss`、`evolution`；`index.ts` 对外聚合                                            |
| `src/game/weapons.ts`                       | 武器状态 / 升级 / 进化、投射物推进与命中、环绕与无人机调度                                                                                                                                   |
| `src/game/weaponsDraw.ts`                   | 武器表现层逐帧绘制：AOE 粒子配方、闪电、漩涡与凿击痕                                                                                                                                         |
| `src/game/weaponsFx.ts`                     | 武器 AOE 爆炸粒子配方（纯数据生成，不参与伤害结算）                                                                                                                                          |
| `src/game/weaponsFire.ts`                   | 各武器开火、爆炸与 AOE 结算、地雷 / 无人机 / 环绕行为（`WeaponsCore` 注入）                                                                                                                  |
| `src/game/enemies.ts`                       | 敌人 / 敌弹对象池、主循环编排、空间哈希与 Boss 行为入口（`EnemyHost` 注入）                                                                                                                  |
| `src/game/bossRuntime.ts`                   | Boss 技能状态机、裂隙 / 陨石 / 幻影 / 扫射等大招与危险区推进（`BossEnv` 注入）                                                                                                               |
| `src/game/enemySpawn.ts`                    | 刷怪节奏、精英、首领时间表与 `spawnEnemy` 工厂（`SpawnEnv` 注入）                                                                                                                            |
| `src/game/enemyBehaviors.ts`                | 行为登记表 + 10 种怪行为（`BehaviorCore` 注入），新增怪种必须在此补键                                                                                                                        |
| `src/game/terrainEvents.ts`                 | 地形特殊事件：前摇预判落点规划、威胁波次、陨石雨（`TerrainEnv` 注入）                                                                                                                        |
| `src/game/enemyDraw.ts`                     | 预警层与血条绘制（前摇、词缀光环、危险区、事件落点，纯绘制无状态）                                                                                                                           |
| `src/game/player.ts`                        | 玩家移动 / 冲刺 / 回血 / 烫伤 / 受击 / 全部大招（`PlayerHost` 注入）                                                                                                                         |
| `src/game/characterPerks.ts`                | 角色专属机制运行时：冷却触发、特技弹体池、空袭预警与闪电链；数值在 `characters.json` 的 `perk`，纯规则在 `rules/characterPerks.ts`                                                           |
| `src/game/fieldPlay.ts`                     | 场地互动玩法：能量信标占点、火药桶/补给箱、限时追猎（`FieldPlayHost` 注入）；数值常量在 `constants.ts` 的 `BEACON_*` / `BARREL_*` / `SUPPLY_BOX_*` / `HUNT_*`，纯规则在 `rules/fieldPlay.ts` |
| `src/game/playerAura.ts`                    | 玩家光环：按等级分档的纯表现层（光晕 / 自转环 / 环绕光点 + 升级脉冲），不参与碰撞与伤害                                                                                                      |
| `src/game/loot.ts`                          | 金币（合并经验）与怪物宝物的掉落、磁吸、拾取结算（`LootHost` 注入）                                                                                                                          |
| `src/game/bossSkills.ts`                    | Boss 技能状态编号与技能牌组；纯冷却 / 扫射 / 裂隙计算在 `rules/boss.ts`                                                                                                                      |
| `src/game/eventTuning.ts` / `bossTuning.ts` | 周期事件与 Boss 数值的 JSON 校验与导出                                                                                                                                                       |
| `src/game/upgrades.ts`                      | 升级卡池、诅咒 / 吸血 / 进化卡、禁用武器名单                                                                                                                                                 |
| `src/game/drops.ts`                         | 掉落物磁吸与特殊掉落判定                                                                                                                                                                     |
| `src/game/meta.ts` / `metaUpgrades.ts`      | 本地元进度、成就、钱包、局外升级价格与购买                                                                                                                                                   |
| `src/game/balance.ts`                       | 局末 DPS / 清怪曲线统计、武器样本换算与历史记录读写                                                                                                                                          |
| `src/game/theme.ts`                         | 四套预设 + 随机主题、调色板、持久化                                                                                                                                                          |
| `src/game/hiDpi.ts`                         | 画布按设备像素比渲染：后备缓冲放大到 CSS 尺寸 × min(DPR, 3)，低帧时按 `degradePixelRatio()` 逐档降到底 1.5 保帧率；由 `main.ts` 的 `postBoot` 接入                                           |
| `src/game/backdrop.ts`                      | 主题背景规格与绘制：纯色底 + 曲线 / 淡色块 / 小装饰，主层 512 与远层 384 无缝烘焙；`validateBackdrop` 校验对比度与数量上限                                                                   |
| `src/game/constants.ts`                     | 全局平衡常量；`BOSS_*` 与事件参数分别由 `bossTuning.ts` / `eventTuning.ts` 从 JSON 读取后转出                                                                                                |
| `src/ui/ui.ts`                              | `Ui` 门面：元素缓存、按钮回调与各域委托，对外 API 不变                                                                                                                                       |
| `src/ui/dom.ts`                             | `queryDom()` 元素引用、`$`、时间 / 数字格式化、等级点拼接                                                                                                                                    |
| `src/ui/hud.ts`                             | HUD 刷新：顶栏、属性面板、连杀、Boss 血条、大招按钮、低血量 / 静音 / 皮肤文案                                                                                                                |
| `src/ui/alerts.ts`                          | 横幅、toast、特殊事件预警、Boss 前摇脉冲                                                                                                                                                     |
| `src/ui/panels.ts`                          | 局内覆盖层：升级四选一、暂停、结算询问、复活、最终结算                                                                                                                                       |
| `src/ui/start.ts`                           | 开始页骨架：出战 / 强化 / 资料三分栏、选角与大招、本局配置摘要与全部点击回调                                                                                                                 |
| `src/ui/startUpgrades.ts`                   | 开始页强化分栏：威胁进度卡与按生存 / 输出 / 经济分组的局外强化卡片                                                                                                                           |
| `src/ui/startMechanics.ts`                  | 开始页资料页机制分节（`DocSection`）：玩法、威胁、事件池、精英与掉落规则                                                                                                                     |
| `src/ui/startCodex.ts`                      | 开始页资料页图鉴分节与折叠卡；`docsPane()` 合并机制 + 图鉴并渲染左侧锚点导航                                                                                                                 |
| `src/ui/startAchievements.ts`               | 开始页成就分栏：分类筛选、多级成就卡与完成度统计（从顶栏入口进入）                                                                                                                           |
| `src/ui/analysis.ts`                        | 结算分析 HTML：武器伤害排行（DPS / 升级 / 评分 / 强度 / 排序）与清怪速率柱状图                                                                                                               |
| `src/ui/overlay.ts`                         | 覆盖层显隐、清空与数字键监听回收                                                                                                                                                             |
| `src/audio/sfx.ts`                          | WebAudio 程序化音效                                                                                                                                                                          |
| `src/game/wakeLock.ts`                      | 屏幕常亮：对局中申请 Wake Lock，暂停 / 结算 / 回开始页释放，切后台自动补申请                                                                                                                 |
| `src/game/config/`                          | 读取 `src/data/*.json` 并做启动校验与索引：`effects` / `combat` / `enemy` / `meta`，`index.ts` 聚合导出                                                                                      |
| `src/game/types/` / `entities.ts`           | 数据类型目录（`combat` / `enemy` / `meta` + `index.ts`）与运行时实体类型（含 `BossHazard` / `EventMark` / `PendingEvent`）                                                                   |
| `src/game/pool.ts` / `spatial.ts`           | 对象池与空间哈希                                                                                                                                                                             |
| `src/game/headlessTest.ts`                  | 仅测试用的无头 Phaser 替身（fakeImage / fakeGraphics / fakeScene / fakeFx / fakeEnemy），驱动 EnemySystem / LootSystem / PlayerController / runFlow 集成测试                                 |
| `src/data/*.json`                           | 武器 / 属性 / 敌人 / 角色 / 诅咒 / 进化 / 局外升级 / 精英词缀                                                                                                                                |
| `index.html` / `src/style.css`              | DOM 骨架与样式汇总入口（`@import` 顺序拼装 `src/styles/*.css`）                                                                                                                              |

## 硬性约定

- **TypeScript strict**：不用 `any`、不关类型检查、不写 `@ts-ignore`。
- **依赖克制**：除 Phaser 外不新增运行时依赖。
- **零美术资源**：贴图一律在 `BootScene.drawTheme()` 用 `Graphics` 绘制；新贴图同步补 `theme.ts` 调色板，贴纸厚边加 `STICKER_HALO`。贴图统一经 `make()` 按 `TEXTURE_SS = 2` 烘焙、由 `fitLogicalFrame()` 回填逻辑尺寸（2x 细节、逻辑尺寸上屏），新增贴图不要绕过 `make()` 直接 `generateTexture`。
- **字体**：界面与局内飘字统一用 `src/assets/fusion-pixel.woff2`（缝合像素字体 12px，OFL-1.1），`@font-face` 在 `styles/base.css`，字体族常量 `theme.ts` 的 `UI_FONT`；字体已按当前文案子集化（约 45 KB），新增中文文案后运行 `npm run font:subset`（需 fonttools，未覆盖字符会回退系统字体）；改字号时注意像素字体是等宽半角拉丁，长文案容易多折一行。
- **字号落在 12px 网格**：像素字体设计尺寸 12px，3 倍屏下只有 4 的整数倍才不发虚，手机端字号统一取 12 / 16 / 20 / 24px（`styles/mobile.css` 的 `@media (max-width: 560px)` 块）；新增手机端字号时不要再写 13/14/15px。
- **界面尺寸用 rem**：`styles/` 的尺寸统一写 rem，根字号在 `styles/base.css` 顶部按屏幕宽度断点（16 / 15 / 14 / 13px），手机端整体缩放只改这一处；1px 细线、阴影、媒体查询断点与触控最小尺寸（44px）保持 px。
- **局内 HUD 整体 ×0.8**：手机块里对 `.hud-tl` / `.hud-tr` / `.hud-bl` / `.hud-tc` / `.bossbar` 用 `transform: scale(0.8)`，原点贴各自所在的屏幕角；触控按钮不参与缩放，尺寸单独写物理像素（设置 / 暂停 36px、冲刺 54px）。
- **背景淡化只限局内**：`#hud` 层覆盖 `--hud-panel*` 三个变量的 alpha，开始页与各面板仍用 `:root` 的不透明底色；新增 HUD 面板直接引用这三个变量即可。
- **触屏浮动摇杆**：`#joystick` 平时隐藏，手指按在画布空白处时由 `sceneInput.ts` 移到落点并加 `.on`，落在 HUD / 按钮 / 面板上则交给界面本身不生成摇杆；圆盘 `pointer-events: none` 只负责显示，输入统一由 Phaser 画布指针事件驱动，任何中断都要走 `clearTouch` → `resetStick` 隐藏圆盘并回中摇杆头。
- **数值进 JSON**：武器、属性、敌人、角色、诅咒、进化放 `src/data/`；平衡常量放 `constants.ts`，纯规则放 `rules.ts`。
- **数据先校验**：`config.ts` 启动校验；新增数据后先跑 `npm test`。
- **对象池优先**：高频实体复用现有池，归还用 `hideSprite`；每帧循环里不要 `new` 对象或建 tween。
- **单局状态集中**：局内数值 / 进度 / 面板状态放 `runState.ts` 的 `RunState`，不要在 `GameScene` 新增散落字段。
- **贴图按需生成**：启动只生成当前主题，其他主题走 `BootScene.ensureTheme()`；贴图键必须带主题前缀。
- **中文文案**：界面文本与注释使用中文。
- **不主动删功能**：简化只做行为不变的重构；关闭武器移入 `archive/`（按 `disabledWeapons.ts` 注释归档 / 恢复），不删数据与实现。
- **响应式**：依赖屏幕尺寸的逻辑兼容 `Phaser.Scale.RESIZE` 与 `scale.on('resize')`。
- **样式分文件**：`src/style.css` 只做 `@import './styles/*.css'` 汇总，顺序即层叠顺序；新增规则写进对应分文件（`base` / `hud` / `overlay` / `alerts` / `upgrade` / `settings` / `start` / `touch` / `mobile` / `chest`），不要直接往 `style.css` 追加规则。
- **格式门禁**：CI 跑 `npm run format:check`；改动后执行 `npm run format`（Prettier 范围：`src/**/*.{ts,css}`、根目录 json / md、`index.html`）。

## 主循环顺序

```
顿帧 / 待结算提前返回
→ 连杀 → 玩家（移动 / 冲刺）→ 回血 → 自带烫伤
→ enemySystem.update：清理死亡 → 刷怪 → Boss 待机/技能
   → 事件预警/触发 → Boss 延迟效果 → 敌人行为
   → 预警线 → 血条 → 重建空间哈希
→ weapons.update（开火 + 投射物）
→ 敌方弹体 → 金币/经验 → 特殊掉落
→ 特效 → 低血量特效 → HUD（0.08 秒节流）
```

按位置查敌人的逻辑必须放在 `rebuildHash()` 之后；`enemySystem.update()` 内部顺序也不要调整。

## 扩展要点

- **武器**：`weapons.json` 补 `base` + 3 条轨 × 4 级（效果字段以 `config.ts` 白名单为准）→ `BootScene` 贴图 → `weaponsFire.ts` 的 `fireXxx()` 并在 `weapons.ts` 的 `fireImpl` 登记，持续型走 `updateOrbit` / `updateDrone` → 需要进化则补 `evolutions.json`。
- **敌人**：`enemies.json` + `ENEMY_KINDS` → `ENEMY_UNLOCKS` → `BootScene` 贴图 → 行为写在 `enemies.ts`（`updateCaster` / `updateMortar` / `updateCharger` / `updateBossAbility`），并在 `EnemySystem.behaviors` 表里登记该怪种的站桩窗口、冲锋倍率、保持距离与接触伤害规则（漏登记会编译期报错）；词缀在 `affixes.json`。
- **Boss 技能**：牌组与状态编号改 `bossSkills.ts`，技能状态机与释放逻辑在 `bossRuntime.ts`，纯冷却 / 扫射 / 裂隙计算在 `rules/boss.ts`，参数在 `src/data/boss-skills.json`（`bossTuning.ts` 校验）。
- **升级 / 掉落**：属性卡进 `upgrades.json` 并在 `applyStatUpgrade()` 落地（体质卡同时结算生命与再生）；特殊卡改 `upgrades.ts` 与 `applyUpgrade()`；新掉落扩展 `PickupKind` 并补齐 `drops.ts`、`GameScene` 与 `BootScene`。
- **局外 / 成就**：数据进 `meta-upgrades.json`，价格在 `metaUpgrades.ts`，效果接入 `GameScene.metaBonus()` / `applyRunSetup()`；成就改 `meta.ts` 的 `ACHIEVEMENTS` 与 `recordRun()`。
- **主题**：`theme.ts` 补 `ThemeDef` / `Palette` 与 `PRESETS` → `drawTheme()` 生成贴图 → `src/styles/` 对应分文件补 `theme-*` → 检查各 `applyTheme()` 是否重建已有实体贴图。

## 常见坑

- 升级 / 首领奖励 / 开局抽卡 / 复活都依赖 `scene.pause()`：恢复场景与 `hideOverlay()` 必须成对，复活分支还要 `resetKeys()`。
- 逻辑时间用秒（`dt`），`slowUntil` / `flashUntil` / `orbitUntil` 等是 `this.time.now` 毫秒时间戳。
- 武器只改 `weapons.ts`，敌人只改 `enemies.ts`，通过 `WeaponsHost` / `EnemyHost` 取场景能力，不要绕回 `GameScene` 直接操作内部数组。
- 对象池 `pop()` 后重置 `visible / active / alpha / tint / rotation / scale`。
- 重开固定走 `resetRun()` 的 `releaseRunObjects()` → `resetRunState()` → `applyRunSetup()`；新增字段同步 `RunState` 与 `createRunState()`。
- 敌人同屏上限基准 500，跨局威胁每级 +4 且不设硬顶；金币 240、掉落 40、粒子 120 / 180。提高前先评估帧率。
- 玩家指数成长、敌人血量按 `hpGrowth()` 每分钟等比累乘（Boss 用 `BOSS_HP_PER_MIN`，小怪按 `ENEMY_HP_RAMP_SCALE` 取 0.9 倍速率）。
- AOE 半径只吃射程提升量的 25%，环形刀刃环绕半径吃 50%，线性射程与索敌吃 100%。
- `dist/` 是构建产物，不要手改。

## 调参入口

| 目标                               | 位置                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| 玩家移速 / 生命 / 冲刺 / 受击保护  | `constants.ts` 的 `BASE_*` / `HIT_COOLDOWN`；手感数值在 `updatePlayer()`             |
| 武器与进化                         | `weapons.json`、`evolutions.json`、`constants.ts` 的 `EVO_LEVELS_REQUIRED`           |
| 属性卡与卡池权重                   | `upgrades.json`、`applyStatUpgrade()`、`upgrades.ts`                                 |
| 刷怪 / 解锁 / 强度                 | `rules.ts` 的 `spawnRate()` / `spawnTuning()` / `ENEMY_UNLOCKS` / `rangedPressure()` |
| Boss、事件、威胁、复活、连杀、重抽 | `constants.ts` 与 `rules.ts` 对应函数；Boss 牌组在 `bossSkills.ts`                   |
| 精英词缀                           | `affixes.json`、`eliteAffixChance()`、`ELITE_AFFIX_*`                                |
| 局外升级 / 开局 / 五选一           | `meta-upgrades.json`、`metaUpgrades.ts`、`startCardDraws()`、`RunState.startPicks`   |
| 掉落概率                           | `drops.ts` 的 `specialDrops()`                                                       |
