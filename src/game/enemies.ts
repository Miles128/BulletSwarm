import Phaser from 'phaser';
import {
  BOSS_BIG_LOCK,
  BOSS_CHARGE_CD,
  BOSS_CHARGE_CHAIN_DMG,
  BOSS_CHARGE_CHAIN_RANGE,
  BOSS_CHARGE_CHAIN_WINDUP,
  BOSS_CHARGE_DMG,
  BOSS_CHARGE_MUL,
  BOSS_CHARGE_TIME,
  BOSS_CHARGE_WINDUP,
  BOSS_CONTACT_CD,
  BOSS_CONTACT_DMG,
  BOSS_ENDLESS_INTERVAL,
  BOSS_ENRAGE_CD,
  BOSS_ENRAGE_SPEED,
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
  BOSS_METEOR_WAVES,
  BOSS_METEOR_WAVE_GAP,
  BOSS_METEOR_WINDUP,
  BOSS_RING_CD,
  BOSS_RING_COUNT,
  BOSS_RING_DMG,
  BOSS_RING_SPEED_MUL,
  BOSS_RING_WINDUP,
  BOSS_RIFT_CD,
  BOSS_RIFT_COUNT,
  BOSS_RIFT_DELAY,
  BOSS_RIFT_DMG,
  BOSS_RIFT_MAX_R,
  BOSS_RIFT_MIN_R,
  BOSS_RIFT_RADIUS,
  BOSS_RIFT_WINDUP,
  BOSS_SLAM_CD,
  BOSS_SLAM_DMG,
  BOSS_SLAM_RADIUS,
  BOSS_SLOW_FLOOR,
  BOSS_SWEEP_BEAMS,
  BOSS_SWEEP_CD,
  BOSS_SWEEP_DARK,
  BOSS_SWEEP_DMG,
  BOSS_SWEEP_HALF_WIDTH,
  BOSS_SWEEP_HIT_CD,
  BOSS_SWEEP_LEN,
  BOSS_SWEEP_LIT,
  BOSS_SWEEP_SPEED,
  BOSS_SWEEP_TIME,
  BOSS_SWEEP_WINDUP,
  BOSS_TIMES,
  BOSS_WINDUP_MOVE,
  BOSS_SIZE,
  CONTACT_PAD,
  ELITE_SIZE,
  ELITE_SPEED,
  ENDGAME_INTERVAL,
  ENDGAME_INTERVAL_MIN,
  ENDGAME_CAP,
  ENDGAME_TIME,
  ENEMY_DISPLAY_SCALE,
  ENEMY_PROJ_MAX,
  EVENT_WARN,
} from './constants';
import { AFFIX_BY_ID, ENEMY_BY_ID } from './config';
import type { AffixDef, AffixId, EnemyDef, EnemyKindId, RangedConfig } from './types';
import type { Enemy, EnemyProj } from './entities';
import { ObjectPool, hideSprite } from './pool';
import { SpatialHash } from './spatial';
import type { FxSystem } from './fx';
import {
  bossEnrageTier,
  bossSkillDamage,
  bossChaseSpeed,
  bossHp,
  eliteAffixChance,
  enemySize,
  eventScaling,
  pickEnemyKind,
  rangedPressure,
  sampleSpawnAngle,
  spawnTuning,
  surroundCount,
} from './rules';
import { sfx } from '../audio/sfx';

/** 法师兽远程参数：数据层保证存在，缺失时行为直接跳过 */
const CASTER_RANGED = (ENEMY_BY_ID.get('caster') as EnemyDef | undefined)?.ranged;
/** 投弹兽远程参数：缺 lob 时不具备抛射能力 */
const MORTAR_RANGED = (ENEMY_BY_ID.get('mortar') as EnemyDef | undefined)?.ranged;
/** 冲锋兽参数：同上 */
const CHARGER_CHARGE = (ENEMY_BY_ID.get('charger') as EnemyDef | undefined)?.charge;

/** 周期事件类型 */
type EventKind = 'hunt' | 'rush' | 'treasure' | 'elite' | 'volley' | 'surround';

/** 事件文案与配色：预警卡片、落点标记与横幅共用同一份来源 */
const EVENT_INFO: Record<EventKind, { title: string; sub: string; color: number }> = {
  hunt: { title: '怪潮 · 围猎', sub: '疾行者把你团团围住', color: 0xef6b6b },
  rush: { title: '怪潮 · 疾潮', sub: '一群疾行者冲了过来', color: 0xff9f43 },
  treasure: { title: '财富 · 宝箱虫', sub: '击杀可获得大量金币', color: 0xffd166 },
  elite: { title: '威胁 · 双精英', sub: '两只精英同时出现', color: 0xb06bff },
  volley: { title: '事件 · 法师齐射', sub: '四名法师兽同时开始蓄力', color: 0x4fc3ff },
  surround: { title: '怪潮 · 合围', sub: '四面同时压上，找准方向突围', color: 0xff5d8f },
};

/** Boss 技能状态机：待机 / 冲锋 / 环爆 / 扇形 / 裂隙 / 陨石雨 / 旋光扫射 */
const BS = {
  IDLE: 0,
  CHARGE_WINDUP: 1,
  CHARGE_DASH: 2,
  RING_WINDUP: 3,
  FAN_WINDUP: 4,
  RIFT_WINDUP: 5,
  METEOR_WINDUP: 7,
  SWEEP_WINDUP: 8,
  SWEEP: 9,
} as const;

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
};

const BOSS_TINT: Record<number, number> = {
  [BS.CHARGE_WINDUP]: 0xff6b6b,
  [BS.RING_WINDUP]: 0xb06bff,
  [BS.FAN_WINDUP]: 0x4fc3ff,
  [BS.RIFT_WINDUP]: 0xff7a45,
  [BS.METEOR_WINDUP]: 0xff8a5c,
  [BS.SWEEP_WINDUP]: 0x4fc3ff,
};

/** 地面延迟落点：先画预警圈，延时后爆炸（裂隙 / 陨石 / 精英爆裂共用） */
interface BossHazard {
  x: number;
  y: number;
  t: number;
  dmg: number;
  radius: number;
  /** 从出现到引爆的总时长，用来画收缩圈 */
  delay: number;
  /** 落点与爆炸配色：裂隙红、陨石橙、爆裂跟词缀色 */
  color: number;
  /** 陨石会额外画一条从天而降的拖尾 */
  meteor?: boolean;
}

/** 事件预警：先显示 2.2 秒提示与落点，再真正刷怪 */
interface PendingEvent {
  kind: EventKind;
  t: number;
  side: number;
  marks: { x: number; y: number }[];
}

/**
 * 敌人系统依赖：场景注入玩家状态、伤害结算、属性倍率与界面反馈。
 * 敌人贴图、对象池、刷怪节奏、Boss 与事件波全部由 EnemySystem 自己持有。
 */
export interface EnemyHost {
  /** 按逻辑键取当前主题贴图 key */
  tex: (key: string) => string;
  /** 当前主题的叠加混合模式 */
  blendMode: () => Phaser.BlendModes;
  /** 玩家当前位置（刷怪与追击都以玩家为原点） */
  playerPos: () => { x: number; y: number };
  /** 玩家常速（Boss 与玩家同速追击，冲刺才有意义） */
  playerSpeed: () => number;
  /** 玩家是否处于无敌帧：敌人接触与弹体命中只在非无敌时结算伤害 */
  playerInvulnerable: () => boolean;
  /** 玩家受伤结算（含护甲 / 死亡判定） */
  damagePlayer: (dmg: number) => void;
  /** 普通怪贴身攻击：按独立攻击间隔结算，返回本次是否真正生效 */
  tryContactAttack: (dmg: number) => boolean;
  /** 当前局已进行的秒数，决定刷怪强度与 Boss / 事件时间轴 */
  elapsed: () => number;
  enemyHpMul: () => number;
  enemySpeedMul: () => number;
  /** 表现层 */
  fx: FxSystem;
  /** 命中顿帧 */
  addHitstop: (sec: number, throttleMs: number) => void;
  /** 顶部横幅提示 */
  banner: (title: string, sub: string) => void;
  /** 特殊事件预警卡片（事件类型 / 标题 / 副标题 / 预警秒数） */
  eventAlert: (kind: string, title: string, sub: string, seconds: number) => void;
  /** Boss 前摇屏幕脉冲：kind 为空表示立即收起 */
  bossWarning: (kind: string, seconds: number) => void;
}

/**
 * 敌人与刷怪系统：敌人 / 敌方弹体对象池、刷怪节奏、Boss、周期事件波、
 * 敌人行为与血条绘制。所有数值来自 src/data 与 rules，行为与拆分前完全一致。
 */
export class EnemySystem {
  /** 存活敌人列表（武器命中与空间哈希共用） */
  readonly enemies: Enemy[] = [];
  /** 敌方弹体列表 */
  readonly enemyProjs: EnemyProj[] = [];
  /** 每帧重建的空间哈希，供武器查询 */
  readonly hash = new SpatialHash<Enemy>(72);
  /** 当前存活的首领（HUD 血条读取） */
  boss: Enemy | null = null;
  /** 本局已击杀的首领数量 */
  bossKills = 0;

  private readonly enemyPool: ObjectPool<Phaser.GameObjects.Image>;
  private readonly enemyProjPool: ObjectPool<Phaser.GameObjects.Image>;
  private readonly bars: Phaser.GameObjects.Graphics;
  /** 预警层：冲锋方向线、砸地与裂隙范围圈、事件落点，全部单对象绘制 */
  private readonly telegraph: Phaser.GameObjects.Graphics;
  /** Boss 延迟生效的裂隙落点与环形弹幕 */
  private readonly hazards: BossHazard[] = [];
  /** 陨石雨尚未生成的波次：到点后以玩家当前位置重新取点 */
  private readonly meteorWaves: { t: number; dmg: number }[] = [];
  /** 事件预警状态：预警期间不刷怪，只画提示 */
  private pendingEvent: PendingEvent | null = null;

  private bossIdx = 0;
  private nextBossAt = BOSS_TIMES[0];
  private nextEventAt = 60;
  private lastEvent = '';
  private spawnAcc = 0;
  private eliteAt = 55;
  /** 终局潮累加器与一次性提示标记 */
  private endgameAcc = 0;
  private endgameAnnounced = false;
  /** 玩家速度追踪：投弹兽按它预判落点 */
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private hasPlayerPos = false;
  private playerVx = 0;
  private playerVy = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly host: EnemyHost
  ) {
    this.enemyPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('slime')), hideSprite);
    this.enemyProjPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('ebullet')), hideSprite);
    this.bars = scene.add.graphics().setDepth(9);
    this.telegraph = scene.add.graphics().setDepth(5);
  }

  /** 重开一局：敌人与弹体回池，Boss / 事件 / 刷怪计时清零 */
  reset(): void {
    for (const e of this.enemies) this.enemyPool.release(e.spr);
    for (const p of this.enemyProjs) this.enemyProjPool.release(p.spr);
    this.enemies.length = 0;
    this.enemyProjs.length = 0;
    this.bars.clear();
    this.telegraph.clear();
    this.hazards.length = 0;
    this.meteorWaves.length = 0;
    this.pendingEvent = null;
    this.host.bossWarning('', 0);
    this.boss = null;
    this.bossIdx = 0;
    this.bossKills = 0;
    this.nextBossAt = BOSS_TIMES[0];
    this.nextEventAt = 60;
    this.lastEvent = '';
    this.spawnAcc = 0;
    this.eliteAt = 55;
    this.endgameAcc = 0;
    this.endgameAnnounced = false;
    this.lastPlayerX = 0;
    this.lastPlayerY = 0;
    this.hasPlayerPos = false;
    this.playerVx = 0;
    this.playerVy = 0;
  }

  /** 切换皮肤：敌人与敌方弹体换贴图并重设混合模式 */
  applyTheme(): void {
    for (const e of this.enemies) e.spr.setTexture(this.host.tex(e.kind === 'elite' ? 'elite' : e.kind));
    for (const p of this.enemyProjs) p.spr.setTexture(this.host.tex('ebullet')).setBlendMode(this.host.blendMode());
  }

  /** 首领被击杀：清空血条引用并累计击杀数，同时清掉未生效的裂隙与弹幕 */
  notifyBossKilled(): void {
    this.boss = null;
    this.bossKills += 1;
    this.hazards.length = 0;
    this.meteorWaves.length = 0;
    this.host.bossWarning('', 0);
  }

  /**
   * 每帧推进（顺序与拆分前的 GameScene.update 一致）：
   * 清理死亡 → 刷怪 → Boss 召唤 → 事件波 → 敌人行为 → 血条 → 重建空间哈希。
   */
  update(dt: number): void {
    this.trackPlayer(dt);
    this.cleanupEnemies();
    this.spawnEnemies(dt);
    this.updateBossSpawn();
    this.updateEvents(dt);
    this.updateBossEffects(dt);
    this.updateEnemies(dt);
    this.drawTelegraphs();
    this.drawEnemyBars();
    this.rebuildHash();
  }

  /** 记录玩家每帧位移，换算成速度供投弹兽预判落点 */
  private trackPlayer(dt: number): void {
    const p = this.host.playerPos();
    if (this.hasPlayerPos && dt > 0.0001) {
      this.playerVx = (p.x - this.lastPlayerX) / dt;
      this.playerVy = (p.y - this.lastPlayerY) / dt;
    }
    this.lastPlayerX = p.x;
    this.lastPlayerY = p.y;
    this.hasPlayerPos = true;
  }

  // ---------------- 刷怪 ----------------

  private spawnEnemies(dt: number): void {
    const elapsed = this.host.elapsed();
    const { interval, cap } = spawnTuning(elapsed);
    this.spawnAcc += dt;
    let guard = 0;
    while (this.spawnAcc >= interval && guard++ < 12) {
      this.spawnAcc -= interval;
      if (this.enemies.length >= cap) break;
      let kind = pickEnemyKind(elapsed);
      // 远程怪同屏有上限，超出时退回史莱姆，避免后期弹幕过载
      if (kind === 'caster' && this.countKind('caster') >= this.casterLimit(elapsed)) kind = 'slime';
      if (kind === 'mortar' && MORTAR_RANGED && this.countKind('mortar') >= MORTAR_RANGED.maxCasters) {
        kind = 'slime';
      }
      this.spawnBiased(kind, elapsed);
    }
    if (elapsed >= this.eliteAt) {
      this.spawnEnemy('tank', true);
      // 精英出现间隔随时间缩短，后期更频繁
      this.eliteAt += Math.max(30, 45 - Math.floor(elapsed / 90) * 5);
    }
    this.spawnEndgame(dt, elapsed, cap);
  }

  /** 终局潮：9 分钟起持续额外刷怪，间隔随时间收紧，无尽阶段同样生效 */
  private spawnEndgame(dt: number, elapsed: number, cap: number): void {
    if (elapsed < ENDGAME_TIME) return;
    if (!this.endgameAnnounced) {
      this.endgameAnnounced = true;
      this.host.banner('终局 · 无尽潮', '坚持到最后即可获胜');
      sfx.play('warning');
    }
    const k = Math.min(1, (elapsed - ENDGAME_TIME) / 60);
    const interval = ENDGAME_INTERVAL + (ENDGAME_INTERVAL_MIN - ENDGAME_INTERVAL) * k;
    this.endgameAcc += dt;
    let guard = 0;
    while (this.endgameAcc >= interval && guard++ < 8) {
      this.endgameAcc -= interval;
      // 普通刷怪可能已经贴住 340 上限，终局潮单独放宽到 ENDGAME_CAP
      if (this.enemies.length >= Math.max(cap, ENDGAME_CAP)) break;
      this.spawnBiased(pickEnemyKind(elapsed), elapsed);
    }
  }

  /** 常规刷怪：方向走带偏差的抽样，让某段时间固定一侧更密 */
  private spawnBiased(kind: EnemyKindId, elapsed: number): void {
    this.spawnEnemy(kind, false, undefined, undefined, sampleSpawnAngle(elapsed));
  }

  private countKind(kind: EnemyKindId): number {
    let n = 0;
    for (const e of this.enemies) if (e.kind === kind) n++;
    return n;
  }

  /** 法师兽同屏上限：基础值来自 JSON，7 分钟后额外放宽 */
  private casterLimit(elapsed: number): number {
    return (CASTER_RANGED?.maxCasters ?? 0) + rangedPressure(elapsed).casterExtra;
  }

  private spawnEnemy(
    kindId: EnemyKindId,
    elite = false,
    at?: { x: number; y: number },
    eventScale?: { hpMul: number; dmgAdd: number },
    angle?: number
  ): void {
    const def = ENEMY_BY_ID.get(kindId) as EnemyDef;
    const boss = kindId === 'boss';
    const elapsed = this.host.elapsed();
    const p = this.host.playerPos();
    const dir = angle ?? Math.random() * Math.PI * 2;
    const dist = Math.max(this.scene.scale.width, this.scene.scale.height) * 0.5 + 90;
    const x = at?.x ?? p.x + Math.cos(dir) * dist;
    const y = at?.y ?? p.y + Math.sin(dir) * dist;
    const { hpScale, dmgAdd } = spawnTuning(elapsed);
    // Boss 血量按出场时间累乘成长（每分钟 33%），与小怪的线性成长区分开
    const hp = boss
      ? bossHp(elapsed, this.host.enemyHpMul(), this.bossIdx + 1)
      : Math.round((elite ? 650 : def.hp) * hpScale * this.host.enemyHpMul() * (eventScale?.hpMul ?? 1));

    // 体型：普通怪随血量平方根增长，精英与首领使用固定值
    const size = boss ? BOSS_SIZE : elite ? ELITE_SIZE : enemySize(def.hp);
    // 非首领贴图额外放大 10% 提升辨识度，碰撞半径仍按 size 计算
    const displayScale = boss ? size : size * ENEMY_DISPLAY_SCALE;
    const spr = this.enemyPool.acquire();
    spr
      .setTexture(this.host.tex(elite ? 'elite' : def.id))
      .setPosition(x, y)
      .setDepth(6)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .clearTint()
      .setRotation(0)
      .setScale(displayScale);

    // 精英可能是白板：带词缀概率随时间上升，词缀三选一
    const affix = elite ? this.rollAffix(elapsed) : undefined;
    if (affix) spr.setTint(affix.color);

    this.enemies.push({
      spr,
      x,
      y,
      hp,
      maxHp: hp,
      // Boss 追击速度每帧按距离重算，这里先给一个基准值
      speed: boss
        ? this.host.playerSpeed() * this.host.enemySpeedMul()
        : (elite ? ELITE_SPEED : def.speed) * this.host.enemySpeedMul() * (affix?.speedMul ?? 1),
      dmg: boss ? BOSS_CONTACT_DMG : (elite ? 12 : def.dmg) + dmgAdd + (eventScale?.dmgAdd ?? 0),
      dmgBonus: eventScale?.dmgAdd ?? 0,
      radius: elite ? 30 : def.radius * size,
      kind: boss ? 'boss' : elite ? 'elite' : def.id,
      affix: affix?.id,
      xp: boss ? 300 : elite ? 64 : def.xp,
      coins: boss ? 400 : elite ? 72 : def.coins,
      slowUntil: 0,
      slowMul: 1,
      flashUntil: 0,
      orbitUntil: 0,
      slamT: boss ? 3.5 : 0,
      chargeT: 0,
      charging: false,
      chargeDir: 0,
      castT: this.initialCastT(kindId),
      windupT: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      bossSkill: 0,
      bossSkillT: 0,
      bossCd: 3.5,
      bossDashDir: 0,
      phase: 0,
      aliveT: 0,
      chargeChain: 0,
      chargePower: 1,
      contactCd: 0,
      burnT: 0,
      bossNo: boss ? this.bossIdx + 1 : 0,
      sweepAngle: 0,
      sweepDir: Math.random() < 0.5 ? -1 : 1,
      sweepHitCd: 0,
      bigLockT: 0,
      trailT: 0,
    });

    if (boss) this.boss = this.enemies[this.enemies.length - 1];
    else if (elite) {
      sfx.play('elite');
      // 带词缀的精英额外用横幅点名；事件波里的精英已由事件预警提示，不重复刷屏
      if (affix && !eventScale) this.host.banner(`精英 · ${affix.name}`, affix.desc);
      // 词缀登场特效：一圈同色冲击波 + 顶点飘字，远处也能立刻分辨
      if (affix) {
        this.host.fx.ring(x, y, 96, affix.color);
        for (let i = 0; i < 6; i++) this.host.fx.spark(x, y, affix.color, 1, 0.5);
        this.host.fx.text(x, y - 48, affix.name, '#ffffff', 1.05);
        sfx.play('affixSpawn');
      }
    }
    if (kindId === 'treasure') sfx.play('coin');
  }

  /** 攻击计时初值：错开同批刷出的同类，避免整群同步开火 */
  private initialCastT(kind: EnemyKindId): number {
    if (kind === 'caster' && CASTER_RANGED) return CASTER_RANGED.cd * (0.6 + Math.random() * 0.4);
    if (kind === 'mortar' && MORTAR_RANGED) return MORTAR_RANGED.cd * (0.6 + Math.random() * 0.4);
    if (kind === 'charger' && CHARGER_CHARGE) return CHARGER_CHARGE.cd * (0.5 + Math.random() * 0.5);
    return kind === 'boss' ? 7 : 0;
  }

  /** 按当前时间点掷一次词缀：大概率白板，后期几乎必带 */
  private rollAffix(elapsed: number): AffixDef | undefined {
    if (Math.random() >= eliteAffixChance(elapsed)) return undefined;
    const pool: AffixId[] = ['blast', 'split', 'swift'];
    return AFFIX_BY_ID.get(pool[Math.floor(Math.random() * pool.length)]);
  }

  /** 按时间表在 3 / 6 / 9 分钟召出 Boss，之后每 3 分钟一只；上一只未死则等待 */
  private updateBossSpawn(): void {
    if (this.host.elapsed() < this.nextBossAt || this.boss) return;
    this.spawnEnemy('boss');
    this.bossIdx += 1;
    // 定点首领用时间表；之后按实际出场时间顺延，保证无尽阶段每 3 分钟一只
    const scheduled = BOSS_TIMES[this.bossIdx];
    this.nextBossAt =
      scheduled ?? Math.max(this.nextBossAt + BOSS_ENDLESS_INTERVAL, this.host.elapsed() + BOSS_ENDLESS_INTERVAL);
    this.host.banner(`警告 · 首领降临`, `第 ${this.bossIdx} 只首领出现`);
    sfx.play('elite');
  }

  /** 周期事件波：首次 60 秒，之后每 55–75 秒随机一次；先预警 2.2 秒再刷怪 */
  private updateEvents(dt: number): void {
    const elapsed = this.host.elapsed();

    // 预警阶段：只推进倒计时并绘制落点，时间到才真正刷怪
    if (this.pendingEvent) {
      this.pendingEvent.t -= dt;
      if (this.pendingEvent.t <= 0) {
        const { kind, side, marks } = this.pendingEvent;
        this.pendingEvent = null;
        this.triggerEvent(kind, side, marks);
      }
      return;
    }

    if (elapsed < this.nextEventAt) return;
    this.nextEventAt = elapsed + 55 + Math.random() * 20;
    const all: EventKind[] = ['hunt', 'rush', 'treasure', 'elite'];
    // 4 分钟后才可能出现法师兽齐射，避免前期远程压力过高
    if (elapsed >= 240) all.push('volley');
    // 5 分钟后加入合围：四面同时压上，数量随时间继续增长
    if (elapsed >= 300) all.push('surround');
    const choices = all.filter((k) => k !== this.lastEvent);
    const kind = choices[Math.floor(Math.random() * choices.length)];
    this.lastEvent = kind;
    const side = Math.floor(Math.random() * 4);
    const marks = this.planEventMarks(kind);
    this.pendingEvent = { kind, t: EVENT_WARN, side, marks };
    const info = EVENT_INFO[kind];
    this.host.eventAlert(kind, info.title, info.sub, EVENT_WARN);
    sfx.play('warning');
  }

  /** 预警阶段就确定静止类事件的落点，保证地面标记与实际刷怪位置一致 */
  private planEventMarks(kind: EventKind): { x: number; y: number }[] {
    const p = this.host.playerPos();
    const marks: { x: number; y: number }[] = [];
    // 落点尽量保持在可视范围内，否则预警圈画在屏幕外等于没有
    const short = Math.min(this.scene.scale.width, this.scene.scale.height);
    // 事件落点数量随时间增长，与 triggerEvent 中的实际刷怪数量保持一致
    const { countMul } = eventScaling(this.host.elapsed());
    if (kind === 'treasure') {
      const n = Math.min(6, Math.round(2 * countMul));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.8;
        const r = short * 0.32 + Math.random() * short * 0.22;
        marks.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
      }
    } else if (kind === 'elite') {
      const n = Math.min(4, Math.round(2 * countMul));
      const baseA = Math.random() * Math.PI * 2;
      const dist = Math.min(320, Math.max(170, short * 0.36));
      for (let i = 0; i < n; i++) {
        const a = baseA + (i / n) * Math.PI * 2;
        marks.push({ x: p.x + Math.cos(a) * dist, y: p.y + Math.sin(a) * dist });
      }
    } else if (kind === 'volley') {
      const n = Math.min(12, Math.round(4 * countMul));
      const r = Math.min(340, Math.max(170, short * 0.42));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.35;
        marks.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
      }
    }
    return marks;
  }

  private triggerEvent(kind: EventKind, side: number, marks: { x: number; y: number }[]): void {
    sfx.play('event');
    const p = this.host.playerPos();
    const room = Math.max(0, 340 - this.enemies.length);
    const info = EVENT_INFO[kind];
    // 事件强度与数量随时间成长
    const scaling = eventScaling(this.host.elapsed());
    const scale = { hpMul: scaling.hpMul, dmgAdd: scaling.dmgAdd };
    const grow = (base: number): number => Math.round(base * scaling.countMul);
    if (kind === 'hunt') {
      const n = Math.min(grow(26), room);
      const r = Math.max(this.scene.scale.width, this.scene.scale.height) * 0.5 + 70;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        this.spawnEnemy(
          'runner',
          false,
          {
            x: p.x + Math.cos(a) * r,
            y: p.y + Math.sin(a) * r,
          },
          scale
        );
      }
    } else if (kind === 'rush') {
      const n = Math.min(grow(22), room);
      const halfW = this.scene.scale.width * 0.5;
      const halfH = this.scene.scale.height * 0.5;
      for (let i = 0; i < n; i++) {
        const jitter = (i / Math.max(1, n) - 0.5) * 1.5;
        let x = p.x;
        let y = p.y;
        if (side === 0) {
          x += halfW + 80;
          y += jitter * halfH;
        } else if (side === 1) {
          x -= halfW + 80;
          y += jitter * halfH;
        } else if (side === 2) {
          y += halfH + 80;
          x += jitter * halfW;
        } else {
          y -= halfH + 80;
          x += jitter * halfW;
        }
        this.spawnEnemy('runner', false, { x, y }, scale);
      }
    } else if (kind === 'treasure') {
      const n = Math.min(marks.length, room);
      for (let i = 0; i < n; i++) this.spawnEnemy('treasure', false, marks[i], scale);
    } else if (kind === 'volley') {
      // 齐射事件必须真的刷出法师兽：常规刷怪会长期把同屏法师兽顶到上限，
      // 若还按剩余空位裁剪，事件就会播完预警却一只都不刷（全部退化成史莱姆）。
      // 事件允许临时超出上限，多出的部分会随时间被消耗回正常水平。
      const n = Math.min(marks.length, room);
      for (let i = 0; i < n; i++) {
        this.spawnEnemy('caster', false, marks[i], scale);
        const e = this.enemies[this.enemies.length - 1];
        // 错开蓄力，形成连续但可躲的慢速弹压力
        if (e) e.castT = 0.9 + i * 0.25;
      }
    } else if (kind === 'surround') {
      // 合围：四面等量压上，混编疾行者与冲锋兽，数量随游戏时间线性增长
      const n = Math.min(surroundCount(this.host.elapsed()), room);
      const halfW = this.scene.scale.width * 0.5;
      const halfH = this.scene.scale.height * 0.5;
      const perSide = Math.max(1, Math.ceil(n / 4));
      for (let i = 0; i < n; i++) {
        const s = i % 4;
        const jitter = (Math.floor(i / 4) / perSide - 0.5) * 1.4;
        let x = p.x;
        let y = p.y;
        if (s === 0) {
          x += halfW + 80;
          y += jitter * halfH;
        } else if (s === 1) {
          x -= halfW + 80;
          y += jitter * halfH;
        } else if (s === 2) {
          y += halfH + 80;
          x += jitter * halfW;
        } else {
          y -= halfH + 80;
          x += jitter * halfW;
        }
        this.spawnEnemy(i % 3 === 0 ? 'charger' : 'runner', false, { x, y }, scale);
      }
    } else {
      const n = Math.min(marks.length, room);
      for (let i = 0; i < n; i++) this.spawnEnemy('tank', true, marks[i], scale);
    }
    this.host.banner(info.title, info.sub);
  }

  // ---------------- 敌人行为 ----------------

  private updateEnemies(dt: number): void {
    const now = this.scene.time.now;
    const p = this.host.playerPos();
    for (const e of this.enemies) {
      if (e.flashUntil && now > e.flashUntil) {
        e.flashUntil = 0;
        this.restoreTint(e);
      }
      if (e.kind === 'boss') {
        e.contactCd = Math.max(0, e.contactCd - dt);
        this.updateBossAbility(e, dt);
      }

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;

      // 迅捷精英：基础移速更高，还会周期性短冲
      const swift = e.kind === 'elite' && e.affix === 'swift' ? AFFIX_BY_ID.get('swift') : undefined;

      if (e.kind === 'caster') this.updateCaster(e, d, dt);
      if (e.kind === 'mortar') this.updateMortar(e, d, dt);
      if (e.kind === 'charger') this.updateCharger(e, d, dt);
      if (swift) this.updateSwiftElite(e, swift, d, dt);

      let sp = e.speed;
      // Boss 追击速度随距离变化：远离时 1.4 倍、贴身 1 倍；
      // 前摇（含砸地蓄力）不站桩，只把移速压到 0.75，保留读招与走位空间
      if (e.kind === 'boss') {
        const windup = e.charging || (e.bossSkill !== BS.IDLE && e.bossSkill !== BS.SWEEP);
        const enrage = bossEnrageTier(e.aliveT);
        sp =
          bossChaseSpeed(this.host.playerSpeed(), this.host.enemySpeedMul(), d, e.bossNo) *
          (windup ? BOSS_WINDUP_MOVE : 1) *
          (1 + BOSS_ENRAGE_SPEED * enrage);
      }
      if (swift && e.charging) sp *= swift.dashMul;
      else if (e.kind === 'charger' && e.charging && CHARGER_CHARGE) sp *= CHARGER_CHARGE.speedMul;
      // Boss 减速抵抗：冰霜最多把它压到 75% 速度，不会变成慢速靶子
      if (e.slowUntil > now) sp *= e.kind === 'boss' ? Math.max(BOSS_SLOW_FLOOR, e.slowMul) : e.slowMul;
      // 蓄力期间原地不动，给玩家明确的可读窗口
      if (
        (e.kind === 'caster' || e.kind === 'mortar' || e.kind === 'charger' || swift) &&
        e.windupT > 0
      ) {
        sp = 0;
      }

      // 普通怪直线追击；法师兽保持距离并缓慢横移
      let mx = dx / d;
      let my = dy / d;
      if (e.kind === 'boss') {
        if (e.bossSkill === BS.CHARGE_DASH) {
          // 冲锋阶段沿锁定方向高速突进，玩家必须横移或冲刺躲开
          sp = this.host.playerSpeed() * BOSS_CHARGE_MUL;
          mx = Math.cos(e.bossDashDir);
          my = Math.sin(e.bossDashDir);
        }
      } else if ((e.kind === 'charger' || swift) && e.charging) {
        mx = Math.cos(e.chargeDir);
        my = Math.sin(e.chargeDir);
      } else if (e.kind === 'caster' || e.kind === 'mortar') {
        // 两种远程怪都保持距离：太近后退，进入射程区间后缓慢横移
        const keep = e.kind === 'caster' ? CASTER_RANGED : MORTAR_RANGED;
        if (keep) {
          if (d < keep.keepMin) {
            mx = -mx;
            my = -my;
            sp *= 0.85;
          } else if (d <= keep.keepMax) {
            mx = (-dy / d) * e.strafeDir;
            my = (dx / d) * e.strafeDir;
            sp *= 0.55;
          }
        }
      }

      if (d > 1) {
        e.x += mx * sp * dt;
        e.y += my * sp * dt;
      }
      e.spr.setPosition(e.x, e.y);
      if (e.kind === 'runner') e.spr.setRotation(Math.atan2(dy, dx));
      if (e.kind === 'charger') e.spr.setRotation(e.charging ? e.chargeDir : Math.atan2(dy, dx));

      const rr = e.radius + CONTACT_PAD;
      if (d < rr && !this.host.playerInvulnerable()) {
        if (e.kind === 'boss') {
          // Boss 贴身伤害走独立间隔：同速追击时不能靠 0.2 秒帧伤瞬间融化玩家
          if (e.contactCd <= 0) {
            const dmg =
              e.bossSkill === BS.CHARGE_DASH
                ? Math.round(this.bossSkillDmg(e, BOSS_CHARGE_DMG) * e.chargePower)
                : BOSS_CONTACT_DMG;
            this.host.damagePlayer(dmg);
            e.contactCd = BOSS_CONTACT_CD;
          }
        } else this.host.tryContactAttack(e.dmg);
      }
    }
  }

  /** 法师兽：蓄力 0.55 秒后发射慢速弹，蓄力期间闪烁预警 */
  private updateCaster(e: Enemy, d: number, dt: number): void {
    const r = CASTER_RANGED;
    if (!r) return;
    if (e.windupT > 0) {
      e.windupT -= dt;
      if (Math.floor(e.windupT * 18) % 2 === 0) e.spr.setTintFill(0xffffff);
      else e.spr.clearTint();
      if (e.windupT <= 0) {
        e.spr.clearTint();
        this.fireEnemyBolt(e, r);
        e.castT = r.cd * rangedPressure(this.host.elapsed()).cdMul;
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
  private updateMortar(e: Enemy, d: number, dt: number): void {
    const r = MORTAR_RANGED;
    if (!r || !r.lob) return;
    if (e.windupT > 0) {
      e.windupT -= dt;
      if (Math.floor(e.windupT * 18) % 2 === 0) e.spr.setTintFill(0xffffff);
      else e.spr.clearTint();
      if (e.windupT <= 0) {
        e.spr.clearTint();
        this.lobBomb(e, r);
        e.castT = r.cd * rangedPressure(this.host.elapsed()).cdMul;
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
  private lobBomb(e: Enemy, r: RangedConfig): void {
    const lob = r.lob;
    if (!lob) return;
    const p = this.host.playerPos();
    const x = p.x + this.playerVx * lob.flight * lob.lead;
    const y = p.y + this.playerVy * lob.flight * lob.lead;
    const dmgAdd = spawnTuning(this.host.elapsed()).dmgAdd;
    this.hazards.push({
      x,
      y,
      t: lob.flight,
      dmg: r.projDmg + dmgAdd + e.dmgBonus,
      radius: lob.blastRadius,
      delay: lob.flight,
      color: 0xff8a5c,
    });
    this.host.fx.ring(e.x, e.y, 26, 0xffb066);
    sfx.play('shoot');
  }

  /**
   * 冲锋兽：冷却结束后原地闪烁蓄力，然后锁定玩家方向直线突进。
   * 基础移速略低于玩家，但冲锋时远高于玩家，必须横移或冲刺规避。
   */
  private updateCharger(e: Enemy, d: number, dt: number): void {
    const c = CHARGER_CHARGE;
    if (!c) return;
    if (e.windupT > 0) {
      e.windupT -= dt;
      if (Math.floor(e.windupT * 18) % 2 === 0) e.spr.setTintFill(0xffffff);
      else e.spr.clearTint();
      if (e.windupT <= 0) {
        e.spr.clearTint();
        const p = this.host.playerPos();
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

  /** 受击 / 蓄力闪烁结束后恢复本体配色：带词缀的精英保持词缀染色 */
  private restoreTint(e: Enemy): void {
    const affix = e.affix ? AFFIX_BY_ID.get(e.affix) : undefined;
    if (affix) e.spr.setTint(affix.color);
    else e.spr.clearTint();
  }

  /**
   * 迅捷精英：冷却结束后短暂蓄力，然后锁定方向冲刺一次。
   * 复用冲锋兽的字段（castT / windupT / charging / chargeT / chargeDir），参数取自 affixes.json。
   */
  private updateSwiftElite(e: Enemy, a: AffixDef, d: number, dt: number): void {
    if (e.windupT > 0) {
      e.windupT -= dt;
      if (Math.floor(e.windupT * 18) % 2 === 0) e.spr.setTintFill(0xffffff);
      else this.restoreTint(e);
      if (e.windupT <= 0) {
        this.restoreTint(e);
        const p = this.host.playerPos();
        e.chargeDir = Math.atan2(p.y - e.y, p.x - e.x);
        e.charging = true;
        e.chargeT = a.dashTime;
        e.trailT = 0;
        this.host.fx.ring(e.x, e.y, 52, a.color);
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
        this.host.fx.trail(e.x, e.y, a.color);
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

  /**
   * 精英死亡时的词缀结算（由 GameScene.killEnemy 调用）：
   * 爆裂进入延迟爆炸队列，分裂就地生成两只小怪。
   */
  onEnemyKilled(e: Enemy): void {
    const affix = e.affix ? AFFIX_BY_ID.get(e.affix) : undefined;
    if (!affix) return;
    if (affix.id === 'blast') {
      this.hazards.push({
        x: e.x,
        y: e.y,
        t: affix.blastDelay,
        dmg: Math.round(e.dmg * affix.blastDmgMul),
        radius: affix.blastRadius,
        delay: affix.blastDelay,
        color: affix.color,
      });
      this.host.fx.ring(e.x, e.y, affix.blastRadius, affix.color);
      for (let i = 0; i < 5; i++) this.host.fx.spark(e.x, e.y, affix.color, 1.1, 0.45);
      sfx.play('affixBlast');
    } else if (affix.id === 'split') {
      sfx.play('affixSplit');
      for (let i = 0; i < affix.splitCount; i++) {
        const a = (i / affix.splitCount) * Math.PI * 2;
        this.spawnEnemy('runner', false, {
          x: e.x + Math.cos(a) * 34,
          y: e.y + Math.sin(a) * 34,
        });
        const child = this.enemies[this.enemies.length - 1];
        if (!child) continue;
        child.hp = Math.max(1, Math.round(e.maxHp * affix.splitHpMul));
        child.maxHp = child.hp;
        child.radius *= 0.8;
        child.spr.setScale(child.spr.scale * 0.8);
        // 分裂特效：每只小怪落点炸一圈同色涟漪
        this.host.fx.ring(child.x, child.y, 46, affix.color);
        this.host.fx.spark(child.x, child.y, affix.color, 0.9, 0.35);
      }
    }
  }

  private fireEnemyBolt(e: Enemy, r: RangedConfig): void {
    const p = this.host.playerPos();
    const angle = Math.atan2(p.y - e.y, p.x - e.x);
    const speed = r.projSpeed * rangedPressure(this.host.elapsed()).projSpeedMul;
    const { dmgAdd } = spawnTuning(this.host.elapsed());
    this.spawnEnemyProj(
      e.x,
      e.y,
      angle,
      speed,
      r.projDmg + dmgAdd + e.dmgBonus,
      r.projRadius,
      r.fireRange / speed,
      1.15
    );
    this.host.fx.ring(e.x, e.y, 26, 0xb06bff);
  }

  /** Boss 扇形弹幕：朝玩家方向散布 7 发慢速弹，横向移动即可躲开 */
  private fireBossVolley(e: Enemy): void {
    const p = this.host.playerPos();
    const base = Math.atan2(p.y - e.y, p.x - e.x);
    const { dmgAdd } = spawnTuning(this.host.elapsed());
    const count = BOSS_FAN_COUNT;
    const speed = this.host.playerSpeed() * BOSS_FAN_SPEED_MUL;
    for (let i = 0; i < count; i++) {
      if (this.enemyProjs.length >= ENEMY_PROJ_MAX) break;
      const angle = base + (i - (count - 1) / 2) * BOSS_FAN_STEP;
      this.spawnEnemyProj(
        e.x,
        e.y,
        angle,
        speed,
        this.bossSkillDmg(e, BOSS_FAN_DMG) + Math.floor(dmgAdd / 2),
        10,
        3.4,
        1.35
      );
    }
    this.host.fx.ring(e.x, e.y, 90, 0xff6b9d);
    sfx.play('bossRelease');
  }

  /** 敌方弹体统一入池：位置、方向、速度、伤害与存活时间一次写全 */
  private spawnEnemyProj(
    x: number,
    y: number,
    angle: number,
    speed: number,
    dmg: number,
    radius: number,
    life: number,
    scale: number
  ): void {
    if (this.enemyProjs.length >= ENEMY_PROJ_MAX) return;
    const spr = this.enemyProjPool.acquire();
    spr
      .setTexture(this.host.tex('ebullet'))
      .setPosition(x, y)
      .setDepth(8)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .clearTint()
      .setRotation(0)
      .setScale(scale)
      .setBlendMode(this.host.blendMode());
    this.enemyProjs.push({
      spr,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      dmg,
      radius,
      life,
    });
  }

  /** 敌方弹体：慢速直线飞行，命中玩家或飞行超时后回收 */
  updateProjectiles(dt: number): void {
    const p = this.host.playerPos();
    for (let i = this.enemyProjs.length - 1; i >= 0; i--) {
      const proj = this.enemyProjs[i];
      proj.life -= dt;
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      proj.spr.setPosition(proj.x, proj.y).setRotation(proj.spr.rotation + 3 * dt);

      const rr = proj.radius + 16;
      if ((p.x - proj.x) ** 2 + (p.y - proj.y) ** 2 < rr * rr) {
        if (!this.host.playerInvulnerable()) this.host.damagePlayer(proj.dmg);
        this.host.fx.spark(proj.x, proj.y, 0xc04dff, 1, 0.2);
        this.enemyProjPool.release(proj.spr);
        this.enemyProjs.splice(i, 1);
        continue;
      }
      if (proj.life <= 0) {
        this.enemyProjPool.release(proj.spr);
        this.enemyProjs.splice(i, 1);
      }
    }
  }

  /** Boss 技能状态机：待机时按牌组抽技能 */
  private updateBossAbility(e: Enemy, dt: number): void {
    // 狂暴计时：存活越久移速与技能节奏越快，避免被无限风筝
    e.aliveT += dt;
    const enrage = bossEnrageTier(e.aliveT);
    if (enrage > e.phase) {
      e.phase = enrage;
      this.host.banner(`首领 · 狂暴 ${enrage}`, enrage === 1 ? '移速与技能节奏提升' : '全面提速');
      this.host.fx.ring(e.x, e.y, 200, 0xffd166);
      sfx.play('bossRage');
    }
    // 两个大招生效后进入互斥锁，短期内不抽另一个
    if (e.bigLockT > 0) e.bigLockT = Math.max(0, e.bigLockT - dt);

    if (e.bossSkill !== BS.IDLE) {
      this.advanceBossSkill(e, dt);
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
        this.host.fx.ring(e.x, e.y, BOSS_SLAM_RADIUS, 0xef6b6b);
        this.host.addHitstop(0.035, 120);
        sfx.play('explode');
        const p = this.host.playerPos();
        if (Math.hypot(p.x - e.x, p.y - e.y) < BOSS_SLAM_RADIUS && !this.host.playerInvulnerable())
          this.host.damagePlayer(this.bossSkillDmg(e, BOSS_SLAM_DMG));
      }
      return;
    }

    e.bossCd = Math.max(0, e.bossCd - dt);
    if (e.bossCd > 0) return;
    const deck: number[] = [BS.CHARGE_WINDUP, BS.RING_WINDUP, BS.FAN_WINDUP, BS.RIFT_WINDUP];
    // 陨石雨 / 旋光扫射是第 2、3 只首领的专属大招，释放后 6 秒内互斥
    if (e.bossNo >= 2 && e.bigLockT <= 0) deck.push(BS.METEOR_WINDUP, BS.SWEEP_WINDUP);
    this.startBossSkill(e, deck[Math.floor(Math.random() * deck.length)]);
  }

  /** 技能起手：统一设置前摇；裂隙在起手瞬间就把落点标记铺出去 */
  private startBossSkill(e: Enemy, skill: number): void {
    e.bossSkill = skill;
    const warn = BOSS_WARN[skill];
    if (warn) this.host.bossWarning(warn.kind, warn.seconds);
    this.tintBoss(e, skill);
    switch (skill) {
      case BS.CHARGE_WINDUP: {
        // 前摇开始时锁定方向，地面预警线就是实际冲锋路径
        const p = this.host.playerPos();
        e.bossDashDir = Math.atan2(p.y - e.y, p.x - e.x);
        e.chargeChain = 1;
        e.chargePower = 1;
        e.bossSkillT = BOSS_CHARGE_WINDUP;
        this.host.fx.ring(e.x, e.y, 60, 0xef6b6b);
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
        const p = this.host.playerPos();
        // 15 个落点铺满一圈，再叠少量随机抖动，避免全挤在同一侧
        const count = BOSS_RIFT_COUNT;
        const span = BOSS_RIFT_MAX_R - BOSS_RIFT_MIN_R;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
          const r = BOSS_RIFT_MIN_R + Math.random() * span;
          // 错开爆炸时间，避免同一帧连续多次爆炸糊在一起
          const t = BOSS_RIFT_DELAY + i * 0.12;
          this.hazards.push({
            x: p.x + Math.cos(a) * r,
            y: p.y + Math.sin(a) * r,
            t,
            dmg: this.bossSkillDmg(e, BOSS_RIFT_DMG),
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
        this.host.fx.ring(e.x, e.y, 130, 0xff8a5c);
        for (let i = 0; i < 6; i++) this.host.fx.spark(e.x, e.y, 0xffb27a, 1.1, 0.5);
        this.host.banner('首领 · 陨石雨', '连续落点，跑起来拉开距离');
        break;
      case BS.SWEEP_WINDUP:
        e.bossSkillT = BOSS_SWEEP_WINDUP;
        e.sweepAngle = Math.random() * Math.PI * 2;
        e.sweepDir = Math.random() < 0.5 ? -1 : 1;
        e.sweepHitCd = 0;
        sfx.play('bossSweep');
        this.host.fx.ring(e.x, e.y, 110, 0x4fc3ff);
        this.host.banner('首领 · 旋光扫射', '躲进光束缝隙，或跟着光束绕圈');
        break;
      default:
        e.bossSkillT = 0.5;
    }
  }

  /** 推进当前技能：前摇结束触发效果，然后回到待机并进入冷却 */
  private advanceBossSkill(e: Enemy, dt: number): void {
    e.bossSkillT -= dt;
    if (e.bossSkillT > 0) {
      // 扫射持续期间逐帧判定光束；其余状态让本体按技能配色闪烁
      if (e.bossSkill === BS.SWEEP) this.updateSweep(e, dt);
      else this.tintBoss(e, e.bossSkill);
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
        const p = this.host.playerPos();
        const chainDist = Math.hypot(p.x - e.x, p.y - e.y);
        if (e.chargeChain > 0 && chainDist <= BOSS_CHARGE_CHAIN_RANGE) {
          // 二段冲锋：短前摇、半伤害，专门惩罚只会直线拉扯的走位
          e.chargeChain = 0;
          e.chargePower = BOSS_CHARGE_CHAIN_DMG;
          e.bossSkill = BS.CHARGE_WINDUP;
          e.bossSkillT = BOSS_CHARGE_CHAIN_WINDUP;
          e.bossDashDir = Math.atan2(p.y - e.y, p.x - e.x);
          this.host.bossWarning('charge', BOSS_CHARGE_CHAIN_WINDUP);
          this.tintBoss(e, BS.CHARGE_WINDUP);
          this.host.fx.ring(e.x, e.y, 60, 0xef6b6b);
          sfx.play('bossCharge');
          break;
        }
        // 冲锋结束后的硬直由待机冷却承担，玩家可安全输出
        this.endBossSkill(e, BOSS_CHARGE_CD);
        this.host.fx.ring(e.x, e.y, 120, 0xef6b6b);
        this.host.addHitstop(0.03, 120);
        break;
      }
      case BS.RING_WINDUP:
        this.fireBossRing(e);
        this.endBossSkill(e, BOSS_RING_CD);
        break;
      case BS.FAN_WINDUP:
        this.fireBossVolley(e);
        this.endBossSkill(e, BOSS_FAN_CD);
        break;
      case BS.RIFT_WINDUP:
        this.endBossSkill(e, BOSS_RIFT_CD);
        break;
      case BS.METEOR_WINDUP:
        this.spawnMeteors(e);
        this.endBossSkill(e, BOSS_METEOR_CD);
        e.bigLockT = BOSS_BIG_LOCK;
        break;
      case BS.SWEEP_WINDUP:
        e.bossSkill = BS.SWEEP;
        e.bossSkillT = BOSS_SWEEP_TIME;
        e.sweepHitCd = 0;
        sfx.play('bossRelease');
        break;
      case BS.SWEEP:
        this.endBossSkill(e, BOSS_SWEEP_CD);
        e.bigLockT = BOSS_BIG_LOCK;
        break;
      default:
        e.bossSkill = BS.IDLE;
        break;
    }
  }

  /** Boss 技能伤害统一走成长公式；elapsed 取局内时间，bossNo 区分第几只首领 */
  private bossSkillDmg(e: Enemy, base: number): number {
    return bossSkillDamage(base, e.bossNo, this.host.elapsed());
  }

  private endBossSkill(e: Enemy, cd: number): void {
    e.bossSkill = BS.IDLE;
    e.bossSkillT = 0;
    e.spr.clearTint();
    this.host.bossWarning('', 0);
    // 狂暴压缩技能冷却
    const enrage = bossEnrageTier(e.aliveT);
    e.bossCd = cd * Math.max(0.5, 1 - BOSS_ENRAGE_CD * enrage);
  }

  /** 陨石雨：分 3 波、每波 8 颗；每波以玩家当前位置重新取点，逼迫持续变向 */
  private spawnMeteors(e: Enemy): void {
    const dmg = this.bossSkillDmg(e, BOSS_METEOR_DMG);
    for (let w = 1; w < BOSS_METEOR_WAVES; w++) {
      this.meteorWaves.push({ t: w * BOSS_METEOR_WAVE_GAP, dmg });
    }
    this.spawnMeteorWave(dmg);
    this.host.addHitstop(0.04, 140);
    sfx.play('explode');
  }

  /** 单波陨石：以当前玩家位置为圆心铺 8 个落点，按固定间隔逐颗引爆 */
  private spawnMeteorWave(dmg: number): void {
    const p = this.host.playerPos();
    for (let i = 0; i < BOSS_METEOR_PER_WAVE; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = BOSS_METEOR_MIN_R + Math.random() * (BOSS_METEOR_MAX_R - BOSS_METEOR_MIN_R);
      const t = i * BOSS_METEOR_GAP;
      this.hazards.push({
        x: p.x + Math.cos(a) * r,
        y: p.y + Math.sin(a) * r,
        t,
        dmg,
        radius: BOSS_METEOR_RADIUS,
        // 预警圈从 0.35 秒前开始收缩，落点一出现就能被看到
        delay: t + 0.35,
        color: 0xff8a5c,
        meteor: true,
      });
    }
    this.host.fx.ring(p.x, p.y, BOSS_METEOR_MAX_R, 0xff8a5c);
  }

  /**
   * 旋光扫射：三条辐条绕本体缓慢旋转，光束「亮段命中 / 暗段安全」。
   * 伤害按玩家独立冷却结算，不依赖受击无敌帧。
   */
  private updateSweep(e: Enemy, dt: number): void {
    e.sweepHitCd = Math.max(0, e.sweepHitCd - dt);
    if (e.sweepHitCd > 0 || this.host.playerInvulnerable()) return;
    const p = this.host.playerPos();
    const angle = e.sweepAngle + e.sweepDir * BOSS_SWEEP_SPEED * (BOSS_SWEEP_TIME - e.bossSkillT);
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    for (let i = 0; i < BOSS_SWEEP_BEAMS; i++) {
      const a = angle + (i / BOSS_SWEEP_BEAMS) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const along = dx * cos + dy * sin;
      if (along < 0 || along > BOSS_SWEEP_LEN) continue;
      if (Math.abs(-dx * sin + dy * cos) > BOSS_SWEEP_HALF_WIDTH) continue;
      // 分段留缝：亮段造成伤害，暗段可以卡位站住
      if (along % (BOSS_SWEEP_LIT + BOSS_SWEEP_DARK) >= BOSS_SWEEP_LIT) continue;
      this.host.damagePlayer(this.bossSkillDmg(e, BOSS_SWEEP_DMG));
      // 命中瞬间在玩家身上炸一颗光花，明确「是被光束切到」而不是莫名掉血
      this.host.fx.spark(p.x, p.y, 0x9be7ff, 1.2, 0.3);
      sfx.play('sweepHit');
      e.sweepHitCd = BOSS_SWEEP_HIT_CD;
      break;
    }
  }

  /** 前摇期间本体按技能配色高频闪烁 */
  private tintBoss(e: Enemy, skill: number): void {
    const color = BOSS_TINT[skill];
    if (!color) {
      e.spr.clearTint();
      return;
    }
    if (Math.floor(this.scene.time.now / 90) % 2 === 0) e.spr.setTintFill(color);
    else e.spr.clearTint();
  }

  /** 环爆：以本体为圆心均匀撒出一圈弹，从弹隙穿过即可 */
  private fireBossRing(e: Enemy): void {
    const { dmgAdd } = spawnTuning(this.host.elapsed());
    this.fireRing(
      e.x,
      e.y,
      BOSS_RING_COUNT,
      Math.random() * Math.PI,
      this.host.playerSpeed() * BOSS_RING_SPEED_MUL,
      this.bossSkillDmg(e, BOSS_RING_DMG) + Math.floor(dmgAdd / 2)
    );
    this.host.fx.ring(e.x, e.y, 200, 0xb06bff);
    sfx.play('bossRelease');
  }

  private fireRing(x: number, y: number, count: number, offset: number, speed: number, dmg: number): void {
    for (let i = 0; i < count; i++) {
      if (this.enemyProjs.length >= ENEMY_PROJ_MAX) return;
      this.spawnEnemyProj(x, y, offset + (i / count) * Math.PI * 2, speed, dmg, 10, 3.6, 1.35);
    }
  }

  /** 推进延迟裂隙落点与陨石波次；Boss 死亡后由 notifyBossKilled 清空 */
  private updateBossEffects(dt: number): void {
    // 陨石后续波次：到点后按玩家「此刻」的位置重新铺点，跑出上一波范围不再安全
    for (let i = this.meteorWaves.length - 1; i >= 0; i--) {
      const w = this.meteorWaves[i];
      w.t -= dt;
      if (w.t > 0) continue;
      this.spawnMeteorWave(w.dmg);
      this.meteorWaves.splice(i, 1);
    }

    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.t -= dt;
      if (h.t > 0) continue;
      this.host.fx.ring(h.x, h.y, h.radius, h.color);
      // 落点爆炸的火花：外圈词缀色、内层白核，陨石再多撒两颗
      for (let i = 0; i < (h.meteor ? 5 : 3); i++) {
        this.host.fx.spark(h.x, h.y, i % 2 === 0 ? 0xffffff : h.color, 0.9, 0.35);
      }
      this.host.addHitstop(0.03, 120);
      // 陨石用短爆音（连续 24 颗不糊成一片），裂隙 / 爆裂沿用大爆炸
      sfx.play(h.meteor ? 'bossMeteorHit' : 'explode');
      const p = this.host.playerPos();
      if (Math.hypot(p.x - h.x, p.y - h.y) < h.radius && !this.host.playerInvulnerable()) {
        this.host.damagePlayer(h.dmg);
      }
      this.hazards.splice(i, 1);
    }
  }

  /** 预警层：Boss 前摇范围 / 冲锋路径 / 裂隙落点 / 事件刷怪位置 */
  private drawTelegraphs(): void {
    const g = this.telegraph;
    g.clear();
    const now = this.scene.time.now;
    const pulse = 0.45 + 0.4 * Math.sin(now * 0.012);
    const view = this.scene.cameras.main.worldView;

    for (const e of this.enemies) {
      if (e.kind !== 'boss') continue;
      const x = e.x;
      const y = e.y;

      // 砸地：半透明危险区 + 收缩倒计时圈
      if (e.charging) {
        const k = Phaser.Math.Clamp(1 - e.chargeT / 0.7, 0, 1);
        g.fillStyle(0xef6b6b, 0.08 + 0.06 * pulse).fillCircle(x, y, BOSS_SLAM_RADIUS);
        g.lineStyle(4, 0xef6b6b, 0.55 + 0.35 * pulse).strokeCircle(x, y, BOSS_SLAM_RADIUS);
        g.lineStyle(2, 0xffffff, 0.75).strokeCircle(
          x,
          y,
          BOSS_SLAM_RADIUS - (BOSS_SLAM_RADIUS - 30) * k
        );
      }

      if (e.bossSkill === BS.CHARGE_WINDUP) {
        // 冲锋：宽光带 + 滚动箭头 + 终点落点圈
        const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_CHARGE_WINDUP, 0, 1);
        const dx = Math.cos(e.bossDashDir);
        const dy = Math.sin(e.bossDashDir);
        const len = this.host.playerSpeed() * BOSS_CHARGE_MUL * BOSS_CHARGE_TIME + 40;
        const x2 = x + dx * len;
        const y2 = y + dy * len;
        g.lineStyle(42, 0xff3b3b, 0.1 + 0.08 * pulse).lineBetween(x, y, x2, y2);
        g.lineStyle(10, 0xff6b6b, 0.35 + 0.25 * pulse).lineBetween(x, y, x2, y2);
        g.lineStyle(3, 0xffe8e8, 0.85).lineBetween(x, y, x2, y2);
        const nx = -dy;
        const ny = dx;
        const scroll = 0.15 + ((now * 0.0009) % 0.25);
        for (let i = 0; i < 4; i++) {
          const t = (scroll + i * 0.25) % 1;
          const px = x + dx * len * t;
          const py = y + dy * len * t;
          g.fillStyle(0xffd166, 0.55 + 0.35 * pulse);
          g.fillTriangle(
            px + dx * 15,
            py + dy * 15,
            px - dx * 7 + nx * 11,
            py - dy * 7 + ny * 11,
            px - dx * 7 - nx * 11,
            py - dy * 7 - ny * 11
          );
        }
        g.lineStyle(4, 0xff6b6b, pulse).strokeCircle(x2, y2, 36);
        g.lineStyle(2, 0xffffff, 0.7).strokeCircle(x, y, 70 - 40 * k);
      } else if (e.bossSkill === BS.RING_WINDUP) {
        // 环爆：危险区填充 + 收缩环 + 逐发刻度
        const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_RING_WINDUP, 0, 1);
        g.fillStyle(0xb06bff, 0.06 + 0.05 * pulse).fillCircle(x, y, 200);
        g.lineStyle(4, 0xb06bff, 0.5 + 0.4 * pulse).strokeCircle(x, y, 200);
        g.lineStyle(2, 0xffffff, 0.75).strokeCircle(x, y, 200 - 160 * k);
        for (let i = 0; i < BOSS_RING_COUNT; i++) {
          const a = (i / BOSS_RING_COUNT) * Math.PI * 2 + now * 0.0006;
          g.lineStyle(3, 0xb06bff, 0.35 + 0.35 * pulse);
          g.lineBetween(
            x + Math.cos(a) * 178,
            y + Math.sin(a) * 178,
            x + Math.cos(a) * 206,
            y + Math.sin(a) * 206
          );
        }
      } else if (e.bossSkill === BS.FAN_WINDUP) {
        // 扇形：填充预警锥 + 三条边界射线
        const p = this.host.playerPos();
        const a = Math.atan2(p.y - y, p.x - x);
        const radius = 440;
        g.fillStyle(0x4fc3ff, 0.07 + 0.05 * pulse);
        for (let i = 0; i < 8; i++) {
          const a0 = a - 0.6 + (i / 8) * 1.2;
          const a1 = a - 0.6 + ((i + 1) / 8) * 1.2;
          g.fillTriangle(
            x,
            y,
            x + Math.cos(a0) * radius,
            y + Math.sin(a0) * radius,
            x + Math.cos(a1) * radius,
            y + Math.sin(a1) * radius
          );
        }
        g.lineStyle(3, 0x4fc3ff, 0.55 + 0.35 * pulse);
        g.lineBetween(x, y, x + Math.cos(a - 0.6) * radius, y + Math.sin(a - 0.6) * radius);
        g.lineBetween(x, y, x + Math.cos(a + 0.6) * radius, y + Math.sin(a + 0.6) * radius);
        g.lineBetween(x, y, x + Math.cos(a) * radius, y + Math.sin(a) * radius);
      } else if (e.bossSkill === BS.RIFT_WINDUP) {
        // 裂隙起手：本体脚下快速收缩的警示圈
        const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_RIFT_WINDUP, 0, 1);
        g.lineStyle(3, 0xff7a45, pulse).strokeCircle(x, y, 96 - 56 * k);
      } else if (e.bossSkill === BS.SWEEP_WINDUP || e.bossSkill === BS.SWEEP) {
        // 旋光扫射：前摇画虚线辐条，持续期间画分段光束（亮段命中、暗段安全）
        const active = e.bossSkill === BS.SWEEP;
        const angle = e.sweepAngle + e.sweepDir * BOSS_SWEEP_SPEED * (active ? BOSS_SWEEP_TIME - e.bossSkillT : 0);
        const k = active ? 1 : Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_SWEEP_WINDUP, 0, 1);
        const alpha = active ? 1 : 0.35 + 0.45 * k;
        // 本体光环：前摇时收缩、输出时高频旋光，提示「力量源自这只首领」
        g.lineStyle(3, 0x9be7ff, (0.25 + 0.45 * k) * pulse).strokeCircle(x, y, 62);
        g.lineStyle(2, 0x4fc3ff, 0.18 + 0.25 * pulse).strokeCircle(x, y, 82 + 6 * Math.sin(now * 0.008));
        for (let i = 0; i < BOSS_SWEEP_BEAMS; i++) {
          const a = angle + (i / BOSS_SWEEP_BEAMS) * Math.PI * 2;
          this.drawSweepBeam(g, x, y, a, alpha, active, now * 0.014);
        }
      }
    }

    // 精英词缀光环：同色呼吸圈 + 三点环绕，扫一眼就能区分白板与带词缀
    for (const e of this.enemies) {
      const affix = e.affix ? AFFIX_BY_ID.get(e.affix) : undefined;
      if (!affix) continue;
      if (
        e.x < view.x - 60 ||
        e.x > view.right + 60 ||
        e.y < view.y - 60 ||
        e.y > view.bottom + 60
      ) {
        continue;
      }
      const r = e.radius + 13;
      g.lineStyle(2, affix.color, 0.22 + 0.18 * pulse).strokeCircle(e.x, e.y, r);
      for (let i = 0; i < 3; i++) {
        const a = now * 0.0032 + (i / 3) * Math.PI * 2;
        g.fillStyle(affix.color, 0.5 + 0.3 * pulse).fillCircle(
          e.x + Math.cos(a) * r,
          e.y + Math.sin(a) * r,
          3.2
        );
      }
      // 迅捷前摇：朝锁定方向画一条冲刺轨迹，提示该往哪边闪
      if (affix.id === 'swift' && e.windupT > 0) {
        const pp = this.host.playerPos();
        const a = Math.atan2(pp.y - e.y, pp.x - e.x);
        const k = Phaser.Math.Clamp(1 - e.windupT / affix.dashWindup, 0, 1);
        g.lineStyle(5, affix.color, 0.18 + 0.4 * k);
        g.lineBetween(e.x, e.y, e.x + Math.cos(a) * 260, e.y + Math.sin(a) * 260);
      }
    }

    for (const h of this.hazards) {
      const k = Phaser.Math.Clamp(1 - h.t / h.delay, 0, 1);
      g.fillStyle(h.color, 0.1 + 0.1 * pulse).fillCircle(h.x, h.y, h.radius);
      g.lineStyle(4, h.color, 0.5 + 0.4 * pulse).strokeCircle(h.x, h.y, h.radius);
      g.lineStyle(2, 0xffffff, 0.8).strokeCircle(h.x, h.y, h.radius * (1 - k) + 6);
      const cross = h.radius * 0.42;
      g.lineStyle(2, 0xffe8e8, 0.6 + 0.3 * pulse);
      g.lineBetween(h.x - cross, h.y, h.x + cross, h.y);
      g.lineBetween(h.x, h.y - cross, h.x, h.y + cross);
      // 陨石：右上方斜插进来，拖尾随倒计时收拢，落地瞬间最亮
      if (h.meteor) {
        const d = (1 - k) * 300 + 26;
        const hx = h.x + d * 0.5;
        const hy = h.y - d * 0.87;
        g.lineStyle(7, h.color, 0.12 + 0.32 * k);
        g.lineBetween(hx + 15, hy - 26, hx, hy);
        g.fillStyle(0xfff1e6, 0.55 + 0.45 * k).fillCircle(hx, hy, 6 + 4 * k);
        g.lineStyle(2, h.color, 0.4 + 0.4 * k).strokeCircle(hx, hy, 12 + 6 * k);
      }
    }

    const pend = this.pendingEvent;
    if (!pend) return;
    const p = this.host.playerPos();
    const color = EVENT_INFO[pend.kind].color;
    if (pend.kind === 'hunt') {
      // 围猎：整圈收缩提示
      const r = Math.max(this.scene.scale.width, this.scene.scale.height) * 0.5 + 70;
      g.lineStyle(3, color, pulse).strokeCircle(p.x, p.y, r);
      g.lineStyle(1, color, pulse * 0.6).strokeCircle(p.x, p.y, r - 40);
    } else if (pend.kind === 'rush') {
      // 疾潮：屏幕边缘箭头指出来袭方向
      let x = p.x;
      let y = p.y;
      let ax = 0;
      let ay = 0;
      if (pend.side === 0) {
        x = view.right - 46;
        y = p.y;
        ax = 1;
      } else if (pend.side === 1) {
        x = view.x + 46;
        y = p.y;
        ax = -1;
      } else if (pend.side === 2) {
        y = view.bottom - 46;
        x = p.x;
        ay = 1;
      } else {
        y = view.y + 46;
        x = p.x;
        ay = -1;
      }
      g.fillStyle(color, 0.7 + 0.3 * pulse);
      g.fillTriangle(
        x - ax * 30,
        y - ay * 30,
        x - ay * 26,
        y + ax * 26,
        x + ay * 26,
        y - ax * 26
      );
    } else {
      // 宝箱 / 精英 / 齐射：落点脉冲圈，与实际刷怪位置一致
      for (const m of pend.marks) {
        g.lineStyle(3, color, pulse).strokeCircle(m.x, m.y, 38);
        g.fillStyle(color, 0.08 + 0.1 * pulse).fillCircle(m.x, m.y, 38);
      }
    }
  }

  /** 扫射光束：亮段 110px / 暗段 70px，用分段线画出可卡位的缝隙 */
  private drawSweepBeam(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    a: number,
    alpha: number,
    active: boolean,
    phase: number
  ): void {
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const step = BOSS_SWEEP_LIT + BOSS_SWEEP_DARK;
    let idx = 0;
    for (let d = 0; d < BOSS_SWEEP_LEN; d += step, idx++) {
      const end = Math.min(BOSS_SWEEP_LEN, d + BOSS_SWEEP_LIT);
      const x1 = x + cos * d;
      const y1 = y + sin * d;
      const x2 = x + cos * end;
      const y2 = y + sin * end;
      // 亮段沿长度方向流动的能量脉动，让光束看起来在「输出」而不是静止贴图
      const flick = 0.72 + 0.28 * Math.sin(phase - idx * 0.9);
      if (active) g.lineStyle(20, 0x4fc3ff, 0.12 * alpha * flick).lineBetween(x1, y1, x2, y2);
      g.lineStyle(
        active ? 6 : 2,
        active ? 0x9be7ff : 0x4fc3ff,
        (active ? 0.7 : 0.4) * alpha * flick
      );
      g.lineBetween(x1, y1, x2, y2);
      // 亮段中心加一颗白核，命中判定区域一眼可辨
      if (active) {
        g.fillStyle(0xffffff, 0.45 * alpha * flick).fillCircle((x1 + x2) / 2, (y1 + y2) / 2, 3.2);
      }
    }
  }

  /** 每帧重画血条：只画掉过血且屏幕内的敌人，避免几百个 Graphics 对象 */
  private drawEnemyBars(): void {
    const bars = this.bars;
    bars.clear();
    const view = this.scene.cameras.main.worldView;
    for (const e of this.enemies) {
      // 满血怪不显示血条，只有掉过血的才画
      if (e.hp <= 0 || e.hp >= e.maxHp) continue;
      if (e.x < view.x - 40 || e.x > view.right + 40 || e.y < view.y - 40 || e.y > view.bottom + 40) {
        continue;
      }
      const w = Math.max(26, e.radius * 2.2);
      const h = e.kind === 'elite' ? 6 : 4;
      const x = e.x - w / 2;
      const y = e.y - e.radius - (e.kind === 'elite' ? 20 : 13);
      const ratio = Phaser.Math.Clamp(e.hp / e.maxHp, 0, 1);
      bars.fillStyle(0x0b1116, 0.8).fillRect(x - 1, y - 1, w + 2, h + 2);
      bars.fillStyle(0x24384a, 1).fillRect(x, y, w, h);
      // 带词缀的精英血条跟随词缀配色，一眼分辨它带了什么
      const affix = e.affix ? AFFIX_BY_ID.get(e.affix) : undefined;
      const color = affix?.color ?? (ratio > 0.6 ? 0x7bd88f : ratio > 0.3 ? 0xffd166 : 0xef6b6b);
      bars.fillStyle(color, 1).fillRect(x, y, w * ratio, h);
    }
  }

  private cleanupEnemies(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemyPool.release(e.spr);
        this.enemies.splice(i, 1);
      }
    }
  }

  private rebuildHash(): void {
    this.hash.clear();
    for (const e of this.enemies) if (e.hp > 0) this.hash.insert(e);
  }
}
