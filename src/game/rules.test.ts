import { describe, expect, it } from 'vitest';
import {
  bossHp,
  chargeBonusMul,
  circleRadiusMul,
  coinGain,
  curseRegenTick,
  damageFxIntensity,
  dmgTakenAfterStack,
  eliteEventCount,
  enemySize,
  enemySpawnStats,
  enemyTable,
  forkTargets,
  highThreatCap,
  highThreatWeight,
  homingTargetWins,
  levelUpVitals,
  lifestealAccrue,
  lifestealCap,
  lifestealHeal,
  lifestealKillHeal,
  mergeEvolution,
  mineSpreadAngles,
  nextXp,
  orbitContactNew,
  orbitRadiusMul,
  phantomRingPoints,
  resolveWeapon,
  rollDamage,
  sampleSpawnAngle,
  spawnBias,
  spawnQuotaStep,
  spawnRate,
  spawnTuning,
  surroundCount,
  threatScaling,
  trackLevelSum,
  turnToward,
  twinSpawnPoint,
} from './rules';
import {
  BOSS_CONTACT_DMG,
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

describe('AOE 半径折算', () => {  it('AOE：射程 +10% 只放大半径 2.5%（提升量的 25%）', () => {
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
    const weight = (lv: number, id: string): number =>
      enemyTable(0, lv).find((r) => r.id === id)?.w ?? 0;
    const share = (lv: number, id: string): number => {
      const table = enemyTable(0, lv);
      const total = table.reduce((s, r) => s + r.w, 0);
      return (table.find((r) => r.id === id)?.w ?? 0) / total;
    };
    // 高级怪绝对权重逐级走高、史莱姆占比逐级走低
    expect(weight(20, 'brute')).toBeGreaterThan(weight(10, 'brute'));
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
    const weight = (lv: number): number =>
      enemyTable(600, lv).find((r) => r.id === 'pouncer')?.w ?? 0;
    expect(weight(2)).toBeGreaterThan(weight(1));
    // 超出 4 级后权重封顶，不再继续膨胀
    expect(highThreatWeight(1, 1)).toBe(1);
    expect(highThreatWeight(2, 1)).toBe(1.25);
    expect(highThreatWeight(5, 1)).toBe(2);
    expect(highThreatWeight(20, 1)).toBe(2);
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

  it('高威胁怪同屏上限按同屏总上限折算', () => {
    expect(highThreatCap(340)).toBe(85);
    expect(highThreatCap(500)).toBe(125);
    expect(highThreatCap(0)).toBe(0);
    expect(highThreatCap(-5)).toBe(0);
  });

  it('turnToward 按最大角速度转向并处理跨越 ±π', () => {
    expect(turnToward(0, 0.5, 1)).toBeCloseTo(0.5);
    expect(turnToward(0, 1.5, 0.2)).toBeCloseTo(0.2);
    expect(turnToward(0, -1.5, 0.2)).toBeCloseTo(-0.2);
    // 从 3.0 转向 -3.0 应沿最短路径往 +π 方向转
    expect(turnToward(3.0, -3.0, 0.2)).toBeCloseTo(3.2);
    expect(turnToward(3.0, -3.0, 1)).toBeCloseTo(-3.0);
  });

  it('血量按分钟等比累乘，增速与 Boss 完全一致', () => {
    const hp = (t: number) => spawnTuning(t).hpScale;
    const step = hp(60) / hp(0);
    expect(step).toBeGreaterThan(1);
    // 每分钟乘同一个倍率：第 2 / 10 分钟分别是倍率的 2 / 10 次方
    expect(hp(120) / hp(60)).toBeCloseTo(step, 5);
    expect(hp(600) / hp(0)).toBeCloseTo(step ** 10, 5);
    // 与 Boss 共用同一条增速曲线（Boss 血量取整后允许微小误差）
    expect(step).toBeCloseTo(bossHp(60) / bossHp(0), 3);
    expect(hp(600) / hp(0)).toBeCloseTo(bossHp(600) / bossHp(0), 3);
  });

  it('出怪速度平滑上升且后期收敛，没有翻倍或阶段跳变', () => {
    // 二次项软饱和：最后一分钟的增量不再放大
    expect(spawnRate(600) - spawnRate(540)).toBeLessThan(1);
    let prev = spawnRate(0);
    for (let t = 1; t <= 600; t += 1) {
      const cur = spawnRate(t);
      // 逐秒增幅始终很小，杜绝 5 分钟 / 7 分钟处的台阶
      expect(cur / prev).toBeLessThan(1.01);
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

  it('10 分钟常规刷怪速率约 8 只/秒', () => {
    expect(spawnRate(600)).toBeGreaterThan(7.5);
    expect(spawnRate(600)).toBeLessThan(8.5);
    // 前 2 分钟几乎不受后期封顶影响
    expect(spawnRate(120)).toBeGreaterThan(2);
    expect(spawnRate(120)).toBeLessThan(2.4);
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
    expect(threatScaling(10).hp).toBeCloseTo(2);
    expect(threatScaling(10).dmg).toBeCloseTo(2);
    expect(threatScaling(10).spawn).toBeCloseTo(1.5);
  });

  it('同屏上限基准 500，威胁每级 +4 无硬顶，10 分钟仍受时间曲线限制', () => {
    expect(spawnTuning(600, 0).cap).toBe(430);
    expect(spawnTuning(600, 10).cap).toBe(430);
    expect(spawnTuning(1200, 0).cap).toBe(500);
    expect(spawnTuning(1200, 40).cap).toBe(660);
  });

  it('合围与多精英事件数量每级提高 5%', () => {
    expect(surroundCount(600, 10)).toBe(Math.round(surroundCount(600, 0) * 1.5));
    const base = eliteEventCount(600, 0);
    expect(eliteEventCount(600, 4)).toBe(base + Math.round(base * 0.2));
    expect(eliteEventCount(600, 100)).toBe(10);
  });

  it('局内升级经验需求每级威胁提高 5%', () => {
    expect(nextXp(1, 0)).toBe(23);
    expect(nextXp(1, 4)).toBe(28);
    expect(nextXp(10, 6)).toBe(Math.round(nextXp(10, 0) * 1.3));
    // 非法 / 负数威胁按 0 级处理
    expect(nextXp(1, -3)).toBe(nextXp(1, 0));
  });

  it('每次升级固定 +5 生命上限并回复等量生命', () => {
    // 满血升级：上限与当前生命同步 +5，仍然满血
    expect(levelUpVitals(120, 120)).toEqual({ maxHp: 125, hp: 125 });
    // 残血升级：同样回复 5 点，不会超过新上限
    expect(levelUpVitals(120, 50)).toEqual({ maxHp: 125, hp: 55 });
    expect(levelUpVitals(120, 124)).toEqual({ maxHp: 125, hp: 125 });
  });
});

describe('武器升级轨', () => {
  const def: WeaponDef = {
    id: 'dagger',
    name: 'x',
    icon: 'x',
    tag: 'x',
    desc: 'x',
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
});

describe('本轮武器调整', () => {
  it('连锁闪电与冰霜新星基础伤害都提到 100', () => {
    expect(WEAPON_BY_ID.get('chain')?.base.dmg).toBe(100);
    expect(WEAPON_BY_ID.get('frost')?.base.dmg).toBe(100);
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

  it('导弹过载命中即满层：层数上限直接换算成伤害倍率', () => {
    expect(chargeBonusMul(0)).toBe(1);
    expect(chargeBonusMul(undefined)).toBe(1);
    expect(chargeBonusMul(1)).toBeCloseTo(1.35, 5);
    expect(chargeBonusMul(4)).toBeCloseTo(2.4, 5);
  });

  it('导弹进化首击 ×1.5、飞行速度 ×2', () => {
    const def = WEAPON_BY_ID.get('missile')!;
    const evo = EVOLUTION_BY_WEAPON.get('missile')!;
    const lv = resolveWeapon(def, [0, 0, 0], evo.effects);
    expect(lv.firstHitMul).toBeCloseTo(1.5, 5);
    expect(lv.speed).toBeCloseTo(648, 5);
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

  it('首领：血量走时间成长，追击速度以玩家速度为基准，贴图不再额外放大', () => {
    const s = enemySpawnStats({ ...base, kind: 'boss', elite: false, elapsed: 180, speedMul: 1.5 });
    expect(s.hp).toBe(bossHp(180, 1));
    expect(s.speed).toBe(300);
    expect(s.dmg).toBe(BOSS_CONTACT_DMG);
    expect(s.xp).toBe(300);
    expect(s.coins).toBe(400);
    expect(s.displayScale).toBe(s.size);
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
