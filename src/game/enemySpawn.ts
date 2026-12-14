import type Phaser from 'phaser';
import {
  BOSS_ATK_INTERVAL,
  BOSS_ENDLESS_INTERVAL,
  BOSS_SPAWN_RATE_MUL,
  BOSS_TIMES,
  ENDGAME_CAP,
  ENDGAME_INTERVAL,
  ENDGAME_INTERVAL_MIN,
  ENDGAME_TIME,
  THREAT_SPAWN_RATE,
} from './constants';
import { AFFIX_BY_ID, ENEMY_BY_ID } from './config';
import type { AffixDef, AffixId, EnemyDef, EnemyKindId } from './types';
import type { Enemy } from './entities';
import type { ObjectPool } from './pool';
import {
  eliteAffixChance,
  eliteInterval,
  enemySpawnStats,
  highThreatCap,
  pickEnemyKind,
  rangedPressure,
  sampleSpawnAngle,
  spawnTuning,
} from './rules';
import { sfx } from '../audio/sfx';
import type { EnemyHost } from './enemies';

/** 投弹兽远程参数：缺 lob 时不具备抛射能力，也不需要同屏限流 */
const MORTAR_RANGED = (ENEMY_BY_ID.get('mortar') as EnemyDef | undefined)?.ranged;
/** 法师兽远程参数：缺 ranged 时同屏上限为 0 */
const CASTER_RANGED = (ENEMY_BY_ID.get('caster') as EnemyDef | undefined)?.ranged;

/** 刷怪节奏的计时状态：重开一局时整体清零 */
export interface SpawnState {
  /** 常规刷怪配额累加器 */
  acc: number;
  /** 下一只精英的出场时间 */
  eliteAt: number;
  /** 终局潮累加器与一次性提示标记 */
  endgameAcc: number;
  endgameAnnounced: boolean;
  /** 下一只首领的出场时间与已出场数量 */
  nextBossAt: number;
  bossIdx: number;
}

/** 刷怪模块依赖：敌人列表 / 对象池 / 场景能力由敌人系统注入 */
export interface SpawnEnv {
  enemies: Enemy[];
  pool: ObjectPool<Phaser.GameObjects.Image>;
  host: EnemyHost;
  scene: Phaser.Scene;
  state: SpawnState;
  getBoss: () => Enemy | null;
  setBoss: (e: Enemy) => void;
  /** 按怪种取首次攻击 / 蓄力的随机初值 */
  initialCastT: (kind: EnemyKindId) => number;
}

export function spawnEnemies(env: SpawnEnv, dt: number): void {
  const elapsed = env.host.elapsed();
  const threat = env.host.threatLevel();
  // 威胁等级同时抬高开局与后期刷怪速度，并放宽后期同屏上限
  const { interval, cap } = spawnTuning(elapsed, threat);
  // Boss 存活期间常规刷怪减半，把注意力留给首领战
  const step = env.getBoss() ? interval / BOSS_SPAWN_RATE_MUL : interval;
  env.state.acc += dt;
  let guard = 0;
  while (env.state.acc >= step && guard++ < 4) {
    env.state.acc -= step;
    if (env.enemies.length >= cap) break;
    let kind = pickEnemyKind(elapsed, threat);
    // 远程怪同屏有上限，超出时退回史莱姆，避免后期弹幕过载
    if (kind === 'caster' && countKind(env, 'caster') >= casterLimit(env, elapsed)) kind = 'slime';
    if (kind === 'mortar' && MORTAR_RANGED && countKind(env, 'mortar') >= MORTAR_RANGED.maxCasters) {
      kind = 'slime';
    }
    spawnBiased(env, gateHighThreat(env, kind, cap, false), elapsed);
  }
  // 满员时不再囤积刷怪配额，避免清出一个空位就被瞬间补满（单帧最多补 4 只）
  env.state.acc = Math.min(env.state.acc, step);
  if (elapsed >= env.state.eliteAt) {
    spawnEnemy(env, 'tank', true);
    // 精英出现间隔随时间缩短，威胁等级再额外压缩
    env.state.eliteAt += eliteInterval(elapsed, threat);
  }
  spawnEndgame(env, dt, elapsed, cap);
}

/** 终局潮：9 分钟起持续额外刷怪，间隔随时间收紧，无尽阶段同样生效 */
export function spawnEndgame(env: SpawnEnv, dt: number, elapsed: number, cap: number): void {
  if (elapsed < ENDGAME_TIME) return;
  if (!env.state.endgameAnnounced) {
    env.state.endgameAnnounced = true;
    env.host.banner('终局 · 无尽潮', '坚持到最后即可获胜');
    sfx.play('warning');
  }
  const k = Math.min(1, (elapsed - ENDGAME_TIME) / 60);
  // 终局潮同样吃威胁的刷怪倍率，后期压力不会因为常规刷怪封顶而停滞
  const rateMul = 1 + env.host.threatLevel() * THREAT_SPAWN_RATE;
  const base = (ENDGAME_INTERVAL + (ENDGAME_INTERVAL_MIN - ENDGAME_INTERVAL) * k) / rateMul;
  // 终局潮同样受 Boss 存活减速影响
  const interval = env.getBoss() ? base / BOSS_SPAWN_RATE_MUL : base;
  env.state.endgameAcc += dt;
  let guard = 0;
  // 普通刷怪可能已经贴住 340 上限，终局潮单独放宽到 ENDGAME_CAP
  const capNow = Math.max(cap, ENDGAME_CAP);
  while (env.state.endgameAcc >= interval && guard++ < 4) {
    env.state.endgameAcc -= interval;
    if (env.enemies.length >= capNow) break;
    const kind = gateHighThreat(env, 
      pickEnemyKind(elapsed, env.host.threatLevel()),
      capNow,
      true
    );
    spawnBiased(env, kind, elapsed);
  }
  // 与常规刷怪一致：不囤积配额，清出空位后按正常节奏补充
  env.state.endgameAcc = Math.min(env.state.endgameAcc, interval);
}

/** 常规刷怪：方向走带偏差的抽样，让某段时间固定一侧更密 */
export function spawnBiased(env: SpawnEnv, kind: EnemyKindId, elapsed: number): void {
  spawnEnemy(env, kind, false, undefined, undefined, sampleSpawnAngle(elapsed));
}

export function countKind(env: SpawnEnv, kind: EnemyKindId): number {
  let n = 0;
  for (const e of env.enemies) if (e.kind === kind) n++;
  return n;
}

/** 高威胁怪总量：只统计 minThreat > 0 的怪种 */
export function countHighThreat(env: SpawnEnv): number {
  let n = 0;
  for (const e of env.enemies) {
    if (e.kind !== 'elite' && ENEMY_BY_ID.get(e.kind)?.minThreat) n++;
  }
  return n;
}

/**
 * 高威胁怪限流：达到同屏总上限或该怪种上限时退回史莱姆，
 * 避免后期五种高威胁怪一起刷满把普通怪全部挤出屏幕。
 */
export function gateHighThreat(
  env: SpawnEnv,
  kind: EnemyKindId,
  cap: number,
  endgame: boolean
): EnemyKindId {
  const def = ENEMY_BY_ID.get(kind);
  if (!def || !def.minThreat) return kind;
  if (countHighThreat(env) >= highThreatCap(cap, endgame)) return 'slime';
  if (def.maxOnScreen && countKind(env, kind) >= def.maxOnScreen) return 'slime';
  return kind;
}

/** 法师兽同屏上限：基础值来自 JSON，7 分钟后额外放宽 */
export function casterLimit(_env: SpawnEnv, elapsed: number): number {
  return (CASTER_RANGED?.maxCasters ?? 0) + rangedPressure(elapsed).casterExtra;
}

export function spawnEnemy(
  env: SpawnEnv,
  kindId: EnemyKindId,
  elite = false,
  at?: { x: number; y: number },
  eventScale?: { hpMul: number; dmgAdd: number },
  angle?: number,
  forcedAffix?: AffixId
): void {
  const def = ENEMY_BY_ID.get(kindId) as EnemyDef;
  const boss = kindId === 'boss';
  const elapsed = env.host.elapsed();
  const p = env.host.playerPos();
  const dir = angle ?? Math.random() * Math.PI * 2;
  const dist = Math.max(env.scene.scale.width, env.scene.scale.height) * 0.5 + 90;
  const x = at?.x ?? p.x + Math.cos(dir) * dist;
  const y = at?.y ?? p.y + Math.sin(dir) * dist;
  // 精英可能是白板：带词缀概率随时间上升，词缀三选一；事件可指定保底词缀。
  // 先确定词缀再算数值，因为迅捷词缀会改移速。
  const affix = elite ? (forcedAffix ? AFFIX_BY_ID.get(forcedAffix) : rollAffix(elapsed)) : undefined;
  // 数值推导走纯函数：血量成长、精英 / 首领形态替换与事件加成都在这份口径里
  const stats = enemySpawnStats({
    def,
    kind: kindId,
    elite,
    elapsed,
    hpMul: env.host.enemyHpMul(),
    speedMul: env.host.enemySpeedMul(),
    playerSpeed: env.host.playerSpeed(),
    affixSpeedMul: affix?.speedMul,
    eventScale,
  });
  const spr = env.pool.acquire();
  spr
    .setTexture(env.host.tex(elite ? 'elite' : def.id))
    .setPosition(x, y)
    .setDepth(6)
    .setVisible(true)
    .setActive(true)
    .setAlpha(1)
    .clearTint()
    .setRotation(0)
    .setScale(stats.displayScale);

  if (affix) spr.setTint(affix.color);

  env.enemies.push({
    spr,
    x,
    y,
    hp: stats.hp,
    maxHp: stats.hp,
    // Boss 追击速度每帧按距离重算，这里先给一个基准值
    speed: stats.speed,
    dmg: stats.dmg,
    dmgBonus: eventScale?.dmgAdd ?? 0,
    radius: stats.radius,
    kind: boss ? 'boss' : elite ? 'elite' : def.id,
    affix: affix?.id,
    xp: stats.xp,
    coins: stats.coins,
    slowUntil: 0,
    slowMul: 1,
    flashUntil: 0,
    orbitTouchFrame: 0,
    slamT: boss ? 3.5 : 0,
    chargeT: 0,
    charging: false,
    chargeDir: 0,
    castT: env.initialCastT(kindId),
    windupT: 0,
    strafeDir: Math.random() < 0.5 ? -1 : 1,
    bossSkill: 0,
    bossSkillT: 0,
    bossCd: 3.5,
    bossDashDir: 0,
    phase: 0,
    aliveT: 0,
    bossAtkT: boss ? BOSS_ATK_INTERVAL : 0,
    chargeChain: 0,
    chargePower: 1,
    contactCd: 0,
    burnT: 0,
    recoverT: 0,
    huntT: 0,
    auraT: 0,
    bossNo: boss ? env.state.bossIdx + 1 : 0,
    sweepAngle: 0,
    sweepDir: Math.random() < 0.5 ? -1 : 1,
    sweepHitCd: 0,
    bigLockT: 0,
    trailT: 0,
    twinX: 0,
    twinY: 0,
    twinT: 0,
    twinAtkT: 0,
    twinContactCd: 0,
    twinSwitch: false,
    phantomPts: [],
  });

  if (boss) env.setBoss(env.enemies[env.enemies.length - 1]);
  else if (elite) {
    sfx.play('elite');
    // 带词缀的精英额外用横幅点名；事件波里的精英已由事件预警提示，不重复刷屏
    if (affix && !eventScale) env.host.banner(`精英 · ${affix.name}`, affix.desc);
    // 词缀登场特效：一圈同色冲击波 + 顶点飘字，远处也能立刻分辨
    if (affix) {
      env.host.fx.ring(x, y, 96, affix.color);
      for (let i = 0; i < 6; i++) env.host.fx.spark(x, y, affix.color, 1, 0.5);
      env.host.fx.text(x, y - 48, affix.name, '#ffffff', 1.05);
      sfx.play('affixSpawn');
    }
  }
  if (kindId === 'treasure') sfx.play('coin');
}

/** 攻击计时初值：错开同批刷出的同类，避免整群同步开火 */
/** 按当前时间点掷一次词缀：大概率白板，后期几乎必带 */
export function rollAffix(elapsed: number): AffixDef | undefined {
  if (Math.random() >= eliteAffixChance(elapsed)) return undefined;
  const pool: AffixId[] = ['blast', 'split', 'swift'];
  return AFFIX_BY_ID.get(pool[Math.floor(Math.random() * pool.length)]);
}

/** 按时间表在 3 / 6 / 9 分钟召出 Boss，之后每 3 分钟一只；上一只未死则等待 */
export function updateBossSpawn(env: SpawnEnv): void {
  if (env.host.elapsed() < env.state.nextBossAt || env.getBoss()) return;
  spawnEnemy(env, 'boss');
  env.state.bossIdx += 1;
  // 定点首领用时间表；之后按实际出场时间顺延，保证无尽阶段每 3 分钟一只
  const scheduled = BOSS_TIMES[env.state.bossIdx];
  env.state.nextBossAt =
    scheduled ?? Math.max(env.state.nextBossAt + BOSS_ENDLESS_INTERVAL, env.host.elapsed() + BOSS_ENDLESS_INTERVAL);
  env.host.banner(`警告 · 首领降临`, `第 ${env.state.bossIdx} 只首领出现`);
  sfx.play('elite');
}

