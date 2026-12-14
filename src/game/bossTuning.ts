import bossJson from '../data/boss-skills.json';
import { fail, numListOf, numOf, objOf } from './dataUtils';

/**
 * 首领数值表：全部数值来自 boss-skills.json，本文件只做逐字段校验与类型收窄。
 * constants.ts 以扁平常量名再导出，调用点无需感知分组结构。
 */

/** 读取一组纯数字字段：键名固定，缺项或非数字都会在启动时报错 */
function numGroup<K extends string>(
  raw: unknown,
  path: string,
  keys: readonly K[]
): Record<K, number> {
  const o = objOf(raw, path);
  const out = {} as Record<K, number>;
  for (const key of keys) out[key] = numOf(o, key, path);
  return out;
}

function positive(values: Record<string, number>, path: string): void {
  for (const [key, value] of Object.entries(values)) {
    if (value <= 0) fail(`${path}.${key}`, '必须大于 0');
  }
}

function parseBoss(raw: unknown) {
  const root = objOf(raw, 'bossSkills');
  const timeline = objOf(root.timeline, 'bossSkills.timeline');

  const body = numGroup(root.body, 'bossSkills.body', [
    'size',
    'baseHp',
    'hpPerMin',
    'spawnRateMul',
  ] as const);
  const damage = numGroup(root.damage, 'bossSkills.damage', ['skillPerBoss', 'skillPerMin'] as const);
  const chase = numGroup(root.chase, 'bossSkills.chase', [
    'near',
    'far',
    'minMul',
    'maxMul',
    'farPerBoss',
  ] as const);
  const move = numGroup(root.move, 'bossSkills.move', ['windupMul', 'slowFloor'] as const);
  const contact = numGroup(root.contact, 'bossSkills.contact', ['dmg', 'cd'] as const);
  const bolt = numGroup(root.bolt, 'bossSkills.bolt', ['interval', 'speedMul', 'dmg'] as const);
  const enrage = numGroup(root.enrage, 'bossSkills.enrage', [
    'time1',
    'time2',
    'speed',
    'cd',
  ] as const);
  const slam = numGroup(root.slam, 'bossSkills.slam', ['radius', 'cd', 'dmg'] as const);
  const charge = numGroup(root.charge, 'bossSkills.charge', [
    'windup',
    'time',
    'speedMul',
    'dmg',
    'cd',
    'chainRange',
    'chainWindup',
    'chainDmgMul',
  ] as const);
  const ring = numGroup(root.ring, 'bossSkills.ring', [
    'windup',
    'cd',
    'count',
    'dmg',
    'speedMul',
  ] as const);
  const fan = numGroup(root.fan, 'bossSkills.fan', [
    'windup',
    'cd',
    'dmg',
    'count',
    'step',
    'speedMul',
  ] as const);
  const rift = numGroup(root.rift, 'bossSkills.rift', [
    'windup',
    'cd',
    'count',
    'minR',
    'maxR',
    'radius',
    'dmg',
    'delay',
  ] as const);
  const meteor = numGroup(root.meteor, 'bossSkills.meteor', [
    'windup',
    'cd',
    'waves',
    'perWave',
    'waveGap',
    'minR',
    'maxR',
    'radius',
    'dmg',
    'gap',
  ] as const);
  const sweep = numGroup(root.sweep, 'bossSkills.sweep', [
    'windup',
    'cd',
    'time',
    'beams',
    'len',
    'speed',
    'lit',
    'dark',
    'dmg',
    'hitCd',
    'halfWidth',
  ] as const);
  const terrain = numGroup(root.terrain, 'bossSkills.terrain', [
    'windup',
    'cd',
    'dmgPerBoss',
    'sizePerBoss',
    'ultPerBoss',
    'ultCdPerThreat',
    'eventResumeGap',
  ] as const);
  const soul = numGroup(root.soul, 'bossSkills.soul', [
    'windup',
    'cd',
    'count',
    'speedMul',
    'turn',
    'life',
    'dmg',
  ] as const);
  const phantom = numGroup(root.phantom, 'bossSkills.phantom', [
    'windup',
    'cd',
    'count',
    'ring',
    'fan',
    'step',
    'speedMul',
    'dmg',
  ] as const);
  const twin = numGroup(root.twin, 'bossSkills.twin', [
    'windup',
    'cd',
    'duration',
    'minDist',
    'maxDist',
    'sideDist',
    'contactMul',
    'atkInterval',
    'atkMul',
    'switchChance',
    'warn',
    'landCd',
  ] as const);

  const times = numListOf(timeline.times, 'bossSkills.timeline.times', 1);
  const rageHp = numListOf(root.rageHp, 'bossSkills.rageHp', 1);
  const bigLock = numOf(root, 'bigLock', 'bossSkills');

  // 关键约束：倍率必须大于 1、区间不能倒置、阶段阈值必须递减
  positive(body, 'bossSkills.body');
  positive(slam, 'bossSkills.slam');
  if (body.hpPerMin <= 1) fail('bossSkills.body.hpPerMin', '必须大于 1');
  if (body.spawnRateMul <= 0) fail('bossSkills.body.spawnRateMul', '必须大于 0');
  if (chase.far <= chase.near) fail('bossSkills.chase.far', '必须大于 near');
  if (chase.maxMul <= chase.minMul) fail('bossSkills.chase.maxMul', '必须大于 minMul');
  if (charge.speedMul <= 1) fail('bossSkills.charge.speedMul', '必须大于 1');
  if (rift.maxR <= rift.minR) fail('bossSkills.rift.maxR', '必须大于 minR');
  if (meteor.maxR <= meteor.minR) fail('bossSkills.meteor.maxR', '必须大于 minR');
  if (sweep.lit <= 0 || sweep.dark <= 0) fail('bossSkills.sweep', '光束明暗段长度必须大于 0');
  if (terrain.ultPerBoss < 1) fail('bossSkills.terrain.ultPerBoss', '必须不小于 1');
  if (bigLock <= 0) fail('bossSkills.bigLock', '必须大于 0');
  for (const value of times) {
    if (value <= 0) fail('bossSkills.timeline.times', '首领时间点必须大于 0');
  }
  for (let i = 1; i < rageHp.length; i++) {
    if (rageHp[i] >= rageHp[i - 1]) fail(`bossSkills.rageHp[${i}]`, '必须低于上一阶段阈值');
  }

  return {
    timeline: { times, endlessInterval: numOf(timeline, 'endlessInterval', 'bossSkills.timeline') },
    body,
    damage,
    chase,
    move,
    contact,
    bolt,
    enrage,
    slam,
    rageHp,
    charge,
    ring,
    fan,
    rift,
    meteor,
    sweep,
    bigLock,
    terrain,
    soul,
    phantom,
    twin,
  };
}

export type BossTuning = ReturnType<typeof parseBoss>;

export const BOSS: BossTuning = parseBoss(bossJson);

/** 数字数组字段在常量层需要可变数组时复制一份，避免调用点改到共享数据 */
export const bossTimes = (): number[] => [...BOSS.timeline.times];
export const bossRageHp = (): number[] => [...BOSS.rageHp];
