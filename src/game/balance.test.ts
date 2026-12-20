import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_LOG_ENTRIES,
  analyzeRun,
  averageKillRate,
  killRate,
  killTimeline,
  loadBalanceLog,
  saveBalanceEntry,
  sortWeapons,
  weaponDpsList,
  weaponSamples,
  weaponScore,
  weaponStrength,
} from './balance';
import type { BalanceEntry, WeaponSample } from './balance';

const weapon = (over: Partial<WeaponSample> = {}): WeaponSample => ({
  id: 'dagger',
  name: '飞刀',
  icon: '刀',
  dmg: 1000,
  time: 100,
  score: 4,
  cards: 0,
  evolved: false,
  ...over,
});

const entry = (rate: number): BalanceEntry => ({
  at: 0,
  time: 60,
  kills: rate,
  killRate: rate,
  killTimeline: [rate],
  weapons: [],
  advices: [],
});

describe('武器 DPS', () => {
  it('伤害 ÷ 使用时间，使用时间为 0 时按 1 秒兜底', () => {
    const list = weaponDpsList([weapon(), weapon({ id: 'ballista', dmg: 500, time: 0 })]);
    const ballista = list.find((w) => w.id === 'ballista');
    expect(ballista?.dps).toBe(500);
    expect(list.find((w) => w.id === 'dagger')?.dps).toBe(10);
  });

  it('按 DPS 从高到低排序，负伤害归零', () => {
    const list = weaponDpsList([
      weapon({ id: 'a', dmg: 1000, time: 100 }),
      weapon({ id: 'b', dmg: 900, time: 10 }),
      weapon({ id: 'c', dmg: -5 }),
    ]);
    // b 总伤害更低但 DPS 更高，仍排在第一位
    expect(list.map((w) => w.id)).toEqual(['b', 'a', 'c']);
    expect(list[2].dmg).toBe(0);
  });

  it('有效升级分数：初始 4 分，每级 +1，进化 +2', () => {
    expect(weaponScore([0, 0, 0], false)).toBe(4);
    expect(weaponScore([2, 1, 0], false)).toBe(7);
    expect(weaponScore([4, 4, 4], true)).toBe(18);
    expect(weaponScore([-1, 2], false)).toBe(6);
  });
});

describe('每分钟清怪速率', () => {
  it('按存活时长折算每分钟击杀', () => {
    expect(killRate(120, 60)).toBe(120);
    expect(killRate(60, 120)).toBe(30);
    expect(killRate(10, 0)).toBe(0);
    expect(killRate(0, 60)).toBe(0);
  });

  it('补齐末尾没有击杀的分钟，缺失段按 0 展示', () => {
    expect(killTimeline([10, 20], 180)).toEqual([10, 20, 0]);
    expect(killTimeline([], 30)).toEqual([0]);
    expect(killTimeline([5, 5, 5, 5], 130)).toEqual([5, 5, 5]);
  });
});

describe('武器统计样本', () => {
  const def = { id: 'dagger', icon: '刀', name: '飞刀' };

  it('未进化武器：按升级轨换算评分与升级总量，名称用原武器名', () => {
    const [row] = weaponSamples([{ def, dealt: 1200, time: 60, trackLv: [2, 1, 0] }]);
    expect(row).toEqual({
      id: 'dagger',
      icon: '刀',
      name: '飞刀',
      dmg: 1200,
      time: 60,
      score: 7,
      cards: 3,
      evolved: false,
    });
  });

  it('已进化武器：展示进化名，评分额外 +2，进化标记为真', () => {
    const [row] = weaponSamples([{ def, evoName: '千刃风暴', dealt: 900, time: 30, trackLv: [4, 4, 0] }]);
    expect(row).toEqual({
      id: 'dagger',
      icon: '刀',
      name: '千刃风暴',
      dmg: 900,
      time: 30,
      score: 14,
      cards: 8,
      evolved: true,
    });
  });
});

describe('平衡性建议', () => {
  it('DPS 显著高于 / 低于队伍平均时分别给出削弱与加强建议', () => {
    const report = analyzeRun({
      time: 120,
      kills: 120,
      killsByMinute: [60, 60],
      weapons: [
        weapon({ id: 'a', name: '火球', dmg: 30000, time: 100 }),
        weapon({ id: 'b', name: '飞刀', dmg: 10000, time: 100 }),
      ],
    });
    const nerf = report.advices.find((a) => a.tone === 'nerf');
    const buff = report.advices.find((a) => a.tone === 'buff');
    expect(nerf?.text).toContain('火球');
    expect(buff?.text).toContain('飞刀');
  });

  it('输出均衡且没有历史记录时给出「无需调整」', () => {
    const report = analyzeRun({
      time: 120,
      kills: 120,
      killsByMinute: [60, 60],
      weapons: [weapon({ id: 'a', dmg: 10000 }), weapon({ id: 'b', dmg: 10000 })],
    });
    expect(report.advices).toHaveLength(1);
    expect(report.advices[0].tone).toBe('ok');
  });

  it('上场时间过短的武器提示样本不足', () => {
    const report = analyzeRun({
      time: 300,
      kills: 100,
      killsByMinute: [20, 20, 20, 20, 20],
      weapons: [weapon({ id: 'a', dmg: 5000, time: 300 }), weapon({ id: 'b', dmg: 400, time: 30 })],
    });
    const info = report.advices.find((a) => a.tone === 'info');
    expect(info?.text).toContain('上场 30 秒');
  });

  it('清怪速率明显高于历史均值时给出节奏建议', () => {
    const report = analyzeRun({ time: 60, kills: 200, killsByMinute: [200], weapons: [weapon()] }, [
      entry(100),
      entry(100),
    ]);
    const pace = report.advices.find((a) => a.tone === 'pace');
    expect(pace?.text).toContain('高于');
    expect(pace?.text).toContain('200');
  });

  it('开局到收尾清怪速率明显下滑时提示后期压力', () => {
    const report = analyzeRun({
      time: 300,
      kills: 220,
      killsByMinute: [60, 60, 60, 20, 20],
      weapons: [weapon({ time: 300 })],
    });
    expect(report.advices.some((a) => a.text.includes('后期压力偏高'))).toBe(true);
  });
});

describe('武器强度', () => {
  it('强度 = DPS ÷ 评分，评分至少按 1 兜底', () => {
    expect(weaponStrength(20, 8)).toBeCloseTo(2.5, 5);
    expect(weaponStrength(20, 0)).toBe(20);
  });

  it('DPS 与强度随评分一起结算，保留升级总量', () => {
    const [row] = weaponDpsList([weapon({ dmg: 2000, time: 100, score: 8, cards: 8, evolved: true })]);
    expect(row.dps).toBe(20);
    expect(row.cards).toBe(8);
    expect(row.score).toBe(8);
    expect(row.strength).toBeCloseTo(20 / 8, 5);
  });

  it('四种口径各自从高到低排序，同值用总伤害兜底', () => {
    const list = weaponDpsList([
      weapon({ id: 'a', dmg: 3000, time: 100, cards: 0, score: 4 }),
      weapon({ id: 'b', dmg: 1000, time: 25, cards: 12, score: 10 }),
      weapon({ id: 'c', dmg: 1000, time: 100, cards: 4, score: 4 }),
    ]);
    expect(sortWeapons(list, 'dmg').map((w) => w.id)).toEqual(['a', 'b', 'c']);
    expect(sortWeapons(list, 'dps').map((w) => w.id)).toEqual(['b', 'a', 'c']);
    expect(sortWeapons(list, 'cards').map((w) => w.id)).toEqual(['b', 'c', 'a']);
    expect(sortWeapons(list, 'strength').map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('平衡记录存档', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string): string | null => store.get(k) ?? null,
        setItem: (k: string, v: string): void => void store.set(k, v),
        removeItem: (k: string): void => void store.delete(k),
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage');
  });

  it('追加记录并计算历史平均速率', () => {
    saveBalanceEntry(entry(60));
    const log = saveBalanceEntry(entry(120));
    expect(log).toHaveLength(2);
    expect(loadBalanceLog()).toHaveLength(2);
    expect(averageKillRate(log)).toBe(90);
  });

  it('只保留最近 20 局，损坏存档静默降级', () => {
    for (let i = 0; i < MAX_LOG_ENTRIES + 5; i++) saveBalanceEntry(entry(10 + i));
    const log = loadBalanceLog();
    expect(log).toHaveLength(MAX_LOG_ENTRIES);
    expect(log[log.length - 1].killRate).toBe(10 + MAX_LOG_ENTRIES + 4);

    store.set('bulletswarm.balance.v1', '{oops');
    expect(loadBalanceLog()).toEqual([]);
  });

  it('过滤嵌套字段损坏的记录，合法记录照常保留', () => {
    const valid = {
      ...entry(60),
      weapons: weaponDpsList([weapon()]),
      advices: [{ tone: 'ok', text: '均衡' }],
    };
    const brokenWeapon = { ...entry(50), weapons: [{ id: 'dagger' }] };
    const brokenAdvice = { ...entry(40), advices: [{ tone: 'ok' }] };
    store.set('bulletswarm.balance.v1', JSON.stringify([valid, brokenWeapon, brokenAdvice]));
    const log = loadBalanceLog();
    expect(log).toHaveLength(1);
    expect(log[0].killRate).toBe(60);
  });
});
