/** 玩法平衡常量：集中一处，便于调参 */
import { BOSS, bossRageHp, bossTimes } from './bossTuning';

/**
 * 主相机缩放：0.64 = 画面整体显示缩小到 64%，同时可视世界范围放大到约 1.56 倍。
 * 只影响渲染，世界坐标、判定尺寸与移动速度的数值口径都不变。
 */
export const VIEW_ZOOM = 0.64;

export const BASE_SPEED = 200;
export const BASE_HP = 120;
/** 每条武器升级轨的级数（HUD 等级点与数据校验共用） */
export const TRACK_LEVELS = 4;
/** 每把武器的升级轨数量 */
export const TRACKS_PER_WEAPON = 3;
/** 触发满级特效（进化）所需的轨道等级总和：三条轨合计投入 8 级即进化，不再占用卡牌 */
export const EVO_LEVELS_REQUIRED = 8;
/** 进化「分叉闪电」：链尾分叉的数量、单道伤害比例（1 = 全额）与索敌半径 */
export const EVO_CHAIN_FORK_RATIO = 1;
export const EVO_CHAIN_FORK_RANGE = 220;
export const REGEN_INTERVAL = 4;
/** 再生层数上限：与合并后的体质卡共用 6 层 */
export const REGEN_MAX = 6;
/**
 * 冷却倍率下限：攻击间隔最多压到基础值的 40%（等价攻速 +150%）。
 * 开局（角色 cdMul × 局外急速）与局内急速卡共用，防止攻速无限滚雪球。
 */
export const CD_MUL_FLOOR = 0.4;
/** 吸血：每层击杀敌人回复「初始生命」的 0.2%，最多 8 层 */
export const LEECH_KILL_RATIO = 0.002;
export const LEECH_MAX = 8;
/** 精英 / 首领击杀的吸血倍率 */
export const LEECH_ELITE_MULT = 5;
export const LEECH_BOSS_MULT = 20;
/** 吸血每秒回血上限：层数 × 最大生命的 1%（8 层 8%），避免高击杀速率下变成瞬间回满 */
export const LEECH_CAP_PER_STACK = 0.01;
/** 连环布雷：每多 1 颗雷，全雷伤害线性 -10%（5 颗时每颗 60%），半径不变 */
export const MINE_EXTRA_DMG_PENALTY = 0.1;
/**
 * 升级面板重抽费用：8 金币起，每 5 级 +12，封顶 132。
 * 等级 1-5 → 8，6-10 → 20，11-15 → 32，后期重抽会明显变贵。
 */
export const REROLL_COST = 8;
export const REROLL_STEP = 12;
export const REROLL_STEP_LEVELS = 5;
export const REROLL_MAX = 132;
/**
 * 经验需求曲线：全等级共用同一条公式 a·L^p + c，不再有 20 级的指数 / 等差切换。
 * 基础需求 = 15 + 2.5 × 等级²。
 */
export const XP_COST_COEF = 2.5;
export const XP_COST_POW = 2;
export const XP_COST_OFFSET = 15;
/**
 * 跨局威胁等级对局内升级经验的增长：每级 ×1.05（1.05^威胁等级）。
 * 威胁带来的刷怪加成不会让高威胁局的局内升级节奏失控。
 */
export const THREAT_XP_COST = 0.05;
/** 局内每次升级获得的额外生命上限（同时回复最大生命的一定比例） */
export const LEVEL_UP_HP_GAIN = 5;
/** 每次升级回复最大生命的比例 */
export const LEVEL_UP_HEAL_RATIO = 0.05;

/** 连杀窗口（秒） */
export const COMBO_WINDOW = 2.0;
/** 连杀金币加成：每 10 连 +10%，上限 +100% */
export const COMBO_COIN_STEP = 10;
export const COMBO_COIN_GAIN = 0.1;
export const COMBO_COIN_MAX = 1;
/** 连杀经验加成：每 20 连 +5%，上限 +50% */
export const COMBO_XP_STEP = 20;
export const COMBO_XP_GAIN = 0.05;
export const COMBO_XP_MAX = 0.5;
/** 定点首领出现时间（秒）：第 3 只（9 分钟）被击杀后进入结算询问 */
export const BOSS_TIMES = bossTimes();
/** 定点首领之后的无尽间隔（秒）：继续挑战时每 3 分钟再出一只 */
export const BOSS_ENDLESS_INTERVAL = BOSS.timeline.endlessInterval;

/** 敌方弹体上限（法师兽齐射时防止弹幕失控） */
export const ENEMY_PROJ_MAX = 100;

/**
 * 受击后的最小受伤间隔（秒）。旧版是 1.1 秒无敌帧，现已关闭；
 * 只保留一个极短间隔，避免同一帧里被多只怪各结算一次伤害导致瞬间蒸发。
 */
export const HIT_COOLDOWN = 0.2;

/** 普通怪贴身攻击间隔（秒）：怪物贴身后按该节奏出手，不再跟随共享受击间隔 */
export const CONTACT_CD = 0.5;

/**
 * 空间哈希查询余量：查询半径统一取「判定半径 + 该值」。
 * 判定用「弹体半径 + 敌人体积」，Boss 半径 40 为全怪上限，少于该余量会漏掉擦边命中。
 */
export const HIT_QUERY_PAD = 40;

/** 贴身判定外扩距离：普通怪接触攻击与玩家自带烫伤共用同一范围 */
export const CONTACT_PAD = 18;

/** 稀有卡「荆棘之心」：反击时把敌人沿远离玩家的方向推开的距离（像素） */
export const THORN_KNOCKBACK = 46;

/** 自带烫伤：处于贴身范围（能攻击到玩家）的敌人每秒受到的基础伤害（每 0.5 秒一跳，即单跳 30） */
export const BURN_DPS = 60;
/** 烫伤结算节拍（秒）：固定节拍结算，避免逐帧刷伤害与飘字 */
export const BURN_TICK = 0.5;

/** 周期事件的成长、多精英与合围参数见 src/data/events.json（eventTuning.ts 校验） */

/** 精英刷新间隔：基础 45 秒、每 90 秒缩短 5 秒（底 30 秒）；威胁每级再缩短 10%，
 * 硬底 12 秒，避免高威胁后期精英连刷把同屏容量吃满。 */
export const ELITE_INTERVAL_MIN = 12;
export const ELITE_THREAT_RATE = 0.1;

/** 精英怪移速（玩家基础移速的 80%） */
export const ELITE_SPEED = Math.round(BASE_SPEED * 0.8);
/** 精英变体的绝对数值：血量 / 接触伤害 / 碰撞半径 / 经验 / 金币 */
export const ELITE_HP = 650;
export const ELITE_DMG = 12;
export const ELITE_RADIUS = 30;
export const ELITE_XP = 20;
export const ELITE_COINS = 30;
/** 精英怪占用的刷怪配额份数（普通怪为 1，见 enemies.json 的 slotCost） */
export const ELITE_SLOT_COST = 10;

/** 普通怪体型：血量 ^(1/3) 与视觉面积成正比，线性缩放即血量 ^(1/6)；30 血体型为 1 */
export const ENEMY_SIZE_REF_HP = 30;
/** 体型下限与上限：防止怪物体型跑偏，也保证不会比玩家大太多 */
export const ENEMY_SIZE_MIN = 0.85;
export const ENEMY_SIZE_MAX = 1.5;
/** 精英与首领固定体型，不参与血量平方根换算 */
export const ELITE_SIZE = 1.5;
export const BOSS_SIZE = BOSS.body.size;
/** 非首领敌人贴图显示放大倍率：只影响外观，碰撞半径保持原值 */
export const ENEMY_DISPLAY_SCALE = 1.1;

/** 敌人血量总体倍率：作用于小怪 / 精英 / 事件怪（开局 1 倍），Boss 强度单独按序号缩放 */
export const ENEMY_HP_MUL = 1;

/** Boss 血量基准（0 分钟） */
export const BOSS_BASE_HP = BOSS.body.baseHp;
/** Boss 血量增速：每过 1 分钟等比累乘 20% */
export const BOSS_HP_PER_MIN = BOSS.body.hpPerMin;
/** Boss 威胁血量倍率：每级 ×1.2 累乘（小怪为 ×1.1） */
export const BOSS_THREAT_HP_PER_LV = 1.2;
/** 小怪血量每分钟倍率：按 1.15^t 等比累乘（t 为分钟，公式里 t 只出现一次） */
export const ENEMY_HP_PER_MIN = 1.15;
/** Boss 技能伤害成长：每多一只 +12%，每过 1 分钟 +4% */
export const BOSS_SKILL_DMG_PER_BOSS = BOSS.damage.skillPerBoss;
export const BOSS_SKILL_DMG_PER_MIN = BOSS.damage.skillPerMin;
/**
 * Boss 追击速度：远距离 1.4 倍、贴身 1 倍（与玩家同速），中间按距离线性过渡。
 * 阈值按屏幕尺度设定（近 1/4 屏、远约一屏），Boss 一旦离开画面中心就开始提速。
 */
export const BOSS_CHASE_NEAR = BOSS.chase.near;
export const BOSS_CHASE_FAR = BOSS.chase.far;
export const BOSS_CHASE_MIN = BOSS.chase.minMul;
export const BOSS_CHASE_MAX = BOSS.chase.maxMul;
/** 每多一只首领，远距离追击上限再 +7% 玩家速度（反风筝） */
export const BOSS_CHASE_FAR_PER_BOSS = BOSS.chase.farPerBoss;
/** Boss 前摇期间的移速倍率：不再站桩，但明显慢于常态追击，保留读招与走位空间 */
export const BOSS_WINDUP_MOVE = BOSS.move.windupMul;
/** Boss 减速抵抗下限：冰霜最多把它压到 75% 速度 */
export const BOSS_SLOW_FLOOR = BOSS.move.slowFloor;
/** Boss 贴身伤害与独立接触间隔（不受小怪 0.2 秒同帧保护限制）：每秒约 20 dps */
export const BOSS_CONTACT_DMG = BOSS.contact.dmg;
export const BOSS_CONTACT_CD = BOSS.contact.cd;
/** Boss 普通远程攻击：3 秒一发，开火瞬间锁定方向后直线飞行（不再转向），存活 5 秒，弹速为玩家当前移速的 200%，固定伤害 20 */
export const BOSS_ATK_INTERVAL = BOSS.bolt.interval;
export const BOSS_ATK_SPEED_MUL = BOSS.bolt.speedMul;
export const BOSS_ATK_DMG = BOSS.bolt.dmg;
/** 狂暴：存活 45 秒进入一段、75 秒二段，提升移速并压缩技能冷却 */
export const BOSS_ENRAGE_TIME = BOSS.enrage.time1;
export const BOSS_ENRAGE_TIME_2 = BOSS.enrage.time2;
export const BOSS_ENRAGE_SPEED = BOSS.enrage.speed;
export const BOSS_ENRAGE_CD = BOSS.enrage.cd;
/** 砸地：范围 300，落地后后摇 4 秒 */
export const BOSS_SLAM_RADIUS = BOSS.slam.radius;
export const BOSS_SLAM_CD = BOSS.slam.cd;
export const BOSS_SLAM_DMG = BOSS.slam.dmg;
/** 血量阶段阈值：仅保留给纯规则 nextBossPhase 使用 */
export const BOSS_RAGE_HP = bossRageHp();
/** Boss 存活期间常规刷怪的速率倍率：0.5 表示间隔翻倍，把注意力留给首领战 */
export const BOSS_SPAWN_RATE_MUL = BOSS.body.spawnRateMul;
/** 冲锋：前摇锁定方向，随后以数倍于玩家的速度突进 */
export const BOSS_CHARGE_WINDUP = BOSS.charge.windup;
export const BOSS_CHARGE_TIME = BOSS.charge.time;
export const BOSS_CHARGE_MUL = BOSS.charge.speedMul;
export const BOSS_CHARGE_DMG = BOSS.charge.dmg;
export const BOSS_CHARGE_CD = BOSS.charge.cd;
/** 冲锋二段：首段结束若玩家仍在 320 距离内，0.4 秒前摇后半伤害再冲一次 */
export const BOSS_CHARGE_CHAIN_RANGE = BOSS.charge.chainRange;
export const BOSS_CHARGE_CHAIN_WINDUP = BOSS.charge.chainWindup;
export const BOSS_CHARGE_CHAIN_DMG = BOSS.charge.chainDmgMul;
/** 环爆弹幕：24 颗均匀铺满一圈（相邻间隔 15°），可穿过缝隙躲避；弹速跟随玩家移速 */
export const BOSS_RING_WINDUP = BOSS.ring.windup;
export const BOSS_RING_CD = BOSS.ring.cd;
export const BOSS_RING_COUNT = BOSS.ring.count;
export const BOSS_RING_DMG = BOSS.ring.dmg;
/** 环爆弹速 = 玩家当前移动速度 × 1.5 */
export const BOSS_RING_SPEED_MUL = BOSS.ring.speedMul;
/** 扇形瞄准弹：10 发、每发间隔 0.2 rad（总张角 1.8 rad） */
export const BOSS_FAN_WINDUP = BOSS.fan.windup;
export const BOSS_FAN_CD = BOSS.fan.cd;
export const BOSS_FAN_DMG = BOSS.fan.dmg;
export const BOSS_FAN_COUNT = BOSS.fan.count;
export const BOSS_FAN_STEP = BOSS.fan.step;
/** 扇形弹速 = 玩家当前移动速度 × 1.5 */
export const BOSS_FAN_SPEED_MUL = BOSS.fan.speedMul;
/** 深渊裂隙：玩家脚下预判落点，延迟爆炸 */
export const BOSS_RIFT_WINDUP = BOSS.rift.windup;
export const BOSS_RIFT_CD = BOSS.rift.cd;
export const BOSS_RIFT_COUNT = BOSS.rift.count;
/** 裂隙落点半径范围：以玩家为圆心的随机环带 */
export const BOSS_RIFT_MIN_R = BOSS.rift.minR;
export const BOSS_RIFT_MAX_R = BOSS.rift.maxR;
export const BOSS_RIFT_RADIUS = BOSS.rift.radius;
export const BOSS_RIFT_DMG = BOSS.rift.dmg;
export const BOSS_RIFT_DELAY = BOSS.rift.delay;

/** 掉落类型权重（百分比，单项按 100 归一，便于直接读数与调参） */
export interface DropWeights {
  heal: number;
  gem: number;
  coin: number;
  draw: number;
}

/** 概率换算：1 万分比 = 1/10000（掉落概率统一按万分之一取整数倍） */
const PERMYRIAD = 1 / 10000;

/**
 * 普通怪按掉落等级的总掉宝率：等级越高（基础生命与收益越大）掉率越高。
 * Lv1 疾行者 / 史莱姆、Lv2 自爆虫 / 冲锋兽、Lv3 法师兽 / 投弹兽 / 重甲虫、Lv4 铁甲兽。
 * 万分比整数：80 / 140 / 220 / 350（即 0.8% / 1.4% / 2.2% / 3.5%）。
 */
export const LEVEL_DROP_RATE_PERMYRIAD: readonly number[] = [80, 140, 220, 350];
export const LEVEL_DROP_RATE: readonly number[] = LEVEL_DROP_RATE_PERMYRIAD.map((v) => v * PERMYRIAD);

/**
 * 各等级的条件掉落权重：即时卡牌改为独立的抽奖宝箱掉率后，
 * 剩余四类按原比例等比补足到 100（回血 / 宝石 / 金币 / 抽卡）。
 * Lv1 33.8 / 40.5 / 24.3 / 1.3；Lv2 30.6 / 41.7 / 25.0 / 2.8
 * Lv3 26.5 / 44.1 / 23.5 / 5.9；Lv4 23.0 / 44.8 / 21.4 / 10.7
 */
export const LEVEL_DROP_WEIGHTS: readonly DropWeights[] = [
  { heal: 33.8, gem: 40.5, coin: 24.3, draw: 1.3 },
  { heal: 30.6, gem: 41.7, coin: 25.0, draw: 2.8 },
  { heal: 26.5, gem: 44.1, coin: 23.5, draw: 5.9 },
  { heal: 23.0, gem: 44.8, coin: 21.4, draw: 10.7 },
];

/** 精英（任意怪的精英变体）固定掉率 30% 与条件权重 */
export const ELITE_DROP_RATE_PERMYRIAD = 3000;
export const ELITE_DROP_RATE = ELITE_DROP_RATE_PERMYRIAD * PERMYRIAD;
export const ELITE_DROP_WEIGHTS: DropWeights = {
  heal: 29.0,
  gem: 40.7,
  coin: 21.8,
  draw: 8.5,
};

/** 宝箱虫额外两件的条件权重（第 1 件固定宝石，因此回血为 0） */
export const TREASURE_DROP_WEIGHTS: DropWeights = {
  heal: 0,
  gem: 36.4,
  coin: 56.6,
  draw: 7.0,
};

/**
 * 抽奖宝箱：独立于权重表的低概率掉落，按普通怪掉落等级 1-4，万分比均为整数。
 * 小怪 3 / 6 / 14 / 29（即 0.03% / 0.06% / 0.14% / 0.29%）；
 * 精英 210（2.1%）；宝箱虫与首领固定各给 1 个。
 */
export const CHEST_DROP_RATE_PERMYRIAD: readonly number[] = [3, 6, 14, 29];
export const CHEST_DROP_RATE: readonly number[] = CHEST_DROP_RATE_PERMYRIAD.map((v) => v * PERMYRIAD);
export const ELITE_CHEST_RATE_PERMYRIAD = 210;
export const ELITE_CHEST_RATE = ELITE_CHEST_RATE_PERMYRIAD * PERMYRIAD;
/** 宝箱里有 8% 直接给一张局内属性卡，其余掷空箱与张数（每箱独立） */
export const CHEST_UPGRADE_CHANCE_PERMYRIAD = 800;
export const CHEST_UPGRADE_CHANCE = CHEST_UPGRADE_CHANCE_PERMYRIAD * PERMYRIAD;
/** 非属性卡分支：cards = floor(log(2.7 / (1 - r)) / log(3))，一个随机数直接出张数 */
export const CHEST_CARD_NUM = 2.7;
export const CHEST_CARD_LOG_BASE = 3;

/** 属性宝石单次加成幅度：只加单一属性 2% */
export const GEM_BONUS = 0.02;

/** 紧急补给：至少回复 25 点，或最大生命的 35%（升级卡与宝石溢出共用） */
export const HEAL_MIN = 25;
export const HEAL_RATIO = 0.35;
/** 医疗包掉落：回复初始生命上限（开局生命）的 25% */
export const MEDKIT_HEAL_RATIO = 0.25;

/**
 * 新武器卡在卡池中的目标占比：开局 25%，按指数衰减（半衰期 50 秒）收敛到 3% 下限。
 * 60 秒 12.6%、2 分钟 7.2%、3 分钟 4.8%、5 分钟 3.3%、7 分钟 3.2%、10 分钟 3.0%，
 * 整局缓慢下坡而不是早早砸到地板，后期仍保留可感知的新武器供给。
 * 权重由占比反推（池内其余卡总权重 × share / (1 - share)）。
 */
export const NEW_WEAPON_SHARE_START = 0.25;
export const NEW_WEAPON_SHARE_FLOOR = 0.03;
export const NEW_WEAPON_SHARE_HALF_LIFE = 50;

/**
 * 刷怪方向偏差：常规刷怪不再整圈均匀，而是偏向一个随时间缓慢漂移的主方向。
 * 主方向 = 匀速旋转 + 正弦摆动，偏差率与扇区半角各自用不同周期变化，
 * 让某段时间某一侧明显更密、过一会儿又换到另一侧。
 */
export const SPAWN_BIAS_DRIFT = 0.045;
export const SPAWN_BIAS_WOBBLE = 0.85;
export const SPAWN_BIAS_WOBBLE_SPEED = 0.07;
/** 偏差率波动区间：越高集中在该主方向的怪越多 */
export const SPAWN_BIAS_MIN = 0.35;
export const SPAWN_BIAS_MAX = 0.75;
/** 偏差率往复周期（秒），与方向漂移不同频，避免方向与密度同步变化 */
export const SPAWN_BIAS_PERIOD = 46;
/** 集中扇区半角（弧度）：开局较宽，10 分钟收窄，后期成簇更明显 */
export const SPAWN_BIAS_SPREAD_START = 0.9;
export const SPAWN_BIAS_SPREAD_END = 0.55;

/**
 * 刷怪速率按 10 秒一档阶梯增长：开局 0.5 只/秒，每 10 秒 +0.08 只，
 * 1 分钟 0.98 只/秒、10 分钟 5.3 只/秒。
 * 威胁等级每级 ×1.1 累乘（1.1^等级）。
 */
export const SPAWN_STEP = 0.08;
export const SPAWN_STEP_SECONDS = 10;

/**
 * 开局刷怪速率：基础 0.5 只/秒，乘威胁的刷怪倍率（1.1^等级），
 * 因此威胁 0 的开局速率就是 0.5 只/秒，威胁每级 ×1.1 累乘。
 */
export const SPAWN_BASE = 0.5;

/** 不含呼吸波的基础刷怪间隔上限（秒）：每 2 秒至少刷 1 只 */
export const SPAWN_MAX_INTERVAL = 2;

/** 同屏上限基准：常规刷怪共用，威胁等级在此基础上每级继续抬升 */
export const ENEMY_CAP_BASE = 500;
/** 空投补给加入普通事件池的时间（秒），由 rules/spawn.ts 的事件池读取 */
export const EVENT_SUPPLY_AT = 240;

/** 合围刷怪矩形相对视口的额外外边距（像素） */
export const SURROUND_MARGIN = 80;
/** 合围缺口宽度：相邻敌人间距的倍数，并夹在上下限之间 */
export const SURROUND_GAP_SPACING = 2.2;
export const SURROUND_GAP_MIN = 110;
export const SURROUND_GAP_MAX = 260;

/**
 * 首次周期事件的触发时间：威胁 0 为 90 秒，每级提前 3 秒，30 秒封顶。
 * 即威胁 20 级起固定 0.5 分钟就迎来第一次冲击，高威胁局更早面对事件。
 */
export const FIRST_EVENT_AT_BASE = 90;
export const FIRST_EVENT_AT_STEP = 3;
export const FIRST_EVENT_AT_FLOOR = 30;

/**
 * 跨局威胁升级经验：首级 15 威胁点（3750 原始经验），之后每级 ×1.25 累乘（3750、4688、5859…），
 * 等级无上限；门槛按原始经验精确计算，不再取整到 250 经验倍数。
 */
export const THREAT_XP_BASE = 3750;
/** 威胁升级门槛的每级累乘成长：×1.25 */
export const THREAT_XP_GROWTH = 0.25;
/** 「一局」的基准威胁点数（满 10 分钟约 2.4k 原始经验 ≈ 9.5 点，取整为 10 点） */
export const THREAT_POINTS_PER_RUN = 10;
/**
 * 威胁点按本局原始经验结算：每 250 点经验记 1 点（10 分钟满局约 2.4k 原始经验 ≈ 10 点）。
 * 只吃未乘经验倍率的原始经验，避免诅咒或局外升级的经验加成反过来加速威胁成长；
 * 折算余数跨局累计，单局不设上限。
 */
export const THREAT_XP_PER_POINT = 250;
/** 存活满 2 分钟仍未攒够 1 点经验时保底 1 点，避免速死局零进度 */
export const THREAT_MIN_SECONDS = 120;
/**
 * UI 局数换算用的单局收益成长：每级 ×1.1 累乘（与实际刷怪曲线一致）。
 * 与升级门槛成长（THREAT_XP_GROWTH）解耦，门槛按更高倍率累乘后每级所需局数会随等级上升。
 */
export const THREAT_POINT_GROWTH = 0.1;
/** 威胁等级对同屏上限的抬升：每级 +4，不设硬顶 */
export const THREAT_SPAWN_CAP = 4;
/**
 * 每级威胁：敌人生命、伤害与刷怪速率各 ×1.1（累乘），移速保持不变。
 * 整条刷怪速率曲线复用同一个血量倍率（1.1^等级），开局与增长一起放大，
 * 刷怪强度与怪物质量同步抬升。
 * 加速会让后期变成「被追着打」，压力应该来自血量与伤害而不是跑不掉。
 * 金币收益不随威胁提高，只保留诅咒与连杀的乘区。
 */
export const THREAT_HP = 0.1;
export const THREAT_SPEED = 0;
export const THREAT_DMG = 0.1;
export const THREAT_COIN = 0;
/**
 * 非首领怪物的非金币掉落（回血 / 宝石 / 抽奖宝箱 / 抽卡）随威胁累乘衰减：
 * 每高 1 级，掉落概率 ×(1 − 4%)。
 */
export const THREAT_DROP_RATE = 0.04;
/**
 * 威胁等级对怪种解锁时间轴的提前倍率：每级让解锁时间 ×1/(1+0.05×等级)。
 * 1 级约 0.95×、5 级 0.8×、10 级约 0.67×；高威胁仍会提前解锁，但不再一路压到 2 倍速，
 * 避免高威胁局两三分钟就进入全怪种混编。
 */
export const ENEMY_UNLOCK_THREAT_PUSH = 0.05;
/**
 * 高威胁怪的出场抑制：前 180 秒按 elapsed / 180 线性放开权重，
 * 开局三分钟内不会一上来就混编，3 分钟后回到完整权重。
 */
export const HIGH_THREAT_RAMP_SECONDS = 180;
/**
 * 威胁对刷怪权重的逐级偏移：解锁序号越靠后的怪，每级权重再 ×(1 + 1%×序号)，
 * 史莱姆每级衰减 2%。怪种数量有限，靠权重漂移保证每一级威胁都能读出配比变化。
 */
export const ENEMY_WEIGHT_THREAT = 0.01;
export const ENEMY_SLIME_THREAT_DECAY = 0.02;
/**
 * 普通事件与地形事件共用一个事件池，每个条目等概率抽取；
 * 地形事件仅受 unlockThreat 解锁门槛与自身冷却限制。
 */
/** 地形伤害随威胁等级提升，最高 +50% */
export const TERRAIN_THREAT_DMG = 0.05;
export const TERRAIN_THREAT_DMG_MAX = 0.5;
/**
 * 地形特殊事件随威胁等级的成长：以事件解锁等级为基准，每高 1 级，
 * 长度 / 半径 +5%，数量 +5%（数量非整数时按小数部分作为进位概率随机取整）。
 */
export const TERRAIN_THREAT_SIZE = 0.05;
export const TERRAIN_THREAT_COUNT = 0.05;
/**
 * 随机地形系统（岩柱 / 随机滚石 / 地刺机关）：
 * 首次出现时间每级威胁提前 0.5 秒（最低 4 秒），各类地形自身的数量、频率、
 * 尺寸、持续与伤害成长参数在 src/data/terrain-features.json 中逐项配置。
 */
export const TERRAIN_FEATURE_FIRST_STEP = 0.5;
export const TERRAIN_FEATURE_FIRST_MIN = 4;
/** 随机地形全局间隔（秒）：任意两次随机地形出现至少相隔该时长，也是出现概率的判定间隔 */
export const TERRAIN_FEATURE_GLOBAL_GAP = 25;
/** 随机地形每次判定的基础出现概率（威胁 0），随威胁逐级提升并封顶，保证低威胁低频 */
export const TERRAIN_FEATURE_CHANCE_BASE = 0.35;
export const TERRAIN_FEATURE_CHANCE_STEP = 0.04;
export const TERRAIN_FEATURE_CHANCE_MAX = 0.9;
/** 玩家与岩柱碰撞的判定半径 */
export const PLAYER_BLOCK_RADIUS = 16;
/** 岩柱离玩家超过该距离直接回收，避免无限地图留下永久拒马 */
export const TERRAIN_PILLAR_GONE_DIST = 1500;
/** 地刺机关生成环带：避开玩家脚下保证有预警逃跑窗口 */
export const TERRAIN_TRAP_SPAWN_MIN = 90;
export const TERRAIN_TRAP_SPAWN_MAX = 330;
/**
 * 多落点地形事件的间距系数：火墙等落点间距整体 +50%，
 * 避免多段危险区挤在一起互相覆盖。
 */
export const SPECIAL_MARK_GAP_MUL = 1.5;
/**
 * 熔岩火墙的落点环半径：由「段长 + 段数」反推的半径再收 33%，
 * 让火墙圈更贴近玩家，必须主动破圈而不是站在圆心等它漂过来。
 */
export const SPECIAL_LAVA_RING_MUL = 0.67;
/** 地火喷口：激活期间单向匀速转半圈（180°）后熄灭 */
export const SPECIAL_FLAME_SPIN = Math.PI;
/** 毒雾扩张速度倍率：1.8 = 比原速度加快 80% */
export const SPECIAL_POISON_GROW_MUL = 1.8;
/**
 * 地形事件的前摇预判：按玩家当前速度 × 前摇时长推算落点，
 * 提前量封顶 260px，避免冲刺瞬间把整片落点甩到战场外。
 */
export const TERRAIN_LEAD_MAX = 260;

/**
 * 精英词缀概率：只随跨局威胁等级增长，与局内时间无关。
 * 0 级恒为白板；1 级 5%，之后按指数饱和逐级递减增速，封顶 60%，
 * 任何威胁下都仍可能刷出白板精英。
 */
export const ELITE_AFFIX_FIRST = 0.05;
export const ELITE_AFFIX_CAP = 0.6;

/** 局外「不屈」：每局免死一次，回复最大生命的 35% */
export const UNDYING_HEAL = 0.35;

/**
 * 金币复活：按该时间点预估累计金币的 25% 计费（预估见 rules/forecast.ts），
 * 每次复活再 ×1.8，单局最多 3 次；预估曲线本身随跨局威胁等级成长。
 */
export const REVIVE_COST_RATIO = 0.25;
export const REVIVE_COST_GROWTH = 1.8;
export const REVIVE_MAX = 3;
/** 复活后回复最大生命的比例 */
export const REVIVE_HEAL = 0.5;
/** 复活后的无敌时间（秒），足够玩家脱离怪群或拉开距离 */
export const REVIVE_IFRAME = 2;

/** Boss 陨石雨：前摇后分 3 波、每波 8 颗，每波以玩家当前位置重新取点，逐颗引爆 */
export const BOSS_METEOR_WINDUP = BOSS.meteor.windup;
export const BOSS_METEOR_CD = BOSS.meteor.cd;
export const BOSS_METEOR_WAVES = BOSS.meteor.waves;
export const BOSS_METEOR_PER_WAVE = BOSS.meteor.perWave;
/** 波与波之间的间隔：让玩家必须持续变向，而不是跑出第一次的落点圈就安全 */
export const BOSS_METEOR_WAVE_GAP = BOSS.meteor.waveGap;
export const BOSS_METEOR_MIN_R = BOSS.meteor.minR;
/** 落点半径随数量扩大：24 颗都挤在 320 内会变成必吃满的覆盖，扩到 420 才留出走位空间 */
export const BOSS_METEOR_MAX_R = BOSS.meteor.maxR;
/** 单颗爆炸半径：原 70 的 90%，靠数量而非单颗体积制造压力 */
export const BOSS_METEOR_RADIUS = BOSS.meteor.radius;
export const BOSS_METEOR_DMG = BOSS.meteor.dmg;
export const BOSS_METEOR_GAP = BOSS.meteor.gap;
/** 单颗陨石的落地预警时长：落点按这段时间预判玩家位置，预警圈也从这时开始收缩 */
export const BOSS_METEOR_WARN = 0.35;

/** Boss 旋光扫射：三条辐条缓慢旋转，光束分段留缝，可卡暗段或绕圈跟走 */
export const BOSS_SWEEP_WINDUP = BOSS.sweep.windup;
export const BOSS_SWEEP_CD = BOSS.sweep.cd;
export const BOSS_SWEEP_TIME = BOSS.sweep.time;
export const BOSS_SWEEP_BEAMS = BOSS.sweep.beams;
/** 光束长度：贯穿整个屏幕，玩家无法靠跑到圈外绕开 */
export const BOSS_SWEEP_LEN = BOSS.sweep.len;
export const BOSS_SWEEP_SPEED = BOSS.sweep.speed;
export const BOSS_SWEEP_LIT = BOSS.sweep.lit;
export const BOSS_SWEEP_DARK = BOSS.sweep.dark;
export const BOSS_SWEEP_DMG = BOSS.sweep.dmg;
export const BOSS_SWEEP_HIT_CD = BOSS.sweep.hitCd;
/** 光束判定半宽：约等于玩家半径 + 光束半宽 */
export const BOSS_SWEEP_HALF_WIDTH = BOSS.sweep.halfWidth;
/**
 * 两个大招互斥：释放后这段时间内不再抽任何大招。
 * 必须大于陨石雨 CD（15 秒），才能保证两个大招之间至少插入一个普通技能，
 * 否则互斥锁会先于共享技能冷却结束，等于没有互斥。
 */
export const BOSS_BIG_LOCK = BOSS.bigLock;

/**
 * Boss 地形大招：直接复用威胁事件的地形参数，倍率按首领序号成长。
 * 伤害 ×(1 + 10% × (bossNo - 1))，尺寸 / 数量 ×(1 + 5% × (bossNo - 1))。
 * 前摇统一 0.9 秒，冷却 15 秒，仍与其余大招共享 18 秒互斥锁。
 */
export const BOSS_TERRAIN_WINDUP = BOSS.terrain.windup;
export const BOSS_TERRAIN_CD = BOSS.terrain.cd;
export const BOSS_TERRAIN_DMG_PER_BOSS = BOSS.terrain.dmgPerBoss;
export const BOSS_TERRAIN_SIZE_PER_BOSS = BOSS.terrain.sizePerBoss;
/**
 * 威胁等级对首领大招种类的影响：每多 1 级威胁多解锁 1 种大招，
 * 每多 1 只首领额外多解锁 2 种，两者叠加后封顶全部专属大招。
 */
export const BOSS_ULT_PER_BOSS = BOSS.terrain.ultPerBoss;
/** 威胁每提高 1 级，专属大招冷却 ×98%（含共享大招锁），可逐级叠加 */
export const BOSS_ULT_CD_PER_THREAT = BOSS.terrain.ultCdPerThreat;
/** 大招弹幕基数倍率：裂隙落点与幻影扇形弹的数量在数据值基础上 ×1.2 */
export const BOSS_ULT_PROJ_MUL = 1.2;
/** 大招弹幕的威胁成长：每 2 级威胁，裂隙落点与幻影扇形弹各 +1 发 */
export const BOSS_ULT_PROJ_PER_THREAT = 2;
/** Boss 存活期间不触发地形特殊事件，死亡后留给玩家 8 秒缓冲 */
export const BOSS_EVENT_RESUME_GAP = BOSS.terrain.eventResumeGap;

/** 追魂光球：6 颗高速追踪弹（1.8 倍玩家移速），转向速度 1.1 rad/s，存活 7 秒 */
export const BOSS_SOUL_WINDUP = BOSS.soul.windup;
export const BOSS_SOUL_CD = BOSS.soul.cd;
export const BOSS_SOUL_COUNT = BOSS.soul.count;
export const BOSS_SOUL_SPEED_MUL = BOSS.soul.speedMul;
export const BOSS_SOUL_TURN = BOSS.soul.turn;
export const BOSS_SOUL_LIFE = BOSS.soul.life;
export const BOSS_SOUL_DMG = BOSS.soul.dmg;

/** 幻影合击：3 个幻影朝玩家各射 5 发扇形弹（威胁每 2 级 +1），弹速为玩家常速的 1.6 倍 */
export const BOSS_PHANTOM_WINDUP = BOSS.phantom.windup;
export const BOSS_PHANTOM_CD = BOSS.phantom.cd;
export const BOSS_PHANTOM_COUNT = BOSS.phantom.count;
export const BOSS_PHANTOM_RING = BOSS.phantom.ring;
export const BOSS_PHANTOM_FAN = BOSS.phantom.fan;
export const BOSS_PHANTOM_STEP = BOSS.phantom.step;
export const BOSS_PHANTOM_SPEED_MUL = BOSS.phantom.speedMul;
export const BOSS_PHANTOM_DMG = BOSS.phantom.dmg;

/** 双生幻影：幻影追击 8 秒，结束时 50% 概率与真身换位 */
export const BOSS_TWIN_WINDUP = BOSS.twin.windup;
export const BOSS_TWIN_CD = BOSS.twin.cd;
export const BOSS_TWIN_DURATION = BOSS.twin.duration;
export const BOSS_TWIN_MIN_DIST = BOSS.twin.minDist;
export const BOSS_TWIN_MAX_DIST = BOSS.twin.maxDist;
export const BOSS_TWIN_SIDE_DIST = BOSS.twin.sideDist;
export const BOSS_TWIN_CONTACT_MUL = BOSS.twin.contactMul;
export const BOSS_TWIN_ATK_INTERVAL = BOSS.twin.atkInterval;
export const BOSS_TWIN_ATK_MUL = BOSS.twin.atkMul;
export const BOSS_TWIN_SWITCH_CHANCE = BOSS.twin.switchChance;
/** 换位前的警示圈时长与落地后的接触冷却（秒） */
export const BOSS_TWIN_WARN = BOSS.twin.warn;
export const BOSS_TWIN_LAND_CD = BOSS.twin.landCd;

/**
 * 大招：每局装备 1 个，释放后进入冷却。
 * 冷却 180 秒起，每次局外升级 -10 秒，最低 60 秒（12 级封顶）。
 * 解锁与降温都消耗钱包金币：解锁 10000，首次降温 2500，之后按 growth 逐级上涨。
 */
export const ULT_CD_BASE = 180;
export const ULT_CD_STEP = 10;
export const ULT_CD_FLOOR = 60;
export const ULT_UNLOCK_COST = 10000;
export const ULT_CD_COST_BASE = 2500;
export const ULT_CD_COST_GROWTH = 1.25;

/** 天罚：全屏伤害随局内时间成长（每分钟 +60%），对首领只结算 50% */
export const ULT_SMITE_GROWTH_PER_MIN = 0.6;
export const ULT_SMITE_BOSS_MUL = 0.5;
/** 时滞：首领只承受一半减速（70% → 35%） */
export const ULT_SLOW_BOSS_RATIO = 0.5;
/** 铁壁：每 5 秒回复 10 点生命 */
export const ULT_GUARD_TICK = 5;
export const ULT_GUARD_HEAL = 10;
/** 圣愈：立即回满生命并获得 3 秒无敌（JSON duration），随后每秒回复 5% 最大生命，持续 10 秒 */
export const ULT_SANCTUARY_REGEN_DURATION = 10;
export const ULT_SANCTUARY_REGEN_TICK = 1;
export const ULT_SANCTUARY_REGEN_RATIO = 0.05;

/** 每个诅咒组合最多叠 2 层 */
export const CURSE_MAX_STACK = 2;
/** 诅咒回春的独立节拍（秒），与再生的 4 秒节拍分开 */
export const CURSE_REGEN_INTERVAL = 5;

// ---------------- 场地互动玩法：能量信标 / 可破坏场景物 / 限时追猎 ----------------

/** 能量信标：首次 45 秒出现，之后每 65–90 秒一次；首领存活期间推迟 */
export const BEACON_FIRST_AT = 45;
export const BEACON_GAP_MIN = 65;
export const BEACON_GAP_MAX = 90;
export const BEACON_RADIUS = 105;
export const BEACON_SPAWN_DIST = 130;
export const BEACON_TTL = 34;
/** 站圈内每秒充能百分比（12.5%/秒 → 站满约 8 秒），圈外每秒衰减百分比 */
export const BEACON_FILL_PER_SEC = 100 / 8;
export const BEACON_DECAY_PER_SEC = 2.2;
/** 玩家远离信标超过该距离时信标消散，避免无限地图下留下回不去的圈 */
export const BEACON_LOSE_DIST = 540;
/** 守点期间每隔多少秒在信标周边刷一波围攻小怪与基础数量 */
export const BEACON_WAVE_GAP = 4.5;
export const BEACON_WAVE_COUNT = 6;

/** 火药桶：首次 25 秒、之后每 28–40 秒一批，每批 2–3 个；场上最多 4 个 */
export const BARREL_FIRST_AT = 25;
export const BARREL_GAP_MIN = 28;
export const BARREL_GAP_MAX = 40;
export const BARREL_MAX_ON_SCREEN = 4;
export const BARREL_SPAWN_MIN = 230;
export const BARREL_SPAWN_MAX = 420;
/** 被玩家投射物命中 2 次引爆；冲刺撞击立即引爆；爆炸只伤敌不伤己 */
export const BARREL_HP = 2;
export const BARREL_BLAST_RADIUS = 145;
export const BARREL_BLAST_BASE_DMG = 42;
export const BARREL_BLAST_DMG_PER_MIN = 32;
export const BARREL_GONE_DIST = 1250;

/** 补给箱：首次 40 秒、之后每 42–58 秒刷 1 个；玩家触碰或冲刺撞开即掉宝物 */
export const SUPPLY_BOX_FIRST_AT = 40;
export const SUPPLY_BOX_GAP_MIN = 42;
export const SUPPLY_BOX_GAP_MAX = 58;
export const SUPPLY_BOX_MAX = 2;
export const SUPPLY_BOX_GONE_DIST = 1200;
/** 补给箱随机宝物条件权重：宝石 45% / 回血包 35% / 抽卡券 20% */
export const SUPPLY_LOOT_WEIGHTS = { gem: 45, heal: 35, draw: 20 } as const;
/** 补给箱额外附带一个抽奖宝箱的概率：万分之 1100（11%） */
export const SUPPLY_BOX_CHEST_CHANCE_PERMYRIAD = 1100;
export const SUPPLY_BOX_CHEST_CHANCE = SUPPLY_BOX_CHEST_CHANCE_PERMYRIAD * PERMYRIAD;

/** 限时追猎：首次 70 秒、之后每 75–100 秒一只；25 秒内击杀掉大宝箱，超时逃跑不掉落 */
export const HUNT_FIRST_AT = 70;
export const HUNT_GAP_MIN = 75;
export const HUNT_GAP_MAX = 100;
export const HUNT_DURATION = 25;
export const HUNT_HP_MUL = 5;
export const HUNT_GOLD_TINT = 0xffd166;
