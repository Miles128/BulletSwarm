/** 玩法平衡常量：集中一处，便于调参 */
export const BASE_SPEED = 210;
export const BASE_HP = 120;
/** 每条武器升级轨的级数（HUD 等级点与数据校验共用） */
export const TRACK_LEVELS = 4;
/** 每把武器的升级轨数量 */
export const TRACKS_PER_WEAPON = 3;
/** 触发满级特效（进化）所需的满级轨道数：升级时自动生效，不再占用卡牌 */
export const EVO_TRACKS_REQUIRED = 2;
export const REGEN_INTERVAL = 4;
export const REGEN_MAX = 5;
/** 吸血：每层把造成伤害的 0.2% 转化为生命，最多 8 层 */
export const LEECH_RATE = 0.002;
export const LEECH_MAX = 8;
/**
 * 升级面板重抽费用：8 金币起，每 5 级 +12，封顶 132。
 * 等级 1-5 → 8，6-10 → 20，11-15 → 32，后期重抽会明显变贵。
 */
export const REROLL_COST = 8;
export const REROLL_STEP = 12;
export const REROLL_STEP_LEVELS = 5;
export const REROLL_MAX = 132;
/**
 * 经验需求曲线：前段保留 22% 指数增长（开局升级手感不变），
 * 达到 XP_LINEAR_LEVEL 后改为等差增量，需求随等级呈二次曲线，避免后期指数墙。
 */
export const XP_GROWTH = 1.22;
export const XP_LINEAR_LEVEL = 20;
/** 线性阶段每级新增的基础经验 */
export const XP_LINEAR_BASE = 120;
/** 线性阶段每级额外的等级系数：越高等级涨得略快，但不再翻倍 */
export const XP_LINEAR_PER_LEVEL = 4;

/** 连杀窗口（秒） */
export const COMBO_WINDOW = 2.0;
/** 定点首领出现时间（秒）：第 3 只（9 分钟）被击杀后进入结算询问 */
export const BOSS_TIMES = [180, 360, 540];
/** 定点首领之后的无尽间隔（秒）：继续挑战时每 3 分钟再出一只 */
export const BOSS_ENDLESS_INTERVAL = 180;

/** 敌方弹体上限（法师兽齐射时防止弹幕失控） */
export const ENEMY_PROJ_MAX = 100;

/**
 * 受击后的最小受伤间隔（秒）。旧版是 1.1 秒无敌帧，现已关闭；
 * 只保留一个极短间隔，避免同一帧里被多只怪各结算一次伤害导致瞬间蒸发。
 */
export const HIT_COOLDOWN = 0.2;

/** 普通怪贴身攻击间隔（秒）：怪物贴身后按该节奏出手，不再跟随共享受击间隔 */
export const CONTACT_CD = 0.5;

/** 贴身判定外扩距离：普通怪接触攻击与玩家自带烫伤共用同一范围 */
export const CONTACT_PAD = 18;

/** 自带烫伤：处于贴身范围（能攻击到玩家）的敌人每秒受到的基础伤害 */
export const BURN_DPS = 20;
/** 烫伤结算节拍（秒）：固定节拍结算，避免逐帧刷伤害与飘字 */
export const BURN_TICK = 0.5;

/** 周期事件成长：数量每 10 分钟 +100%，生命每 20 分钟 +100%，伤害每 3 分钟 +1 */
export const EVENT_COUNT_PERIOD = 600;
export const EVENT_HP_PERIOD = 1200;
export const EVENT_DMG_PERIOD = 180;

/** 精英怪移速（玩家基础移速的 80%） */
export const ELITE_SPEED = Math.round(BASE_SPEED * 0.8);

/** 普通怪体型：血量 ^(1/3) 与视觉面积成正比，线性缩放即血量 ^(1/6)；30 血体型为 1 */
export const ENEMY_SIZE_REF_HP = 30;
/** 体型下限与上限：防止怪物体型跑偏，也保证不会比玩家大太多 */
export const ENEMY_SIZE_MIN = 0.85;
export const ENEMY_SIZE_MAX = 1.5;
/** 精英与首领固定体型，不参与血量平方根换算 */
export const ELITE_SIZE = 1.5;
export const BOSS_SIZE = 1.1;
/** 非首领敌人贴图显示放大倍率：只影响外观，碰撞半径保持原值 */
export const ENEMY_DISPLAY_SCALE = 1.1;

/** 敌人血量总体倍率：作用于小怪 / 精英 / 事件怪，Boss 强度单独按序号缩放 */
export const ENEMY_HP_MUL = 1.5;
/** 小怪血量成长曲线速率：1.5 表示同一时间点的成长幅度整体放大 1.5 倍，向 Boss 的节奏靠拢 */
export const ENEMY_GROWTH_RATE = 1.5;

/** Boss 血量基准（0 分钟），每过 1 分钟累乘 33% */
export const BOSS_BASE_HP = 3000;
export const BOSS_HP_PER_MIN = 1.33;
/** Boss 血量随首领序号成长：第 2 只 +10%，第 3 只 +20% */
export const BOSS_HP_PER_BOSS = 0.1;
/** Boss 技能伤害成长：每多一只 +12%，每过 1 分钟 +4% */
export const BOSS_SKILL_DMG_PER_BOSS = 0.12;
export const BOSS_SKILL_DMG_PER_MIN = 0.04;
/**
 * Boss 追击速度：远距离 1.4 倍、贴身 1 倍（与玩家同速），中间按距离线性过渡。
 * 阈值按屏幕尺度设定（近 1/4 屏、远约一屏），Boss 一旦离开画面中心就开始提速。
 */
export const BOSS_CHASE_NEAR = 220;
export const BOSS_CHASE_FAR = 1080;
export const BOSS_CHASE_MIN = 1;
export const BOSS_CHASE_MAX = 1.4;
/** 每多一只首领，远距离追击上限再 +7% 玩家速度（反风筝） */
export const BOSS_CHASE_FAR_PER_BOSS = 0.07;
/** Boss 前摇期间的移速倍率：不再站桩，但明显慢于常态追击，保留读招与走位空间 */
export const BOSS_WINDUP_MOVE = 0.75;
/** Boss 减速抵抗下限：冰霜最多把它压到 75% 速度 */
export const BOSS_SLOW_FLOOR = 0.75;
/** Boss 贴身伤害与独立接触间隔（不受小怪 0.2 秒同帧保护限制） */
export const BOSS_CONTACT_DMG = 14;
export const BOSS_CONTACT_CD = 1.1;
/** 狂暴：存活 45 秒进入一段、75 秒二段，提升移速并压缩技能冷却 */
export const BOSS_ENRAGE_TIME = 45;
export const BOSS_ENRAGE_TIME_2 = 75;
export const BOSS_ENRAGE_SPEED = 0.1;
export const BOSS_ENRAGE_CD = 0.15;
/** 砸地：范围 300，落地后后摇 4 秒 */
export const BOSS_SLAM_RADIUS = 300;
export const BOSS_SLAM_CD = 4;
export const BOSS_SLAM_DMG = 28;
/** 血量阶段阈值：仅保留给纯规则 nextBossPhase 使用 */
export const BOSS_RAGE_HP = [0.66, 0.33];
/** 冲锋：前摇锁定方向，随后以数倍于玩家的速度突进 */
export const BOSS_CHARGE_WINDUP = 0.85;
export const BOSS_CHARGE_TIME = 0.45;
export const BOSS_CHARGE_MUL = 3.2;
export const BOSS_CHARGE_DMG = 24;
export const BOSS_CHARGE_CD = 9;
/** 冲锋二段：首段结束若玩家仍在 320 距离内，0.4 秒前摇后半伤害再冲一次 */
export const BOSS_CHARGE_CHAIN_RANGE = 320;
export const BOSS_CHARGE_CHAIN_WINDUP = 0.4;
export const BOSS_CHARGE_CHAIN_DMG = 0.5;
/** 环爆弹幕：24 颗均匀铺满一圈（相邻间隔 15°），可穿过缝隙躲避；弹速跟随玩家移速 */
export const BOSS_RING_WINDUP = 0.8;
export const BOSS_RING_CD = 7;
export const BOSS_RING_COUNT = 24;
export const BOSS_RING_DMG = 12;
/** 环爆弹速 = 玩家当前移动速度 × 1.5 */
export const BOSS_RING_SPEED_MUL = 1.5;
/** 扇形瞄准弹：10 发、每发间隔 0.2 rad（总张角 1.8 rad） */
export const BOSS_FAN_WINDUP = 0.7;
export const BOSS_FAN_CD = 6;
export const BOSS_FAN_DMG = 16;
export const BOSS_FAN_COUNT = 10;
export const BOSS_FAN_STEP = 0.2;
/** 扇形弹速 = 玩家当前移动速度 × 1.5 */
export const BOSS_FAN_SPEED_MUL = 1.5;
/** 深渊裂隙：玩家脚下预判落点，延迟爆炸 */
export const BOSS_RIFT_WINDUP = 0.7;
export const BOSS_RIFT_CD = 10;
export const BOSS_RIFT_COUNT = 15;
/** 裂隙落点半径范围：以玩家为圆心的随机环带 */
export const BOSS_RIFT_MIN_R = 70;
export const BOSS_RIFT_MAX_R = 450;
export const BOSS_RIFT_RADIUS = 80;
export const BOSS_RIFT_DMG = 18;
export const BOSS_RIFT_DELAY = 1.2;

/** 特殊事件预警时长（秒）：先提示与标记，再真正刷怪 */
export const EVENT_WARN = 2.2;

/** 掉落类型权重（百分比，单项按 100 归一，便于直接读数与调参） */
export interface DropWeights {
  heal: number;
  gem: number;
  coin: number;
  card: number;
  draw: number;
}

/**
 * 普通怪按掉落等级的总掉宝率：等级越高（基础生命与收益越大）掉率越高。
 * Lv1 疾行者 / 史莱姆、Lv2 自爆虫 / 冲锋兽、Lv3 法师兽 / 投弹兽 / 重甲虫、Lv4 铁甲兽。
 */
export const LEVEL_DROP_RATE: readonly number[] = [0.008, 0.014, 0.022, 0.035];

/**
 * 各等级的条件掉落权重：宝石按 75% 折算后，其余四类等比补足到 100。
 * Lv1 回血 31.3 / 宝石 37.5 / 金币 22.5 / 卡牌 7.5 / 抽卡 1.2
 * Lv2 回血 27.5 / 宝石 37.5 / 金币 22.5 / 卡牌 10 / 抽卡 2.5
 * Lv3 回血 22.5 / 宝石 37.5 / 金币 20 / 卡牌 15 / 抽卡 5
 * Lv4 回血 18.5 / 宝石 36 / 金币 17.2 / 卡牌 19.7 / 抽卡 8.6
 */
export const LEVEL_DROP_WEIGHTS: readonly DropWeights[] = [
  { heal: 31.3, gem: 37.5, coin: 22.5, card: 7.5, draw: 1.2 },
  { heal: 27.5, gem: 37.5, coin: 22.5, card: 10, draw: 2.5 },
  { heal: 22.5, gem: 37.5, coin: 20, card: 15, draw: 5 },
  { heal: 18.5, gem: 36, coin: 17.2, card: 19.7, draw: 8.6 },
];

/** 精英（任意怪的精英变体）固定掉率与条件权重 */
export const ELITE_DROP_RATE = 0.3;
export const ELITE_DROP_WEIGHTS: DropWeights = {
  heal: 24.1,
  gem: 33.8,
  coin: 18.1,
  card: 16.9,
  draw: 7.1,
};

/** 宝箱虫额外两件的条件权重（第 1 件固定宝石，因此回血为 0） */
export const TREASURE_DROP_WEIGHTS: DropWeights = {
  heal: 0,
  gem: 30,
  coin: 46.7,
  card: 17.5,
  draw: 5.8,
};

/** 属性宝石单次加成幅度：只加单一属性 2% */
export const GEM_BONUS = 0.02;

/**
 * 新武器卡在卡池中的目标占比：开局 25%，按 2 次方曲线衰减，10 分钟（600 秒）时降到 1% 并保持。
 * 曲线前段下降快、后段趋缓；权重由占比反推（池内其余卡总权重 × share / (1 - share)）。
 */
export const NEW_WEAPON_SHARE_START = 0.25;
export const NEW_WEAPON_SHARE_FLOOR = 0.01;
export const NEW_WEAPON_SHARE_FADE_SECONDS = 600;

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

/** 终局潮：9 分钟后持续额外刷怪，继续挑战时同样生效 */
export const ENDGAME_TIME = 540;
/** 终局潮额外刷怪间隔（秒）：随时间从 1.4 秒收紧到 0.7 秒 */
export const ENDGAME_INTERVAL = 1.4;
export const ENDGAME_INTERVAL_MIN = 0.7;
/** 终局潮同屏上限：允许在普通上限 340 之上再压 40 只，最终阶段持续生效 */
export const ENDGAME_CAP = 380;

/** 跨局威胁：每完成 3 局提升 1 级，最高 10 级 */
export const THREAT_RUNS_PER_LEVEL = 3;
export const THREAT_MAX = 10;
/**
 * 每级威胁：敌人生命与伤害各 +10%，移速保持不变。
 * 加速会让后期变成「被追着打」，压力应该来自血量与伤害而不是跑不掉。
 */
export const THREAT_HP = 0.1;
export const THREAT_SPEED = 0;
export const THREAT_DMG = 0.1;
export const THREAT_COIN = 0.1;
export const THREAT_XP = 0.05;

/** 精英词缀概率：开局 30%，随时间线性升到 10 分钟的 85%（白板精英依然可能出现） */
export const ELITE_AFFIX_BASE = 0.3;
export const ELITE_AFFIX_RAMP = 0.55;
export const ELITE_AFFIX_RAMP_SECONDS = 600;

/** 局外「不屈」：每局免死一次，回复最大生命的 35% */
export const UNDYING_HEAL = 0.35;

/** Boss 陨石雨：前摇后分 3 波、每波 8 颗，每波以玩家当前位置重新取点，逐颗引爆 */
export const BOSS_METEOR_WINDUP = 0.9;
export const BOSS_METEOR_CD = 15;
export const BOSS_METEOR_WAVES = 3;
export const BOSS_METEOR_PER_WAVE = 8;
/** 波与波之间的间隔：让玩家必须持续变向，而不是跑出第一次的落点圈就安全 */
export const BOSS_METEOR_WAVE_GAP = 1;
export const BOSS_METEOR_MIN_R = 60;
/** 落点半径随数量扩大：24 颗都挤在 320 内会变成必吃满的覆盖，扩到 420 才留出走位空间 */
export const BOSS_METEOR_MAX_R = 420;
/** 单颗爆炸半径：原 70 的 90%，靠数量而非单颗体积制造压力 */
export const BOSS_METEOR_RADIUS = 63;
export const BOSS_METEOR_DMG = 18;
export const BOSS_METEOR_GAP = 0.15;

/** Boss 旋光扫射：三条辐条缓慢旋转，光束分段留缝，可卡暗段或绕圈跟走 */
export const BOSS_SWEEP_WINDUP = 0.9;
export const BOSS_SWEEP_CD = 13;
export const BOSS_SWEEP_TIME = 6;
export const BOSS_SWEEP_BEAMS = 3;
/** 光束长度：贯穿整个屏幕，玩家无法靠跑到圈外绕开 */
export const BOSS_SWEEP_LEN = 1240;
export const BOSS_SWEEP_SPEED = 0.55;
export const BOSS_SWEEP_LIT = 110;
export const BOSS_SWEEP_DARK = 70;
export const BOSS_SWEEP_DMG = 16;
export const BOSS_SWEEP_HIT_CD = 0.8;
/** 光束判定半宽：约等于玩家半径 + 光束半宽 */
export const BOSS_SWEEP_HALF_WIDTH = 20;
/**
 * 两个大招互斥：释放后这段时间内不再抽任何大招。
 * 必须大于陨石雨 CD（15 秒），才能保证两个大招之间至少插入一个普通技能，
 * 否则互斥锁会先于共享技能冷却结束，等于没有互斥。
 */
export const BOSS_BIG_LOCK = 18;
