# BulletSwarm · 弹幕幸存者

一个运行在浏览器里的「割草幸存者」小游戏：走位躲怪、武器自动开火、击杀吸经验，升级时四选一构筑流派。基于 **Phaser 3 + TypeScript + Vite**，无后端、无外部美术 / 音频资源，启动即玩。

## 快速开始

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # 类型检查 + 产物输出到 dist/
npm run preview  # 预览构建产物，http://127.0.0.1:4173
npm test         # vitest 单元测试
npm run lint         # ESLint 检查
npm run format       # Prettier 格式化
npm run format:check # Prettier 格式校验（CI 同款）
npm run font:subset  # 新增中文文案后重裁像素字体（需 fonttools）
```

## 部署

线上地址：https://bullet-swarm.pages.dev

- **自动发布**：`.github/workflows/deploy.yml` 在 push 到 `main`（或手动 `gh workflow run deploy.yml`）时执行 `npm ci` → `npm run build` → `npx wrangler pages deploy dist --project-name bullet-swarm`。
- **需要的仓库 Secrets**：`CLOUDFLARE_API_TOKEN`（权限：`Account` · `Cloudflare Pages` · `Edit`，Account Resources 含目标账号）与 `CLOUDFLARE_ACCOUNT_ID`。
- **手动发布**：`npm run build && npx wrangler pages deploy dist --project-name bullet-swarm`（需 `npx wrangler login` 或本地 `CLOUDFLARE_API_TOKEN`）。
- **注意**：该 Pages 项目是 Direct Upload 类型，Cloudflare 不支持事后改为面板 Git 集成（API 会返回 `You cannot update the source object in a Direct Uploads project`），所以自动发布走上面的 Actions，而不是 Cloudflare 自己的 Git 连接。

## 玩法

- **移动**：`WASD` / 方向键；触屏在画布空白处按下即在该落点出现浮动摇杆（HUD / 按钮位置不生成），拖动越远移动越快，松手隐藏并停下，轻点补一小步。
- **冲刺**：`空格` 或 `Shift`，冷却 2.2 秒，冲刺期间短暂无敌；触屏用右下角冲刺按钮。
- **攻击**：全自动，武器会锁定最近的敌人开火，玩家只需专注走位。
- **自带烫伤**：敌人进入贴身攻击距离后每秒受到 20 点烫伤（受伤害加成影响），近身缠斗会持续烧掉贴脸的怪。
- **成长**：击杀掉落金色金币（金币与经验合并，拾取同时结算），每次升级生命上限 +5 并回复 5% 最大生命，随后默认从 4 个强化中选 1 个；升级所需经验为 `(15 + 2.5 × 等级²) × 1.05^威胁等级`。局外「多选」有概率变成五选一。重抽按等级涨价（8 金币起，每 5 级 +12，封顶 132），升级面板内按 `R` 或点按钮重抽（战斗中 `R` 是大招）。
- **武器成长**：每把武器有 3 条升级轨，每条 4 级；有进化条目的武器在三条轨合计投入 8 级后自动进化，不占卡牌位。
- **连杀**：2 秒窗口内连续击杀累计连杀数，每 10 连金币加成 +10%（上限 +100%），每 20 连经验加成 +5%（上限 +50%）。
- **精英**：约 55 秒后首次出现，之后间隔从 45 秒逐步缩到 30 秒；开局 30% 概率带词缀，随时间升到 10 分钟的 85%；词缀为爆裂、分裂、迅捷，白板精英依然可能出现。
- **首领**：3 / 6 / 9 分钟出现深渊领主，常驻冲锋、环爆弹幕、扇形瞄准、深渊裂隙与两段狂暴；第 2～6 只依次解锁陨石天降 / 旋光扫射、熔岩火墙 / 地火喷口、追魂光球 / 幻影合击、双生幻影 / 毒雾扩散、滚石碾过，威胁每 +1 级再额外解锁 1 种。首领必掉 1 张首领专属抽卡券，开出的四选一面板（含金币重抽）稀有卡概率翻倍（单张 0.1% → 0.2%）；击破第 3 只后询问是否结算，选择继续则进入无尽模式，之后每 3 分钟再出现一只首领。
- **事件波**：首次 90 秒触发（威胁每级提前 3 秒，最低 30 秒），之后间隔随威胁等级缩短：威胁 0 约 80–120 秒一次，威胁 10 级起压缩到 30–50 秒一次。预警 2.2 秒后生效。普通事件（合围、宝箱虫、多精英、4 分钟后的空投补给）与已解锁的 5 种地形事件（地火喷口、熔岩火墙、毒雾扩散、滚石碾过、陨石天降）共用一个池子，每个条目等概率；数量与强度随时间、威胁成长。
- **场地互动**：能量信标（站进青色光圈充能约 8 秒，充满掉首领级稀有翻倍抽卡券 + 宝石 + 金币袋，圈外掉进度且定期刷围攻怪）、可破坏爆破桶（投射物打 2 下或冲刺撞爆，范围炸怪不伤己、相邻桶连环引爆）、青绿补给箱（触碰即开掉金币袋与宝物，小概率附赠抽奖宝箱）、限时追猎（25 秒内击杀逃跑的金色光环信使掉抽奖宝箱等厚礼，超时逃脱不掉落）。首领存活期间不刷信标与追猎。
- **风险收益**：升级卡池会出现诅咒卡，用更凶的敌人换取更高金币与经验收益。
- **选牌方式**：平时升级、开局/额外抽卡与小怪掉的即时卡牌全部弹面板由玩家自选；只有拾取抽奖宝箱开出的牌才走自动轮盘翻面开奖（自动选 1 张且候选不含诅咒）。
- **特殊掉落**：按怪物等级掉落回血包、属性宝石（一次免费随机属性卡，按 +2% 结算，全部满级后折算回血）、额外金币、即时卡牌与额外抽卡机会（立即四选一）；大怪掉率与品质更高，宝箱虫必掉 3 件，首领必掉 6 件（3 宝石 + 金币 + 宝箱 + 首领专属抽卡券）。
- **局外成长**：角色选择、本地元进度（累计金币解锁角色 / 钱包、12 项局外升级、威胁等级、成就与皮肤切换）；结算时本局剩余金币的 50% 结转入钱包。威胁点按本局原始经验折算（250 经验 = 1 点，折算余数跨局累计、存活满 2 分钟保底 1 点、单局不封顶），每级门槛首级需 15 经验点（3750 原始经验）、之后每级 ×1.25 累乘，等级无上限。
- **复活**：阵亡后可花本局金币原地复活，最多 3 次；费用按该时间点预估累计金币的 25% 计算，预估随威胁等级成长，每次复活再 ×1.8，复活回复 50% 生命并短暂无敌。
- **无限模式**：开始页可在常规 / 无限模式间切换；无限模式按威胁固定 Lv.20 计算，局外升级全满级（无上限项按 30 级）、全角色可用、大招全解锁并满级冷却，跳过首领结算点、首领无限循环；沙盒对局不写入存档 / 成就 / 平衡历史。
- **局末复盘**：结算页展示各武器 DPS、升级总量 / 评分 / 强度与每分钟清怪曲线；历史记录保留每局武器统计与清怪曲线，供后续局横向对比。
- **皮肤与音效**：四套预设皮肤（糖果 / 霓虹 / 贴纸 / 像素）加随机主题，预设每次启动会做一次色相漂移；贴图按需生成。`T` 切换皮肤、`M` 切换音效、`Esc` / `P` 暂停。
- **失败条件**：生命归零且不再复活后结算，可立即重开。

## 内容一览

| 类型                          | 内容                                                                                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 武器（13 把可用，无持有上限） | 飞刀、散射飞镖、环形刀刃、连锁闪电、火球、冰霜新星、回旋镖、地雷、随身无人机、追踪导弹、绞肉漩涡、破城重弩、机关枪；已停用的巨剑与穿刺激光归档在 `archive/`，主流程不加载                       |
| 武器成长                      | 每把武器 3 条升级轨 × 每条 4 级；有进化条目的武器在三条轨合计 8 级后自动进化，不占卡牌位                                                                                                        |
| 武器进化（13 条）             | 千刃风暴、弹幕风暴、剑刃风暴、天罚雷链、陨石雨、绝对零度、刃轮回旋、地雷风暴、蜂群矩阵、蜂群导弹、奇点、弑神弩、加特林风暴，每把可用武器各有进化                                                |
| 属性升级（7 条）              | 力量、急速、远射、精准、致命、体质（生命 +10% 并附带每 4 秒回血）、护甲                                                                                                                         |
| 稀有卡（11 张）               | 拾荒者、静如止水、战术撤退、冲刺跳远、备用冲刺、荆棘之心、雷电冲刺、处决者、相位护盾、灵魂链接、赏金契约；混在普通卡池，单张 0.1%，部分按威胁等级解锁                                           |
| 其他成长                      | 体质卡附带再生（每 4 秒回血，最多 6 层）、吸血（击杀回复最大生命的 0.25% / 层，最多 8 层，每秒上限为层数 × 1% 最大生命）、恢复（即时治疗）、诅咒卡（4 种）、金币重抽、金币复活（每局最多 3 次） |
| 大招（7 个）                  | 狂暴、疾行、铁壁、天罚、时滞、圣愈、处决；每局装备 1 个，局外解锁并可用金币强化冷却                                                                                                             |
| 角色（9 名）                  | 游侠、流星、术士、械师、镖客、炽瞳、炮手、霜语、铁卫，初始武器、被动属性与专属自动机制不同（连发飞刀 / 星环散射 / 连锁雷暴 / 机甲轰炸 / 巨刃回旋 / 余烬爆燃 / 重装炮击 / 极寒脉冲 / 裂地重击）  |
| 敌人（15 种）                 | 史莱姆、疾行者、重甲虫、自爆虫、法师兽、冲锋兽、铁甲兽、投弹兽、裂空跃蛛、雷电兽、盾牌兽、追击兽、火焰兽、宝箱虫、深渊领主；精英为运行时变体，另有 3 种精英词缀                                 |
| 地形事件（5 种）              | 地火喷口、熔岩火墙、毒雾扩散、滚石碾过、陨石天降；按威胁等级解锁，与普通事件同池抽取                                                                                                            |
| 场地互动（4 类）              | 能量信标占点充能、可破坏爆破桶（含连环引爆）、可撞开补给箱、限时追猎逃跑信使；与周期事件相互独立                                                                                                |
| 局外升级（12 项）             | 体质、锋刃、疾行、学识、急速、遗产、开局、不屈、多选、再生、坚韧、鉴宝                                                                                                                          |
| 成就（26 个）                 | 分类筛选，多级成就按层级发奖，奖励进入钱包                                                                                                                                                      |
| 掉落物                        | 金币（含经验）、回血包、属性宝石、额外金币、即时卡牌、额外抽卡机会                                                                                                                              |

武器数值来自 `src/data/weapons.json` 的 `base` 与三条升级轨；属性卡层数上限、敌人基础属性、角色 / 诅咒 / 进化同样由 `src/data/*.json` 驱动。

## 技术栈与设计

- **Phaser 3.90**：场景、渲染、输入、相机、补间全部由 Phaser 承担。
- **TypeScript（strict）**：类型按域拆在 `src/game/types/`（`combat` / `enemy` / `meta`），运行时实体在 `src/game/entities.ts`。
- **Vite 6**：开发服务器与构建。
- **Vitest**：纯规则与无头集成测试——规则、升级、掉落、对象池、数据校验、空间哈希、主题、元进度、稀有卡、大招、Boss 技能状态机、地形事件、单局状态、平衡分析，以及 EnemySystem / LootSystem / PlayerController / runFlow 的无头集成测试。
- **ESLint + Prettier**：代码检查与格式化；GitHub Actions 在 push / PR 时跑测试与构建。
- **零美术资源**：所有贴图都由 `BootScene` 在运行时用 `Graphics.generateTexture` 生成；启动只生成当前主题，切换到未加载主题时再按需补齐。主题背景是程序化抽象画：`backdropPaint.ts` 用 Canvas 2D 画水彩晕染、干笔笔触、流体飘带、半调网点、颜料飞溅、剪纸拼贴与像素块，并叠纸纹 / 织纹 / 纤维 / 扫描线；远层（不透明底 + 大色块）与近景层（透明底细节）按 2 倍分辨率烘焙成 1024 贴图、以 0.35× 与 1× 视差平铺，再由 `backdropMotes.ts` 叠一层缓慢漂浮 / 闪烁的浮尘微光。
- **零音频资源**：音效由 WebAudio 程序化合成。
- **零后端**：纯单机，元进度、皮肤偏好、音效开关与平衡记录存在 `localStorage`。
- **字体子集化**：`fusion-pixel.woff2` 按当前界面文案裁剪（约 45 KB），新增中文文案后运行 `npm run font:subset` 重裁；未覆盖字符回退系统字体。

### 目录结构

```
BulletSwarm/
├── index.html              # 页面骨架与 HUD 的 DOM 结构
├── src/
│   ├── main.ts             # 创建 Phaser.Game，注册 UI 实例，暴露 window.game
│   ├── style.css           # 样式汇总入口：按顺序 @import styles/*.css
│   ├── styles/             # base / hud / overlay / alerts / upgrade / settings / start / touch / mobile / chest
│   ├── audio/sfx.ts        # WebAudio 程序化音效
│   ├── game/
│   │   ├── config/         # 读取 src/data/*.json，启动校验与索引（effects / combat / enemy / meta）
│   │   ├── types/          # 数据类型目录（combat / enemy / meta + 聚合 index）
│   │   ├── tables/         # 带函数引用的表现表（hazardStyle / weaponVisuals）
│   │   ├── entities.ts     # 敌人 / 投射物 / 掉落 / 武器状态等运行时实体
│   │   ├── constants.ts    # 全局平衡常量（Boss / 事件参数由 tuning 模块读取 JSON 后转出）
│   │   ├── dataUtils.ts    # JSON 读取与字段校验工具
│   │   ├── rules/          # 纯规则：combat / progression / spawn / boss / evolution
│   │   ├── runState.ts     # 单局数值 / 进度 / 面板状态定义与初始值（重开时整体替换）
│   │   ├── upgrades.ts     # 升级卡池抽取、诅咒 / 吸血卡、禁用武器名单
│   │   ├── rareCards.ts    # 稀有卡：0.1% 概率、解锁威胁与叠层
│   │   ├── ultimates.ts    # 大招定义、解锁与冷却强化
│   │   ├── drops.ts        # 掉落物磁吸运动与特殊掉落判定
│   │   ├── loot.ts         # 金币（含经验）、宝物拾取与宝石结算
│   │   ├── weapons.ts      # 武器状态 / 升级 / 进化、投射物推进与命中
│   │   ├── weaponsDraw.ts  # 武器表现层逐帧绘制：AOE 粒子配方、闪电、漩涡与凿击痕
│   │   ├── weaponsFx.ts    # 武器 AOE 爆炸粒子配方（纯数据生成）
│   │   ├── weaponsFire.ts  # 各武器开火、爆炸与 AOE、地雷 / 无人机 / 环绕
│   │   ├── cardQueue.ts    # 卡牌队列下一步判定（翻面 / 开局 / 额外抽卡 / 溢出升级）
│   │   ├── enemies.ts      # 敌人对象池、主循环编排、空间哈希与行为入口
│   │   ├── bossRuntime.ts  # Boss 技能状态机、裂隙 / 陨石 / 幻影等大招与危险区推进
│   │   ├── enemySpawn.ts   # 刷怪节奏、精英与首领时间表
│   │   ├── enemyBehaviors.ts # 行为登记表与 10 种怪行为
│   │   ├── enemyDraw.ts    # 预警层与血条绘制
│   │   ├── terrainEvents.ts # 地形事件前摇预判落点、波次与陨石雨
│   │   ├── threatEvents.ts # 事件池抽取、成长倍率与落点散布
│   │   ├── bossSkills.ts   # Boss 技能牌组：常驻四招与专属大招解锁
│   │   ├── bossTuning.ts / eventTuning.ts # boss-skills.json / events.json 的校验与导出
│   │   ├── player.ts       # 玩家移动 / 冲刺 / 回血 / 受击 / 大招
│   │   ├── characterPerks.ts # 角色专属机制运行时：冷却触发、特技弹体池、空袭预警与闪电链
│   │   ├── fieldPlay.ts    # 场地互动运行时：能量信标、爆破桶/补给箱、限时追猎
│   │   ├── fx.ts           # 表现层：火花 / 拖尾 / 冲击环 / 飘字
│   │   ├── pool.ts         # 通用对象池（统一用 hideSprite 归还）
│   │   ├── spatial.ts      # 空间哈希，用于怪物密度查询
│   │   ├── meta.ts         # 本地元进度、钱包、成就与局末结转
│   │   ├── metaAchievements.ts # 成就定义、层级与奖励结算
│   │   ├── metaUpgrades.ts # 局外升级价格曲线与购买
│   │   ├── balance.ts      # 局末统计：武器 DPS、清怪曲线与历史记录
│   │   ├── backdrop.ts      # 背景抽象画规格：元素类型、对比度 / 数量 / 质感校验与漂移
│   │   ├── backdropPaint.ts # 背景 Canvas 2D 绘画：晕染 / 笔触 / 流体 / 网点 / 飞溅 / 剪纸 + 纸纹颗粒
│   │   ├── backdropMotes.ts # 背景浮尘：按主题生成的柔光尘 / 像素星点，预分配精灵逐帧漂移
│   │   ├── theme.ts        # 四套预设皮肤 + 随机主题、色相漂移与持久化
│   │   └── *.test.ts       # 规则 / 升级 / 掉落 / 对象池 / 数据 / 空间 / 主题 / 元进度 / Boss 技能 / 单局状态 / 平衡测试
│   ├── scenes/
│   │   ├── BootScene.ts    # 运行时按需生成当前主题的全部贴图
│   │   ├── GameScene.ts    # 主循环编排、对象池装配与基础交互
│   │   ├── runFlow.ts      # 单局生命周期、阵亡 / 复活 / 结算流程
│   │   ├── sceneCards.ts   # 升级卡抽取、四选一面板与属性结算
│   │   ├── combatFlow.ts   # 伤害 / 击杀 / 吸血 / 连杀结算编排
│   │   └── sceneInput.ts   # 键盘 / 触屏方向输入、暂停与切后台自动暂停
│   ├── ui/
│   │   ├── ui.ts           # Ui 门面：元素缓存与各域委托
│   │   ├── dom.ts / hud.ts / alerts.ts / panels.ts / overlay.ts / analysis.ts
│   │   ├── start.ts        # 开始页骨架：分栏切换、选角 / 大招与点击回调
│   │   ├── startUpgrades.ts / startMechanics.ts / startCodex.ts / startAchievements.ts
│   └── data/               # 武器 / 属性 / 敌人 / 角色 / 诅咒 / 进化 / 稀有卡 / 大招 / 事件 / 成就等 15 个 JSON
└── dist/                   # 构建产物（已被 .gitignore 忽略）
```

### 运行流程

1. `BootScene` 生成当前主题的贴图后切换到 `GameScene`；其他主题在首次切换时按需补齐。
2. `GameScene.create()` 建立背景、玩家、对象池与输入，展示开始页。
3. 点击开始后进入主循环，每帧按固定顺序更新：连杀计时 → 玩家（移动 / 冲刺）→ 回血 → 自带烫伤 → 敌人系统（清理死亡 → 刷怪 → Boss 待机 / 技能 → 事件预警 / 触发 → Boss 延迟效果 → 敌人行为 → 预警线 → 血条 → 重建空间哈希）→ 武器与投射物 → 敌方弹体 → 金币（含经验）/ 特殊掉落 → 特效 → 低血量特效 → HUD 节流刷新。
4. 升级与首领奖励都会暂停场景并弹出四选一（局外「多选」可五选一）；击破第 3 只首领后弹出结算询问，可选择结算或继续无尽首领。重开时 `resetRun()` 按 `releaseRunObjects()` → `resetRunState()` → `applyRunSetup()` 三段复位。

武器与敌人分别封装在 `src/game/weapons.ts`、`src/game/enemies.ts`，通过 `WeaponsHost` / `EnemyHost` 接口向场景取玩家位置与伤害结算，`GameScene` 只负责编排顺序。

### 性能要点

- 所有高频实体（敌人、投射物、金币、掉落、粒子、飘字）都走对象池，避免 GC 抖动。
- 空间哈希每帧重建，武器命中、爆炸、冰霜、激光等查询都限定在附近格子。
- 敌人数上限 500（威胁等级继续抬升且不设硬顶）、金币 240、掉落物 40、粒子 120 / 180，防止后期卡顿。
- 敌人血条只用一个 `Graphics` 每帧重绘，且只画屏幕内掉过血的敌人；Boss 预警线、裂隙落点同样集中绘制。

## 扩展内容

- **新增武器**：在 `src/data/weapons.json` 增加定义与基础数值，补齐 3 条升级轨 × 每条 4 级 → 在 `BootScene` 生成贴图并补主题调色板 → 在 [weaponsFire.ts](src/game/weaponsFire.ts) 新增 `fireXxx()` 并在 `weapons.ts` 的 `fireImpl` 表登记；持续型武器参考 `orbit` / `drone`。若需要进化，在 `evolutions.json` 补条目；暂时停用的武器移入 `archive/`（按 `disabledWeapons.ts` 顶部注释归档 / 恢复）。
- **新增敌人**：在 `src/data/enemies.json` 增加数值并同步 `types/enemy.ts` 的 `ENEMY_KINDS` → 在 `BootScene` 生成贴图 → 在 `rules/spawn.ts` 的 `ENEMY_UNLOCKS` 中加解锁条件 → 行为写在 [enemyBehaviors.ts](src/game/enemyBehaviors.ts) 并在 `EnemySystem.behaviors` 表登记；掉落规则改 `drops.ts`。
- **新增 Boss 技能**：状态编号、常驻牌组与专属大招牌组集中在 [bossSkills.ts](src/game/bossSkills.ts)；技能状态机与释放逻辑在 [bossRuntime.ts](src/game/bossRuntime.ts)，纯冷却 / 扫射 / 裂隙计算在 `rules/boss.ts`，预警绘制在 `enemyDraw.ts`，数值在 `src/data/boss-skills.json`（由 `bossTuning.ts` 校验）。
- **新增升级 / 掉落**：属性卡加进 `upgrades.json` 并在 `sceneCards.ts` 的 `applyStatUpgrade()` 中结算；稀有卡改 `rare-cards.json` 与 `rareCards.ts`；大招改 `ultimates.json` 与 `ultimates.ts`；新掉落物需扩展 `PickupKind` 并补齐 `loot.ts`、贴图与掉落判定。
- **新增地形事件**：在 `src/data/threat-events.json` 补条目（形态、解锁威胁、冷却、参数），落点与波次在 `terrainEvents.ts`，抽取与成长在 `threatEvents.ts`。
- **新增局外升级**：数据写进 `src/data/meta-upgrades.json`，价格曲线在 `metaUpgrades.ts`，效果在 `metaBonus()` / `applyRunSetup()` 中接入；新增 stat 时同步 `types/meta.ts` 与 `config/meta.ts` 校验。
- **调整平衡**：基础移速 / 生命、威胁、复活与重抽参数在 `src/game/constants.ts`；Boss 与事件参数在 `src/data/boss-skills.json` / `events.json`；刷怪节奏与敌人数上限在 `rules/spawn.ts` 的 `spawnTuning()`；升级卡池权重在 `upgrades.ts`；局外升级价格在 `src/data/meta-upgrades.json`；结算统计排序口径在 `balance.ts`。
- **调试**：浏览器控制台可通过 `window.game.scene.getScene('Game')` 读取场景内部状态（如 `enemySystem.boss`、`weapons`、`run.elapsed`），便于快进验证首领与结算流程。
