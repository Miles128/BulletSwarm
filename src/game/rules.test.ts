import { describe, expect, it } from 'vitest';
import {
  advanceOmniShot,
  boomerangEngageRange,
  bossHp,
  bossSkillDamage,
  chargeSpawnQuota,
  chargeBonusMul,
  chargeStacksAt,
  circleRadiusMul,
  coinGain,
  curseRegenTick,
  damageFxIntensity,
  dmgTakenAfterStack,
  eliteAffixChance,
  eliteEventCount,
  enemyCountTable,
  enemySize,
  enemySpawnStats,
  enemyTable,
  eventGap,
  eventGapAvg,
  eventGapBounds,
  firstEventAt,
  forecastCoins,
  forkTargets,
  highThreatRamp,
  highThreatWeight,
  homingTargetWins,
  levelUpVitals,
  lifestealAccrue,
  lifestealCap,
  lifestealHeal,
  lifestealKillHeal,
  mergeEvolution,
  meteorLeadSeconds,
  mineSpawnPoints,
  mineSpreadAngles,
  nextXp,
  orbitContactNew,
  orbitRadiusMul,
  phantomRingPoints,
  resolveWeapon,
  reviveCost,
  rollDamage,
  sampleSpawnAngle,
  slotCostOf,
  spawnBias,
  spawnQuotaStep,
  spawnRate,
  spawnTuning,
  surroundCount,
  surroundGapLateral,
  surroundLayout,
  surroundOutline,
  threatLevel,
  threatPointGain,
  threatPointsPerRun,
  threatProgress,
  threatScaling,
  threatTotalXp,
  threatXpPerRun,
  threatXpToNext,
  trackLevelSum,
  turnToward,
  twinSpawnPoint,
  ultProjectileCount,
  vortexPullScale,
  vortexPullStep,
  vulnDamageMul,
} from './rules';
import {
  BOSS_CONTACT_DMG,
  ELITE_AFFIX_CAP,
  ELITE_COINS,
  ELITE_DMG,
  ELITE_HP,
  ELITE_RADIUS,
  ELITE_SPEED,
  ELITE_XP,
  ENEMY_DISPLAY_SCALE,
} from './constants';
import { ENEMY_BY_ID, EVOLUTION_BY_WEAPON, WEAPON_BY_ID } from './config';
import type { EnemyDef, WeaponDef, WeaponLevel } from './types';

describe('首领技能伤害成长', () => {
  it('随首领序号与局内时间成长，不存在低威胁降压', () => {
    const raw = 28 * (1 + (180 / 60) * 0.04);
    expect(bossSkillDamage(28, 1, 180)).toBe(Math.round(raw));
    expect(bossSkillDamage(28, 2, 180)).toBe(Math.round(28 * 1.12 * (1 + 3 * 0.04)));
  });
});

describe('首领大招弹幕数量', () => {
  it('裂隙 / 幻影弹数按数据值 ×1.2 取整', () => {
    expect(ultProjectileCount(15, 0)).toBe(18);
    expect(ultProjectileCount(5, 0)).toBe(6);
    expect(ultProjectileCount(15, -2)).toBe(18);
  });

  it('威胁每 2 级再 +1，奇数级不额外加', () => {
    expect(ultProjectileCount(15, 1)).toBe(18);
    expect(ultProjectileCount(15, 2)).toBe(19);
    expect(ultProjectileCount(15, 5)).toBe(20);
    expect(ultProjectileCount(5, 4)).toBe(8);
  });
});

describe('陨石落点预判提前量', () => {
  it('第 i 颗陨石按逐颗间隔 × i 秒预判', () => {
    expect(meteorLeadSeconds(0, 0.15)).toBeCloseTo(0);
    expect(meteorLeadSeconds(3, 0.15)).toBeCloseTo(0.45);
    expect(meteorLeadSeconds(7, 0.15)).toBeCloseTo(1.05);
  });

  it('负序号与负间隔都按 0 处理', () => {
    expect(meteorLeadSeconds(-2, 0.15)).toBe(0);
    expect(meteorLeadSeconds(3, -1)).toBe(0);
  });
});

describe('诅咒回春节拍', () => {
  it('5 秒一跳，未满 5 秒不回复', () => {
    expect(curseRegenTick(0, 10, 2)).toEqual({ t: 2, heal: 0 });
    expect(curseRegenTick(4.9, 10, 0.5).heal).toBe(10);
  });

  it('一帧跨过多个节拍时按跳数累加', () => {
    expect(curseRegenTick(0, 10, 11)).toEqual({ t: 1, heal: 20 });
  });

  it('没有回春层数时计时归零', () => {
    expect(curseRegenTick(3, 0, 1)).toEqual({ t: 0, heal: 0 });
  });
});

describe('AOE 半径折算', () => {
  it('AOE：射程 +10% 只放大半径 2.5%（提升量的 25%）', () => {
    expect(circleRadiusMul(1)).toBeCloseTo(1, 5);
    expect(circleRadiusMul(1.1)).toBeCloseTo(1.025, 5);
    expect(circleRadiusMul(1.5)).toBeCloseTo(1.125, 5);
  });

  it('环形刀刃：射程 +10% 放大环绕半径 5%（提升量的 50%）', () => {
    expect(orbitRadiusMul(1)).toBeCloseTo(1, 5);
    expect(orbitRadiusMul(1.1)).toBeCloseTo(1.05, 5);
  });
});

describe('伤害结算', () => {
  const mods = { dmgBonus: 0.2, critChance: 0.5, critMult: 2 };

  it('非暴击：基础 × 增伤', () => {
    expect(rollDamage(10, mods, () => 0.9)).toEqual({ dmg: 12, crit: false });
  });

  it('暴击再乘暴伤', () => {
    expect(rollDamage(10, mods, () => 0.1)).toEqual({ dmg: 24, crit: true });
  });

  it('最低造成 1 点伤害', () => {
    const result = rollDamage(0, { dmgBonus: 0, critChance: 0, critMult: 1 }, () => 0.5);
    expect(result.dmg).toBe(1);
  });
});

describe('减伤卡叠乘', () => {
  it('每层把受伤倍率再乘 0.92', () => {
    expect(dmgTakenAfterStack(1, 0.08)).toBeCloseTo(0.92, 5);
    expect(dmgTakenAfterStack(0.92, 0.08)).toBeCloseTo(0.8464, 5);
  });

  it('叠满 6 层为 0.92 的 6 次方，明显低于线性相加', () => {
    let cur = 1;
    for (let i = 0; i < 6; i++) cur = dmgTakenAfterStack(cur, 0.08);
    expect(cur).toBeCloseTo(Math.pow(0.92, 6), 5);
    expect(cur).toBeGreaterThan(1 - 0.08 * 6);
  });

  it('保留 0.1 下限，数据误配成 100% 以上也不会出现负伤害', () => {
    expect(dmgTakenAfterStack(0.2, 1)).toBe(0.1);
  });
});

describe('吸血结算', () => {
  it('每秒回血上限为层数 × 最大生命的 1%', () => {
    expect(lifestealCap(120, 1)).toBeCloseTo(1.2, 5);
    expect(lifestealCap(120, 5)).toBeCloseTo(6, 5);
    expect(lifestealCap(120, 8)).toBeCloseTo(9.6, 5);
    expect(lifestealCap(300, 8)).toBeCloseTo(24, 5);
  });

  it('击杀回血：每层回复初始生命 0.2%，不随生命上限成长，精英 / 首领按倍率加成', () => {
    expect(lifestealKillHeal(120, 1)).toBeCloseTo(0.24, 5);
    expect(lifestealKillHeal(120, 8)).toBeCloseTo(1.92, 5);
    expect(lifestealKillHeal(120, 8, 2)).toBeCloseTo(3.84, 5);
    expect(lifestealKillHeal(300, 8)).toBeCloseTo(4.8, 5);
  });

  it('额度按秒恢复且最多攒满 1 秒，长时间不挨打也不会攒出爆发', () => {
    expect(lifestealAccrue(0, 10, 0.5)).toBeCloseTo(5, 5);
    expect(lifestealAccrue(0, 10, 3)).toBeCloseTo(10, 5);
    expect(lifestealAccrue(10, 10, 1)).toBeCloseTo(10, 5);
  });

  it('血池攒够 1 点才回血，且单次不超过剩余额度', () => {
    expect(lifestealHeal(0.6, 10)).toEqual({ heal: 0, pool: 0.6, budget: 10 });
    expect(lifestealHeal(3.4, 2.5)).toEqual({ heal: 2, pool: 0, budget: 0.5 });
  });

  it('额度打满时溢出血池直接丢弃，下次额度恢复不会瞬间爆发', () => {
    expect(lifestealHeal(20, 6)).toEqual({ heal: 6, pool: 0, budget: 0 });
  });

  it('1 秒内高频击杀累计回血不超过上限', () => {
    const maxHp = 300;
    const cap = lifestealCap(maxHp, 8);
    let pool = 0;
    let budget = 0;
    let healed = 0;
    // 每 50 毫秒击杀一只、8 层吸血每次 4.8 点，累计 96 点，远超每秒 24 点上限
    for (let i = 0; i < 20; i++) {
      budget = lifestealAccrue(budget, cap, 0.05);
      pool += lifestealKillHeal(maxHp, 8);
      const tick = lifestealHeal(pool, budget);
      pool = tick.pool;
      budget = tick.budget;
      healed += tick.heal;
    }
    expect(healed).toBeLessThanOrEqual(cap);
    expect(healed).toBeGreaterThan(0);
  });
});

describe('伤害特效强度', () => {
  it('随伤害按对数增长并封顶，保证高伤更醒目但不无限膨胀', () => {
    expect(damageFxIntensity(0)).toBeCloseTo(0.6);
    expect(damageFxIntensity(30)).toBeLessThan(damageFxIntensity(240));
    expect(damageFxIntensity(240)).toBeLessThan(damageFxIntensity(5000));
    expect(damageFxIntensity(1e9)).toBe(1.8);
  });
});

describe('刷怪规则', () => {
  it('每一级威胁都会改变开局怪种构成', () => {
    for (let lv = 1; lv <= 20; lv++) {
      expect(enemyTable(0, lv)).not.toEqual(enemyTable(0, lv - 1));
    }
    // 威胁只加速解锁、不再额外跳过开局时间，这里用 1 分钟的快照比较配比
    const weight = (lv: number, id: string): number => enemyTable(60, lv).find((r) => r.id === id)?.w ?? 0;
    const share = (lv: number, id: string): number => {
      const table = enemyTable(60, lv);
      const total = table.reduce((s, r) => s + r.w, 0);
      return (table.find((r) => r.id === id)?.w ?? 0) / total;
    };
    // 高级怪绝对权重逐级走高、史莱姆占比逐级走低
    expect(weight(20, 'tank')).toBeGreaterThan(weight(10, 'tank'));
    expect(share(20, 'slime')).toBeLessThan(share(10, 'slime'));
  });

  it('高威胁怪只在跨局威胁达标后进池，并按超出等级继续加权', () => {
    // 时间足够但威胁不足：新怪种不会出现
    expect(enemyTable(600, 0).map((r) => r.id)).not.toContain('pouncer');
    expect(enemyTable(600, 1).map((r) => r.id)).toContain('pouncer');
    expect(enemyTable(600, 1).map((r) => r.id)).not.toContain('thunder');
    expect(enemyTable(600, 5).map((r) => r.id)).toEqual(
      expect.arrayContaining(['pouncer', 'thunder', 'bulwark', 'stalker', 'flame'])
    );
    const weight = (lv: number): number => enemyTable(600, lv).find((r) => r.id === 'pouncer')?.w ?? 0;
    expect(weight(2)).toBeGreaterThan(weight(1));
    // 超出 3 级后权重封顶，不再继续膨胀
    expect(highThreatWeight(1, 1)).toBe(1);
    expect(highThreatWeight(2, 1)).toBe(1.15);
    expect(highThreatWeight(5, 1)).toBe(1.4);
    expect(highThreatWeight(20, 1)).toBe(1.4);
    expect(highThreatWeight(20, 0)).toBe(1);
  });

  it('每个威胁等级恰好新增一种高威胁怪', () => {
    // 1~5 级逐级各多一只，6 级起不再新增（只继续提高出现权重）
    const addedKinds = (lv: number): string[] => {
      const prev = new Set(enemyTable(600, lv - 1).map((r) => r.id));
      return enemyTable(600, lv)
        .map((r) => r.id)
        .filter((id) => !prev.has(id));
    };
    expect(addedKinds(1)).toEqual(['pouncer']);
    expect(addedKinds(2)).toEqual(['thunder']);
    expect(addedKinds(3)).toEqual(['bulwark']);
    expect(addedKinds(4)).toEqual(['stalker']);
    expect(addedKinds(5)).toEqual(['flame']);
    expect(addedKinds(6)).toEqual([]);
    expect(addedKinds(10)).toEqual([]);
  });

  it('高威胁怪的开局权重按时间线性放开', () => {
    expect(highThreatRamp(0)).toBe(0);
    expect(highThreatRamp(90)).toBeCloseTo(0.5);
    expect(highThreatRamp(180)).toBe(1);
    expect(highThreatRamp(600)).toBe(1);
  });

  it('高威胁怪按份数抵扣刷怪配额', () => {
    expect(slotCostOf({})).toBe(1);
    expect(slotCostOf({ slotCost: 1.5 })).toBe(1.5);
    expect(slotCostOf({ slotCost: 0 })).toBe(1);
    // 普通怪不扣额度
    expect(chargeSpawnQuota(0, 0.5, 1)).toBe(0);
    // 占 1.5 份只多扣半个间隔，占 8 份扣 7 个间隔
    expect(chargeSpawnQuota(0, 0.5, 1.5)).toBeCloseTo(-0.25);
    expect(chargeSpawnQuota(0, 0.5, 8)).toBeCloseTo(-3.5);
    // 欠账期间不刷怪，还清后恢复
    expect(spawnQuotaStep(-3, 1, 0.5, 10)).toEqual({ acc: -2, spawns: 0 });
    expect(spawnQuotaStep(-0.1, 0.2, 0.5, 10).spawns).toBe(0);
    expect(spawnQuotaStep(-0.1, 0.7, 0.5, 10).spawns).toBe(1);
  });

  it('高威胁怪的刷怪池占比与解锁节奏都有上限', () => {
    const high = new Set(['pouncer', 'thunder', 'bulwark', 'stalker', 'flame']);
    const share = (elapsed: number, lv: number): number => {
      const table = enemyTable(elapsed, lv);
      const total = table.reduce((s, r) => s + r.w, 0);
      return table.filter((r) => high.has(r.id)).reduce((s, r) => s + r.w, 0) / total;
    };
    // 任意威胁 / 时间点：高威胁怪合计权重不超过刷怪池的一半
    for (let lv = 0; lv <= 10; lv++) {
      for (const t of [60, 180, 300, 600]) expect(share(t, lv)).toBeLessThanOrEqual(0.5);
    }
    // 10 级威胁也要两分钟以后才出现第一只高威胁怪，三分钟内只混入一种
    expect(enemyTable(120, 10).filter((r) => high.has(r.id))).toEqual([]);
    expect(
      enemyTable(150, 10)
        .filter((r) => high.has(r.id))
        .map((r) => r.id)
    ).toEqual(['pouncer']);
  });

  it('大怪按份数折算实际只数：数量占比低于权重占比', () => {
    const count = enemyCountTable(600, 10);
    const raw = enemyTable(600, 10);
    const countTotal = count.reduce((s, r) => s + r.w, 0);
    const rawTotal = raw.reduce((s, r) => s + r.w, 0);
    // 权重是预算份额，份数为 N 的怪实际只数权重 = 权重 / N
    for (const row of count) {
      const cost = slotCostOf(ENEMY_BY_ID.get(row.id) ?? {});
      expect(row.w).toBeCloseTo((raw.find((r) => r.id === row.id)?.w ?? 0) / cost);
    }
    const share = (id: string, table: { id: string; w: number }[], total: number): number =>
      (table.find((r) => r.id === id)?.w ?? 0) / total;
    // 盾牌兽 8 份：数量占比被明显摊薄
    expect(share('bulwark', count, countTotal)).toBeLessThan(share('bulwark', raw, rawTotal) * 0.5);
    // 普通怪份数为 1：权重不变，折算后占比反而被抬高
    expect(share('slime', count, countTotal)).toBeGreaterThan(share('slime', raw, rawTotal));
  });

  it('turnToward 按最大角速度转向并处理跨越 ±π', () => {
    expect(turnToward(0, 0.5, 1)).toBeCloseTo(0.5);
    expect(turnToward(0, 1.5, 0.2)).toBeCloseTo(0.2);
    expect(turnToward(0, -1.5, 0.2)).toBeCloseTo(-0.2);
    // 从 3.0 转向 -3.0 应沿最短路径往 +π 方向转
    expect(turnToward(3.0, -3.0, 0.2)).toBeCloseTo(3.2);
    expect(turnToward(3.0, -3.0, 1)).toBeCloseTo(-3.0);
  });

  it('血量按分钟等比累乘：底数 1.15', () => {
    const hp = (t: number) => spawnTuning(t).hpScale;
    // 开局基础血量倍率固定为 1 倍
    expect(hp(0)).toBe(1);
    expect(hp(60)).toBeCloseTo(1.15, 5);
    // 每分钟乘同一个倍率：第 2 / 10 分钟分别是倍率的 2 / 10 次方
    expect(hp(120) / hp(60)).toBeCloseTo(1.15, 5);
    expect(hp(600) / hp(0)).toBeCloseTo(1.15 ** 10, 5);
  });

  it('出怪速度按分钟线性增长，没有阶段跳变', () => {
    // 线性曲线：每分钟固定 +0.2 只，最后一分钟增量就是 0.2
    expect(spawnRate(600) - spawnRate(540)).toBeGreaterThan(0.19);
    expect(spawnRate(600) - spawnRate(540)).toBeLessThan(0.21);
    // 逐秒增幅随速率上升而递减，开局最大约 0.67%，之后一路变小
    let prev = spawnRate(0);
    for (let t = 1; t <= 600; t += 1) {
      const cur = spawnRate(t);
      expect(cur / prev).toBeLessThan(1.02);
      prev = cur;
    }
    expect(spawnTuning(600).interval).toBeGreaterThan(0);
  });

  it('刷怪速率有快慢波动，平均值随时间缓慢加快', () => {
    const rate = (t: number) => 1 / spawnTuning(t).interval;
    const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
    const early: number[] = [];
    const late: number[] = [];
    for (let t = 0; t < 60; t += 1) early.push(rate(t));
    for (let t = 300; t < 360; t += 1) late.push(rate(t));
    expect(Math.max(...early) / Math.min(...early)).toBeGreaterThan(1.8);
    expect(avg(late)).toBeGreaterThan(avg(early) * 2);
    expect(spawnTuning(600).interval).toBeGreaterThan(0);
  });

  it('开局刷怪速率 0.5 只/秒，之后按分钟线性增长，10 分钟 2.5 只/秒', () => {
    expect(spawnRate(0)).toBeCloseTo(0.5, 6);
    // 每分钟 +0.2，整条曲线无开局压低项
    expect(spawnRate(600)).toBeCloseTo(2.5, 6);
    expect(spawnRate(120)).toBeCloseTo(0.9, 6);
    expect(spawnRate(0, 0)).toBeCloseTo(0.5, 6);
  });

  it('10 分钟常规刷怪速率 2.5 只/秒', () => {
    expect(spawnRate(600)).toBeCloseTo(2.5, 6);
    expect(spawnRate(120)).toBeCloseTo(0.9, 6);
  });

  it('威胁与生命同倍率放大整条刷怪曲线（开局与增长一起，每级 ×1.1 累乘）', () => {
    // 开局速率 = 基准 0.5 × 1.1^等级
    expect(spawnRate(0, 1)).toBeCloseTo(0.5 * 1.1, 6);
    expect(spawnRate(0, 20)).toBeCloseTo(0.5 * 1.1 ** 20, 6);
    // 10 分钟整条曲线同倍率
    expect(spawnRate(600, 10)).toBeCloseTo(spawnRate(600, 0) * 1.1 ** 10, 6);
    expect(spawnRate(600, 20)).toBeCloseTo(spawnRate(600, 0) * 1.1 ** 20, 6);
  });

  it('精英词缀只随威胁等级解锁：0 级必白板，1 级 5%，之后增速递减', () => {
    expect(eliteAffixChance(0)).toBe(0);
    expect(eliteAffixChance(1)).toBeCloseTo(0.05, 6);
    // 每级增量递减：第二级的涨幅小于第一级
    const first = eliteAffixChance(1) - eliteAffixChance(0);
    const second = eliteAffixChance(2) - eliteAffixChance(1);
    expect(second).toBeLessThan(first);
    expect(second).toBeGreaterThan(0);
    // 单调递增且永远到不了上限（白板精英始终存在）
    for (let lv = 1; lv < 60; lv++) {
      expect(eliteAffixChance(lv + 1)).toBeGreaterThan(eliteAffixChance(lv));
      expect(eliteAffixChance(lv)).toBeLessThan(ELITE_AFFIX_CAP);
    }
  });

  it('满员时刷怪配额清零，空位出现后重新攒满一个间隔才补刷', () => {
    const step = 0.5;
    // 满员：不刷，且配额被清零（不囤积）
    expect(spawnQuotaStep(10, 1, step, 0)).toEqual({ acc: 0, spawns: 0 });
    expect(spawnQuotaStep(0, 1, step, -3)).toEqual({ acc: 0, spawns: 0 });
    // 刚清出一个空位：只有一帧的 dt，不足以刷出，继续按节奏等
    const first = spawnQuotaStep(0, 0.1, step, 1);
    expect(first.spawns).toBe(0);
    expect(first.acc).toBeCloseTo(0.1);
    // 攒满一个间隔后才补一只
    const second = spawnQuotaStep(first.acc + 0.4, 0, step, 1);
    expect(second.spawns).toBe(1);
    expect(second.acc).toBeCloseTo(0);
  });

  it('未满员时按时间刷怪，单帧最多 4 只且不突破空位与上限', () => {
    const step = 0.1;
    // 卡帧积累大量时间：单帧最多 4 只，剩余配额只保留一个间隔
    const burst = spawnQuotaStep(0, 10, step, 100);
    expect(burst.spawns).toBe(4);
    expect(burst.acc).toBeCloseTo(step);
    // 空位不足时按空位截断，不会刷到超过上限
    const room = spawnQuotaStep(0, 10, step, 2);
    expect(room.spawns).toBe(2);
    // 正常节奏：每 step 时间刷一只
    let acc = 0;
    let total = 0;
    for (let i = 0; i < 100; i++) {
      const r = spawnQuotaStep(acc, 0.05, step, 100);
      acc = r.acc;
      total += r.spawns;
    }
    expect(total).toBe(50);
  });
});

describe('绞肉漩涡与破甲', () => {
  it('牵引力度：首领免拉、精英半速、普通怪全额', () => {
    expect(vortexPullScale('boss', 1)).toBe(0);
    expect(vortexPullScale('elite', 0)).toBe(0.5);
    expect(vortexPullScale('slime', 0)).toBe(1);
  });

  it('牵引位移按速度 × 倍率结算，且不会越过中心', () => {
    expect(vortexPullStep(330, 1, 0.1, 100)).toBeCloseTo(33, 5);
    expect(vortexPullStep(330, 0.5, 0.1, 100)).toBeCloseTo(16.5, 5);
    expect(vortexPullStep(330, 0, 0.1, 100)).toBe(0);
    expect(vortexPullStep(330, 1, 1, 20)).toBe(16);
    expect(vortexPullStep(330, 1, 0.1, 4)).toBe(0);
  });

  it('破甲减益只在到期前放大伤害，到期后恢复 1 倍', () => {
    expect(vulnDamageMul(1.2, 1000, 500)).toBeCloseTo(1.2);
    expect(vulnDamageMul(1.2, 1000, 1000)).toBe(1);
    expect(vulnDamageMul(0.8, 1000, 500)).toBe(1);
  });
});

describe('刷怪方向偏差', () => {
  const circularDist = (a: number, b: number) => {
    const d = Math.abs(a - b) % (Math.PI * 2);
    return d > Math.PI ? Math.PI * 2 - d : d;
  };
  /** 固定种子的伪随机，保证统计断言稳定复现 */
  const seeded = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it('主方向随时间漂移，不会固定在同一边', () => {
    const angles: number[] = [];
    for (let t = 0; t <= 600; t += 5) angles.push(spawnBias(t).angle);
    const distinct = new Set(angles.map((a) => (a % (Math.PI * 2)).toFixed(1)));
    expect(distinct.size).toBeGreaterThan(6);
    // 30 秒尺度上的位移要肉眼可见，否则玩家感受不到方向变化
    let maxStep = 0;
    for (let t = 0; t + 30 <= 600; t += 5) {
      maxStep = Math.max(maxStep, circularDist(spawnBias(t).angle, spawnBias(t + 30).angle));
    }
    expect(maxStep).toBeGreaterThan(1);
  });

  it('偏差率在区间内往复变化，扇区半角随时间收窄', () => {
    let min = 1;
    let max = 0;
    for (let t = 0; t <= 600; t += 1) {
      const { strength } = spawnBias(t);
      expect(strength).toBeGreaterThanOrEqual(0.35);
      expect(strength).toBeLessThanOrEqual(0.75);
      min = Math.min(min, strength);
      max = Math.max(max, strength);
    }
    // 一整局内既能出现「只压一侧」，也能出现「接近均匀」的时段
    expect(min).toBeLessThan(0.4);
    expect(max).toBeGreaterThan(0.7);
    let prev = spawnBias(0).spread;
    for (let t = 10; t <= 600; t += 10) {
      const cur = spawnBias(t).spread;
      expect(cur).toBeLessThanOrEqual(prev);
      prev = cur;
    }
  });

  it('判中扇区时落在主方向附近，未判中时整圈均匀', () => {
    const bias = spawnBias(120);
    // 第一掷进入扇区，第二掷取正中，应正好等于主方向
    const rolls = [0, 0.5];
    expect(sampleSpawnAngle(120, () => rolls.shift() ?? 0)).toBeCloseTo(bias.angle, 6);
    // 第一掷超出偏差率，第二掷决定整圈角度
    const uniform = [0.999, 0.25];
    expect(sampleSpawnAngle(120, () => uniform.shift() ?? 0)).toBeCloseTo(Math.PI * 0.5, 6);
  });

  it('抽样整体偏向主方向，但其余方向仍会出怪', () => {
    const roll = seeded(7);
    const t = 300;
    const bias = spawnBias(t);
    const near = { count: 0 };
    const bucket = new Array(8).fill(0);
    const total = 4000;
    for (let i = 0; i < total; i++) {
      const a = sampleSpawnAngle(t, roll);
      if (circularDist(a, bias.angle) <= bias.spread) near.count++;
      const norm = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      bucket[Math.floor(norm / (Math.PI / 4))]++;
    }
    // 扇区只占全圆的 23%，实际占比明显更高
    expect(near.count / total).toBeGreaterThan(0.45);
    // 8 个方位全都有怪，没有彻底空掉的死区
    expect(Math.min(...bucket)).toBeGreaterThan(0);
    expect(Math.max(...bucket)).toBeGreaterThan(Math.min(...bucket) * 2);
  });
});

describe('Boss 血量曲线', () => {
  it('按分钟等比累乘，外部倍率直接乘在最终血量上', () => {
    expect(bossHp(0)).toBeGreaterThan(0);
    const step = bossHp(60) / bossHp(0);
    expect(step).toBeGreaterThan(1);
    // 每分钟乘同一个倍率，3 分钟正好是倍率的 3 次方
    expect(bossHp(120) / bossHp(60)).toBeCloseTo(step, 2);
    expect(bossHp(540) / bossHp(360)).toBeCloseTo(step ** 3, 2);
    // 外部倍率（诅咒 / 威胁）直接乘在最终血量上
    expect(bossHp(180, 1.5) / bossHp(180)).toBeCloseTo(1.5, 3);
  });
});

describe('追踪弹索敌优先级', () => {
  it('Boss 在场时即使更远也优先锁定 Boss', () => {
    expect(homingTargetWins(true, 300 ** 2, false, 40 ** 2)).toBe(true);
    expect(homingTargetWins(false, 40 ** 2, true, 300 ** 2)).toBe(false);
  });

  it('同为 Boss 或同为普通敌人时取更近的那个', () => {
    expect(homingTargetWins(false, 90 ** 2, false, 100 ** 2)).toBe(true);
    expect(homingTargetWins(false, 120 ** 2, false, 100 ** 2)).toBe(false);
    expect(homingTargetWins(true, 90 ** 2, true, 100 ** 2)).toBe(true);
    expect(homingTargetWins(true, 120 ** 2, true, 100 ** 2)).toBe(false);
  });

  it('哨兵射程内首个候选直接入选', () => {
    expect(homingTargetWins(false, 99 ** 2, false, 100 ** 2)).toBe(true);
    expect(homingTargetWins(true, 99 ** 2, false, 100 ** 2)).toBe(true);
  });
});

describe('跨局威胁', () => {
  it('威胁只加生命、伤害与刷怪：任何等级都不提高敌人移速与金币收益', () => {
    for (let lv = 0; lv <= 20; lv++) {
      expect(threatScaling(lv).speed).toBe(1);
      expect(threatScaling(lv).coin).toBe(1);
    }
    // 每级 ×1.1 累乘
    expect(threatScaling(10).hp).toBeCloseTo(1.1 ** 10, 6);
    expect(threatScaling(10).dmg).toBeCloseTo(1.1 ** 10, 6);
    expect(threatScaling(10).spawn).toBeCloseTo(1.1 ** 10, 6);
    expect(threatScaling(6).hp).toBeCloseTo(threatScaling(5).hp * 1.1, 6);
  });

  it('威胁门槛首级 15 经验点（3750 原始经验），之后每级精确 ×1.25 累乘', () => {
    expect(threatPointsPerRun(0)).toBe(10);
    expect(threatXpPerRun(0)).toBe(2500);
    expect(threatPointsPerRun(5)).toBeCloseTo(10 * 1.1 ** 5, 8);
    // 首级 15 点 = 3750 经验，之后按原始经验 ×1.25 累乘，不取整到 250 经验倍数
    expect(threatXpToNext(0)).toBe(3750);
    expect(threatXpToNext(1)).toBe(4688);
    expect(threatXpToNext(2)).toBe(5859);
    for (let lv = 0; lv <= 12; lv++) {
      expect(threatXpToNext(lv)).toBe(Math.round(3750 * Math.pow(1.25, lv)));
    }
    expect(threatTotalXp(16, 100)).toBe(4100);
    // 累计门槛正好升一级，级内进度归零
    expect(threatProgress(3750)).toEqual({ level: 1, into: 0, need: threatXpToNext(1) });
    expect(threatLevel(3750 + threatXpToNext(1) - 1)).toBe(1);
    expect(threatLevel(3750 + threatXpToNext(1))).toBe(2);
  });

  it('威胁点每 250 原始经验记 1 点，余数跨局累计，满 2 分钟保底 1 点', () => {
    expect(threatPointGain(249, 60)).toEqual({ points: 0, remainder: 249 });
    // 上一局余数 249 与 1 点经验凑满 250
    expect(threatPointGain(1, 60, 249)).toEqual({ points: 1, remainder: 0 });
    expect(threatPointGain(100, 120)).toEqual({ points: 1, remainder: 100 });
    expect(threatPointGain(2500, 60)).toEqual({ points: 10, remainder: 0 });
    // 非法 / 负数输入按 0 处理，余数夹回 [0, 250)
    expect(threatPointGain(-50, 60, -30)).toEqual({ points: 0, remainder: 0 });
    expect(threatPointGain(10, 60, 999)).toEqual({ points: 1, remainder: 9 });
  });

  it('同屏上限基准 500，威胁每级 +4 无硬顶，10 分钟仍受时间曲线限制', () => {
    expect(spawnTuning(600, 0).cap).toBe(430);
    expect(spawnTuning(600, 10).cap).toBe(430);
    expect(spawnTuning(1200, 0).cap).toBe(500);
    expect(spawnTuning(1200, 40).cap).toBe(660);
  });

  it('合围数量随威胁提高 5%，多精英按威胁每 2 级 +1', () => {
    expect(surroundCount(600, 10)).toBe(Math.round(surroundCount(600, 0) * 1.5));
    // 多精英不再随局内时间成长：威胁 0 固定 2 只，每 2 级 +1，封顶 6
    expect(eliteEventCount(600, 0)).toBe(2);
    expect(eliteEventCount(600, 1)).toBe(2);
    expect(eliteEventCount(600, 4)).toBe(4);
    expect(eliteEventCount(600, 100)).toBe(6);
  });

  it('首次事件时间 90 秒起，威胁 20 级降到 30 秒封顶', () => {
    expect(firstEventAt(0)).toBe(90);
    expect(firstEventAt(10)).toBe(60);
    expect(firstEventAt(20)).toBe(30);
    expect(firstEventAt(100)).toBe(30);
  });

  it('事件间隔与威胁等级挂钩：威胁 0 为 80–120 秒，每级缩短，10 级起 30–50 秒封顶', () => {
    expect(eventGapBounds(0)).toEqual({ min: 80, max: 120 });
    // 负数按 0 处理
    expect(eventGapBounds(-5)).toEqual({ min: 80, max: 120 });
    expect(eventGapBounds(1)).toEqual({ min: 75, max: 113 });
    expect(eventGapBounds(5)).toEqual({ min: 55, max: 85 });
    expect(eventGapBounds(10)).toEqual({ min: 30, max: 50 });
    expect(eventGapBounds(100)).toEqual({ min: 30, max: 50 });
    // 威胁越高，同一次随机下的等待时间越短
    const delay = (lv: number): number => eventGap(lv, () => 0.5);
    for (let lv = 1; lv <= 10; lv++) {
      expect(delay(lv)).toBeLessThan(delay(lv - 1));
    }
    expect(eventGapAvg(0)).toBe(100);
    expect(eventGapAvg(10)).toBe(40);
    expect(eventGap(0, () => 0)).toBe(80);
    expect(eventGap(0, () => 0.5)).toBe(100);
    expect(eventGap(0, () => 1)).toBe(120);
    // 越界随机值夹回 [0, 1]
    expect(eventGap(0, () => -1)).toBe(80);
    expect(eventGap(10, () => 2)).toBe(50);
  });

  it('升级经验基础需求为 15 + 2.5×等级²，威胁按 1.05^威胁等级 增长', () => {
    expect(nextXp(1, 0)).toBe(18); // 15 + 2.5 = 17.5 → 18
    expect(nextXp(2, 0)).toBe(25);
    expect(nextXp(3, 0)).toBe(38); // 15 + 22.5 = 37.5 → 38
    expect(nextXp(5, 0)).toBe(78); // 15 + 62.5 = 77.5 → 78
    expect(nextXp(1, 4)).toBe(Math.round(17.5 * Math.pow(1.05, 4)));
    expect(nextXp(10, 0)).toBe(265);
    expect(nextXp(10, 6)).toBe(Math.round(265 * Math.pow(1.05, 6)));
    // 非法 / 负数威胁按 0 级处理
    expect(nextXp(1, -3)).toBe(nextXp(1, 0));
  });

  it('每次升级生命上限 +5，并回复 5% 最大生命', () => {
    // 满血升级：上限 +5，回复被新上限截断，仍然满血
    expect(levelUpVitals(120, 120)).toEqual({ maxHp: 125, hp: 125 });
    // 残血升级：回复新上限的 5%（125 × 5% = 6.25 → 6）
    expect(levelUpVitals(120, 50)).toEqual({ maxHp: 125, hp: 56 });
    expect(levelUpVitals(120, 124)).toEqual({ maxHp: 125, hp: 125 });
    // 高生命上限：205 × 5% = 10.25 → 10
    expect(levelUpVitals(200, 100)).toEqual({ maxHp: 205, hp: 110 });
  });
});

describe('合围方圆混合布点', () => {
  const hw = 720;
  const hh = 440;
  const R = Math.hypot(hw, hh);
  const squarePer = 4 * (hw + hh);
  const squareOffset = (x: number, y: number): number => {
    const tol = 1e-4;
    if (Math.abs(y + hh) < tol && x >= 0) return x;
    if (Math.abs(x - hw) < tol) return hw + (y + hh);
    if (Math.abs(y - hh) < tol) return hw + 2 * hh + (hw - x);
    if (Math.abs(x + hw) < tol) return 3 * hw + 2 * hh + (hh - y);
    return squarePer + x;
  };

  it('roundness=1 为圆形包围圈，roundness=0 为贴边方形', () => {
    const circle = surroundLayout(40, 0, hw, hh, 0.1, 1);
    for (const p of circle.points) {
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(R, 4);
    }
    const square = surroundLayout(40, 0, hw, hh, 0.1, 0);
    const tol = 1e-4;
    for (const p of square.points) {
      const onEdge = Math.abs(Math.abs(p.x) - hw) < tol || Math.abs(Math.abs(p.y) - hh) < tol;
      expect(onEdge).toBe(true);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(hw + tol);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(hh + tol);
    }
  });

  it('随机混合形状介于方圆之间，越接近圆形轮廓越外扩', () => {
    const mixed = surroundLayout(40, 0, hw, hh, 0.1, 0.5);
    const radii = mixed.points.map((p) => Math.hypot(p.x, p.y));
    expect(Math.min(...radii)).toBeGreaterThan(hh + 100);
    expect(Math.max(...radii)).toBeLessThanOrEqual(R + 1e-6);
    const nearSquare = surroundLayout(40, 0, hw, hh, 0.1, 0.2);
    const nearCircle = surroundLayout(40, 0, hw, hh, 0.1, 0.8);
    // 同一缺口位置下，混合度越高周长越大，缺口与间距同步外扩
    expect(nearCircle.gapWidth).toBeGreaterThanOrEqual(nearSquare.gapWidth);
  });

  it('缺口位置随 gapT 落在轮廓的上右下左四向中点', () => {
    for (const k of [0, 0.5, 1]) {
      const top = surroundLayout(40, 0, hw, hh, 0, k);
      expect(top.gap.y).toBeCloseTo(-(hh + (R - hh) * k), 4);
      expect(Math.abs(top.gap.x)).toBeLessThan(1e-4);
      const right = surroundLayout(40, 0, hw, hh, 0.25, k);
      expect(right.gap.x).toBeCloseTo(hw + (R - hw) * k, 4);
      expect(Math.abs(right.gap.y)).toBeLessThan(1e-4);
      const bottom = surroundLayout(40, 0, hw, hh, 0.5, k);
      expect(bottom.gap.y).toBeCloseTo(hh + (R - hh) * k, 4);
      expect(Math.abs(bottom.gap.x)).toBeLessThan(1e-4);
      const left = surroundLayout(40, 0, hw, hh, 0.75, k);
      expect(left.gap.x).toBeCloseTo(-(hw + (R - hw) * k), 4);
      expect(Math.abs(left.gap.y)).toBeLessThan(1e-4);
    }
  });

  it('敌人沿完整轮廓均匀排布并避开缺口，缺口宽度随人数缩放', () => {
    const gapT = 0.72;
    const roundness = 0.35;
    const layout = surroundLayout(40, 16, hw, hh, gapT, roundness);
    expect(layout.points).toHaveLength(40);
    expect(layout.gapWidth).toBeGreaterThanOrEqual(110);
    expect(layout.gapWidth).toBeLessThanOrEqual(260);
    // 四个方向都有敌人，形成完整包围
    expect(layout.points.some((p) => p.y < -hh)).toBe(true);
    expect(layout.points.some((p) => p.y > hh)).toBe(true);
    expect(layout.points.some((p) => p.x < -hw)).toBe(true);
    expect(layout.points.some((p) => p.x > hw)).toBe(true);
    // 纯方形：按周长检查缺口内没有敌人
    const square = surroundLayout(40, 16, hw, hh, gapT, 0);
    const gapCenter = gapT * squarePer;
    for (const p of square.points) {
      const d = Math.abs(squareOffset(p.x, p.y) - gapCenter);
      const wrap = Math.min(d, squarePer - d);
      expect(wrap).toBeGreaterThanOrEqual(square.gapWidth / 2 - 1);
    }
    // 纯圆形：按角度弧长检查缺口内没有敌人
    const circle = surroundLayout(40, 16, hw, hh, gapT, 1);
    const circlePer = Math.PI * 2 * R;
    for (const p of circle.points) {
      const theta = Math.atan2(p.y, p.x);
      const t = ((((theta + Math.PI / 2) / (Math.PI * 2)) % 1) + 1) % 1;
      const d = Math.abs(t - gapT) * circlePer;
      const wrap = Math.min(d, circlePer - d);
      expect(wrap).toBeGreaterThanOrEqual(circle.gapWidth / 2 - 0.5);
    }
    const sparse = surroundLayout(20, 0, hw, hh, gapT, roundness);
    expect(sparse.gapWidth).toBeGreaterThan(layout.gapWidth);
  });

  it('预警轮廓与刷怪形状一致且缺口方向一致', () => {
    const outline = surroundOutline(hw, hh, 1, 0, 200);
    expect(outline.gap.x).toBeCloseTo(0, 4);
    expect(outline.gap.y).toBeCloseTo(-R, 4);
    expect(outline.points.length).toBeGreaterThan(10);
    for (const p of outline.points) {
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(R, 4);
    }
  });

  it('冲锋兽按人数均匀混入，不集中在单侧', () => {
    const layout = surroundLayout(40, 16, hw, hh, 0.2, 0.5);
    const chargers = layout.points.filter((p) => p.charger);
    expect(chargers).toHaveLength(16);
    const left = chargers.filter((p) => p.x < 0).length;
    const right = chargers.filter((p) => p.x > 0).length;
    expect(left).toBeGreaterThan(0);
    expect(right).toBeGreaterThan(0);
  });

  it('只有 1 只敌人时放在缺口对面且不报错', () => {
    const layout = surroundLayout(1, 0, hw, hh, 0, 0);
    expect(layout.points).toHaveLength(1);
    expect(layout.points[0].x).toBeCloseTo(0, 4);
    expect(layout.points[0].y).toBeCloseTo(hh, 4);
  });

  it('缺口通道钳制：前方通道内推到同侧边界，身后与通道外不动', () => {
    expect(surroundGapLateral(100, 20, 100, 1)).toBe(100);
    expect(surroundGapLateral(100, -20, 100, -1)).toBe(-100);
    // 横向偏移已换边时按当前位置归侧，不跨过缺口瞬移
    expect(surroundGapLateral(100, 20, 100, -1)).toBe(100);
    expect(surroundGapLateral(100, 0, 100, -1)).toBe(-100);
    expect(surroundGapLateral(100, 120, 100, 1)).toBe(120);
    expect(surroundGapLateral(100, -120, 100, -1)).toBe(-120);
    expect(surroundGapLateral(0, 20, 100, 1)).toBe(20);
    expect(surroundGapLateral(-50, -20, 100, -1)).toBe(-20);
  });
});

describe('武器升级轨', () => {
  const def: WeaponDef = {
    id: 'dagger',
    name: 'x',
    icon: 'x',
    tag: 'x',
    desc: 'x',
    unlockThreat: 0,
    base: { dmg: 10, cd: 1, range: 100, count: 1, aoe: 50 },
    tracks: [
      {
        id: 'dmg',
        name: '增伤',
        levels: [
          { desc: 'a', dmgMul: 1.25 },
          { desc: 'b', dmgMul: 1.25 },
          { desc: 'c', dmgMul: 1.25 },
          { desc: 'd', dmgMul: 1.25 },
        ],
      },
      { id: 'tempo', name: '齐射', levels: [{ desc: 'a', countAdd: 1, cdMul: 1.6 }] },
      {
        id: 'trait',
        name: '爆裂',
        levels: [
          { desc: 'a', aoeMul: 1.15 },
          { desc: 'b', aoeMul: 1.15 },
        ],
      },
    ],
  };

  it('轨道等级按乘区连乘、加区求和结算', () => {
    const lv = resolveWeapon(def, [2, 1, 2]);
    expect(lv.dmg).toBeCloseTo(10 * 1.5625);
    expect(lv.cd).toBeCloseTo(1.6);
    expect(lv.count).toBe(2);
    expect(lv.aoe).toBeCloseTo(50 * 1.3225);
    expect(resolveWeapon(def, [0, 0, 0])).toBe(def.base);
  });

  it('进化门槛按三条轨合计等级计数', () => {
    expect(trackLevelSum([0, 0, 0])).toBe(0);
    expect(trackLevelSum([3, 1, 1])).toBe(5);
    expect(trackLevelSum([4, 1, 1])).toBe(6);
    expect(trackLevelSum([3, 3, 2])).toBe(8);
    expect(trackLevelSum([4, 4, 4])).toBe(12);
  });

  it('扇角按级累加：90° 每级 +15°，四级到 150°', () => {
    const arcDef: WeaponDef = {
      ...def,
      base: { ...def.base, arc: 90 },
      tracks: [
        {
          id: 'arc',
          name: '扇面扩展',
          levels: [1, 2, 3, 4].map(() => ({ desc: '扇角 +15°', arcAdd: 15 })),
        },
      ],
    };
    expect(resolveWeapon(arcDef, [0]).arc).toBe(90);
    expect(resolveWeapon(arcDef, [1]).arc).toBe(105);
    expect(resolveWeapon(arcDef, [2]).arc).toBe(120);
    expect(resolveWeapon(arcDef, [3]).arc).toBe(135);
    expect(resolveWeapon(arcDef, [4]).arc).toBe(150);
  });
});

describe('机关枪全向弹计数', () => {
  it('初始与重置时在 [min, max] 内抽取间隔，归零那发为全向弹', () => {
    expect(advanceOmniShot(undefined, 4, 8, () => 0)).toEqual({ remaining: 3, omni: false });
    // 抽到上限 8：这一发判定为全向弹并重置为 8 发后
    expect(advanceOmniShot(1, 4, 8, () => 0.999)).toEqual({ remaining: 8, omni: true });
    const after = advanceOmniShot(8, 4, 8, () => 0);
    expect(after).toEqual({ remaining: 7, omni: false });
  });

  it('固定最小间隔时每 4 发触发一发全向弹', () => {
    let remaining: number | undefined;
    const flags: boolean[] = [];
    for (let i = 0; i < 8; i++) {
      const step = advanceOmniShot(remaining, 4, 8, () => 0);
      remaining = step.remaining;
      flags.push(step.omni);
    }
    expect(flags).toEqual([false, false, false, true, false, false, false, true]);
  });

  it('固定最大间隔时第 8 发才触发全向弹', () => {
    let remaining: number | undefined;
    let omniAt = 0;
    for (let i = 1; i <= 8; i++) {
      const step = advanceOmniShot(remaining, 4, 8, () => 0.999);
      remaining = step.remaining;
      if (step.omni) {
        omniAt = i;
        break;
      }
    }
    expect(omniAt).toBe(8);
  });
});

describe('回旋镖数值', () => {
  const def = WEAPON_BY_ID.get('boomerang')!;
  const evo = EVOLUTION_BY_WEAPON.get('boomerang')!;

  it('基础伤害 75、碰撞与显示半径都按 24 起步', () => {
    expect(def.base.dmg).toBe(75);
    expect(def.base.width).toBe(24);
  });

  it('回旋重斩每级 +40%：满轨折返段累计 +160%', () => {
    expect(resolveWeapon(def, [1, 0, 0]).secondHit).toBeCloseTo(0.4, 5);
    expect(resolveWeapon(def, [4, 0, 0]).secondHit).toBeCloseTo(1.6, 5);
  });

  it('旋刃满轨：半径 24 → 58.59、基础伤害 75 → 131.2', () => {
    const lv = resolveWeapon(def, [0, 4, 0]);
    expect(lv.width).toBeCloseTo(58.594, 3);
    expect(lv.dmg).toBeCloseTo(75 * 1.15 ** 4, 5);
  });

  it('满轨进化：双镖、冷却 ×1.25、半径 746', () => {
    const lv = resolveWeapon(def, [4, 4, 4], evo.effects);
    expect(lv.count).toBe(2);
    expect(lv.cd).toBeCloseTo(2.25, 5);
    expect(lv.range).toBeCloseTo(360 * 1.2 ** 4, 5);
    expect(lv.width).toBeCloseTo(58.594, 3);
    expect(lv.secondHit).toBeCloseTo(1.6, 5);
  });

  it('开火判定半径为射程 2 倍，并随全局射程倍率放大', () => {
    expect(boomerangEngageRange(360, 1)).toBe(720);
    expect(boomerangEngageRange(360, 1.1)).toBeCloseTo(792, 5);
  });
});

describe('本轮武器调整', () => {
  it('连锁闪电与冰霜新星基础伤害都提到 100', () => {
    expect(WEAPON_BY_ID.get('chain')?.base.dmg).toBe(100);
    expect(WEAPON_BY_ID.get('frost')?.base.dmg).toBe(100);
  });

  it('飞刀「扇面扩展」每级扇角 +20°（累加）并兼修伤害：满轨 100° → 180°、伤害 ×1.46', () => {
    const def = WEAPON_BY_ID.get('dagger')!;
    expect(def.base.arc).toBe(100);
    const lv = resolveWeapon(def, [0, 0, 4]);
    expect(lv.arc).toBe(180);
    expect(lv.dmg).toBeCloseTo(240 * 1.1 ** 4, 5);
  });

  it('散射「扇面」轨兼修伤害：满轨伤害 ×1.46、散射角 ×2.07', () => {
    const def = WEAPON_BY_ID.get('spread')!;
    const lv = resolveWeapon(def, [0, 4, 0]);
    expect(lv.dmg).toBeCloseTo(80 * 1.1 ** 4, 5);
    expect(lv.spread).toBeCloseTo(0.62 * 1.2 ** 4, 5);
  });

  it('无人机「连射」与其他攻速卡一致：每级 -20%，满轨 ×2.44', () => {
    const def = WEAPON_BY_ID.get('drone')!;
    expect(resolveWeapon(def, [0, 4, 0]).cd).toBeCloseTo(0.8 ** 4, 5);
  });

  it('无人机「增援」阶梯冷却：平均每级 +24%，满轨 ×2.39', () => {
    const def = WEAPON_BY_ID.get('drone')!;
    const lv = resolveWeapon(def, [4, 0, 0]);
    expect(lv.count).toBe(6);
    expect(lv.cd).toBeCloseTo(1.2 * 1.1 * 1.0 * 0.95, 5);
    const dps = (track: number): number => {
      const w = resolveWeapon(def, [track, 0, 0]);
      return ((w.count ?? 1) * (w.dmg ?? 1)) / (w.cd ?? 1);
    };
    let total = 1;
    for (let track = 1; track <= 4; track++) total *= dps(track) / dps(track - 1);
    // 四层几何平均收益 24%，满轨总倍率 2.39
    expect(total ** 0.25).toBeCloseTo(1.244, 3);
    expect(dps(4) / dps(0)).toBeCloseTo(2.392, 3);
  });

  it('导弹过载：层数换算伤害倍率，未进化按飞行时间每 0.25 秒叠 1 层', () => {
    expect(chargeBonusMul(0)).toBe(1);
    expect(chargeBonusMul(undefined)).toBe(1);
    expect(chargeBonusMul(1)).toBeCloseTo(1.35, 5);
    expect(chargeBonusMul(4)).toBeCloseTo(2.4, 5);
    expect(chargeStacksAt(0, 4)).toBe(0);
    expect(chargeStacksAt(0.24, 4)).toBe(0);
    expect(chargeStacksAt(0.25, 4)).toBe(1);
    expect(chargeStacksAt(1, 4)).toBe(4);
    expect(chargeStacksAt(9, 2)).toBe(2);
    expect(chargeStacksAt(1, undefined)).toBe(0);
  });

  it('导弹进化：首击 ×1.5、飞行速度 ×2、过载命中即满层', () => {
    const def = WEAPON_BY_ID.get('missile')!;
    const evo = EVOLUTION_BY_WEAPON.get('missile')!;
    expect(resolveWeapon(def, [4, 4, 4]).chargeInstant).toBeUndefined();
    const lv = resolveWeapon(def, [0, 0, 0], evo.effects);
    expect(lv.firstHitMul).toBeCloseTo(1.5, 5);
    expect(lv.speed).toBeCloseTo(648, 5);
    expect(lv.chargeInstant).toBe(true);
  });
});

describe('布雷方位角', () => {
  const norm = (a: number): number => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  it('单颗雷方位角仍覆盖全圆（起点随机）', () => {
    expect(mineSpreadAngles(1, () => 0.5)[0]).toBeCloseTo(Math.PI, 5);
    expect(norm(mineSpreadAngles(1, () => 0)[0])).toBeCloseTo(0, 5);
  });

  it('多颗雷按圆周均分：相邻夹角落在 0.75~1.25 个间隔内，不会重叠', () => {
    const angles = mineSpreadAngles(5, () => 0.5);
    const step = (Math.PI * 2) / 5;
    for (let i = 0; i < angles.length; i++) {
      const gap = norm(angles[(i + 1) % angles.length] - angles[i]);
      expect(gap).toBeGreaterThan(step * 0.75);
      expect(gap).toBeLessThan(step * 1.25);
    }
  });

  it('抖动只改变角度不改变数量，距离随机由调用方叠加', () => {
    expect(mineSpreadAngles(0)).toHaveLength(0);
    for (const n of [2, 3, 4, 5]) expect(mineSpreadAngles(n).length).toBe(n);
  });
});

describe('布雷落点', () => {
  it('原地不动时落点都落在玩家脚下的雷体半径圆内', () => {
    const pts = mineSpawnPoints(100, -40, 0, 0, 3, 14, () => 0.5);
    expect(pts).toHaveLength(3);
    for (const p of pts) {
      expect(Math.hypot(p.x - 100, p.y + 40)).toBeLessThanOrEqual(14 + 1e-6);
    }
  });

  it('圆心按朝向回推一秒的位移：朝 +x 时圆心落在身后', () => {
    const pts = mineSpawnPoints(300, 200, 0, 200, 5, 14, () => 0);
    for (const p of pts) {
      expect(Math.hypot(p.x - 100, p.y - 200)).toBeLessThanOrEqual(14 + 1e-6);
    }
  });

  it('朝向决定身后方向：朝下（+y）时圆心在玩家上方', () => {
    const pts = mineSpawnPoints(0, 0, Math.PI / 2, 100, 1, 14, () => 0);
    expect(pts[0].x).toBeCloseTo(0, 5);
    expect(pts[0].y).toBeCloseTo(-100, 5);
  });

  it('半径按面积均匀抽样：rand 取 1 时落点贴到圆边界', () => {
    const pts = mineSpawnPoints(0, 0, 0, 0, 1, 20, () => 1);
    expect(Math.hypot(pts[0].x, pts[0].y)).toBeCloseTo(20, 5);
  });

  it('数量为 0 时不产生落点', () => {
    expect(mineSpawnPoints(0, 0, 0, 0, 0, 14)).toHaveLength(0);
  });
});

describe('环形刀刃接触判定', () => {
  it('同一段连续接触只结算一次', () => {
    expect(orbitContactNew(0, 10)).toBe(true);
    expect(orbitContactNew(10, 10)).toBe(false);
    expect(orbitContactNew(10, 11)).toBe(false);
  });

  it('刀锋离开后再次扫到可以重新命中', () => {
    expect(orbitContactNew(10, 12)).toBe(true);
  });
});

describe('进化数值合并', () => {
  const base: WeaponLevel = {
    dmg: 10,
    cd: 1,
    range: 100,
    count: 2,
    pierce: 1,
    aoe: 50,
    speed: 200,
    slow: 0.2,
  };

  it('没有进化时原样返回', () => {
    expect(mergeEvolution(base)).toBe(base);
  });

  it('乘法字段相乘，加法字段相加，减速封顶 0.9', () => {
    const lv = mergeEvolution(base, {
      dmgMul: 1.5,
      cdMul: 0.8,
      rangeMul: 1.2,
      countAdd: 1,
      pierceAdd: 2,
      slowAdd: 0.8,
      speedMul: 2,
    });
    expect(lv.dmg).toBe(15);
    expect(lv.cd).toBeCloseTo(0.8);
    expect(lv.range).toBeCloseTo(120);
    expect(lv.count).toBe(3);
    expect(lv.pierce).toBe(3);
    expect(lv.slow).toBe(0.9);
    expect(lv.aoe).toBe(50);
    expect(lv.speed).toBe(400);
  });

  it('进化专属规则字段落到武器数值上', () => {
    const lv = mergeEvolution(base, {
      pierceAll: 1,
      spinMul: 1.5,
      forkAdd: 3,
      chainNoFalloff: 1,
      homing: 1,
      echoExtraAdd: 0.5,
      firstHitMul: 1.5,
    });
    expect(lv.pierceAll).toBe(true);
    expect(lv.spinMul).toBeCloseTo(1.5);
    expect(lv.fork).toBe(3);
    expect(lv.chainNoFalloff).toBe(true);
    expect(lv.homing).toBe(true);
    expect(lv.echoExtra).toBeCloseTo(0.5);
    expect(lv.firstHitMul).toBeCloseTo(1.5);
    // 未给规则字段时不应凭空出现
    expect(lv.burst).toBeUndefined();
    expect(mergeEvolution(base, { dmgMul: 1.1 }).pierceAll).toBeUndefined();
  });
});

describe('分叉闪电选靶', () => {
  it('优先用第一轮目标填满分叉', () => {
    expect(forkTargets(['a', 'b', 'c'], ['x'], 3)).toEqual(['a', 'b', 'c']);
  });

  it('第一轮不足时用备用目标按顺序补足，每道分叉落在不同敌人上', () => {
    expect(forkTargets(['a'], ['b', 'c'], 3)).toEqual(['a', 'b', 'c']);
    expect(forkTargets(['a', 'b'], ['c', 'd'], 3)).toEqual(['a', 'b', 'c']);
  });

  it('周边没有可打目标时不再生成分叉', () => {
    expect(forkTargets([], [], 3)).toEqual([]);
    expect(forkTargets(['a'], [], 3)).toEqual(['a']);
  });
});

describe('金币面额结算', () => {
  it('无倍率与连杀时按原值取整，最少 1 金币', () => {
    expect(coinGain(5, 1, 0)).toBe(5);
    expect(coinGain(0.2, 1, 0)).toBe(1);
  });

  it('诅咒金币倍率直接乘算', () => {
    expect(coinGain(10, 1.5, 0)).toBe(15);
  });

  it('连杀加成每 10 连 +10%，上限 +100%', () => {
    expect(coinGain(10, 1, 10)).toBe(11);
    expect(coinGain(10, 1, 55)).toBe(15);
    expect(coinGain(10, 1, 200)).toBe(20);
  });

  it('金币倍率与连杀加成叠乘后再取整', () => {
    expect(coinGain(10, 1.5, 20)).toBe(18);
  });
});

describe('敌人生成数值推导', () => {
  const slime = ENEMY_BY_ID.get('slime') as EnemyDef;
  const { hpScale, dmgAdd } = spawnTuning(0);
  const base = {
    def: slime,
    elapsed: 0,
    threat: 0,
    hpMul: 1,
    speedMul: 1,
    playerSpeed: 200,
  };

  it('普通怪：血量吃成长与威胁倍率，伤害叠加固定加成', () => {
    const s = enemySpawnStats({ ...base, kind: 'slime', elite: false });
    expect(s.hp).toBe(Math.round(slime.hp * hpScale));
    expect(s.speed).toBe(slime.speed);
    expect(s.dmg).toBe(slime.dmg + dmgAdd);
    expect(s.xp).toBe(slime.xp);
    expect(s.coins).toBe(slime.coins);
    expect(s.size).toBe(enemySize(slime.hp));
    expect(s.radius).toBeCloseTo(slime.radius * s.size, 5);
    expect(s.displayScale).toBeCloseTo(s.size * ENEMY_DISPLAY_SCALE, 5);
  });

  it('精英：替换基础数值、固定体型，并吃词缀移速倍率', () => {
    const s = enemySpawnStats({ ...base, kind: 'slime', elite: true, affixSpeedMul: 1.2 });
    expect(s.hp).toBe(Math.round(ELITE_HP * hpScale));
    expect(s.speed).toBeCloseTo(ELITE_SPEED * 1.2, 5);
    expect(s.dmg).toBe(ELITE_DMG + dmgAdd);
    expect(s.radius).toBe(ELITE_RADIUS);
    expect(s.xp).toBe(ELITE_XP);
    expect(s.coins).toBe(ELITE_COINS);
    expect(s.size).toBe(1.5);
  });

  it('首领：血量走时间成长、无降压系数，追击速度以玩家速度为基准，贴图不再额外放大', () => {
    const s = enemySpawnStats({ ...base, kind: 'boss', elite: false, elapsed: 180, speedMul: 1.5 });
    expect(s.hp).toBe(bossHp(180, 1));
    expect(s.speed).toBe(300);
    expect(s.dmg).toBe(Math.max(1, Math.round(BOSS_CONTACT_DMG)));
    expect(s.xp).toBe(300);
    expect(s.coins).toBe(400);
    expect(s.displayScale).toBe(s.size);
  });

  it('首领威胁血量倍率按 1.2^等级累乘（独立于小怪的 1.1^等级）', () => {
    const s = enemySpawnStats({
      ...base,
      kind: 'boss',
      elite: false,
      elapsed: 180,
      threat: 3,
      hpMul: 1.1 ** 3,
    });
    expect(s.hp).toBe(bossHp(180, 1.2 ** 3));
    expect(s.dmg).toBe(BOSS_CONTACT_DMG);
  });

  it('威胁倍率与事件增益叠乘在普通怪血量上', () => {
    const s = enemySpawnStats({
      ...base,
      kind: 'slime',
      elite: false,
      hpMul: 2,
      eventScale: { hpMul: 1.5, dmgAdd: 4 },
    });
    expect(s.hp).toBe(Math.round(slime.hp * hpScale * 2 * 1.5));
    expect(s.dmg).toBe(slime.dmg + dmgAdd + 4);
  });
});

describe('Boss 后期技能几何', () => {
  it('幻影合击：三段幻影绕玩家均匀分布，半径与起始角可控', () => {
    const pts = phantomRingPoints(100, 100, 3, 300, 0);
    expect(pts).toHaveLength(3);
    expect(pts[0].x).toBeCloseTo(400);
    expect(pts[0].y).toBeCloseTo(100);
    // 120° 间隔：第二、三个幻影落在圆周上且互相等距
    expect(Math.hypot(pts[1].x - 100, pts[1].y - 100)).toBeCloseTo(300);
    expect(Math.hypot(pts[2].x - 100, pts[2].y - 100)).toBeCloseTo(300);
    expect(Math.hypot(pts[1].x - pts[2].x, pts[1].y - pts[2].y)).toBeCloseTo(300 * Math.sqrt(3));
  });

  it('双生幻影：生成在玩家移动方向的背面，距离夹在 320~560', () => {
    // 玩家向右移动、首领在玩家上方：幻影出现在移动反向（左侧）
    const pt = twinSpawnPoint(0, 0, 0, -400, 200, 0);
    expect(pt.x).toBeCloseTo(-400);
    expect(pt.y).toBeCloseTo(0);
    // 首领正好挡在移动反方向时，幻影绕到侧后方，不会与首领叠在一起
    const side = twinSpawnPoint(0, 0, -400, 0, 200, 0);
    expect(Math.hypot(side.x, side.y)).toBeCloseTo(400);
    expect(Math.hypot(side.x + 400, side.y)).toBeGreaterThanOrEqual(260);
    // 首领距玩家很近时，幻影距离仍被抬到下限 320
    const near = twinSpawnPoint(0, 0, -40, 0, 200, 0);
    expect(Math.hypot(near.x, near.y)).toBeCloseTo(320);
    // 首领离得很远时被压到上限 560
    const far = twinSpawnPoint(0, 0, -2000, 0, 200, 0);
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(560);
  });

  it('双生幻影：玩家静止时沿首领到玩家的延长线生成，且不会贴住首领', () => {
    const pt = twinSpawnPoint(0, 0, -400, 0, 0, 0);
    expect(Math.hypot(pt.x, pt.y)).toBeCloseTo(400);
    expect(pt.x).toBeGreaterThan(0);
    // 首领与玩家几乎重合时兜底为最小距离，避免负距离
    const same = twinSpawnPoint(10, 10, 10, 10, 0, 0);
    expect(Math.hypot(same.x - 10, same.y - 10)).toBeCloseTo(320);
  });
});

describe('金币复活价格', () => {
  it('按该时间点预估累计金币的 25% 计费，再乘复活次数增长并取整到 10', () => {
    expect(reviveCost(0, 0)).toBe(10);
    const expected = forecastCoins(300, 0);
    expect(expected).toBeGreaterThan(1000);
    expect(reviveCost(300, 0)).toBe(Math.ceil((expected * 0.25) / 10) * 10);
    expect(reviveCost(300, 1)).toBe(Math.ceil((expected * 0.25 * 1.8) / 10) * 10);
  });

  it('预估金币与复活费用随威胁等级提高', () => {
    const base = forecastCoins(600, 0);
    const high = forecastCoins(600, 10);
    expect(base).toBeGreaterThan(4000);
    expect(high).toBeGreaterThan(base);
    expect(reviveCost(600, 0, 10)).toBeGreaterThan(reviveCost(600, 0, 0));
    expect(reviveCost(600, 0, 3)).toBeGreaterThan(reviveCost(600, 0, 0));
  });
});
