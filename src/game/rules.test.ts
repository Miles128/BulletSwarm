import { describe, expect, it } from 'vitest';
import {
  bossChaseSpeed,
  bossEnrageTier,
  bossHp,
  bossSkillDamage,
  circleRadiusMul,
  chainHopMul,
  comboCoinBonus,
  comboXpBonus,
  enemySize,
  enemyTable,
  eliteAffixChance,
  eventScaling,
  maxedTracks,
  mergeEvolution,
  nextBossPhase,
  nextXp,
  orbitRadiusMul,
  pickEnemyKind,
  rangedPressure,
  rerollCost,
  resolveWeapon,
  rollDamage,
  sampleSpawnAngle,
  spawnBias,
  spawnRate,
  spawnTuning,
  surroundCount,
  threatLevel,
  threatScaling,
} from './rules';
import { ENEMY_GROWTH_RATE } from './constants';
import type { WeaponDef, WeaponLevel } from './types';

describe('经验成长', () => {
  it('20 级前按 22% + 4 指数递增', () => {
    expect(nextXp(10, 1)).toBe(15);
    expect(nextXp(15, 5)).toBe(21);
    expect(nextXp(100, 12)).toBe(125);
  });

  it('20 级后改为等差增量，需求不再指数上涨', () => {
    // 20 级起：当前需求 + 120 + 4 × 当前等级
    expect(nextXp(962, 20)).toBe(1162);
    expect(nextXp(5000, 40)).toBe(5280);
    expect(nextXp(5000, 80)).toBe(5440);
    // 同样是 5000 需求，等级从 40 涨到 80，增量只从 280 涨到 440，而不是翻倍再翻倍
    expect(nextXp(5000, 80) - nextXp(5000, 40)).toBe(160);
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

describe('连杀加成', () => {
  it('金币每 10 连 +10%，上限 100%', () => {
    expect(comboCoinBonus(9)).toBe(0);
    expect(comboCoinBonus(10)).toBeCloseTo(0.1);
    expect(comboCoinBonus(100)).toBe(1);
    expect(comboCoinBonus(300)).toBe(1);
  });

  it('经验每 20 连 +5%，上限 50%', () => {
    expect(comboXpBonus(19)).toBe(0);
    expect(comboXpBonus(20)).toBeCloseTo(0.05);
    expect(comboXpBonus(400)).toBe(0.5);
  });
});

describe('刷怪规则', () => {
  it('按时间逐步解锁怪种', () => {
    expect(enemyTable(0).map((r) => r.id)).toEqual(['slime']);
    expect(enemyTable(13).map((r) => r.id)).toEqual(['slime', 'runner']);
    expect(enemyTable(121).map((r) => r.id)).toContain('caster');
    expect(enemyTable(151).map((r) => r.id)).toContain('charger');
    expect(enemyTable(200)).toHaveLength(7);
    expect(enemyTable(241).map((r) => r.id)).toContain('mortar');
    expect(enemyTable(361)).toHaveLength(8);
  });

  it('权重抽取在边界也能落在正确怪种', () => {
    expect(pickEnemyKind(0, () => 0.5)).toBe('slime');
    expect(pickEnemyKind(13, () => 0.999)).toBe('runner');
    expect(pickEnemyKind(200, () => 0.999)).toBe('brute');
    expect(pickEnemyKind(241, () => 0.999)).toBe('mortar');
  });

  it('普通怪体型随血量 1/6 次方增长并收敛在区间内', () => {
    expect(enemySize(30)).toBeCloseTo(1);
    expect(enemySize(20)).toBeLessThan(1);
    expect(enemySize(300)).toBeGreaterThan(enemySize(230));
    expect(enemySize(230)).toBeGreaterThan(enemySize(100));
    expect(enemySize(100000)).toBe(1.5);
    expect(enemySize(1)).toBe(0.85);
  });

  it('刷怪节奏随 tier 收紧并在后期封顶', () => {
    expect(spawnTuning(20).tier).toBe(2);
    expect(spawnTuning(20).hpScale).toBeCloseTo(1.5 * (1 + ENEMY_GROWTH_RATE * (20 / 250 + 400 / 300000)));
    expect(spawnTuning(600)).toMatchObject({ cap: 340, dmgAdd: 15 });
    // 血量是单条二次曲线，整体 ×1.5 再按 1.5 倍速率抬升，10 分钟约 9.6 倍，没有 5 分钟斜率突变
    expect(spawnTuning(600).hpScale).toBeCloseTo(
      1.5 * (1 + ENEMY_GROWTH_RATE * (600 / 250 + 360000 / 300000))
    );
  });

  it('合围数量随时间线性增长：5 分钟 40 只、10 分钟 60 只', () => {
    expect(surroundCount(300)).toBe(40);
    expect(surroundCount(600)).toBe(60);
    expect(surroundCount(0)).toBe(20);
    expect(surroundCount(450)).toBe(50);
  });

  it('周期事件随时间提高数量、生命与伤害', () => {
    expect(eventScaling(0)).toEqual({ countMul: 1, hpMul: 1, dmgAdd: 0 });
    const mid = eventScaling(300);
    expect(mid.countMul).toBeCloseTo(1.5, 5);
    expect(mid.hpMul).toBeCloseTo(1.25, 5);
    expect(mid.dmgAdd).toBe(1);
    const late = eventScaling(600);
    expect(late.countMul).toBeCloseTo(2, 5);
    expect(late.hpMul).toBeCloseTo(1.5, 5);
    expect(late.dmgAdd).toBe(3);
  });

  it('血量增速平滑抬升，每分钟增量连续且不跳档', () => {
    const hp = (t: number) => spawnTuning(t).hpScale;
    let prevGain = hp(60) - hp(0);
    for (let t = 120; t <= 600; t += 60) {
      const gain = hp(t) - hp(t - 60);
      expect(gain).toBeGreaterThan(prevGain);
      // 每分钟增量缓慢变大，不会出现 5 分钟处 2 倍以上的突变
      expect(gain / prevGain).toBeLessThan(1.25);
      prevGain = gain;
    }
  });

  it('出怪速度平滑上升，没有翻倍或阶段跳变', () => {
    expect(spawnRate(0)).toBeCloseTo(1);
    expect(spawnRate(600)).toBeCloseTo(19);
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
    expect(spawnBias(0).spread).toBeCloseTo(0.9, 5);
    expect(spawnBias(600).spread).toBeCloseTo(0.55, 5);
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

describe('远程压力成长', () => {
  it('7 分钟前保持基础值，之后提升上限与弹速', () => {
    expect(rangedPressure(419)).toEqual({ casterExtra: 0, cdMul: 1, projSpeedMul: 1 });
    const late = rangedPressure(420);
    expect(late.casterExtra).toBe(12);
    expect(late.cdMul).toBeLessThan(1);
    expect(late.projSpeedMul).toBeGreaterThan(1);
  });
});

describe('Boss 追击', () => {
  it('远距离 1.4 倍、贴身 1 倍，中间线性过渡', () => {
    expect(bossChaseSpeed(210, 1, 0)).toBeCloseTo(210);
    expect(bossChaseSpeed(210, 1, 220)).toBeCloseTo(210);
    expect(bossChaseSpeed(210, 1, 650)).toBeCloseTo(252);
    expect(bossChaseSpeed(210, 1, 1080)).toBeCloseTo(294);
    // 超过远阈值后不再继续提速
    expect(bossChaseSpeed(210, 1, 2500)).toBeCloseTo(294);
    // 跨局威胁只放大整体强度，贴身基准仍是 1 倍
    expect(bossChaseSpeed(210, 1.2, 0)).toBeCloseTo(252);
    // 首领序号越高，远距离追击上限越高（反风筝）
    expect(bossChaseSpeed(210, 1, 1080, 3)).toBeCloseTo(210 * 1.54);
  });

  it('Boss 血量每过 1 分钟累乘 33%', () => {
    expect(bossHp(0)).toBe(3000);
    expect(bossHp(120) / bossHp(60)).toBeCloseTo(1.33, 2);
    expect(bossHp(180) / bossHp(60)).toBeCloseTo(1.33 ** 2, 2);
    expect(bossHp(540)).toBeGreaterThan(bossHp(360) * 2);
    // 外部倍率（诅咒 / 威胁）直接乘在最终血量上
    expect(bossHp(180, 1.5) / bossHp(180)).toBeCloseTo(1.5, 3);
    // 首领序号额外成长：第 2 只 +10%，第 3 只 +20%
    expect(bossHp(180, 1, 2) / bossHp(180, 1, 1)).toBeCloseTo(1.1, 3);
    expect(bossHp(180, 1, 3) / bossHp(180, 1, 1)).toBeCloseTo(1.2, 3);
  });

  it('Boss 技能伤害随首领序号与局内时间成长', () => {
    expect(bossSkillDamage(20, 1, 0)).toBe(20);
    expect(bossSkillDamage(20, 1, 600)).toBe(28);
    expect(bossSkillDamage(20, 3, 540)).toBe(34);
    expect(bossSkillDamage(20, 3, 540)).toBeGreaterThan(bossSkillDamage(20, 1, 540));
  });

  it('Boss 存活 45 / 75 秒逐级进入狂暴', () => {
    expect(bossEnrageTier(44)).toBe(0);
    expect(bossEnrageTier(45)).toBe(1);
    expect(bossEnrageTier(74)).toBe(1);
    expect(bossEnrageTier(75)).toBe(2);
  });

  it('血量跌破 66% / 33% 逐级进入狂怒，最多两段', () => {
    expect(nextBossPhase(1, 0)).toBe(0);
    expect(nextBossPhase(0.66, 0)).toBe(1);
    expect(nextBossPhase(0.4, 1)).toBe(1);
    expect(nextBossPhase(0.33, 1)).toBe(2);
    expect(nextBossPhase(0.1, 2)).toBe(2);
  });
});

describe('跨局威胁', () => {
  it('每 3 局升 1 级，封顶 10 级', () => {
    expect(threatLevel(0)).toBe(0);
    expect(threatLevel(2)).toBe(0);
    expect(threatLevel(3)).toBe(1);
    expect(threatLevel(29)).toBe(9);
    expect(threatLevel(30)).toBe(10);
    expect(threatLevel(999)).toBe(10);
  });

  it('威胁等级越高，敌人越强且金币经验收益越高', () => {
    expect(threatScaling(0)).toEqual({ hp: 1, speed: 1, dmg: 1, coin: 1, xp: 1 });
    const max = threatScaling(10);
    expect(max.hp).toBeCloseTo(2);
    expect(max.speed).toBeCloseTo(1);
    expect(max.dmg).toBeCloseTo(2);
    expect(max.coin).toBeCloseTo(2);
    expect(max.xp).toBeCloseTo(1.5);
  });

  it('威胁只加生命与伤害：任何等级都不提高敌人移速', () => {
    for (let lv = 0; lv <= 10; lv++) expect(threatScaling(lv).speed).toBe(1);
  });
});

describe('重抽价格', () => {
  it('每 5 级跳一档 +12，封顶 132', () => {
    expect(rerollCost(1)).toBe(8);
    expect(rerollCost(5)).toBe(8);
    expect(rerollCost(6)).toBe(20);
    expect(rerollCost(10)).toBe(20);
    expect(rerollCost(11)).toBe(32);
    expect(rerollCost(20)).toBe(44);
    expect(rerollCost(60)).toBe(132);
    expect(rerollCost(999)).toBe(132);
  });
});

describe('精英词缀概率', () => {
  it('开局 30%，10 分钟 85%，之后不再提高', () => {
    expect(eliteAffixChance(0)).toBeCloseTo(0.3);
    expect(eliteAffixChance(300)).toBeCloseTo(0.575);
    expect(eliteAffixChance(600)).toBeCloseTo(0.85);
    expect(eliteAffixChance(900)).toBeCloseTo(0.85);
    // 始终留有白板精英的可能，不会变成必带
    expect(eliteAffixChance(600)).toBeLessThan(1);
  });
});

describe('武器升级轨', () => {
  const def: WeaponDef = {
    id: 'x',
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

  it('满级特效按已打满的轨数计数', () => {
    expect(maxedTracks(def, [0, 0, 0])).toBe(0);
    expect(maxedTracks(def, [3, 1, 1])).toBe(1);
    expect(maxedTracks(def, [4, 1, 1])).toBe(2);
    expect(maxedTracks(def, [4, 1, 2])).toBe(3);
  });
});

describe('连锁闪电跳数衰减', () => {
  it('每跳在上跳基础上 ×0.8，不再有 45% 的伤害保底', () => {
    expect(chainHopMul(0)).toBe(1);
    expect(chainHopMul(1)).toBeCloseTo(0.8, 5);
    expect(chainHopMul(3)).toBeCloseTo(0.512, 5);
    expect(chainHopMul(11)).toBeLessThan(0.1);
  });

  it('11 跳总倍率收敛到 5 倍以内（旧的线性衰减会到 7.2 倍）', () => {
    let sum = 0;
    for (let hop = 0; hop <= 11; hop++) sum += chainHopMul(hop);
    expect(sum).toBeLessThan(5);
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
    });
    expect(lv.dmg).toBe(15);
    expect(lv.cd).toBeCloseTo(0.8);
    expect(lv.range).toBeCloseTo(120);
    expect(lv.count).toBe(3);
    expect(lv.pierce).toBe(3);
    expect(lv.slow).toBe(0.9);
    expect(lv.aoe).toBe(50);
    expect(lv.speed).toBe(200);
  });
});
