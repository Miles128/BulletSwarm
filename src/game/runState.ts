import { BASE_HP } from './constants';
import { emptyRareEffects } from './rareCards';
import { threatLevel, threatScaling, threatTotalXp, nextXp } from './rules';
import type { RareEffects, WeaponMod } from './types';

/** 属性面板的对比基准：角色被动结算完成后的初始值 */
export interface RunBaseStats {
  dmgMul: number;
  cdMul: number;
  areaMul: number;
  critChance: number;
  critMult: number;
  bonusPierce: number;
  maxHp: number;
  regen: number;
  /** 角色被动结算后的受伤倍率基准，减伤卡在此基础上叠乘 */
  dmgTakenMul: number;
}

/** 实时 DPS / HPS 的采样窗口长度（秒） */
export const METER_WINDOW = 5;

/**
 * 实时输出 / 恢复采样。
 * 按 1 秒切片存进固定长度的环形数组，展示值为最近 5 秒的每秒平均。
 */
export interface RunMeters {
  /** 当前这一秒内累计的伤害 */
  dmg: number;
  /** 当前这一秒内累计的治疗 */
  heal: number;
  /** 当前秒已累计的时间（秒） */
  t: number;
  /** 环形采样桶：最近 METER_WINDOW 秒的每秒伤害 / 治疗 */
  dps: number[];
  hps: number[];
  idx: number;
  /** 已填充的桶数量：开局不足 5 秒时作为平均值分母 */
  filled: number;
  /** 展示用的每秒伤害 / 治疗 */
  dpsValue: number;
  hpsValue: number;
  /** 上一帧生命值：用生命差统计治疗，避免在每条回血分支插桩 */
  lastHp: number;
}

export function createMeters(hp: number): RunMeters {
  return {
    dmg: 0,
    heal: 0,
    t: 0,
    dps: new Array<number>(METER_WINDOW).fill(0),
    hps: new Array<number>(METER_WINDOW).fill(0),
    idx: 0,
    filled: 0,
    dpsValue: 0,
    hpsValue: 0,
    lastHp: hp,
  };
}

/** 累加本帧的伤害 / 治疗，按秒切片后重算最近 5 秒的平均值 */
export function tickMeters(m: RunMeters, dt: number, dmg: number, heal: number): void {
  m.dmg += dmg;
  m.heal += heal;
  m.t += dt;
  while (m.t >= 1) {
    m.t -= 1;
    m.dps[m.idx] = m.dmg;
    m.hps[m.idx] = m.heal;
    m.dmg = 0;
    m.heal = 0;
    m.idx = (m.idx + 1) % METER_WINDOW;
    if (m.filled < METER_WINDOW) m.filled += 1;
  }
  let dmgSum = 0;
  let healSum = 0;
  for (let i = 0; i < m.filled; i++) {
    dmgSum += m.dps[i];
    healSum += m.hps[i];
  }
  m.dpsValue = m.filled > 0 ? dmgSum / m.filled : 0;
  m.hpsValue = m.filled > 0 ? healSum / m.filled : 0;
}

/**
 * 单局内的全部可变状态。
 * 重开时整体替换为新对象，因此这里新增字段必须给出默认值，编译器会强制检查。
 */
export interface RunState {
  hp: number;
  maxHp: number;
  level: number;
  xp: number;
  /** 本局累计的原始经验（未乘经验倍率与连杀加成），用于局末威胁结算 */
  totalXp: number;
  xpNext: number;
  kills: number;
  coins: number;
  elapsed: number;
  killsByMinute: number[];

  speedMul: number;
  combo: number;
  comboUntil: number;
  bestCombo: number;
  hitstop: number;
  lastHitstop: number;
  heartT: number;
  lowHpFx: number;

  /** 跨局威胁与诅咒带来的金币倍率与敌人强度倍率；经验倍率只由诅咒与局外升级提供 */
  threat: number;
  /** 无限模式（主页进入）：不写入存档、跳过首领结算询问，威胁固定 Lv.20 */
  infinite: boolean;
  coinMul: number;
  xpMul: number;
  enemyHpMul: number;
  enemySpeedMul: number;
  /** 首领移速倍率：与普通怪分离，诅咒对首领的加成只走这里 */
  bossSpeedMul: number;
  enemyDmgMul: number;
  /** 玩家受到伤害倍率（角色被动减免），1 为不减免 */
  playerDmgTakenMul: number;
  metaDmgMul: number;
  undyingCharges: number;
  reviveCount: number;
  /** 局外「多选」：升级候选卡的加成档位（每 1 点 = 多 1 张保底，小数部分为多 1 张的概率） */
  pickBonus: number;
  /** 局外「鉴宝」：非首领宝物掉率倍率（1 + 0.01 × 等级），首领固定掉落不吃 */
  dropMul: number;
  /** 角色对单把武器的专属倍率：键为武器 id，空对象表示无 */
  weaponMods: Record<string, WeaponMod>;

  /** 本局装备的大招 id：空字符串表示未装备 */
  ultId: string;
  /** 大招冷却剩余秒数 */
  ultCd: number;
  /** 大招增益剩余秒数 */
  ultBuffT: number;
  /** 生效中的大招类型（无则空字符串） */
  ultKind: string;
  /** 铁壁回血节拍计时 */
  ultTickT: number;
  /** 本局释放大招次数（成就统计） */
  ultUses: number;
  /** 最后一次受伤后坚持的秒数（成就统计，受击清零） */
  noHitT: number;
  /** 本局累计回复的生命量（成就统计） */
  healedTotal: number;

  dmgMul: number;
  cdMul: number;
  areaMul: number;
  critChance: number;
  critMult: number;
  bonusPierce: number;

  regenStacks: number;
  /** 局外「再生」：每个回血节拍额外恢复的生命值（可含小数） */
  metaRegen: number;
  regenT: number;
  /** 诅咒回春：每 5 秒回复的生命值（按层累加） */
  curseRegen: number;
  curseRegenT: number;
  leechStacks: number;
  leechPool: number;
  /** 吸血每秒回血额度剩余量（按真实时间恢复，最多攒满 1 秒） */
  leechBudget: number;
  /** 上次恢复吸血额度的时间戳（毫秒） */
  leechBudgetAt: number;
  leechTextAt: number;
  burnTextAt: number;

  iframeT: number;
  contactT: number;
  dashCd: number;
  dashT: number;
  /** 当前可用冲刺次数与上限：备用冲刺把上限提到 2 */
  dashCharges: number;
  dashMaxCharges: number;
  /** 战术撤退：冲刺结束后剩余减伤秒数 */
  dashGuardT: number;
  facing: number;
  playerFlashUntil: number;

  /** 静如止水：连续静止秒数与回血节拍 */
  stillT: number;
  stillHealT: number;
  /** 荆棘之心反击冷却剩余秒数 */
  thornCd: number;
  /** 相位护盾当前层数与充能计时 */
  shieldCharges: number;
  shieldRechargeT: number;

  over: boolean;
  paused: boolean;
  levelUpOpen: boolean;
  /** 本局首次选卡是否已完成：未完成前的抽卡（含重抽）都保底恰好一张新武器 */
  firstPickDone: boolean;
  pendingPicks: number;
  /** 待玩家自选的即时卡牌数量：小怪即时卡 / 赏金契约 / 抽卡溢出，弹出面板自选 */
  pendingFlips: number;
  /** 待自动翻面的宝箱牌数量：捡宝箱触发，轮盘动画自动选牌开奖 */
  pendingChestFlips: number;
  /** 首领奖励抽卡（Boss 掉落抽卡券）：四选一中稀有卡概率翻倍 */
  pendingBossPicks: number;
  /** 局外「开局」待弹的开局抽卡次数 */
  startPicks: number;
  settleOpen: boolean;
  settlePending: boolean;
  reachedVictory: boolean;

  statStacks: Map<string, number>;
  curseStacks: Map<string, number>;
  /** 本局持有的稀有卡叠层：达到上限后移出卡池 */
  rareStacks: Map<string, number>;
  /** 稀有卡合并后的生效参数 */
  rareEffects: RareEffects;
  baseStats: RunBaseStats;
  /** 实时 DPS / HPS 采样 */
  meters: RunMeters;
}

/** 生成一局全新的初始状态；threatPoints / threatXpRemainder 为累计威胁点与折算余数经验 */
export function createRunState(threatPoints: number, threatXpRemainder = 0, infinite = false): RunState {
  const threat = threatLevel(threatTotalXp(threatPoints, threatXpRemainder));
  const scale = threatScaling(threat);
  return {
    hp: BASE_HP,
    maxHp: BASE_HP,
    level: 1,
    xp: 0,
    totalXp: 0,
    xpNext: nextXp(1, threat),
    kills: 0,
    coins: 0,
    elapsed: 0,
    killsByMinute: [],

    speedMul: 1,
    combo: 0,
    comboUntil: 0,
    bestCombo: 0,
    hitstop: 0,
    lastHitstop: 0,
    heartT: 0,
    lowHpFx: 0,

    threat,
    infinite,
    coinMul: scale.coin,
    xpMul: 1,
    enemyHpMul: scale.hp,
    enemySpeedMul: scale.speed,
    bossSpeedMul: scale.speed,
    enemyDmgMul: scale.dmg,
    playerDmgTakenMul: 1,
    metaDmgMul: 1,
    undyingCharges: 0,
    reviveCount: 0,
    pickBonus: 0,
    dropMul: 1,
    weaponMods: {},

    ultId: '',
    ultCd: 0,
    ultBuffT: 0,
    ultKind: '',
    ultTickT: 0,
    ultUses: 0,
    noHitT: 0,
    healedTotal: 0,

    dmgMul: 1,
    cdMul: 1,
    areaMul: 1,
    critChance: 0.2,
    critMult: 2,
    bonusPierce: 0,

    regenStacks: 0,
    metaRegen: 0,
    regenT: 0,
    curseRegen: 0,
    curseRegenT: 0,
    leechStacks: 0,
    leechPool: 0,
    leechBudget: 0,
    leechBudgetAt: 0,
    leechTextAt: 0,
    burnTextAt: 0,

    iframeT: 0,
    contactT: 0,
    dashCd: 0,
    dashT: 0,
    dashCharges: 1,
    dashMaxCharges: 1,
    dashGuardT: 0,
    facing: 0,
    playerFlashUntil: 0,

    stillT: 0,
    stillHealT: 0,
    thornCd: 0,
    shieldCharges: 0,
    shieldRechargeT: 0,

    over: false,
    paused: false,
    levelUpOpen: false,
    firstPickDone: false,
    pendingPicks: 0,
    pendingFlips: 0,
    pendingChestFlips: 0,
    pendingBossPicks: 0,
    startPicks: 0,
    settleOpen: false,
    settlePending: false,
    reachedVictory: false,

    statStacks: new Map<string, number>(),
    curseStacks: new Map<string, number>(),
    rareStacks: new Map<string, number>(),
    rareEffects: emptyRareEffects(),
    baseStats: {
      dmgMul: 1,
      cdMul: 1,
      areaMul: 1,
      critChance: 0.2,
      critMult: 2,
      bonusPierce: 0,
      maxHp: BASE_HP,
      regen: 0,
      dmgTakenMul: 1,
    },
    meters: createMeters(BASE_HP),
  };
}
