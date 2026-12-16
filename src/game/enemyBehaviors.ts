import { CONTACT_PAD } from './constants';
import { AFFIX_BY_ID, ENEMY_BY_ID } from './config';
import type { AffixDef, EnemyDef, EnemyKind, HuntConfig, RangedConfig } from './types';
import type { BossHazard, Enemy } from './entities';
import { rangedPressure, spawnTuning, turnToward } from './rules';
import { SLOW_TINT } from './tables/weaponVisuals';
import { ZAP_FX_TIME } from './enemyDraw';
import { sfx } from '../audio/sfx';
import type { EnemyHost } from './enemies';

/**
 * 行为模块所需的敌人系统能力：场景注入、危险区 / 雷弧数组、刷怪与开火。
 * 敌人系统以自身实例满足该接口，行为代码不直接持有场景对象。
 */
export interface BehaviorCore {
  readonly host: EnemyHost;
  readonly hazards: BossHazard[];
  readonly zaps: { x1: number; y1: number; x2: number; y2: number; t: number }[];
  readonly enemies: Enemy[];
  getPlayerVx(): number;
  getPlayerVy(): number;
  spawnEnemy(kindId: EnemyKind, elite?: boolean, at?: { x: number; y: number }): void;
  spawnEnemyProj(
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
  ): void;
  updateBossAbility(e: Enemy, dt: number): void;
}

/**
 * 敌人行为描述：同种怪的每帧行为、站桩窗口、移动与贴图朝向规则集中在这里。
 * 与 weapons.ts 的 fireImpl 同一种分发表——新增怪种必须补一个键，漏写会编译期报错。
 */
export interface EnemyBehavior {
  /** 每帧行为（远程 / 冲锋 / 扑击 / 追击等），普通直线追击怪留空 */
  update?: (e: Enemy, d: number, dt: number) => void;
  /** 蓄力期间原地不动 */
  freezeOnWindup?: boolean;
  /** 硬直期间原地不动 */
  freezeOnRecover?: boolean;
  /** 冲锋 / 扑击期间沿 chargeDir 直线突进 */
  dashAlongCharge?: boolean;
  /** 冲锋期间的移速倍率（缺省为 1，即只改方向不改速度） */
  chargeSpeedMul?: number;
  /** 远程怪保持距离的区间 */
  keepDistance?: { keepMin: number; keepMax: number };
  /** 动作期间面朝玩家 */
  facePlayer?: boolean;
  /** 冲锋时面朝冲锋方向，否则面朝玩家 */
  faceChargeDir?: boolean;
  /** 持续追击的加速参数 */
  hunt?: HuntConfig;
  /** 撞击玩家的伤害（缺省为 e.dmg） */
  contactDmg?: (e: Enemy) => number;
  /** 撞击玩家后重置追击计时 */
  resetHuntOnHit?: boolean;
  /** 首次攻击 / 蓄力的随机初值，错开同批刷出的同类 */
  initialCastT?: () => number;
}

/** 法师兽远程参数：数据层保证存在，缺失时行为直接跳过 */
const CASTER_RANGED = (ENEMY_BY_ID.get('caster') as EnemyDef | undefined)?.ranged;
/** 投弹兽远程参数：缺 lob 时不具备抛射能力 */
const MORTAR_RANGED = (ENEMY_BY_ID.get('mortar') as EnemyDef | undefined)?.ranged;
/** 冲锋兽参数：同上 */
const CHARGER_CHARGE = (ENEMY_BY_ID.get('charger') as EnemyDef | undefined)?.charge;
/** 高威胁怪行为参数：数据层保证存在，缺失时行为直接跳过 */
const POUNCE = (ENEMY_BY_ID.get('pouncer') as EnemyDef | undefined)?.pounce;
const THUNDER_ZAP = (ENEMY_BY_ID.get('thunder') as EnemyDef | undefined)?.zap;
const BULWARK = (ENEMY_BY_ID.get('bulwark') as EnemyDef | undefined)?.bulwark;
const STALKER_HUNT = (ENEMY_BY_ID.get('stalker') as EnemyDef | undefined)?.hunt;
const FLAME_AURA = (ENEMY_BY_ID.get('flame') as EnemyDef | undefined)?.aura;


export function createBehaviors(sys: BehaviorCore): Record<EnemyKind, EnemyBehavior> {
  return {
    slime: {},
    runner: { facePlayer: true },
    tank: {},
    bomber: {},
    brute: {},
    charger: {
      update: (e, d, dt) => updateCharger(sys, e, d, dt),
      freezeOnWindup: true,
      dashAlongCharge: true,
      chargeSpeedMul: CHARGER_CHARGE?.speedMul,
      faceChargeDir: true,
      initialCastT: () => (CHARGER_CHARGE ? CHARGER_CHARGE.cd * (0.5 + Math.random() * 0.5) : 0),
    },
    caster: {
      update: (e, d, dt) => updateCaster(sys, e, d, dt),
      freezeOnWindup: true,
      keepDistance: CASTER_RANGED,
      initialCastT: () => (CASTER_RANGED ? CASTER_RANGED.cd * (0.6 + Math.random() * 0.4) : 0),
    },
    mortar: {
      update: (e, d, dt) => updateMortar(sys, e, d, dt),
      freezeOnWindup: true,
      keepDistance: MORTAR_RANGED,
      initialCastT: () => (MORTAR_RANGED ? MORTAR_RANGED.cd * (0.6 + Math.random() * 0.4) : 0),
    },
    pouncer: {
      update: (e, d, dt) => updatePouncer(sys, e, d, dt),
      freezeOnWindup: true,
      freezeOnRecover: true,
      dashAlongCharge: true,
      chargeSpeedMul: POUNCE?.speedMul,
      initialCastT: () => (POUNCE ? POUNCE.cd * (0.5 + Math.random() * 0.5) : 0),
    },
    thunder: {
      update: (e, d, dt) => updateThunder(sys, e, d, dt),
      freezeOnWindup: true,
      keepDistance: THUNDER_ZAP,
      initialCastT: () => (THUNDER_ZAP ? THUNDER_ZAP.cd * (0.6 + Math.random() * 0.4) : 0),
    },
    bulwark: {
      update: (e, d, dt) => updateBulwark(sys, e, d, dt),
      freezeOnRecover: true,
      dashAlongCharge: true,
      chargeSpeedMul: BULWARK?.speedMul,
      faceChargeDir: true,
      contactDmg: (e) => (e.charging && BULWARK ? BULWARK.chargeDmg : e.dmg),
      initialCastT: () => (BULWARK ? BULWARK.cd * (0.5 + Math.random() * 0.5) : 0),
    },
    stalker: {
      update: (e, d, dt) => updateStalker(sys, e, d, dt),
      hunt: STALKER_HUNT,
      resetHuntOnHit: true,
    },
    flame: {
      update: (e, _d, dt) => updateFlame(sys, e, dt),
      initialCastT: () => (FLAME_AURA ? FLAME_AURA.slagCd * (0.5 + Math.random()) : 0),
    },
    treasure: {},
    elite: {},
    boss: {
      update: (e, _d, dt) => {
        // Boss 贴身伤害走独立间隔：同速追击时不能靠 0.2 秒帧伤瞬间融化玩家
        e.contactCd = Math.max(0, e.contactCd - dt);
        sys.updateBossAbility(e, dt);
      },
      initialCastT: () => 7,
    },
  };
}

/** 法师兽：蓄力 0.55 秒后发射慢速弹，蓄力期间闪烁预警 */
function updateCaster(sys: BehaviorCore, e: Enemy, d: number, dt: number): void {
  const r = CASTER_RANGED;
  if (!r) return;
  if (e.windupT > 0) {
    if (tickWindup(sys, e, dt)) {
      fireEnemyBolt(sys, e, r);
      e.castT = r.cd * rangedPressure(sys.host.elapsed()).cdMul;
    }
    return;
  }
  e.castT = Math.max(0, e.castT - dt);
  if (e.castT <= 0 && d <= r.fireRange) {
    e.windupT = r.windup;
    sfx.play('cast');
  }
}

/**
 * 投弹兽：蓄力 0.5 秒后锁定落点，延时落地爆炸。
 * 不发射直线弹，威胁完全来自地面红圈，玩家只要走出圈就能躲开。
 */
function updateMortar(sys: BehaviorCore, e: Enemy, d: number, dt: number): void {
  const r = MORTAR_RANGED;
  if (!r || !r.lob) return;
  if (e.windupT > 0) {
    if (tickWindup(sys, e, dt)) {
      lobBomb(sys, e, r);
      e.castT = r.cd * rangedPressure(sys.host.elapsed()).cdMul;
    }
    return;
  }
  e.castT = Math.max(0, e.castT - dt);
  if (e.castT <= 0 && d <= r.fireRange) {
    e.windupT = r.windup;
    sfx.play('cast');
  }
}

/** 抛射：按玩家当前速度预判落点，落地伤害与法师兽弹同源（含敌方增伤） */
function lobBomb(sys: BehaviorCore, e: Enemy, r: RangedConfig): void {
  const lob = r.lob;
  if (!lob) return;
  const p = sys.host.playerPos();
  const x = p.x + sys.getPlayerVx() * lob.flight * lob.lead;
  const y = p.y + sys.getPlayerVy() * lob.flight * lob.lead;
  const dmgAdd = spawnTuning(sys.host.elapsed()).dmgAdd;
  sys.hazards.push({
    x,
    y,
    t: lob.flight,
    dmg: r.projDmg + dmgAdd + e.dmgBonus,
    radius: lob.blastRadius,
    delay: lob.flight,
    color: 0xff8a5c,
  });
  sys.host.fx.ring(e.x, e.y, 26, 0xffb066);
  sfx.play('shoot');
}

/**
 * 冲锋兽：冷却结束后原地闪烁蓄力，然后锁定玩家方向直线突进。
 * 基础移速略低于玩家，但冲锋时远高于玩家，必须横移或冲刺规避。
 */
function updateCharger(sys: BehaviorCore, e: Enemy, d: number, dt: number): void {
  const c = CHARGER_CHARGE;
  if (!c) return;
  if (e.windupT > 0) {
    if (tickWindup(sys, e, dt)) {
      const p = sys.host.playerPos();
      e.chargeDir = Math.atan2(p.y - e.y, p.x - e.x);
      e.charging = true;
      e.chargeT = c.duration;
      sfx.play('dash');
    }
    return;
  }
  if (e.charging) {
    e.chargeT -= dt;
    if (e.chargeT <= 0) {
      e.charging = false;
      e.castT = c.cd;
    }
    return;
  }
  e.castT = Math.max(0, e.castT - dt);
  if (e.castT <= 0 && d <= c.minRange) {
    e.windupT = c.windup;
    sfx.play('cast');
  }
}

/**
 * 裂空跃蛛：蓄力后瞬移到玩家附近再扑击。
 * 瞬移没有弹道，必须靠蓄力闪烁提前判断它要出手。
 */
function updatePouncer(sys: BehaviorCore, e: Enemy, d: number, dt: number): void {
  const c = POUNCE;
  if (!c) return;
  if (e.recoverT > 0) {
    e.recoverT = Math.max(0, e.recoverT - dt);
    return;
  }
  if (e.windupT > 0) {
    if (tickWindup(sys, e, dt)) {
      const p = sys.host.playerPos();
      const a = Math.random() * Math.PI * 2;
      sys.host.fx.ring(e.x, e.y, 34, 0xb06bff);
      e.x = p.x + Math.cos(a) * c.distance;
      e.y = p.y + Math.sin(a) * c.distance;
      e.spr.setPosition(e.x, e.y);
      e.chargeDir = Math.atan2(p.y - e.y, p.x - e.x);
      e.charging = true;
      e.chargeT = c.duration;
      sys.host.fx.ring(e.x, e.y, 52, 0xb06bff);
      sfx.play('dash');
    }
    return;
  }
  if (e.charging) {
    e.chargeT -= dt;
    if (e.chargeT <= 0) {
      e.charging = false;
      e.recoverT = c.recover;
      e.castT = c.cd;
    }
    return;
  }
  e.castT = Math.max(0, e.castT - dt);
  if (e.castT <= 0 && d <= c.range) {
    e.windupT = c.windup;
    sfx.play('cast');
  }
}

/**
 * 盾牌兽：没有前摇，冷却到点直接朝玩家冲锋，冲锋中缓慢转向。
 * 血厚但频率低，冲锋结束后有 1.5 秒硬直，是集中输出的窗口。
 */
function updateBulwark(sys: BehaviorCore, e: Enemy, d: number, dt: number): void {
  const b = BULWARK;
  if (!b) return;
  if (e.recoverT > 0) {
    e.recoverT = Math.max(0, e.recoverT - dt);
    return;
  }
  if (e.charging) {
    const p = sys.host.playerPos();
    const want = Math.atan2(p.y - e.y, p.x - e.x);
    e.chargeDir = turnToward(e.chargeDir, want, b.turn * dt);
    e.chargeT -= dt;
    if (e.chargeT <= 0) {
      e.charging = false;
      e.recoverT = b.recover;
    }
    return;
  }
  e.castT = Math.max(0, e.castT - dt);
  if (e.castT <= 0 && d <= b.range) {
    const p = sys.host.playerPos();
    e.chargeDir = Math.atan2(p.y - e.y, p.x - e.x);
    e.charging = true;
    e.chargeT = b.duration;
    e.castT = b.cd;
    sfx.play('dash');
  }
}

/** 雷电兽：进入射程先蓄力 0.6 秒，之后每隔 cd 直接结算雷击，没有可躲的弹体 */
function updateThunder(sys: BehaviorCore, e: Enemy, d: number, dt: number): void {
  const z = THUNDER_ZAP;
  if (!z) return;
  if (e.windupT > 0) {
    if (tickWindup(sys, e, dt)) {
      zapPlayer(sys, e);
      e.castT = z.cd;
    }
    return;
  }
  e.castT = Math.max(0, e.castT - dt);
  if (e.castT <= 0 && d <= z.range) e.windupT = z.warn;
}

/** 雷击：瞬时结算 + 一道短暂光弧，玩家只能靠提前清理来规避 */
function zapPlayer(sys: BehaviorCore, e: Enemy): void {
  const p = sys.host.playerPos();
  sys.zaps.push({ x1: e.x, y1: e.y, x2: p.x, y2: p.y, t: ZAP_FX_TIME });
  sys.host.fx.ring(p.x, p.y, 30, 0x9fe8ff);
  sys.host.fx.spark(p.x, p.y, 0x9fe8ff, 0.9, 0.3);
  sfx.play('cast');
  if (!sys.host.playerInvulnerable()) sys.host.damagePlayer(e.dmg);
}

/** 追击兽：远远追着的时间越久跑得越快，贴身撞到玩家后重置回基础移速 */
function updateStalker(_sys: BehaviorCore, e: Enemy, d: number, dt: number): void {
  const h = STALKER_HUNT;
  if (!h) return;
  // 贴身后清零，下一次拉开距离重新逐秒提速
  if (d < e.radius + CONTACT_PAD) {
    e.huntT = 0;
    return;
  }
  e.huntT = Math.min(h.speedMax / h.speedGain, e.huntT + dt);
}

/** 火焰兽：贴身火环按间隔烫伤，脚下周期性留下熔渣 */
function updateFlame(sys: BehaviorCore, e: Enemy, dt: number): void {
  const a = FLAME_AURA;
  if (!a) return;
  const p = sys.host.playerPos();
  const d = Math.hypot(p.x - e.x, p.y - e.y);
  e.auraT = Math.max(0, e.auraT - dt);
  if (e.auraT <= 0 && d <= a.radius) {
    e.auraT = a.tickInterval;
    if (!sys.host.playerInvulnerable()) sys.host.damagePlayer(a.tickDmg);
  }
  e.castT = Math.max(0, e.castT - dt);
  if (e.castT > 0) return;
  e.castT = a.slagCd;
  if (countSlag(sys, ) >= a.slagMax) return;
  sys.hazards.push({
    // 复用圆形持续危险区：预警后每 0.5 秒结算一次
    kind: 'poison',
    x: e.x,
    y: e.y,
    t: a.slagWarn + a.slagLife,
    delay: a.slagWarn,
    duration: a.slagLife,
    dmg: a.slagDmg,
    radius: a.slagRadius,
    color: a.slagColor,
    tickT: 0,
    tickInterval: a.slagTickInterval,
    slag: true,
  });
}

/** 同屏熔渣数量：上限由火焰兽数据控制 */
function countSlag(sys: BehaviorCore, ): number {
  let n = 0;
  for (const h of sys.hazards) if (h.slag) n++;
  return n;
}

/** 受击 / 蓄力闪烁结束后恢复本体配色：冰霜减速优先压成冰蓝，否则保留词缀染色 */
export function restoreTint(_sys: BehaviorCore, e: Enemy): void {
  if (e.slowUntil > 0) {
    e.spr.setTint(SLOW_TINT);
    return;
  }
  const affix = e.affix ? AFFIX_BY_ID.get(e.affix) : undefined;
  if (affix) e.spr.setTint(affix.color);
  else e.spr.clearTint();
}

/**
 * 蓄力读招：前段只冻结 + 头顶机制图标（见 drawWindupIcons）读出要出什么招，
 * 最后 0.28 秒再高频闪白作为「马上出手」的收尾提示，避免整段高频闪白晃眼。
 * 返回 true 表示蓄力在本帧结束，调用方负责接上释放动作。
 */
function tickWindup(sys: BehaviorCore, e: Enemy, dt: number): boolean {
  e.windupT -= dt;
  if (e.windupT > 0 && e.windupT <= 0.28 && Math.floor(e.windupT * 18) % 2 === 0) {
    e.spr.setTintFill(0xffffff);
  } else {
    restoreTint(sys, e);
  }
  if (e.windupT > 0) return false;
  restoreTint(sys, e);
  return true;
}

/**
 * 迅捷精英：冷却结束后短暂蓄力，然后锁定方向冲刺一次。
 * 复用冲锋兽的字段（castT / windupT / charging / chargeT / chargeDir），参数取自 affixes.json。
 */
export function updateSwiftElite(sys: BehaviorCore, e: Enemy, a: AffixDef, d: number, dt: number): void {
  if (e.windupT > 0) {
    if (tickWindup(sys, e, dt)) {
      const p = sys.host.playerPos();
      e.chargeDir = Math.atan2(p.y - e.y, p.x - e.x);
      e.charging = true;
      e.chargeT = a.dashTime;
      e.trailT = 0;
      sys.host.fx.ring(e.x, e.y, 52, a.color);
      // 用专属滑哨替代玩家冲刺音，听声即可分辨是精英在突进
      sfx.play('affixSwift');
    }
    return;
  }
  if (e.charging) {
    // 冲刺拖尾：每 0.06 秒留一颗同色残影，速度感肉眼可读
    e.trailT -= dt;
    if (e.trailT <= 0) {
      e.trailT = 0.06;
      sys.host.fx.trail(e.x, e.y, a.color);
    }
    e.chargeT -= dt;
    if (e.chargeT <= 0) {
      e.charging = false;
      e.castT = a.dashCd;
    }
    return;
  }
  e.castT = Math.max(0, e.castT - dt);
  if (e.castT <= 0 && d <= 520) {
    e.windupT = a.dashWindup;
    sfx.play('cast');
  }
}

export function fireEnemyBolt(sys: BehaviorCore, e: Enemy, r: RangedConfig): void {
  const p = sys.host.playerPos();
  const angle = Math.atan2(p.y - e.y, p.x - e.x);
  const speed = r.projSpeed * rangedPressure(sys.host.elapsed()).projSpeedMul;
  const { dmgAdd } = spawnTuning(sys.host.elapsed());
  sys.spawnEnemyProj(
    e.x,
    e.y,
    angle,
    speed,
    r.projDmg + dmgAdd + e.dmgBonus,
    r.projRadius,
    r.fireRange / speed,
    1.15
  );
  sys.host.fx.ring(e.x, e.y, 26, 0xb06bff);
}


