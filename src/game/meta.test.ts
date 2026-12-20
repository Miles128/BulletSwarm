import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  achievementEarned,
  achievementLevel,
  achievementMaxLevel,
  achievementNextReward,
  achievementProgress,
  achievementTotalReward,
  checkLiveAchievements,
  loadMeta,
  recordRun,
} from './meta';
import { ACHIEVEMENTS } from './config';
import { buyMetaUpgrade, metaLevel, metaUpgradeCost } from './metaUpgrades';
import { META_UPGRADE_BY_ID } from './config';
import type { RunResult } from './meta';

/** 用内存表顶替 localStorage，覆盖存档迁移、结算结转与购买逻辑 */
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

const KEY = 'bulletswarm.meta.v1';

const result = (coins: number, bossKills = 0, xp = 0, time = 60): RunResult => ({
  time,
  kills: 10,
  coins,
  maxCombo: 5,
  bossKills,
  xp,
  victory: false,
  level: 1,
  evolvedWeaponIds: [],
  curses: 0,
  revives: 0,
  ultUses: 0,
  noHitTime: time,
  healed: 0,
  weaponDamage: {},
});

describe('元进度存档', () => {
  it('旧存档只有 coins 时迁移为累计金币，钱包从 0 开始', () => {
    store.set(KEY, JSON.stringify({ coins: 123, runs: 4, achievements: ['veteran_path'] }));
    const meta = loadMeta();
    expect(meta.lifetimeCoins).toBe(123);
    expect(meta.wallet).toBe(0);
    expect(meta.upgrades).toEqual({});
    expect(meta.runs).toBe(4);
    // 旧存档没有 threatPoints：按已累计局数补齐，现有威胁等级不倒退
    expect(meta.threatPoints).toBe(40);
    expect(meta.threatXpRemainder).toBe(0);
  });

  it('威胁进度按本局原始经验折算，余数跨局累计，含保底且单局不封顶', () => {
    // 250 经验 = 1 点；不足 1 点且存活不满 2 分钟：不累计，但余数保留到下一局
    const first = recordRun(result(10, 0, 100));
    expect(first.meta.threatPoints).toBe(0);
    expect(first.meta.threatXpRemainder).toBe(100);
    // 下一局 150 经验与上局余数凑满 250：+1 点
    const second = recordRun(result(10, 0, 150));
    expect(second.meta.threatPoints).toBe(1);
    expect(second.meta.threatXpRemainder).toBe(0);
    // 存活满 2 分钟但经验不足 1 点：保底 +1 点，经验余数照常保留
    const third = recordRun(result(10, 0, 100, 120));
    expect(third.meta.threatPoints).toBe(2);
    expect(third.meta.threatXpRemainder).toBe(100);
    // 单局不封顶：30000 经验 + 上局余数直接折算 120 点
    const longRun = recordRun(result(10, 0, 30_000));
    expect(longRun.meta.runs).toBe(4);
    expect(longRun.meta.threatPoints).toBe(122);
    expect(longRun.meta.threatXpRemainder).toBe(100);
  });

  it('结算：累计金币只增不减，钱包收本局剩余金币的 50% 与成就奖励', () => {
    // 预置 9990 累计击杀，本局 10 杀刚好触发「尸山血海」第一层，额外 +2000 金币进钱包
    const seeded = loadMeta();
    seeded.totalKills = 9990;
    store.set(KEY, JSON.stringify(seeded));
    const { meta, carry, unlocked } = recordRun(result(101));
    expect(unlocked.map((a) => a.id)).toContain('kills_chain');
    expect(carry).toBe(50);
    expect(meta.lifetimeCoins).toBe(101);
    expect(meta.wallet).toBe(2050);
    // 第二局继续累加，不会覆盖；成就已解锁不会重复发奖
    const second = recordRun(result(30));
    expect(second.carry).toBe(15);
    expect(second.meta.lifetimeCoins).toBe(131);
    expect(second.meta.wallet).toBe(2065);
    expect(second.unlocked).toHaveLength(0);
  });
});

describe('成就系统', () => {
  it('成就奖励只发放一次，并且直接进钱包', () => {
    // 预置 9 局，本局结算刚好达到 10 局，触发「征战之路」第一层
    const seeded = loadMeta();
    seeded.runs = 9;
    store.set(KEY, JSON.stringify(seeded));
    const first = recordRun(result(0));
    expect(first.unlocked.map((a) => a.id)).toEqual(['veteran_path']);
    expect(first.meta.wallet).toBe(2000);
    expect(achievementEarned(first.meta)).toBe(2000);
    const second = recordRun(result(0));
    expect(second.meta.wallet).toBe(2000);
    expect(second.unlocked).toHaveLength(0);
  });

  it('单局统计取历史最佳并累计复活 / 大招次数', () => {
    const { meta, unlocked } = recordRun({
      ...result(0, 0, 0, 300),
      level: 30,
      evolvedWeaponIds: ['dagger', 'fireball'],
      curses: 6,
      revives: 2,
      ultUses: 4,
      noHitTime: 200,
    });
    expect(meta.stats.bestLevel).toBe(30);
    expect(meta.stats.bestEvolutions).toBe(2);
    expect(meta.stats.bestCurses).toBe(6);
    expect(meta.stats.bestNoHitTime).toBe(200);
    expect(meta.stats.totalRevives).toBe(2);
    expect(meta.stats.totalUltUses).toBe(4);
    expect([...meta.evolvedWeapons].sort()).toEqual(['dagger', 'fireball']);
    expect(unlocked.map((a) => a.id)).toEqual(
      expect.arrayContaining(['build_chain', 'curse_chain', 'super_dagger', 'super_fireball'])
    );
  });

  it('无伤通关只在整局未受伤且胜利时累计', () => {
    const perfect = recordRun({ ...result(0, 0, 0, 300), victory: true, noHitTime: 300 });
    expect(perfect.meta.stats.flawlessWins).toBe(1);
    expect(perfect.unlocked.map((a) => a.id)).toContain('flawless_chain');
    const hurt = recordRun({ ...result(0, 0, 0, 300), victory: true, noHitTime: 10 });
    expect(hurt.meta.stats.flawlessWins).toBe(1);
  });

  it('局内实时解锁：达成即发奖，未结算的局数口径不提前解锁', () => {
    // 预置 9 局；本局等级已到 30 → 当场解锁「构筑巅峰」第一层，局数类不提前解锁
    const seeded = loadMeta();
    seeded.runs = 9;
    store.set(KEY, JSON.stringify(seeded));
    const live = checkLiveAchievements({ ...result(0, 0, 0, 730), kills: 0, noHitTime: 0, level: 30 });
    expect(live.map((a) => a.id)).toEqual(['build_chain']);
    const saved = loadMeta();
    expect(saved.achievements).toEqual(['build_chain']);
    expect(saved.wallet).toBe(2000);
    // 局数类口径要整局结束才算，局末结算时才补上「征战之路」第一层
    expect(saved.runs).toBe(9);
    expect(saved.bestTime).toBe(0);
    // 重复检查不会重复发奖
    expect(
      checkLiveAchievements({ ...result(0, 0, 0, 730), kills: 0, noHitTime: 0, level: 30 })
    ).toHaveLength(0);
    const settled = recordRun({ ...result(0, 0, 0, 730), noHitTime: 0, level: 30 });
    expect(settled.unlocked.map((a) => a.id)).toEqual(['veteran_path']);
    expect(settled.meta.wallet).toBe(4000);
  });

  it('局内实时解锁：累计击杀按存档 + 本局进度判定', () => {
    const meta = loadMeta();
    meta.totalKills = 9990;
    store.set(KEY, JSON.stringify(meta));
    const live = checkLiveAchievements({ ...result(0, 0, 0, 10), kills: 15 });
    expect(live.map((a) => a.id)).toContain('kills_chain');
  });

  it('旧存档没有 stats / evolvedWeapons 时兜底为 0，进度按累计值推进', () => {
    store.set(
      KEY,
      JSON.stringify({
        coins: 10,
        achievements: ['combo_chain'],
        achievementLevels: { combo_chain: 2 },
      })
    );
    const meta = loadMeta();
    expect(meta.stats.bestLevel).toBe(0);
    expect(meta.evolvedWeapons).toEqual([]);
    expect(meta.achievements).toEqual(['combo_chain']);
    // 前两层奖励 2000 + 4000
    expect(achievementEarned(meta)).toBe(6000);
    const def = ACHIEVEMENTS.find((a) => a.id === 'kills_chain');
    expect(def).toBeDefined();
    if (!def) return;
    expect(achievementProgress(def, meta)).toBe(0);
    // 本局击杀 10 个：进度推进到 10，但未达 10000
    store.set(KEY, JSON.stringify(meta));
    expect(achievementProgress(def, recordRun(result(0)).meta)).toBe(10);
  });

  it('混合口径成就按各层自己的口径推进', () => {
    const seeded = loadMeta();
    seeded.runs = 99;
    seeded.wins = 5;
    store.set(KEY, JSON.stringify(seeded));
    const { meta, unlocked } = recordRun(result(0));
    // 从零开始补到 100 局：Lv1（10 局）、Lv2（5 胜）、Lv3（100 局）一次结算
    expect(meta.runs).toBe(100);
    const veteran = unlocked.filter((a) => a.id === 'veteran_path');
    expect(veteran.map((a) => a.name)).toEqual(['十战老兵', '常胜将军', '百战余生']);
    expect(meta.achievementLevels.veteran_path).toBe(3);
  });

  it('多级成就一次跨过两层时逐层发奖并记录层级', () => {
    // 20 万金币一次越过 10 万 / 20 万两道门槛
    const { meta, unlocked } = recordRun(result(200_000));
    const coinLevels = unlocked.filter((a) => a.id === 'coins_wealth');
    expect(coinLevels.map((a) => a.name)).toEqual(['金币大亨', '富甲一方']);
    expect(coinLevels.map((a) => a.reward)).toEqual([2000, 4000]);
    expect(meta.achievementLevels.coins_wealth).toBe(2);
    expect(meta.wallet).toBe(100_000 + 6000);
    // 下一层奖励按层级递增，已领取的层级不会重复发奖
    const def = ACHIEVEMENTS.find((a) => a.id === 'coins_wealth');
    expect(def).toBeDefined();
    if (!def) return;
    expect(achievementLevel(def, meta)).toBe(2);
    expect(achievementNextReward(def, meta)).toBe(6000);
    const second = recordRun(result(0));
    expect(second.unlocked.some((a) => a.id === 'coins_wealth')).toBe(false);
    expect(second.meta.achievementLevels.coins_wealth).toBe(2);
  });

  it('多级成就封顶后不再发奖，总奖励按层级累加', () => {
    const seeded = loadMeta();
    seeded.lifetimeCoins = 3_199_999;
    store.set(KEY, JSON.stringify(seeded));
    const { meta, unlocked } = recordRun(result(1));
    const coinLevels = unlocked.filter((a) => a.id === 'coins_wealth');
    expect(coinLevels.map((a) => a.reward)).toEqual([2000, 4000, 6000, 8000, 10000, 12000]);
    const def = ACHIEVEMENTS.find((a) => a.id === 'coins_wealth');
    expect(def).toBeDefined();
    if (!def) return;
    expect(achievementLevel(def, meta)).toBe(achievementMaxLevel(def));
    expect(achievementNextReward(def, meta)).toBe(0);
    expect(achievementEarned(meta)).toBe(42_000);
    expect(achievementTotalReward()).toBeGreaterThanOrEqual(42_000);
    // 已满级后再结算同样不再发奖
    const after = recordRun(result(500_000));
    expect(after.unlocked.some((a) => a.id === 'coins_wealth')).toBe(false);
    expect(after.meta.achievementLevels.coins_wealth).toBe(achievementMaxLevel(def));
  });

  it('多级成就层级写入存档后可重新读出', () => {
    const seeded = loadMeta();
    seeded.lifetimeCoins = 400_000;
    store.set(KEY, JSON.stringify(seeded));
    recordRun(result(0));
    const reloaded = loadMeta();
    expect(reloaded.achievementLevels.coins_wealth).toBe(3);
    expect(reloaded.achievements).toContain('coins_wealth');
  });

  it('武器进化、单武伤害与回血写入跨局累计并推进成就', () => {
    const first = recordRun({
      ...result(0),
      evolvedWeaponIds: ['dagger', 'orbit'],
      weaponDamage: { dagger: 120_000, orbit: 300_000 },
      healed: 8000,
      // 超级武器成就会额外发奖，这里只看武器统计
    });
    expect(first.meta.weaponEvolveCounts).toEqual({ dagger: 1, orbit: 1 });
    expect(first.meta.weaponDamage).toEqual({ dagger: 120_000, orbit: 300_000 });
    expect(first.meta.totalHeal).toBe(8000);
    expect(first.unlocked.map((a) => a.id)).toEqual(
      expect.arrayContaining(['weapon_dmg_chain'])
    );
    expect(first.unlocked.map((a) => a.id)).not.toContain('weapon_evo_chain');
    // 第二局：同一把武器再进化一次，累计伤害与回血继续叠加
    const second = recordRun({
      ...result(0),
      evolvedWeaponIds: ['dagger'],
      weaponDamage: { dagger: 500_000 },
      healed: 20_000,
    });
    expect(second.meta.weaponEvolveCounts.dagger).toBe(2);
    expect(second.meta.weaponDamage.dagger).toBe(620_000);
    expect(second.meta.totalHeal).toBe(28_000);
    expect(second.unlocked.map((a) => a.id)).toEqual(
      expect.arrayContaining(['weapon_evo_chain', 'weapon_dmg_chain', 'heal_chain'])
    );
  });

  it('局内实时解锁：单武伤害与回血按存档 + 本局判定', () => {
    const live = checkLiveAchievements({
      ...result(0),
      weaponDamage: { dagger: 250_000 },
      healed: 30_000,
    });
    expect(live.map((a) => a.id)).toEqual(expect.arrayContaining(['weapon_dmg_chain', 'heal_chain']));
  });
});

describe('局外升级购买', () => {
  it('价格按 growth 逐级上涨，满级返回 0', () => {
    const def = META_UPGRADE_BY_ID.get('swift');
    expect(def).toBeDefined();
    if (!def) return;
    expect(metaUpgradeCost(def, 0)).toBe(def.baseCost);
    expect(metaUpgradeCost(def, 1)).toBeGreaterThan(def.baseCost);
    expect(metaUpgradeCost(def, def.max)).toBe(0);
  });

  it('余额充足时扣钱升级，余额不足或满级不生效', () => {
    const vit = META_UPGRADE_BY_ID.get('vitality');
    expect(vit).toBeDefined();
    if (!vit) return;
    const meta = loadMeta();
    meta.wallet = vit.baseCost * 2;
    const bought = buyMetaUpgrade(meta, 'vitality');
    expect(bought).not.toBeNull();
    expect(metaLevel(meta, 'vitality')).toBe(1);
    expect(meta.wallet).toBe(vit.baseCost);

    meta.wallet = 0;
    expect(buyMetaUpgrade(meta, 'edge')).toBeNull();
    expect(metaLevel(meta, 'edge')).toBe(0);

    const undying = META_UPGRADE_BY_ID.get('undying');
    expect(undying).toBeDefined();
    if (!undying) return;
    // 买满后继续购买不再生效
    meta.wallet = 1e9;
    for (let i = 0; i < undying.max; i++) expect(buyMetaUpgrade(meta, 'undying')).not.toBeNull();
    expect(metaLevel(meta, 'undying')).toBe(undying.max);
    expect(buyMetaUpgrade(meta, 'undying')).toBeNull();
  });
});
