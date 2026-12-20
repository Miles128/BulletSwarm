

import { CURSE_REGEN_INTERVAL, ELITE_AFFIX_CAP, ELITE_AFFIX_FIRST, LEVEL_UP_HEAL_RATIO, LEVEL_UP_HP_GAIN, REROLL_COST, REROLL_MAX, REROLL_STEP, REROLL_STEP_LEVELS, REVIVE_COST_GROWTH, REVIVE_COST_RATIO, THREAT_COIN, THREAT_DMG, THREAT_HP, THREAT_MIN_SECONDS, THREAT_POINTS_PER_RUN, THREAT_RUNS_BASE, THREAT_RUNS_STEP, THREAT_SPEED, THREAT_XP_COST, THREAT_XP_PER_POINT, ULT_CD_BASE, ULT_CD_FLOOR, ULT_CD_STEP, ULT_SANCTUARY_REGEN_RATIO, ULT_SMITE_GROWTH_PER_MIN, XP_COST_COEF, XP_COST_OFFSET, XP_COST_POW } from '../constants';
import { forecastCoins } from './forecast';


/**
 * 从当前等级升到下一级所需经验：a·L^p + c（基础 = 15 + 2.5 × L²），
 * 跨局威胁等级再按 1.05^威胁等级 累乘增长。
 */
export function nextXp(level: number, threat = 0): number {
  const base = XP_COST_OFFSET + XP_COST_COEF * Math.pow(Math.max(1, level), XP_COST_POW);
  const lv = Math.max(0, Math.floor(threat));
  return Math.round(base * Math.pow(1 + THREAT_XP_COST, lv));
}

/** 局内升级的生命成长：上限 +LEVEL_UP_HP_GAIN，并回复最大生命的 LEVEL_UP_HEAL_RATIO */
export function levelUpVitals(maxHp: number, hp: number): { maxHp: number; hp: number } {
  const nextMax = maxHp + LEVEL_UP_HP_GAIN;
  const heal = Math.max(1, Math.round(nextMax * LEVEL_UP_HEAL_RATIO));
  return { maxHp: nextMax, hp: Math.min(nextMax, hp + heal) };
}

/** 从当前等级升到下一级所需的局数：2、2.5、3…逐级递增，8→9 级为 6 局 */
export const threatRunsToNext = (level: number): number =>
  THREAT_RUNS_BASE + THREAT_RUNS_STEP * Math.max(0, Math.floor(level));

/**
 * 从当前等级升到下一级所需的威胁点数。
 * 门槛 = 局数 × 10 × 本级刷怪倍率（1.1^等级）：威胁越高单局经验越多（整条刷怪曲线同倍率放大），
 * 这里同步抬高门槛，让实际游玩局数仍然等于设计局数（2 局首级、6 局 8→9），而不是被刷怪加成提前。
 */
export const threatPointsToNext = (level: number): number => {
  const lv = Math.max(0, Math.floor(level));
  return Math.round(
    threatRunsToNext(lv) * THREAT_POINTS_PER_RUN * Math.pow(1 + THREAT_HP, lv)
  );
};

/**
 * 本局原始经验 → 威胁点数：每 THREAT_XP_PER_POINT 点经验记 1 点。
 * 只吃未乘任何加成的原始经验，避免诅咒或局外升级的经验加成形成正反馈；
 * 存活满 2 分钟保底 1 点，单局不设上限。
 */
export function threatPointsFromXp(totalXp: number, seconds: number): number {
  const pt = Math.floor(Math.max(0, totalXp) / THREAT_XP_PER_POINT);
  if (pt <= 0) return seconds >= THREAT_MIN_SECONDS ? 1 : 0;
  return pt;
}

export interface ThreatProgress {
  level: number;
  /** 当前等级内已累计的威胁点数 */
  into: number;
  /** 升到下一级所需的威胁点数 */
  need: number;
}

/** 累计威胁点数 → 威胁等级与级内进度：门槛逐级抬高，等级不设上限 */
export function threatProgress(points: number): ThreatProgress {
  let level = 0;
  let into = Math.max(0, Math.floor(points));
  let need = threatPointsToNext(0);
  while (into >= need) {
    into -= need;
    level += 1;
    need = threatPointsToNext(level);
  }
  return { level, into, need };
}

/** 跨局威胁等级：按累计威胁点数换算，越到后期每级需要的局数越多 */
export function threatLevel(points: number): number {
  return threatProgress(points).level;
}

/** 重抽价格：每 5 级跳一档，每档 +12，封顶 132 */
export function rerollCost(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.min(REROLL_MAX, REROLL_COST + REROLL_STEP * Math.floor((lv - 1) / REROLL_STEP_LEVELS));
}

/** 局外「开局」抽卡次数：每 10 级必得 1 张，余下等级每级 10% 概率追加 1 张 */
export function startCardDraws(level: number, roll: number): number {
  const lv = Math.max(0, Math.floor(level));
  return Math.floor(lv / 10) + (roll < (lv % 10) * 0.1 ? 1 : 0);
}

/**
 * 金币复活价格：按该时间点预估累计金币的 25% 计费（预估随威胁等级成长），
 * 每次复活再乘 1.8，最后向上取整到 10 金币，方便玩家快速读数。
 */
export function reviveCost(elapsed: number, used: number, threat = 0): number {
  const expected = forecastCoins(elapsed, threat);
  const raw = expected * REVIVE_COST_RATIO * REVIVE_COST_GROWTH ** Math.max(0, used);
  return Math.max(10, Math.ceil(raw / 10) * 10);
}

/** 大招冷却：180 秒起，每级 -10 秒，最低 60 秒（12 级封顶） */
export function ultimateCooldown(level: number): number {
  return Math.max(ULT_CD_FLOOR, ULT_CD_BASE - ULT_CD_STEP * Math.max(0, Math.floor(level)));
}

/** 天罚全屏伤害：基础值随局内时间线性成长（每分钟 +60%） */
export function smiteDamage(base: number, elapsed: number): number {
  return Math.round(base * (1 + ULT_SMITE_GROWTH_PER_MIN * (Math.max(0, elapsed) / 60)));
}

/** 处决伤害：按目标最大生命比例结算，至少 1 点 */
export function executeDamage(maxHp: number, ratio: number): number {
  return Math.max(1, Math.round(Math.max(0, maxHp) * Math.max(0, ratio)));
}

/** 圣愈持续回复：每秒恢复最大生命的 5%，至少 1 点 */
export function sanctuaryRegen(maxHp: number): number {
  return Math.max(1, Math.round(Math.max(0, maxHp) * ULT_SANCTUARY_REGEN_RATIO));
}

/** 诅咒回春：按 5 秒固定节拍结算，返回新计时与本次应回复量（满血溢出由调用方处理） */
export function curseRegenTick(
  t: number,
  amount: number,
  dt: number
): { t: number; heal: number } {
  if (amount <= 0) return { t: 0, heal: 0 };
  let next = t + dt;
  let heal = 0;
  while (next >= CURSE_REGEN_INTERVAL) {
    next -= CURSE_REGEN_INTERVAL;
    heal += amount;
  }
  return { t: next, heal };
}

/** 场上当前生命最高的敌人下标：空列表或全部死亡返回 -1 */
export function highestHpIndex(hps: readonly number[]): number {
  let best = -1;
  let bestHp = 0;
  for (let i = 0; i < hps.length; i++) {
    if (hps[i] > bestHp) {
      bestHp = hps[i];
      best = i;
    }
  }
  return best;
}

/**
 * 精英带词缀的概率：只吃跨局威胁等级，局内时间不再参与。
 * 0 级恒为白板；1 级即 ELITE_AFFIX_FIRST，之后按 1 − r^等级 的指数曲线逼近上限，
 * 每级增量递减且永远不到上限，白板精英在任何威胁下都可能出现。
 */
export function eliteAffixChance(threat: number): number {
  const lv = Math.max(0, threat);
  if (lv <= 0) return 0;
  const decay = 1 - ELITE_AFFIX_FIRST / ELITE_AFFIX_CAP;
  return ELITE_AFFIX_CAP * (1 - Math.pow(decay, lv));
}

export interface ThreatScaling {
  /** 敌人生命倍率 */
  hp: number;
  /** 敌人移速倍率 */
  speed: number;
  /** 敌人伤害倍率 */
  dmg: number;
  /** 金币收益倍率（威胁恒为 1，实际乘区来自诅咒与连杀） */
  coin: number;
  /** 刷怪速度倍率（初始速率与整体速率同乘） */
  spawn: number;
}

/** 威胁等级对应的敌人强化：每级生命 / 伤害 / 刷怪 ×1.1 累乘，不提速、不加金币，等级无上限 */
export function threatScaling(level: number): ThreatScaling {
  const lv = Math.max(0, Math.floor(level));
  return {
    hp: Math.pow(1 + THREAT_HP, lv),
    speed: 1 + lv * THREAT_SPEED,
    dmg: Math.pow(1 + THREAT_DMG, lv),
    coin: 1 + lv * THREAT_COIN,
    spawn: Math.pow(1 + THREAT_HP, lv),
  };
}

