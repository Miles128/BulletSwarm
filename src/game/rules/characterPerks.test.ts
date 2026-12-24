import { describe, expect, it } from 'vitest';
import { CHARACTER_BY_ID, CHARACTERS } from '../config';
import { parseCharacterPerk } from '../config/meta';
import {
  chainTargetList,
  circleOverlap,
  createPerkClock,
  fanAngles,
  nearestTargetIndex,
  perkDamageScale,
  ringAngles,
  shouldTriggerEmber,
  stepPerkProj,
  strikePoints,
  strongestTargetIndex,
  tickPerkClock,
} from './characterPerks';
import type { PerkProjMotion, PerkTarget } from './characterPerks';

const target = (x: number, y: number, hp = 100, kind = 'slime'): PerkTarget => ({ x, y, hp, kind });

describe('角色专属机制配置', () => {
  it('全部 9 名角色都配置了专属机制且通过启动校验', () => {
    expect(CHARACTERS.length).toBe(9);
    for (const c of CHARACTERS) {
      expect(c.perk, `${c.id} 缺少专属机制`).toBeDefined();
      expect(c.perk?.title.length).toBeGreaterThan(0);
      expect(c.perk?.desc.length).toBeGreaterThan(0);
    }
  });

  it('配置校验拒绝非正参数、超范围概率与未知类型', () => {
    const base = { title: '测试', desc: '测试说明' };
    expect(() =>
      parseCharacterPerk(
        { ...base, kind: 'fanVolley', interval: 0, count: 3, spread: 0.3, damage: 10, speed: 100, pierce: 1 },
        't'
      )
    ).toThrow();
    expect(() =>
      parseCharacterPerk({ ...base, kind: 'emberBlast', chance: 1.2, cooldown: 0.2, radius: 90, damage: 10 }, 't')
    ).toThrow();
    expect(() => parseCharacterPerk({ ...base, kind: 'unknownKind' }, 't')).toThrow();
  });
});

describe('角色专属机制纯规则', () => {
  it('初始冷却提前于常规间隔，tick 原地递减且不为负', () => {
    const perk = CHARACTER_BY_ID.get('ranger')!.perk!;
    if (perk.kind !== 'fanVolley') throw new Error('ranger perk 类型不符');
    const clock = createPerkClock(perk);
    expect(clock.cd).toBeCloseTo(perk.interval * 0.35);
    tickPerkClock(clock, clock.cd + 5);
    expect(clock.cd).toBe(0);
  });

  it('扇形角度围绕中心角对称分布，单发时正对目标', () => {
    const angles = fanAngles(1.0, 3, 0.4);
    expect(angles).toHaveLength(3);
    expect(angles[1]).toBeCloseTo(1.0);
    expect(angles[0]).toBeCloseTo(0.8);
    expect(angles[2]).toBeCloseTo(1.2);
    expect(fanAngles(0.7, 1, 0.5)).toEqual([0.7]);
    expect(ringAngles(4)).toHaveLength(4);
  });

  it('伤害成长倍率随存活时间递增', () => {
    expect(perkDamageScale(0)).toBe(1);
    expect(perkDamageScale(90)).toBeCloseTo(2);
    expect(perkDamageScale(300)).toBeGreaterThan(perkDamageScale(120));
  });

  it('最近目标忽略死亡与超范围敌人；最强目标优先首领再精英', () => {
    const list = [
      { ...target(10, 0, 0), id: 1 }, // 死怪
      target(2000, 0), // 超范围
      { ...target(60, 0), kind: 'slime' },
      { ...target(80, 0), kind: 'boss' },
      { ...target(70, 0), kind: 'elite' },
    ];
    const near = nearestTargetIndex(list, 0, 0, 500);
    expect(near).toBe(2); // 死怪不算，slime 60 最近
    const strong = strongestTargetIndex(list, 0, 0, 500);
    expect(strong).toBe(3); // boss 优先级最高
    expect(nearestTargetIndex(list, 0, 0, 5)).toBe(-1);
  });

  it('连锁闪电不重复命中同一目标、不跳出弹射范围且不超次数', () => {
    const list = [target(0, 0), target(100, 0), target(200, 0), target(900, 0)];
    const chain = chainTargetList(list, list[0], 5, 160);
    expect(chain).toEqual([list[0], list[1], list[2]]);
    // 跳不出第二跳时链长停在 1
    expect(chainTargetList(list, list[0], 5, 50)).toHaveLength(1);
  });

  it('空袭落点数量满足且优先取范围内怪点，空场时给兜底环形点', () => {
    const list = [target(50, 0), target(80, 0), target(-60, 30)];
    const pts = strikePoints(list, 0, 0, 300, 2, 40, () => 0.42);
    expect(pts).toHaveLength(2);
    for (const p of pts) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(300);
    const fallback = strikePoints([], 100, 100, 300, 3, 100, () => 0.1);
    expect(fallback).toHaveLength(3);
  });

  it('特技弹体：直线推进；回旋镖去程结束后折返并在回到玩家身边时回收', () => {
    const linear: PerkProjMotion = {
      x: 0,
      y: 0,
      vx: 100,
      vy: 0,
      life: 1,
      angle: 0,
      speed: 100,
      boomerang: false,
      flyTime: 1,
      returning: false,
    };
    stepPerkProj(linear, 0.5, { x: 0, y: 0 });
    expect(linear.x).toBeCloseTo(50);

    const b: PerkProjMotion = {
      x: 0,
      y: 0,
      vx: 100,
      vy: 0,
      life: 0.1,
      angle: 0,
      speed: 100,
      boomerang: true,
      flyTime: 0.1,
      returning: false,
    };
    const justReturned = stepPerkProj(b, 0.2, { x: -100, y: 0 });
    expect(justReturned).toBe(true);
    expect(b.returning).toBe(true);
    expect(b.life).toBeGreaterThan(0);
    // 玩家在很近的位置：下一步即触发回收寿命归零
    stepPerkProj(b, 0.01, { x: b.x + 10, y: b.y });
    expect(b.life).toBe(0);
  });

  it('余烬爆燃受节流冷却与概率双重约束，圆相交判定准确', () => {
    expect(shouldTriggerEmber(0.5, 0.1, 0)).toBe(false);
    expect(shouldTriggerEmber(0.5, 0, 0.49)).toBe(true);
    expect(shouldTriggerEmber(0.5, 0, 0.5)).toBe(false);
    expect(circleOverlap(0, 0, 10, 18, 0, 10)).toBe(true);
    expect(circleOverlap(0, 0, 10, 22, 0, 10)).toBe(false);
  });
});
