# AGENTS.md

面向在此仓库工作的 AI 编码代理与协作者。开始改动前先读本文件，再读 `README.md` 与相关源码。

## 项目一句话

Phaser 3 + TypeScript + Vite 的浏览器割草幸存者游戏；纯前端、零后端、零外部美术 / 音频资源。

## 常用命令

```bash
npm install        # 安装依赖（运行时仅 phaser；开发依赖含 typescript / vite / vitest / eslint / prettier）
npm run dev        # 开发服务器 http://127.0.0.1:5173
npm test           # vitest 单元测试（规则 / 升级 / 掉落 / 对象池 / 数据校验 / 空间哈希 / 主题 / 元进度 / 平衡分析）
npm run lint       # ESLint 检查 src
npm run format     # Prettier 格式化
npm run build      # tsc --noEmit + vite build，提交前必须通过
npm run preview    # 预览 dist/，http://127.0.0.1:4173
```

验收方式：

1. `npm test` 全部通过，`npm run lint` 零错误，`npm run build` 零错误（strict 模式）。
2. **禁止默认开浏览器 / 截图 / 视觉测试**：验收只做「单元测试 + 类型检查 + 构建 + 代码与数值推导」。不要为了“看一眼”去启动 `npm run dev`、打开窗口或跑浏览器自动化；只有用户在当次需求里明确要求看画面时才允许。
3. 涉及刷怪 / Boss / 结算 / 武器机制的改动，用 `rules.ts` 等纯逻辑函数与单测覆盖（3 / 6 / 9 分钟首领、10 分钟结算、事件波、满级进化），不要靠实际试玩代替验证。`window.game` 调试入口保留给用户手动排查。
4. CI（`.github/workflows/ci.yml`）在 push / PR 时执行 `npm ci` → `npm run lint` → `npm test` → `npm run build`。
5. 单测保持精简：只覆盖会回归的纯逻辑与数值曲线；不要为重复常量、纯算术恒等式或已被 `config.ts` 启动校验覆盖的冒烟项写重复用例。

## 代码地图

| 文件                      | 职责                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`             | 创建 `Phaser.Game`，把 `Ui` 实例写入 `registry`，并暴露 `window.game` 供调试                                     |
| `src/scenes/BootScene.ts` | 运行时用 `Graphics.generateTexture` 生成四套预设 + 随机主题的全部贴图；新增实体纹理在这里加                     |
| `src/scenes/GameScene.ts` | 主循环编排：输入、玩家、金币（含经验）/ 拾取、升级与结算、皮肤切换                                               |
| `src/game/weapons.ts`     | 武器系统（`WeaponsHost` 注入）：三条升级轨、开火、投射物、环绕刀刃、无人机、地雷、导弹分裂、激光 / 闪电 / 挥砍 |
| `src/game/enemies.ts`     | 敌人与刷怪系统（`EnemyHost` 注入）：对象池、刷怪节奏、精英、Boss 技能、事件波、敌方弹体、预警层、血条、空间哈希 |
| `src/game/fx.ts`          | 表现层：火花、拖尾、冲击环、飘字（自带对象池）                                                                   |
| `src/game/rules.ts`       | 经验、威胁等级、敌人缩放、刷怪调参、伤害浮动、连杀加成、Boss 追击 / 狂怒、升级效果合并等纯规则                   |
| `src/game/upgrades.ts`    | 升级卡池构建与抽取、诅咒 / 再生 / 进化卡、禁用武器名单                                                           |
| `src/game/drops.ts`       | 掉落物磁吸运动与特殊掉落判定                                                                                     |
| `src/game/pool.ts`        | 通用对象池（统一用 `hideSprite` 归还）                                                                           |
| `src/game/meta.ts`        | localStorage 元进度（累计金币 / 钱包 / 局外升级）、成就与局末结算                                                |
| `src/game/metaUpgrades.ts`| 局外金币升级的价格曲线与购买落盘                                                                                 |
| `src/game/balance.ts`     | 局末平衡分析：武器 DPS、每分钟清怪曲线、历史记录与调参建议（localStorage 持久化）                                |
| `src/game/theme.ts`       | 四套预设皮肤 + 随机主题、启动色相漂移、CSS 变量与持久化                                                          |
| `src/game/constants.ts`   | 全局平衡常量（生命、冲刺、Boss、威胁、事件、重抽、连杀）                                                         |
| `src/ui/ui.ts`            | DOM 层 HUD、开始页、升级四选一（含重抽）、暂停、结算页、横幅 / 事件预警                                          |
| `src/audio/sfx.ts`        | WebAudio 程序化音效（含节流与静音持久化）                                                                        |
| `src/game/types.ts`       | 武器 / 升级 / 敌人 / 诅咒 / 角色 / 进化 / 升级选项类型，以及 `ENEMY_KINDS`                                        |
| `src/game/entities.ts`    | 敌人 / 投射物 / 掉落 / 武器状态等运行时实体类型                                                                  |
| `src/game/config.ts`      | 读取 `src/data/*.json`，启动时做结构与跨表引用校验，并建立 `Map` 索引                                            |
| `src/game/spatial.ts`     | 简单空间哈希，每帧重建                                                                                           |
| `src/data/*.json`         | 内容数据：武器 / 属性 / 敌人 / 角色 / 诅咒 / 进化 / 局外升级 / 精英词缀                                          |
| `index.html`              | HUD 与遮罩的 DOM 骨架                                                                                            |
| `src/style.css`           | HUD / 面板 / 升级卡 / 四套皮肤样式                                                                               |

内容规模（改数值前先对齐）：

- 武器：`weapons.json` 共 12 条定义，10 把可用；`sword`（巨剑 / 破军）与 `laser`（穿刺激光）保留数据与代码，但被 `DISABLED_WEAPONS` 关闭。
- 每把武器：`base` 基础数值 + 固定 **3 条升级轨 × 每条 4 级**；进化效果由 `evolutions.json` 提供。
- 进化：`evolutions.json` 共 11 条定义，实际可用 9 条（`laser` / `sword` 的进化随武器一起关闭）；任意两条升级轨满级时自动生效，不占卡牌位。
- 属性升级 7 条，诅咒 4 条，角色 3 名，敌人 11 种（含宝箱虫与首领，精英为运行时变体），精英词缀 3 种，局外升级 8 项。

## 硬性约定

- **不开浏览器做验收**：默认只用 `npm test` / `npm run lint` / `npm run build` 与纯逻辑推导验证；不要为了肉眼确认去启动开发服、开窗口、截图或跑浏览器自动化，除非用户当次明确要求。
- **TypeScript strict**：不使用 `any`、不关闭类型检查、不写 `@ts-ignore` 规避错误。
- **依赖克制**：项目刻意保持轻量，除 Phaser 外不新增运行时依赖；确需引入先说明理由。
- **美术零资源**：不引入图片 / 音频文件。新贴图一律在 `BootScene.drawTheme()` 中用 `Graphics` 绘制，补进 `theme.ts` 的 `Palette` 与四套预设调色板，沿用「深色描边（`0x0b1116`）+ 高饱和填充 + 高光点」风格；贴纸主题需要厚白边时同步加入 `STICKER_HALO`。
- **对象池优先**：新增高频实体必须复用现有池模式（`enemies.ts` 的 `enemyPool` / `enemyProjPool`，`GameScene` 的 `coinPool` / `pickupPool`，`weapons.ts` 的 `projPool` 与 `fx.ts` 的 `sparkPool` / 飘字池），释放时同时从数组移除。不要在每帧循环里 `new` 对象或创建 tween（冲击环是低频例外）。
- **数值进 JSON**：武器基础值 / 三条升级轨、属性、敌人、角色 / 诅咒 / 进化放 `src/data/`，不要散落硬编码。平衡常量集中在 `src/game/constants.ts`，纯规则放 `src/game/rules.ts`。
- **数据校验先过**：`config.ts` 启动即校验。每把武器必须恰好 3 条轨、每轨 4 级、效果字段合法且不重复；新增数据后先跑 `npm test`，不要绕过校验。
- **中文文案**：界面文本、注释使用中文。
- **不主动删功能**：简化只做行为不变的重构；除非用户逐条确认，不删除现有武器、敌人、掉落或系统。已关闭的武器（如 `sword` / `laser`）只从卡池禁用，不删除数据与实现。
- **保持调试入口**：`window.game` 暴露不要移除，方便自动化与手动排查。
- **响应式**：任何依赖屏幕尺寸的逻辑要兼容 `Phaser.Scale.RESIZE` 与 `scale.on('resize')`。

## 主循环顺序（重要）

`GameScene.update()` 的调用顺序有依赖，改动时保持：

```
命中顿帧提前返回
→ 连杀计时 → 玩家（移动 / 冲刺）→ 回血
→ enemySystem.update(dt)
   清理死亡 → 刷怪 → Boss 召唤 → 事件预警 / 触发 → Boss 延迟效果
   → 敌人行为（含远程 / 冲锋 / Boss 技能）→ 预警线 → 血条 → 重建空间哈希
→ weapons.update(dt)（开火 + 投射物）
→ 敌方弹体 → 金币（含经验）→ 特殊掉落
→ 特效（fx.update + weapons.draw + 背景跟随）
→ 低血量特效 → HUD（0.08 秒节流）
```

空间哈希在武器开火前重建；任何新的「按位置查敌人」逻辑必须放在 `rebuildHash()` 之后，否则查不到当前帧的怪。
`enemySystem.update(dt)` 内部顺序同样不要调整：Boss 延迟效果（裂隙 / 环形弹幕）先于敌人行为结算，预警层与血条在行为之后绘制。

## 扩展检查清单

### 新增武器

1. `src/data/weapons.json` 增加 `id` / `name` / `icon` / `tag` / `desc` / `base`，以及恰好 **3 条升级轨 × 每条 4 级**。效果字段只允许：`dmgMul` / `cdMul` / `rangeMul` / `aoeMul` / `speedMul` / `widthMul` / `spreadMul` / `arcMul` / `countAdd` / `pierceAdd` / `jumpsAdd` / `arcAdd` / `slowAdd`。
2. `BootScene.drawTheme()` 生成贴图，`theme.ts` 的 `Palette` 与四套预设补颜色；需要贴纸厚边则加入 `STICKER_HALO`。
3. `src/game/weapons.ts` 的 `fire()` `switch` 增加分支，实现 `fireXxx(lv)`；返回 `true` 表示成功开火并进入冷却。
4. 持续型武器参考 `orbit` / `drone` 在 `updateWeapons()` 中处理；弹体特殊行为（回旋、定点引信、落点、追踪、命中分裂）参考 `Proj` 的 `boomerang` / `timed` / `ground` / `homing` / `split` 字段。
5. 若需要进化，在 `src/data/evolutions.json` 补条目；进化卡需要该武器任意两条升级轨满级后才会进入卡池。
6. 若只是暂时关闭某把武器，把它加入 `src/game/upgrades.ts` 的 `DISABLED_WEAPONS`，不要删除数据与实现。

### 新增敌人

1. `src/data/enemies.json` 增加 `id` / 数值；`EnemyKindId` 由 `src/game/types.ts` 的 `ENEMY_KINDS` 派生，需同步扩展。远程怪补 `ranged`，冲锋怪补 `charge`，产仔怪补 `spawn`，字段约束由 `config.ts` 校验。
2. `BootScene` 生成贴图，key 与 `id` 一致；`theme.ts` 补调色板，贴纸主题需要厚边则加入 `STICKER_HALO`。
3. `src/game/rules.ts` 的 `ENEMY_UNLOCKS` 加入解锁时间与权重。
4. 特殊行为写在 `src/game/enemies.ts`：远程在 `updateCaster()`、抛射落点在 `updateMortar()`、产仔在 `updateSpawner()`、冲锋在 `updateCharger()`，Boss 技能在 `updateBossAbility()` / `startBossSkill()`，通用移动在 `updateEnemies()`。
5. 周期事件波在 `updateEvents()` / `triggerEvent()` / `EVENT_INFO` 中扩展；事件先预警 `EVENT_WARN` 秒再刷怪。
6. 死亡结算与掉落挂在 `GameScene.killEnemy()`；特殊掉落规则改 `src/game/drops.ts` 的 `specialDrops()`。

### 新增升级 / 掉落

1. 属性类优先加进 `src/data/upgrades.json`，再在 `GameScene.applyStatUpgrade()` 的 `switch (up.stat)` 中实现效果；属性宝石与升级卡共用这一套结算与层数上限。
2. 特殊型（再生、治疗、诅咒、进化）参考 `upgrades.ts` 的 `buildUpgradePool()` / `drawUpgradeOptions()` 分支，并在 `GameScene.applyUpgrade()` 中接住新的 `UpgradeKind`。
3. 新掉落物需扩展 `PickupKind`（`drops.ts`），补齐 `specialDrops()` / `GameScene.pickupTexture()` / `collectPickup()` / `dropPickup()` 与 `BootScene` 贴图。
4. 新诅咒只需加 `src/data/curses.json`；数值倍率在 `GameScene.applyUpgrade()` 的 `curse` 分支落地，层数上限由 `max` 控制。

### 新增主题

1. 在 `src/game/theme.ts` 增加预设 `ThemeDef` 与完整 `Palette`，加入 `PRESETS`；`THEMES` 会自动追加随机主题。
2. `BootScene.drawTheme()` 必须为该主题生成全套贴图；贴纸 / 像素专属后处理由 `theme.sticker` / `theme.pixel` 标记触发。
3. `src/style.css` 补对应 `theme-*` 的 HUD 变量与质感类；持久化走 `saveTheme()` / `loadTheme()`。
4. 新增贴图时同步检查 `weapons.applyTheme()` / `enemies.applyTheme()` / `GameScene.applyTheme()` 是否会重建已有实体贴图。

### 新增元进度 / 成就

1. 成就定义集中在 `src/game/meta.ts` 的 `ACHIEVEMENTS`，判定与写入在 `recordRun()`。
2. 新字段需同步 `MetaProgress`、`empty()` 与 `loadMeta()` 的容错读取；localStorage 异常必须静默降级。

## 常见坑

- 升级弹窗依赖 `this.scene.pause()`：修改 `levelUp()` / `showPick()` 时保证恢复场景与 `hideOverlay()` 成对出现，否则会卡死。首领奖励复用同一套 `showPick()`。
- 时间单位混用：逻辑用秒（`dt`），`slowUntil` / `flashUntil` / `orbitUntil` / `playerFlashUntil` 等是毫秒时间戳（`this.time.now`），不要混。
- 武器系统通过 `WeaponsHost` 接口取玩家位置 / 空间哈希 / 伤害结算；新增武器只改 `src/game/weapons.ts`，不要绕回 `GameScene` 直接操作投射物。
- 敌人系统同理走 `EnemyHost`（玩家位置、伤害结算、倍率、横幅、预警）；刷怪 / Boss / 事件波 / 敌人行为只改 `src/game/enemies.ts`，不要绕回 `GameScene` 直接操作 `enemySystem.enemies`。
- 对象池 `pop()` 后必须重置 `visible / active / alpha / tint / rotation / scale`，否则会复用上一次的残留状态；归还统一用 `pool.ts` 的 `hideSprite`。
- 新增贴图不能只画一套：`BootScene` 按主题循环生成，`tex()` 负责加主题前缀；直接写死贴图键会在切换皮肤后丢图。
- 重开依赖 `GameScene.resetRun()`：新增的玩家状态、计时器、掉落数组、倍率与 UI 标记都要在这里复位。
- 敌人常规上限 340，终局潮单独放宽到 380；金币 240、掉落 40、粒子 120 / 180；提高上限前先评估低端设备帧率。
- 玩家是几何叠乘成长，敌人血量是近似线性成长（`spawnTuning().hpScale`）；不要让敌人也走指数曲线，否则后期数值崩盘。
- 全局射程卡对半径的折算：AOE 半径按提升量的 25%（`circleRadiusMul()`，爆炸 / 地雷 / 冰霜新星 / 挥砍），环形刀刃环绕半径按 50%（`orbitRadiusMul()`），线性射程与索敌距离 100%。
- `dist/` 是构建产物，不要手改。

## 平衡调参位置

| 目标                     | 位置                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| 玩家移速 / 生命上限      | `src/game/constants.ts` 的 `BASE_SPEED` / `BASE_HP`                                                          |
| 冲刺手感 / 受击保护      | `GameScene.updatePlayer()` 中的 `0.16` / `2.2` / `3.4`；`constants.ts` 的 `HIT_COOLDOWN`                     |
| 武器基础值与升级轨       | `src/data/weapons.json`（`base` + 3 条轨 × 4 级）                                                            |
| 武器进化                 | `src/data/evolutions.json` 的 `effects`；触发条件在 `constants.ts` 的 `EVO_TRACKS_REQUIRED`，判定在 `weapons.ts` |
| 属性卡数值               | `src/data/upgrades.json` 与 `GameScene.applyStatUpgrade()`                                                   |
| 升级卡池权重             | `src/game/upgrades.ts` 的 `TRACK_WEIGHT` / 新武器 / 属性 / 再生权重；诅咒替换率在 `drawUpgradeOptions()`     |
| 刷怪节奏与数量           | `src/game/rules.ts` 的 `spawnRate()` / `spawnTuning()`；实际循环在 `enemies.ts` 的 `spawnEnemies()`          |
| 刷怪方向偏差             | `src/game/rules.ts` 的 `spawnBias()` / `sampleSpawnAngle()`；数值在 `constants.ts` 的 `SPAWN_BIAS_*`           |
| 怪物解锁曲线             | `src/game/rules.ts` 的 `ENEMY_UNLOCKS`                                                                       |
| 敌人强度缩放             | `src/game/rules.ts` 的 `spawnTuning()`（`hpScale` / `dmgAdd`）/ `threatScaling()`                            |
| 远程与冲锋压力           | `src/game/rules.ts` 的 `rangedPressure()`；单体参数在 `enemies.json` 的 `ranged` / `charge`                  |
| 经验曲线                 | `src/game/rules.ts` 的 `nextXp()`（`XP_COST_SCALE` 控制整体升级速度）                                        |
| Boss 时间与技能          | `constants.ts` 的 `BOSS_TIMES` / `BOSS_*`；状态机在 `enemies.ts` 的 `updateBossAbility()`                    |
| 事件波                   | `enemies.ts` 的 `updateEvents()` / `EVENT_INFO`；预警时长 `EVENT_WARN`                                       |
| 跨局威胁                 | `constants.ts` 的 `THREAT_*` 与 `rules.ts` 的 `threatLevel()` / `threatScaling()`                           |
| 连杀与重抽               | `constants.ts` 的 `COMBO_WINDOW` / `REROLL_*`；价格曲线在 `rules.ts` 的 `rerollCost()`，加成曲线在 `comboCoinBonus()` / `comboXpBonus()` |
| 精英词缀                 | `src/data/affixes.json` 与 `rules.ts` 的 `eliteAffixChance()`；概率常量在 `constants.ts` 的 `ELITE_AFFIX_*`    |
| 局外升级                 | `src/data/meta-upgrades.json` 与 `metaUpgrades.ts` 的 `metaUpgradeCost()` / `buyMetaUpgrade()`               |
| 局末平衡建议             | `src/game/balance.ts` 的 `analyzeRun()` / `weaponDpsList()`；阈值在同文件顶部常量                             |
| 掉落概率                 | `src/game/drops.ts` 的 `specialDrops()`                                                                      |
