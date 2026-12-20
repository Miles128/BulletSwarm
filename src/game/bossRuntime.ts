import type Phaser from 'phaser';
import { BOSS_TERRAIN_EVENT, BS, bossSkillDeck } from './bossSkills';
import {
  BOSS_ATK_DMG,
  BOSS_ATK_INTERVAL,
  BOSS_CHARGE_CD,
  BOSS_CHARGE_CHAIN_DMG,
  BOSS_CHARGE_CHAIN_RANGE,
  BOSS_CHARGE_CHAIN_WINDUP,
  BOSS_CHARGE_TIME,
  BOSS_CHARGE_WINDUP,
  BOSS_CONTACT_CD,
  BOSS_CONTACT_DMG,
  BOSS_FAN_CD,
  BOSS_FAN_COUNT,
  BOSS_FAN_DMG,
  BOSS_FAN_SPEED_MUL,
  BOSS_FAN_STEP,
  BOSS_FAN_WINDUP,
  BOSS_METEOR_CD,
  BOSS_METEOR_DMG,
  BOSS_METEOR_GAP,
  BOSS_METEOR_MAX_R,
  BOSS_METEOR_MIN_R,
  BOSS_METEOR_PER_WAVE,
  BOSS_METEOR_RADIUS,
  BOSS_METEOR_WARN,
  BOSS_METEOR_WAVES,
  BOSS_METEOR_WAVE_GAP,
  BOSS_METEOR_WINDUP,
  BOSS_PHANTOM_CD,
  BOSS_PHANTOM_COUNT,
  BOSS_PHANTOM_DMG,
  BOSS_PHANTOM_FAN,
  BOSS_PHANTOM_RING,
  BOSS_PHANTOM_SPEED_MUL,
  BOSS_PHANTOM_STEP,
  BOSS_PHANTOM_WINDUP,
  BOSS_RIFT_CD,
  BOSS_RIFT_COUNT,
  BOSS_RIFT_DELAY,
  BOSS_RIFT_DMG,
  BOSS_RIFT_MAX_R,
  BOSS_RIFT_MIN_R,
  BOSS_RIFT_RADIUS,
  BOSS_RIFT_WINDUP,
  BOSS_RING_CD,
  BOSS_RING_COUNT,
  BOSS_RING_DMG,
  BOSS_RING_SPEED_MUL,
  BOSS_RING_WINDUP,
  BOSS_SIZE,
  BOSS_SLAM_CD,
  BOSS_SLAM_DMG,
  BOSS_SLAM_RADIUS,
  BOSS_SOUL_CD,
  BOSS_SOUL_COUNT,
  BOSS_SOUL_DMG,
  BOSS_SOUL_LIFE,
  BOSS_SOUL_SPEED_MUL,
  BOSS_SOUL_TURN,
  BOSS_SOUL_WINDUP,
  BOSS_SWEEP_CD,
  BOSS_SWEEP_DMG,
  BOSS_SWEEP_HIT_CD,
  BOSS_SWEEP_SPEED,
  BOSS_SWEEP_TIME,
  BOSS_SWEEP_WINDUP,
  BOSS_TERRAIN_CD,
  BOSS_TERRAIN_WINDUP,
  BOSS_TWIN_ATK_INTERVAL,
  BOSS_TWIN_ATK_MUL,
  BOSS_TWIN_CD,
  BOSS_TWIN_CONTACT_MUL,
  BOSS_TWIN_DURATION,
  BOSS_TWIN_LAND_CD,
  BOSS_TWIN_MAX_DIST,
  BOSS_TWIN_MIN_DIST,
  BOSS_TWIN_SIDE_DIST,
  BOSS_TWIN_SWITCH_CHANCE,
  BOSS_TWIN_WINDUP,
  CONTACT_PAD,
  ENEMY_PROJ_MAX,
  SPECIAL_POISON_GROW_MUL,
} from './constants';
import { THREAT_EVENT_BY_ID } from './config';
import type { ThreatEventDef } from './types';
import type { BossHazard, Enemy, EnemyProj } from './entities';
import type { ObjectPool } from './pool';
import type { EnemyHost } from './enemies';
import {
  bossBigLockSeconds,
  bossBoltSpeed,
  bossChaseSpeed,
  bossEndCooldown,
  bossEnrageTier,
  bossRiftOffsets,
  bossSkillDamage,
  bossSweepHit,
  meteorLeadSeconds,
  phantomRingPoints,
  spawnTuning,
  twinSpawnPoint,
  ultProjectileCount,
} from './rules';
import { BOSS_SKILL_TINT } from './enemyDraw';
import { flameHit, flameRotateAngle, poisonRadius } from './threatEvents';
import { bossTerrainCtx, planSpecialMarks, predictedCenter, triggerSpecial } from './terrainEvents';
import type { TerrainEnv } from './terrainEvents';
import { sfx } from '../audio/sfx';

/**
 * Boss 运行时所需环境：场景注入敌人系统持有的对象池、危险区 / 陨石波次数组、
 * 玩家速度追踪与弹体生成入口。所有成员由 EnemySystem 构造时绑定。
 */
export interface BossEnv {
  readonly host: EnemyHost;
  readonly scene: Phaser.Scene;
  readonly enemyPool: ObjectPool<Phaser.GameObjects.Image>;
  readonly hazards: BossHazard[];
  readonly meteorWaves: { t: number; dmg: number }[];
  readonly enemyProjs: EnemyProj[];
  readonly terrainEnv: TerrainEnv;
  playerVx: () => number;
  playerVy: () => number;
  spawnEnemyProj: (
    x: number,
    y: number,
    angle: number,
    speed: number,
    dmg: number,
    radius: number,
    life: number,
    scale: number,
    tint?: number,
    boss?: boolean,
    homing?: { turn: number }
  ) => void;
}

/** 各前摇对应的屏幕脉冲时长（秒）与本体高亮色 */
const BOSS_WARN: Record<number, { kind: string; seconds: number }> = {
  [BS.CHARGE_WINDUP]: { kind: 'charge', seconds: BOSS_CHARGE_WINDUP + BOSS_CHARGE_TIME },
  [BS.RING_WINDUP]: { kind: 'ring', seconds: BOSS_RING_WINDUP },
  [BS.FAN_WINDUP]: { kind: 'fan', seconds: BOSS_FAN_WINDUP },
  [BS.RIFT_WINDUP]: { kind: 'rift', seconds: BOSS_RIFT_DELAY + BOSS_RIFT_WINDUP },
  [BS.METEOR_WINDUP]: {
    kind: 'meteor',
    seconds:
      BOSS_METEOR_WINDUP + (BOSS_METEOR_WAVES - 1) * BOSS_METEOR_WAVE_GAP + BOSS_METEOR_PER_WAVE * BOSS_METEOR_GAP,
  },
  [BS.SWEEP_WINDUP]: { kind: 'sweep', seconds: BOSS_SWEEP_WINDUP + BOSS_SWEEP_TIME },
  [BS.SOUL_WINDUP]: { kind: 'soul', seconds: BOSS_SOUL_WINDUP },
  [BS.PHANTOM_WINDUP]: { kind: 'phantom', seconds: BOSS_PHANTOM_WINDUP },
  [BS.TWIN_WINDUP]: { kind: 'twin', seconds: BOSS_TWIN_WINDUP },
  [BS.TERRAIN_LAVA]: { kind: 'terrain', seconds: BOSS_TERRAIN_WINDUP },
  [BS.TERRAIN_FLAME]: { kind: 'terrain', seconds: BOSS_TERRAIN_WINDUP },
  [BS.TERRAIN_POISON]: { kind: 'terrain', seconds: BOSS_TERRAIN_WINDUP },
  [BS.TERRAIN_BOULDER]: { kind: 'terrain', seconds: BOSS_TERRAIN_WINDUP },
};

/** Boss 扇形弹幕：朝玩家方向散布 7 发慢速弹，横向移动即可躲开 */
function fireBossVolley(env: BossEnv, e: Enemy): void {
  const p = env.host.playerPos();
  const base = Math.atan2(p.y - e.y, p.x - e.x);
  const { dmgAdd } = spawnTuning(env.host.elapsed());
  const count = BOSS_FAN_COUNT;
  const speed = env.host.playerSpeed() * BOSS_FAN_SPEED_MUL;
  for (let i = 0; i < count; i++) {
    if (env.enemyProjs.length >= ENEMY_PROJ_MAX) break;
    const angle = base + (i - (count - 1) / 2) * BOSS_FAN_STEP;
    env.spawnEnemyProj(
      e.x,
      e.y,
      angle,
      speed,
      bossSkillDmg(env, e, BOSS_FAN_DMG) + Math.floor(dmgAdd / 2),
      10,
      3.4,
      1.35,
      undefined,
      true
    );
  }
  env.host.fx.ring(e.x, e.y, 90, 0xff6b9d);
  sfx.play('bossRelease');
}

/** Boss 普通远程攻击：开火瞬间朝玩家方向锁定一发金色弹体，之后直线飞行不再转向，伤害固定 20 */
function fireBossBolt(env: BossEnv, e: Enemy): void {
  const p = env.host.playerPos();
  const angle = Math.atan2(p.y - e.y, p.x - e.x);
  const speed = bossBoltSpeed(env.host.playerSpeed());
  env.spawnEnemyProj(e.x, e.y, angle, speed, bossFlatDmg(BOSS_ATK_DMG), 9, 5, 1.2, 0xffd166, true);
  env.host.fx.ring(e.x, e.y, 30, 0xffd166);
}

/** Boss 技能状态机：待机时按牌组抽技能 */
export function updateBossAbility(env: BossEnv, e: Enemy, dt: number): void {
  // 狂暴计时：存活越久移速与技能节奏越快，避免被无限风筝
  e.aliveT += dt;
  const enrage = bossEnrageTier(e.aliveT);
  if (enrage > e.phase) {
    e.phase = enrage;
    env.host.banner(`首领 · 狂暴 ${enrage}`, enrage === 1 ? '移速与技能节奏提升' : '全面提速');
    env.host.fx.ring(e.x, e.y, 200, 0xffd166);
    sfx.play('bossRage');
  }
  // 两个大招生效后进入互斥锁，短期内不抽另一个
  if (e.bigLockT > 0) e.bigLockT = Math.max(0, e.bigLockT - dt);

  // 普通远程攻击：独立于技能状态，每 3 秒朝玩家直线打一发（不追踪），压制拉开距离的走位
  e.bossAtkT -= dt;
  if (e.bossAtkT <= 0) {
    e.bossAtkT = BOSS_ATK_INTERVAL;
    fireBossBolt(env, e);
  }

  if (e.twinT > 0) {
    // 双生幻影追猎期间：真身只追击与普攻，不抽新技能
    updateTwin(env, e, dt);
    return;
  }

  if (e.bossSkill !== BS.IDLE) {
    advanceBossSkill(env, e, dt);
    return;
  }

  // 待机只保留砸地：召唤已关闭，技能之间留出可读的间隔
  e.slamT -= dt;
  if (!e.charging && e.slamT <= 0) {
    e.charging = true;
    e.chargeT = 0.7;
    sfx.play('cast');
  }
  if (e.charging) {
    e.chargeT -= dt;
    if (e.chargeT > 0) {
      // 蓄力预警：明暗闪烁
      if (Math.floor(e.chargeT * 14) % 2 === 0) e.spr.setTintFill(0xffb3b3);
      else e.spr.clearTint();
    } else {
      e.charging = false;
      e.slamT = BOSS_SLAM_CD;
      e.spr.clearTint();
      env.host.fx.ring(e.x, e.y, BOSS_SLAM_RADIUS, 0xef6b6b);
      env.host.addHitstop(0.035, 120);
      sfx.play('explode');
      const p = env.host.playerPos();
      if (Math.hypot(p.x - e.x, p.y - e.y) < BOSS_SLAM_RADIUS && !env.host.playerInvulnerable())
        env.host.damagePlayer(bossSkillDmg(env, e, BOSS_SLAM_DMG));
    }
    return;
  }

  e.bossCd = Math.max(0, e.bossCd - dt);
  if (e.bossCd > 0) return;
  const deck = bossSkillDeck(e.bossNo, e.bigLockT <= 0, env.host.threatLevel());
  startBossSkill(env, e, deck[Math.floor(Math.random() * deck.length)]);
}

/** 技能起手：统一设置前摇；裂隙在起手瞬间就把落点标记铺出去 */
function startBossSkill(env: BossEnv, e: Enemy, skill: number): void {
  e.bossSkill = skill;
  const warn = BOSS_WARN[skill];
  if (warn) env.host.bossWarning(warn.kind, warn.seconds);
  tintBoss(env, e, skill);
  switch (skill) {
    case BS.CHARGE_WINDUP: {
      // 前摇开始时锁定方向，地面预警线就是实际冲锋路径
      const p = env.host.playerPos();
      e.bossDashDir = Math.atan2(p.y - e.y, p.x - e.x);
      e.chargeChain = 1;
      e.chargePower = 1;
      e.bossSkillT = BOSS_CHARGE_WINDUP;
      env.host.fx.ring(e.x, e.y, 60, 0xef6b6b);
      sfx.play('bossCharge');
      break;
    }
    case BS.RING_WINDUP:
      e.bossSkillT = BOSS_RING_WINDUP;
      sfx.play('bossRing');
      break;
    case BS.FAN_WINDUP:
      e.bossSkillT = BOSS_FAN_WINDUP;
      sfx.play('bossFan');
      break;
    case BS.RIFT_WINDUP: {
      e.bossSkillT = BOSS_RIFT_WINDUP;
      sfx.play('bossRift');
      const p = env.host.playerPos();
      // 落点铺满一圈，再叠少量随机抖动，避免全挤在同一侧；数量按威胁等级继续加密
      const count = ultProjectileCount(BOSS_RIFT_COUNT, env.host.threatLevel());
      // 错开爆炸时间，避免同一帧连续多次爆炸糊在一起
      const pts = bossRiftOffsets(count, BOSS_RIFT_MIN_R, BOSS_RIFT_MAX_R);
      for (let i = 0; i < pts.length; i++) {
        const t = BOSS_RIFT_DELAY + i * 0.12;
        env.hazards.push({
          x: p.x + pts[i].x,
          y: p.y + pts[i].y,
          t,
          dmg: bossSkillDmg(env, e, BOSS_RIFT_DMG),
          radius: BOSS_RIFT_RADIUS,
          delay: t,
          color: 0xef6b6b,
        });
      }
      break;
    }
    case BS.METEOR_WINDUP:
      // 落点在引爆瞬间才铺出去，前摇只做本体蓄力与全屏预警
      e.bossSkillT = BOSS_METEOR_WINDUP;
      sfx.play('bossMeteor');
      env.host.fx.ring(e.x, e.y, 130, 0xff8a5c);
      for (let i = 0; i < 6; i++) env.host.fx.spark(e.x, e.y, 0xffb27a, 1.1, 0.5);
      env.host.banner('首领 · 陨石雨', '连续落点，跑起来拉开距离');
      break;
    case BS.SWEEP_WINDUP:
      e.bossSkillT = BOSS_SWEEP_WINDUP;
      e.sweepAngle = Math.random() * Math.PI * 2;
      e.sweepDir = Math.random() < 0.5 ? -1 : 1;
      e.sweepHitCd = 0;
      sfx.play('bossSweep');
      env.host.fx.ring(e.x, e.y, 110, 0x4fc3ff);
      env.host.banner('首领 · 旋光扫射', '躲进光束缝隙，或跟着光束绕圈');
      break;
    case BS.SOUL_WINDUP:
      e.bossSkillT = BOSS_SOUL_WINDUP;
      sfx.play('bossFan');
      env.host.fx.ring(e.x, e.y, 110, 0xc04dff);
      env.host.banner('首领 · 追魂光球', '光球会持续转向，别直线逃跑');
      break;
    case BS.PHANTOM_WINDUP: {
      // 前摇阶段就锁定三个幻影的站位，瞄准线在预警时可见
      const p = env.host.playerPos();
      e.phantomPts = phantomRingPoints(p.x, p.y, BOSS_PHANTOM_COUNT, BOSS_PHANTOM_RING, Math.random() * Math.PI * 2);
      e.bossSkillT = BOSS_PHANTOM_WINDUP;
      sfx.play('bossFan');
      env.host.fx.ring(e.x, e.y, 120, 0x6bd6ff);
      env.host.banner('首领 · 幻影合击', '三个幻影同时齐射扇形弹');
      break;
    }
    case BS.TWIN_WINDUP:
      e.bossSkillT = BOSS_TWIN_WINDUP;
      sfx.play('bossRift');
      env.host.fx.ring(e.x, e.y, 130, 0xff5d8f);
      env.host.banner('首领 · 双生幻影', '幻影追击 8 秒，结束时可能交换位置');
      break;
    case BS.TERRAIN_LAVA:
    case BS.TERRAIN_FLAME:
    case BS.TERRAIN_POISON:
    case BS.TERRAIN_BOULDER: {
      // 地形大招：横幅直接报地形事件名，实际落点在释放瞬间铺出
      const def = bossTerrainDef(skill);
      e.bossSkillT = BOSS_TERRAIN_WINDUP;
      sfx.play('cast');
      env.host.fx.ring(e.x, e.y, 140, BOSS_SKILL_TINT[skill] ?? 0xff8a5c);
      if (def) env.host.banner(`首领 · ${def.label}`, def.sub);
      break;
    }
    default:
      e.bossSkillT = 0.5;
  }
}

/** 推进当前技能：前摇结束触发效果，然后回到待机并进入冷却 */
function advanceBossSkill(env: BossEnv, e: Enemy, dt: number): void {
  e.bossSkillT -= dt;
  if (e.bossSkillT > 0) {
    // 扫射持续期间逐帧判定光束；其余状态让本体按技能配色闪烁
    if (e.bossSkill === BS.SWEEP) updateSweep(env, e, dt);
    else tintBoss(env, e, e.bossSkill);
    return;
  }
  e.spr.clearTint();
  switch (e.bossSkill) {
    case BS.CHARGE_WINDUP:
      e.bossSkill = BS.CHARGE_DASH;
      e.bossSkillT = BOSS_CHARGE_TIME;
      sfx.play('bossLunge');
      break;
    case BS.CHARGE_DASH: {
      const p = env.host.playerPos();
      const chainDist = Math.hypot(p.x - e.x, p.y - e.y);
      if (e.chargeChain > 0 && chainDist <= BOSS_CHARGE_CHAIN_RANGE) {
        // 二段冲锋：短前摇、半伤害，专门惩罚只会直线拉扯的走位
        e.chargeChain = 0;
        e.chargePower = BOSS_CHARGE_CHAIN_DMG;
        e.bossSkill = BS.CHARGE_WINDUP;
        e.bossSkillT = BOSS_CHARGE_CHAIN_WINDUP;
        e.bossDashDir = Math.atan2(p.y - e.y, p.x - e.x);
        env.host.bossWarning('charge', BOSS_CHARGE_CHAIN_WINDUP);
        tintBoss(env, e, BS.CHARGE_WINDUP);
        env.host.fx.ring(e.x, e.y, 60, 0xef6b6b);
        sfx.play('bossCharge');
        break;
      }
      // 冲锋结束后的硬直由待机冷却承担，玩家可安全输出
      endBossSkill(env, e, BOSS_CHARGE_CD);
      env.host.fx.ring(e.x, e.y, 120, 0xef6b6b);
      env.host.addHitstop(0.03, 120);
      break;
    }
    case BS.RING_WINDUP:
      fireBossRing(env, e);
      endBossSkill(env, e, BOSS_RING_CD);
      break;
    case BS.FAN_WINDUP:
      fireBossVolley(env, e);
      endBossSkill(env, e, BOSS_FAN_CD);
      break;
    case BS.RIFT_WINDUP:
      endBossSkill(env, e, BOSS_RIFT_CD);
      break;
    case BS.METEOR_WINDUP:
      spawnMeteors(env, e);
      endBossSkill(env, e, BOSS_METEOR_CD);
      armBigLock(env, e);
      break;
    case BS.SWEEP_WINDUP:
      e.bossSkill = BS.SWEEP;
      e.bossSkillT = BOSS_SWEEP_TIME;
      e.sweepHitCd = 0;
      sfx.play('bossRelease');
      break;
    case BS.SWEEP:
      endBossSkill(env, e, BOSS_SWEEP_CD);
      armBigLock(env, e);
      break;
    case BS.SOUL_WINDUP:
      fireSoulOrbs(env, e);
      endBossSkill(env, e, BOSS_SOUL_CD);
      armBigLock(env, e);
      break;
    case BS.PHANTOM_WINDUP:
      firePhantomVolley(env, e);
      endBossSkill(env, e, BOSS_PHANTOM_CD);
      armBigLock(env, e);
      break;
    case BS.TWIN_WINDUP:
      startTwin(env, e);
      endBossSkill(env, e, BOSS_TWIN_CD);
      armBigLock(env, e);
      break;
    case BS.TERRAIN_LAVA:
    case BS.TERRAIN_FLAME:
    case BS.TERRAIN_POISON:
    case BS.TERRAIN_BOULDER: {
      // 释放瞬间铺地形：倍率按首领序号成长，横幅已在前摇报过
      const def = bossTerrainDef(e.bossSkill);
      if (def) {
        const ctx = bossTerrainCtx(e.bossNo);
        triggerSpecial(env.terrainEnv, def, planSpecialMarks(env.terrainEnv, def, ctx), ctx, false);
      }
      endBossSkill(env, e, BOSS_TERRAIN_CD);
      armBigLock(env, e);
      break;
    }
    default:
      e.bossSkill = BS.IDLE;
      break;
  }
}

/** Boss 技能伤害统一走成长公式；elapsed 取局内时间，bossNo 区分第几只首领 */
function bossSkillDmg(env: BossEnv, e: Enemy, base: number): number {
  return bossSkillDamage(base, e.bossNo, env.host.elapsed());
}

/** 首领固定伤害（普攻 / 幻影接触）：不随首领序号与局内时间成长 */
function bossFlatDmg(base: number): number {
  return Math.max(1, Math.round(base));
}

function endBossSkill(env: BossEnv, e: Enemy, cd: number): void {
  // 专属大招吃威胁冷却缩减，狂暴档位压缩冷却；结算前先取当前技能
  const cdAfter = bossEndCooldown(e.bossSkill, cd, e.aliveT, env.host.threatLevel());
  e.bossSkill = BS.IDLE;
  e.bossSkillT = 0;
  e.spr.clearTint();
  env.host.bossWarning('', 0);
  e.bossCd = cdAfter;
}

/** 大招共享锁：威胁每提高 1 级同样 ×0.98，让缩短后的冷却真正生效 */
function armBigLock(env: BossEnv, e: Enemy): void {
  e.bigLockT = bossBigLockSeconds(env.host.threatLevel());
}

/** 地形大招对应的数据：配置缺失时跳过释放，保证状态机不会卡住 */
function bossTerrainDef(skill: number): ThreatEventDef | undefined {
  const id = BOSS_TERRAIN_EVENT[skill];
  return id ? THREAT_EVENT_BY_ID.get(id) : undefined;
}

/** 追魂光球：一圈高速追踪弹，速度高于玩家，方向持续朝玩家修正 */
function fireSoulOrbs(env: BossEnv, e: Enemy): void {
  const p = env.host.playerPos();
  const speed = env.host.playerSpeed() * BOSS_SOUL_SPEED_MUL;
  const dmg = bossSkillDmg(env, e, BOSS_SOUL_DMG);
  const base = Math.atan2(p.y - e.y, p.x - e.x);
  for (let i = 0; i < BOSS_SOUL_COUNT; i++) {
    const a = base + (i / BOSS_SOUL_COUNT) * Math.PI * 2;
    env.spawnEnemyProj(e.x, e.y, a, speed, dmg, 10, BOSS_SOUL_LIFE, 1.2, 0xc04dff, true, {
      turn: BOSS_SOUL_TURN,
    });
  }
  env.host.fx.ring(e.x, e.y, 120, 0xc04dff);
  sfx.play('bossRelease');
}

/** 幻影合击：三个幻影各自朝玩家打出扇形弹，弹速为玩家常速的 1.6 倍，弹数随威胁加密 */
function firePhantomVolley(env: BossEnv, e: Enemy): void {
  const p = env.host.playerPos();
  const speed = env.host.playerSpeed() * BOSS_PHANTOM_SPEED_MUL;
  const dmg = bossSkillDmg(env, e, BOSS_PHANTOM_DMG);
  const fan = ultProjectileCount(BOSS_PHANTOM_FAN, env.host.threatLevel());
  const half = (fan - 1) / 2;
  for (const pt of e.phantomPts) {
    const base = Math.atan2(p.y - pt.y, p.x - pt.x);
    for (let i = 0; i < fan; i++) {
      const a = base + (i - half) * BOSS_PHANTOM_STEP;
      env.spawnEnemyProj(pt.x, pt.y, a, speed, dmg, 8, 3.5, 1.1, 0x6bd6ff, true);
    }
    env.host.fx.ring(pt.x, pt.y, 44, 0x6bd6ff);
  }
  e.phantomPts = [];
  sfx.play('bossFan');
}

/** 双生幻影：在玩家移动反方向生成分身，8 秒内独立追猎 */
function startTwin(env: BossEnv, e: Enemy): void {
  const p = env.host.playerPos();
  const pt = twinSpawnPoint(
    p.x,
    p.y,
    e.x,
    e.y,
    env.playerVx(),
    env.playerVy(),
    BOSS_TWIN_MIN_DIST,
    BOSS_TWIN_MAX_DIST,
    BOSS_TWIN_SIDE_DIST
  );
  e.twinX = pt.x;
  e.twinY = pt.y;
  e.twinT = BOSS_TWIN_DURATION;
  e.twinAtkT = BOSS_TWIN_ATK_INTERVAL * 0.5;
  e.twinContactCd = 0;
  e.twinSwitch = Math.random() < BOSS_TWIN_SWITCH_CHANCE;
  const spr = env.enemyPool.acquire();
  spr
    .setTexture(env.host.tex('boss'))
    .setPosition(pt.x, pt.y)
    .setDepth(6)
    .setVisible(true)
    .setActive(true)
    .setAlpha(0.55)
    .setRotation(0)
    .setScale(BOSS_SIZE)
    .setBlendMode(env.host.blendMode())
    .setTint(0x8fa8ff);
  e.twinSpr = spr;
  env.host.fx.ring(pt.x, pt.y, 100, 0xff5d8f);
  sfx.play('bossRift');
}

/** 双生幻影：幻影追猎、接触伤害、定时弹与结束结算 */
function updateTwin(env: BossEnv, e: Enemy, dt: number): void {
  const p = env.host.playerPos();
  const dx = p.x - e.twinX;
  const dy = p.y - e.twinY;
  const d = Math.hypot(dx, dy) || 1;
  // 幻影沿用首领追击速度，紧贴玩家但不会抢真身的出招
  const speed = bossChaseSpeed(env.host.playerSpeed(), env.host.bossSpeedMul(), d, e.bossNo);
  e.twinX += (dx / d) * speed * dt;
  e.twinY += (dy / d) * speed * dt;
  e.twinSpr?.setPosition(e.twinX, e.twinY);

  e.twinContactCd = Math.max(0, e.twinContactCd - dt);
  const touch = e.radius + CONTACT_PAD;
  if (d < touch && e.twinContactCd <= 0 && !env.host.playerInvulnerable()) {
    e.twinContactCd = BOSS_CONTACT_CD;
    env.host.damagePlayer(bossFlatDmg(BOSS_CONTACT_DMG * BOSS_TWIN_CONTACT_MUL));
    env.host.fx.spark(p.x, p.y, 0xff5d8f, 1, 0.25);
  }

  // 幻影每 3 秒打一发半伤害普通弹
  e.twinAtkT -= dt;
  if (e.twinAtkT <= 0) {
    e.twinAtkT = BOSS_TWIN_ATK_INTERVAL;
    const angle = Math.atan2(dy, dx);
    env.spawnEnemyProj(
      e.twinX,
      e.twinY,
      angle,
      bossBoltSpeed(env.host.playerSpeed()),
      Math.max(1, Math.round(bossSkillDmg(env, e, BOSS_ATK_DMG) * BOSS_TWIN_ATK_MUL)),
      9,
      5,
      1.15,
      0xffd166,
      true
    );
  }

  e.twinT -= dt;
  if (e.twinT <= 0) resolveTwin(env, e);
}

/** 幻影结束：一半概率真身与幻影换位，否则幻影直接消散 */
function resolveTwin(env: BossEnv, e: Enemy): void {
  const x = e.twinX;
  const y = e.twinY;
  const swap = e.twinSwitch;
  releaseTwin(env, e);
  if (swap) {
    e.x = x;
    e.y = y;
    e.spr.setPosition(x, y);
    // 落地短冷却，避免换位瞬间贴脸秒人
    e.contactCd = BOSS_TWIN_LAND_CD;
    env.host.fx.ring(x, y, 170, 0xff5d8f);
    env.host.addHitstop(0.02, 120);
    sfx.play('bossRift');
  } else {
    env.host.fx.ring(x, y, 90, 0x8fa8ff);
  }
}

/** 回收幻影贴图与计时：重开、复活、首领死亡与幻影消散共用 */
export function releaseTwin(env: BossEnv, e: Enemy): void {
  if (e.twinSpr) {
    env.enemyPool.release(e.twinSpr);
    e.twinSpr = undefined;
  }
  e.twinT = 0;
  e.twinSwitch = false;
  e.twinAtkT = 0;
  e.twinContactCd = 0;
}

/** 陨石雨：分 3 波、每波 8 颗；每波以玩家当前位置重新取点，逼迫持续变向 */
function spawnMeteors(env: BossEnv, e: Enemy): void {
  const dmg = bossSkillDmg(env, e, BOSS_METEOR_DMG);
  for (let w = 1; w < BOSS_METEOR_WAVES; w++) {
    env.meteorWaves.push({ t: w * BOSS_METEOR_WAVE_GAP, dmg });
  }
  spawnMeteorWave(env, dmg);
  env.host.addHitstop(0.04, 140);
  sfx.play('explode');
}

/** 单波陨石：以玩家预判位置为圆心铺 8 个落点，按固定间隔逐颗引爆 */
function spawnMeteorWave(env: BossEnv, dmg: number): void {
  const origin = env.host.playerPos();
  for (let i = 0; i < BOSS_METEOR_PER_WAVE; i++) {
    const t = i * BOSS_METEOR_GAP;
    // 每颗按自己的落地延时预判玩家位置：落点铺在你正在跑向的方向，直线跑动会被追着砸
    const p = predictedCenter(env.terrainEnv, meteorLeadSeconds(i, BOSS_METEOR_GAP));
    const a = Math.random() * Math.PI * 2;
    const r = BOSS_METEOR_MIN_R + Math.random() * (BOSS_METEOR_MAX_R - BOSS_METEOR_MIN_R);
    env.hazards.push({
      x: p.x + Math.cos(a) * r,
      y: p.y + Math.sin(a) * r,
      t,
      dmg,
      radius: BOSS_METEOR_RADIUS,
      // 预警圈从落地前一小段开始收缩，落点一出现就能被看到
      delay: t + BOSS_METEOR_WARN,
      color: 0xff8a5c,
      meteor: true,
    });
  }
  env.host.fx.ring(origin.x, origin.y, BOSS_METEOR_MAX_R, 0xff8a5c);
}

/**
 * 旋光扫射：三条辐条绕本体缓慢旋转，光束「亮段命中 / 暗段安全」。
 * 伤害按玩家独立冷却结算，不依赖受击无敌帧。
 */
function updateSweep(env: BossEnv, e: Enemy, dt: number): void {
  e.sweepHitCd = Math.max(0, e.sweepHitCd - dt);
  if (e.sweepHitCd > 0 || env.host.playerInvulnerable()) return;
  const p = env.host.playerPos();
  const angle = e.sweepAngle + e.sweepDir * BOSS_SWEEP_SPEED * (BOSS_SWEEP_TIME - e.bossSkillT);
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  // 分段留缝：亮段造成伤害，暗段可以卡位站住
  if (!bossSweepHit(angle, dx, dy)) return;
  env.host.damagePlayer(bossSkillDmg(env, e, BOSS_SWEEP_DMG));
  // 命中瞬间在玩家身上炸一颗光花，明确「是被光束切到」而不是莫名掉血
  env.host.fx.spark(p.x, p.y, 0x9be7ff, 1.2, 0.3);
  sfx.play('sweepHit');
  e.sweepHitCd = BOSS_SWEEP_HIT_CD;
}

/** 前摇期间本体按技能配色高频闪烁 */
function tintBoss(env: BossEnv, e: Enemy, skill: number): void {
  const color = BOSS_SKILL_TINT[skill];
  if (!color) {
    e.spr.clearTint();
    return;
  }
  if (Math.floor(env.scene.time.now / 90) % 2 === 0) e.spr.setTintFill(color);
  else e.spr.clearTint();
}

/** 环爆：以本体为圆心均匀撒出一圈弹，从弹隙穿过即可 */
function fireBossRing(env: BossEnv, e: Enemy): void {
  const { dmgAdd } = spawnTuning(env.host.elapsed());
  fireRing(
    env,
    e.x,
    e.y,
    BOSS_RING_COUNT,
    Math.random() * Math.PI,
    env.host.playerSpeed() * BOSS_RING_SPEED_MUL,
    bossSkillDmg(env, e, BOSS_RING_DMG) + Math.floor(dmgAdd / 2)
  );
  env.host.fx.ring(e.x, e.y, 200, 0xb06bff);
  sfx.play('bossRelease');
}

function fireRing(env: BossEnv, x: number, y: number, count: number, offset: number, speed: number, dmg: number): void {
  for (let i = 0; i < count; i++) {
    if (env.enemyProjs.length >= ENEMY_PROJ_MAX) return;
    env.spawnEnemyProj(x, y, offset + (i / count) * Math.PI * 2, speed, dmg, 10, 3.6, 1.35, undefined, true);
  }
}

/** 推进延迟裂隙落点与陨石波次；Boss 死亡后由 notifyBossKilled 清空 */
export function updateBossEffects(env: BossEnv, dt: number): void {
  // 陨石后续波次：到点后按玩家「此刻」的位置重新铺点，跑出上一波范围不再安全
  for (let i = env.meteorWaves.length - 1; i >= 0; i--) {
    const w = env.meteorWaves[i];
    w.t -= dt;
    if (w.t > 0) continue;
    spawnMeteorWave(env, w.dmg);
    env.meteorWaves.splice(i, 1);
  }

  for (let i = env.hazards.length - 1; i >= 0; i--) {
    const h = env.hazards[i];
    h.t -= dt;
    if (h.kind === 'boulder') {
      if (updateBoulder(env, h, dt)) env.hazards.splice(i, 1);
      continue;
    }
    if (h.kind === 'flame' || h.kind === 'lava' || h.kind === 'poison') {
      const duration = h.duration ?? 0;
      // 预警结束的瞬间点一次火 / 起雾，之后进入按 tickInterval 结算的持续伤害
      if (!h.fired && h.t <= duration) {
        h.fired = true;
        // 火墙的起点在墙体一端，点火特效放到墙中心才不会跑到屏幕外
        const cx = h.kind === 'lava' ? h.x + Math.cos(h.angle ?? 0) * (h.length ?? 0) * 0.5 : h.x;
        const cy = h.kind === 'lava' ? h.y + Math.sin(h.angle ?? 0) * (h.length ?? 0) * 0.5 : h.y;
        const ringR = h.kind === 'poison' ? h.radius * 0.6 : (h.width ?? 0) * 0.6;
        env.host.fx.ring(cx, cy, ringR, h.color);
        sfx.play('cast');
      }
      if (h.t <= 0) {
        env.hazards.splice(i, 1);
        continue;
      }
      if (h.t > duration) continue;
      // 激活阶段的形态变化：地火摆动、毒雾扩张、火墙漂移
      const activeElapsed = duration - h.t;
      if (h.kind === 'flame' && h.dir) {
        h.angle = flameRotateAngle(h.baseAngle ?? 0, h.dir, activeElapsed, duration);
      } else if (h.kind === 'poison' && h.radiusMax !== undefined) {
        h.radius = poisonRadius(
          h.radiusStart ?? h.radius,
          h.radiusMax,
          (activeElapsed / duration) * SPECIAL_POISON_GROW_MUL
        );
      } else if (h.kind === 'lava') {
        if (h.drift) {
          const nx = -Math.sin(h.angle ?? 0);
          const ny = Math.cos(h.angle ?? 0);
          h.x += nx * h.drift * dt;
          h.y += ny * h.drift * dt;
        }
        // 墙体随时间变宽：只挪出去一小步不再安全，必须持续拉开距离
        if (h.widthMax !== undefined) {
          h.width = poisonRadius(h.widthStart ?? h.width ?? 0, h.widthMax, activeElapsed / duration);
        }
      }
      h.tickT = (h.tickT ?? 0) - dt;
      if ((h.tickT ?? 0) > 0) continue;
      h.tickT = h.tickInterval ?? 0.5;
      const p = env.host.playerPos();
      // 毒雾按圆形范围判定，火柱 / 火墙按线段距离判定
      const hit =
        h.kind === 'poison'
          ? Math.hypot(p.x - h.x, p.y - h.y) <= h.radius
          : flameHit(p.x, p.y, h.x, h.y, h.angle ?? 0, h.length ?? 0, h.width ?? 0);
      if (hit && !env.host.playerInvulnerable()) {
        env.host.damagePlayer(h.dmg);
      }
      continue;
    }
    if (h.t > 0) continue;
    env.host.fx.ring(h.x, h.y, h.radius, h.color);
    // 落点爆炸的火花：外圈词缀色、内层白核，陨石多撒两颗
    for (let j = 0; j < (h.meteor ? 5 : 3); j++) {
      env.host.fx.spark(h.x, h.y, j % 2 === 0 ? 0xffffff : h.color, 0.9, 0.35);
    }
    // 顿帧只留给 Boss 陨石与裂隙
    if (!h.meteor) env.host.addHitstop(0.03, 120);
    // 陨石用短爆音（连续多次不糊成一片），裂隙 / 爆裂沿用大爆炸
    sfx.play(h.meteor ? 'bossMeteorHit' : 'explode');
    const p = env.host.playerPos();
    if (Math.hypot(p.x - h.x, p.y - h.y) < h.radius && !env.host.playerInvulnerable()) {
      env.host.damagePlayer(h.dmg);
    }
    env.hazards.splice(i, 1);
  }
}

/** 滚石推进：预警期原地不动，之后按锁定方向直线滚动；返回是否移除 */
function updateBoulder(env: BossEnv, h: BossHazard, dt: number): boolean {
  if ((h.warnT ?? 0) > 0) {
    h.warnT = (h.warnT ?? 0) - dt;
    if ((h.warnT ?? 0) > 0) return h.t <= 0;
  }
  h.x += (h.vx ?? 0) * dt;
  h.y += (h.vy ?? 0) * dt;
  h.spin = (h.spin ?? 0) + dt * 4;
  // 接触判定每帧都做，伤害仍按 tickInterval 结算，避免高速穿过去漏伤
  h.tickT = (h.tickT ?? 0) - dt;
  const p = env.host.playerPos();
  if (Math.hypot(p.x - h.x, p.y - h.y) <= h.radius && (h.tickT ?? 0) <= 0 && !env.host.playerInvulnerable()) {
    env.host.damagePlayer(h.dmg);
    h.tickT = h.tickInterval ?? 0.5;
  }
  const view = env.scene.cameras.main.worldView;
  const margin = h.radius + 60;
  const outside =
    h.x < view.x - margin || h.x > view.right + margin || h.y < view.y - margin || h.y > view.bottom + margin;
  return outside || h.t <= 0;
}
