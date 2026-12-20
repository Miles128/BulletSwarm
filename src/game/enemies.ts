import Phaser from 'phaser';
import { BOSS_TERRAIN_EVENT, BOSS_ULTIMATE_SKILLS, BS, bossSkillDeck, bossUltimateCooldownMul } from './bossSkills';
import {
  BOSS_ATK_DMG,
  BOSS_ATK_INTERVAL,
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
  BOSS_ENRAGE_CD,
  BOSS_ENRAGE_SPEED,
  BOSS_EVENT_RESUME_GAP,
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
  BOSS_METEOR_WARN,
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
  BOSS_SIZE,
  BOSS_SLAM_CD,
  BOSS_SLAM_DMG,
  BOSS_SLAM_RADIUS,
  BOSS_SLOW_FLOOR,
  BOSS_SOUL_CD,
  BOSS_SOUL_COUNT,
  BOSS_SOUL_DMG,
  BOSS_SOUL_LIFE,
  BOSS_SOUL_SPEED_MUL,
  BOSS_SOUL_TURN,
  BOSS_SOUL_WINDUP,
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
  BOSS_TERRAIN_CD,
  BOSS_TERRAIN_WINDUP,
  BOSS_TIMES,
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
  BOSS_WINDUP_MOVE,
  CONTACT_PAD,
  ENEMY_CAP_BASE,
  ENEMY_PROJ_MAX,
  SPECIAL_POISON_GROW_MUL,
  SURROUND_MARGIN,
  ULT_SLOW_BOSS_RATIO,
} from './constants';
import { EVENT_INFO, EVENT_TUNING } from './eventTuning';
import { AFFIX_BY_ID, THREAT_EVENTS, THREAT_EVENT_BY_ID } from './config';
import type { EnemyKind, EnemyKindId, ThreatEventDef } from './types';
import type { BossHazard, Enemy, EnemyProj, EventMark, PendingEvent } from './entities';
import { ObjectPool, hideSprite } from './pool';
import { SpatialHash } from './spatial';
import type { FxSystem } from './fx';
import {
  bossBoltSpeed,
  bossEnrageTier,
  bossSkillDamage,
  bossChaseSpeed,
  bossThreatEase,
  eliteEventCount,
  eventGap,
  eventPool,
  eventScaling,
  firstEventAt,
  huntSpeedMul,
  meteorLeadSeconds,
  phantomRingPoints,
  spawnTuning,
  surroundChargerRatio,
  surroundCount,
  surroundGapWidth,
  surroundLayout,
  turnToward,
  twinSpawnPoint,
  ultProjectileCount,
} from './rules';
import type { EventKindId } from './rules';
import {
  flameHit,
  flameRotateAngle,
  pickEventCandidate,
  poisonRadius,
  specialEventAlertSeconds,
  specialEventPool,
} from './threatEvents';
import { sfx } from '../audio/sfx';
import { BOSS_SKILL_TINT, drawEnemyBars, drawTelegraphs } from './enemyDraw';
import {
  bossTerrainCtx,
  planSpecialMarks,
  predictedCenter,
  terrainCtx,
  triggerSpecial,
  updateThreatWaves,
} from './terrainEvents';
import type { TerrainContext, TerrainEnv, ThreatWave } from './terrainEvents';
import { spawnEnemies, spawnEnemy, updateBossSpawn } from './enemySpawn';
import type { SpawnEnv, SpawnState } from './enemySpawn';
import { createBehaviors, restoreTint, updateSwiftElite } from './enemyBehaviors';
import type { EnemyBehavior } from './enemyBehaviors';

/** 周期事件类型：解锁时间由 rules 的 eventPool 统一维护 */
type EventKind = EventKindId;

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
  /** 跨局威胁等级：解锁并强化地形事件 */
  threatLevel: () => number;
  enemyHpMul: () => number;
  enemySpeedMul: () => number;
  /** 首领移速倍率：诅咒对首领的加成单独走这里，不与普通怪混用 */
  bossSpeedMul: () => number;
  /** 时滞大招的全场减速倍率（1 = 不减速）；首领只承受一半 */
  ultSlowMul: () => number;
  /** 表现层 */
  fx: FxSystem;
  /** 命中顿帧 */
  addHitstop: (sec: number, throttleMs: number) => void;
  /** 顶部横幅提示 */
  banner: (title: string, sub: string) => void;
  /** 特殊事件预警卡片（事件类型 / 标题 / 副标题 / 预警秒数 / 图标 / 配色） */
  eventAlert: (kind: string, title: string, sub: string, seconds: number, icon?: string, color?: number) => void;
  /** 空投补给：在落点直接生成一组回血、宝石与抽卡掉落 */
  supplyDrop: (x: number, y: number) => void;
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

  /**
   * 怪种行为表：枚举了 EnemyKind 的每一个键，新增怪种漏写会编译期报错。
   * 行为方法本体仍是私有方法，这里只做登记与规则声明。
   */
  /** 行为登记表（实现在 enemyBehaviors.ts，新增怪种漏登记会编译期报错） */
  private readonly behaviors: Record<EnemyKind, EnemyBehavior> = createBehaviors(this);
  private readonly enemyPool: ObjectPool<Phaser.GameObjects.Image>;
  private readonly enemyProjPool: ObjectPool<Phaser.GameObjects.Image>;
  private readonly bars: Phaser.GameObjects.Graphics;
  /** 传给绘制层的位置 / 速度读取器（构造时绑定，避免每帧新建闭包） */
  private readonly posOf = (): { x: number; y: number } => this.host.playerPos();
  private readonly speedOf = (): number => this.host.playerSpeed();
  /** 预警层：冲锋方向线、砸地与裂隙范围圈、事件落点，全部单对象绘制 */
  private readonly telegraph: Phaser.GameObjects.Graphics;
  /** Boss 延迟生效的裂隙落点与环形弹幕 */
  readonly hazards: BossHazard[] = [];
  /** 陨石雨尚未生成的波次：到点后以玩家当前位置重新取点 */
  private readonly meteorWaves: { t: number; dmg: number }[] = [];
  /** 事件预警状态：只画提示，常规刷怪仍按原节奏继续 */
  private pendingEvent: PendingEvent | null = null;
  /** 威胁特殊事件：单个事件的独立冷却 */
  private readonly specialCd = new Map<string, number>();
  /** 地形波次队列：陨石雨到点后在玩家预判位置重新取点 */
  private readonly threatWaves: ThreatWave[] = [];
  /** 雷电兽雷击光弧：只做短暂表现，伤害在触发瞬间已结算 */
  readonly zaps: { x1: number; y1: number; x2: number; y2: number; t: number }[] = [];
  /** 地形事件模块的运行时依赖：共享危险区 / 波次数组，避免每帧新建上下文 */
  private readonly terrainEnv: TerrainEnv;
  /** 预警层 / 血条重绘节拍：Graphics 每帧重建几何开销大，隔帧重绘（约 30Hz）即可 */
  private drawParity = 0;
  /** 刷怪节奏状态（重开时整体复位）与注入上下文 */
  private readonly spawnState: SpawnState = {
    acc: 0,
    eliteAt: 55,
    nextBossAt: BOSS_TIMES[0],
    bossIdx: 0,
  };
  private readonly spawnEnv: SpawnEnv;

  private nextEventAt = 0;
  /** 玩家速度追踪：投弹兽按它预判落点 */
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private hasPlayerPos = false;
  private playerVx = 0;
  private playerVy = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly host: EnemyHost
  ) {
    this.enemyPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('slime')), hideSprite);
    this.enemyProjPool = new ObjectPool(() => scene.add.image(0, 0, host.tex('ebullet')), hideSprite);
    this.bars = scene.add.graphics().setDepth(9);
    this.telegraph = scene.add.graphics().setDepth(5);
    this.terrainEnv = {
      hazards: this.hazards,
      waves: this.threatWaves,
      playerPos: this.posOf,
      playerVel: () => ({ x: this.playerVx, y: this.playerVy }),
      banner: (title, sub) => this.host.banner(title, sub),
      width: () => this.scene.cameras.main.worldView.width,
      height: () => this.scene.cameras.main.worldView.height,
    };
    this.spawnEnv = {
      enemies: this.enemies,
      pool: this.enemyPool,
      host,
      scene,
      state: this.spawnState,
      getBoss: () => this.boss,
      setBoss: (e) => {
        this.boss = e;
      },
      initialCastT: (kind) => this.behaviors[kind].initialCastT?.() ?? 0,
    };
    this.nextEventAt = firstEventAt(this.host.threatLevel());
  }

  /** 重开一局：敌人与弹体回池，Boss / 事件 / 刷怪计时清零 */
  reset(): void {
    for (const e of this.enemies) {
      this.releaseTwin(e);
      this.enemyPool.release(e.spr);
    }
    for (const p of this.enemyProjs) this.enemyProjPool.release(p.spr);
    this.enemies.length = 0;
    this.enemyProjs.length = 0;
    this.bars.clear();
    this.telegraph.clear();
    this.hazards.length = 0;
    this.meteorWaves.length = 0;
    this.threatWaves.length = 0;
    this.zaps.length = 0;
    this.pendingEvent = null;
    this.host.bossWarning('', 0);
    this.boss = null;
    this.bossKills = 0;
    this.nextEventAt = firstEventAt(this.host.threatLevel());
    this.specialCd.clear();
    this.spawnState.acc = 0;
    this.spawnState.eliteAt = 55;
    this.spawnState.nextBossAt = BOSS_TIMES[0];
    this.spawnState.bossIdx = 0;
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
    for (const e of this.enemies) if (e.kind === 'boss') this.releaseTwin(e);
    this.boss = null;
    this.bossKills += 1;
    this.hazards.length = 0;
    this.meteorWaves.length = 0;
    this.threatWaves.length = 0;
    // 首领存活期间地形特殊事件被抑制，死亡后留出缓冲再恢复
    this.nextEventAt = Math.max(this.nextEventAt, this.host.elapsed() + BOSS_EVENT_RESUME_GAP);
    this.host.bossWarning('', 0);
  }

  /** 金币复活：清空敌方弹体与延迟生效的裂隙 / 陨石，避免复活瞬间被上一轮攻击再次击杀 */
  clearThreats(): void {
    for (const e of this.enemies) if (e.kind === 'boss') this.releaseTwin(e);
    for (const p of this.enemyProjs) this.enemyProjPool.release(p.spr);
    this.enemyProjs.length = 0;
    this.hazards.length = 0;
    this.meteorWaves.length = 0;
    this.threatWaves.length = 0;
    this.zaps.length = 0;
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
    // 预警与血条是纯表现层，隔帧重绘即可；命中与碰撞仍按每帧逻辑结算
    this.drawParity ^= 1;
    if (this.drawParity === 0) {
      this.drawTelegraphs();
      this.drawEnemyBars();
    }
    this.rebuildHash();
  }

  /** 常规刷怪 + 精英（实现在 enemySpawn.ts，顺序不变） */
  private spawnEnemies(dt: number): void {
    spawnEnemies(this.spawnEnv, dt);
  }

  /** 按时间表召出首领（实现在 enemySpawn.ts） */
  private updateBossSpawn(): void {
    updateBossSpawn(this.spawnEnv);
  }

  /** 生成一只敌人（实现在 enemySpawn.ts），事件波与首领召唤共用 */
  spawnEnemy(
    kindId: EnemyKindId,
    elite = false,
    at?: { x: number; y: number },
    eventScale?: { hpMul: number; dmgAdd: number },
    angle?: number
  ): void {
    spawnEnemy(this.spawnEnv, kindId, elite, at, eventScale, angle);
  }

  /** 玩家当前速度（行为模块读取，用于投弹预判） */
  getPlayerVx(): number {
    return this.playerVx;
  }

  getPlayerVy(): number {
    return this.playerVy;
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

  /** 周期事件波：首次 90 秒起（威胁越高越早），间隔随威胁从 80–120 秒压缩到 30–50 秒；先预警 2.2 秒再刷怪 */
  private updateEvents(dt: number): void {
    this.updateThreatWaves(dt);
    const elapsed = this.host.elapsed();

    // 预警阶段：只推进倒计时并绘制落点，时间到才真正刷怪
    if (this.pendingEvent) {
      this.pendingEvent.t -= dt;
      if (this.pendingEvent.t <= 0) {
        const { kind, marks, surround } = this.pendingEvent;
        this.pendingEvent = null;
        this.triggerEvent(kind, marks, surround);
      }
      return;
    }

    if (elapsed < this.nextEventAt) return;
    const threat = this.host.threatLevel();
    // 普通事件与已解锁地形事件同池等概率抽取，单个条目权重完全一致
    const normalPool = eventPool(elapsed);
    // 首领存活期间只保留普通事件：地形特殊事件改由首领大招释放
    const specialPool = this.boss ? [] : this.availableSpecialEvents(threat, elapsed);
    const picked = pickEventCandidate(normalPool, specialPool);
    if (!picked) return;
    this.nextEventAt = elapsed + eventGap(threat, Math.random);

    if (picked.type === 'special') {
      const def = picked.def;
      this.specialCd.set(def.id, elapsed + def.cooldown);
      // 特殊事件自带地面预警；事件卡时长要覆盖陨石雨的全部波次
      const ctx = this.terrainCtx(def);
      this.host.eventAlert(
        'special',
        def.label,
        def.sub,
        specialEventAlertSeconds(def),
        def.icon,
        def.color
      );
      this.triggerSpecial(def, this.planSpecialMarks(def, ctx), ctx);
      return;
    }

    const kind = picked.kind;
    const marks = this.planEventMarks(kind);
    // 合围每次随机混合方圆形状并随机缺口位置，预警与刷怪共用同一套参数
    let surround: PendingEvent['surround'];
    if (kind === 'surround') {
      const view = this.scene.cameras.main.worldView;
      const halfW = view.width * 0.5 + SURROUND_MARGIN;
      const halfH = view.height * 0.5 + SURROUND_MARGIN;
      const gapT = Math.random();
      const roundness = Math.random();
      const planned = surroundCount(elapsed, threat);
      surround = {
        gapT,
        roundness,
        gapWidth: surroundGapWidth(planned, halfW, halfH, roundness),
      };
    }
    this.pendingEvent = { kind, t: EVENT_TUNING.warn, marks, surround };
    const info = EVENT_INFO[kind];
    this.host.eventAlert(kind, info.title, info.sub, EVENT_TUNING.warn);
    sfx.play('warning');
  }

  /** 当前可用的特殊事件：已解锁且不在冷却中 */
  private availableSpecialEvents(threat: number, elapsed: number): ThreatEventDef[] {
    return specialEventPool(threat, THREAT_EVENTS).filter(
      (def) => (this.specialCd.get(def.id) ?? 0) <= elapsed
    );
  }

  /** 普通地形事件上下文：随跨局威胁等级成长 */
  private terrainCtx(def: ThreatEventDef): TerrainContext {
    return terrainCtx(this.host.threatLevel(), def);
  }

  /** Boss 地形大招上下文：随首领序号成长，不吃威胁等级，只吃低威胁降压 */
  private bossTerrainCtx(bossNo: number): TerrainContext {
    return bossTerrainCtx(bossNo, bossThreatEase(this.host.threatLevel()));
  }

  private planSpecialMarks(def: ThreatEventDef, ctx: TerrainContext): EventMark[] {
    return planSpecialMarks(this.terrainEnv, def, ctx);
  }

  private triggerSpecial(
    def: ThreatEventDef,
    marks: EventMark[],
    ctx: TerrainContext,
    announce = true
  ): void {
    triggerSpecial(this.terrainEnv, def, marks, ctx, announce);
  }

  private updateThreatWaves(dt: number): void {
    updateThreatWaves(this.terrainEnv, dt);
  }

  /** 预警阶段就确定静止类事件的落点，保证地面标记与实际刷怪位置一致 */
  private planEventMarks(kind: EventKind): EventMark[] {
    const p = this.host.playerPos();
    const marks: EventMark[] = [];
    // 落点尽量保持在可视范围内，否则预警圈画在屏幕外等于没有
    const view = this.scene.cameras.main.worldView;
    const short = Math.min(view.width, view.height);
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
      const n = eliteEventCount(this.host.elapsed(), this.host.threatLevel());
      const baseA = Math.random() * Math.PI * 2;
      const dist = Math.min(320, Math.max(170, short * 0.36));
      for (let i = 0; i < n; i++) {
        const a = baseA + (i / n) * Math.PI * 2;
        marks.push({ x: p.x + Math.cos(a) * dist, y: p.y + Math.sin(a) * dist });
      }
    } else if (kind === 'supply') {
      const a = Math.random() * Math.PI * 2;
      const r = short * 0.32 + Math.random() * short * 0.22;
      marks.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
    }
    return marks;
  }

  private triggerEvent(
    kind: EventKind,
    marks: EventMark[],
    surround?: PendingEvent['surround']
  ): void {
    sfx.play('event');
    const p = this.host.playerPos();
    const room = Math.max(0, ENEMY_CAP_BASE - this.enemies.length);
    const info = EVENT_INFO[kind];
    // 事件强度随时间的成长
    const scaling = eventScaling(this.host.elapsed());
    const scale = { hpMul: scaling.hpMul, dmgAdd: scaling.dmgAdd };
    if (kind === 'treasure') {
      const n = Math.min(marks.length, room);
      for (let i = 0; i < n; i++) this.spawnEnemy('treasure', false, marks[i], scale);
    } else if (kind === 'supply') {
      // 空投不占用敌人空位：预警落点直接生成补给掉落
      for (const m of marks) this.host.supplyDrop(m.x, m.y);
    } else if (kind === 'surround') {
      // 合围：沿随机方圆混合轮廓排满一圈，在随机位置留出可突围缺口；前期全是疾行者，2 分钟后逐步混入冲锋兽
      const elapsed = this.host.elapsed();
      const n = Math.min(surroundCount(elapsed, this.host.threatLevel()), room);
      const chargers = Math.round(n * surroundChargerRatio(elapsed));
      const view = this.scene.cameras.main.worldView;
      const layout = surroundLayout(
        n,
        chargers,
        view.width * 0.5 + SURROUND_MARGIN,
        view.height * 0.5 + SURROUND_MARGIN,
        surround?.gapT,
        surround?.roundness
      );
      for (const pt of layout.points) {
        this.spawnEnemy(
          pt.charger ? 'charger' : 'runner',
          false,
          { x: p.x + pt.x, y: p.y + pt.y },
          scale
        );
      }
    } else {
      // 多精英：每只独立按威胁等级掷词缀，威胁 0 全员白板，威胁越高带词缀的越多
      const n = Math.min(marks.length, room);
      for (let i = 0; i < n; i++) this.spawnEnemy('tank', true, marks[i], scale);
    }
    this.host.banner(info.title, info.sub);
  }

  // ---------------- 敌人行为 ----------------

  private updateEnemies(dt: number): void {
    const now = this.scene.time.now;
    const p = this.host.playerPos();
    // 雷击光弧只有表现层，到点自动消失
    for (let i = this.zaps.length - 1; i >= 0; i--) {
      this.zaps[i].t -= dt;
      if (this.zaps[i].t <= 0) this.zaps.splice(i, 1);
    }
    for (const e of this.enemies) {
      // 冰霜减速结束：把冰蓝染色还原本体配色（与受击闪白互不覆盖）
      const slowEnded = e.slowUntil > 0 && now > e.slowUntil;
      if (slowEnded) e.slowUntil = 0;
      if (e.flashUntil && now > e.flashUntil) {
        e.flashUntil = 0;
        restoreTint(this, e);
      } else if (slowEnded) {
        restoreTint(this, e);
      }
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;

      // 迅捷精英：基础移速更高，还会周期性短冲（这是词缀维度，不进怪种行为表）
      const swift = e.kind === 'elite' && e.affix === 'swift' ? AFFIX_BY_ID.get('swift') : undefined;
      const behavior = this.behaviors[e.kind];

      behavior.update?.(e, d, dt);
      if (swift) updateSwiftElite(this, e, swift, d, dt);

      let sp = e.speed;
      // Boss 追击速度随距离变化：远离时 1.4 倍、贴身 1 倍；
      // 前摇（含砸地蓄力）不站桩，只把移速压到 0.75，保留读招与走位空间
      if (e.kind === 'boss') {
        const windup = e.charging || (e.bossSkill !== BS.IDLE && e.bossSkill !== BS.SWEEP);
        const enrage = bossEnrageTier(e.aliveT);
        sp =
          bossChaseSpeed(this.host.playerSpeed(), this.host.bossSpeedMul(), d, e.bossNo) *
          (windup ? BOSS_WINDUP_MOVE : 1) *
          (1 + BOSS_ENRAGE_SPEED * enrage);
      }
      if (swift && e.charging) sp *= swift.dashMul;
      else if (e.charging && behavior.chargeSpeedMul !== undefined) sp *= behavior.chargeSpeedMul;
      // 追击兽：持续贴身追击越久越快，拉开距离后逐步重置
      if (behavior.hunt) sp *= huntSpeedMul(e.huntT, behavior.hunt.speedGain, behavior.hunt.speedMax);
      // Boss 减速抵抗：冰霜最多把它压到 75% 速度，不会变成慢速靶子
      if (e.slowUntil > now) sp *= e.kind === 'boss' ? Math.max(BOSS_SLOW_FLOOR, e.slowMul) : e.slowMul;
      // 时滞大招：全场减速，首领只吃一半（70% → 35%）
      const ultSlow = this.host.ultSlowMul();
      if (ultSlow < 1) sp *= e.kind === 'boss' ? 1 - (1 - ultSlow) * ULT_SLOW_BOSS_RATIO : ultSlow;
      // 蓄力 / 硬直期间原地不动，给玩家明确的可读窗口
      if (
        ((behavior.freezeOnWindup || swift) && e.windupT > 0) ||
        (behavior.freezeOnRecover && e.recoverT > 0)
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
      } else if (e.charging && (behavior.dashAlongCharge || swift)) {
        mx = Math.cos(e.chargeDir);
        my = Math.sin(e.chargeDir);
      } else if (behavior.keepDistance) {
        // 远程怪都保持距离：太近后退，进入射程区间后缓慢横移
        const keep = behavior.keepDistance;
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

      if (d > 1) {
        e.x += mx * sp * dt;
        e.y += my * sp * dt;
      }
      e.spr.setPosition(e.x, e.y);
      if (behavior.facePlayer) e.spr.setRotation(Math.atan2(dy, dx));
      if (behavior.faceChargeDir) {
        e.spr.setRotation(e.charging ? e.chargeDir : Math.atan2(dy, dx));
      }

      const rr = e.radius + CONTACT_PAD;
      if (d < rr && !this.host.playerInvulnerable()) {
        if (e.kind === 'boss') {
          // Boss 贴身伤害走独立间隔：同速追击时不能靠 0.2 秒帧伤瞬间融化玩家
          if (e.contactCd <= 0) {
            const dmg =
              e.bossSkill === BS.CHARGE_DASH
                ? Math.round(this.bossSkillDmg(e, BOSS_CHARGE_DMG) * e.chargePower)
                : e.dmg;
            this.host.damagePlayer(dmg);
            e.contactCd = BOSS_CONTACT_CD;
          }
        } else {
          // 盾牌兽冲锋撞人按冲锋撞伤结算，其余怪走常规接触伤害
          this.host.tryContactAttack(behavior.contactDmg ? behavior.contactDmg(e) : e.dmg);
          // 追击兽撞到玩家后重新从基础速度开始积累
          if (behavior.resetHuntOnHit) e.huntT = 0;
        }
      }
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
        1.35,
        undefined,
        true
      );
    }
    this.host.fx.ring(e.x, e.y, 90, 0xff6b9d);
    sfx.play('bossRelease');
  }

  /** Boss 普通远程攻击：开火瞬间朝玩家方向锁定一发金色弹体，之后直线飞行不再转向，伤害固定 20 */
  private fireBossBolt(e: Enemy): void {
    const p = this.host.playerPos();
    const angle = Math.atan2(p.y - e.y, p.x - e.x);
    const speed = bossBoltSpeed(this.host.playerSpeed());
    this.spawnEnemyProj(e.x, e.y, angle, speed, this.bossFlatDmg(BOSS_ATK_DMG), 9, 5, 1.2, 0xffd166, true);
    this.host.fx.ring(e.x, e.y, 30, 0xffd166);
  }

  /** 敌方弹体统一入池：位置、方向、速度、伤害与存活时间一次写全 */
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
    boss = false,
    homing?: { turn: number }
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
    if (tint !== undefined) spr.setTint(tint);
    this.enemyProjs.push({
      spr,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      dmg,
      radius,
      life,
      boss,
      homing: homing !== undefined,
      turn: homing?.turn,
    });
  }

  /** 敌方弹体：慢速直线飞行，命中玩家或飞行超时后回收 */
  updateProjectiles(dt: number): void {
    const p = this.host.playerPos();
    const ultSlow = this.host.ultSlowMul();
    for (let i = this.enemyProjs.length - 1; i >= 0; i--) {
      const proj = this.enemyProjs[i];
      // 时滞大招同样减速飞行中的弹体；首领弹只吃一半
      const slow = proj.boss ? 1 - (1 - ultSlow) * ULT_SLOW_BOSS_RATIO : ultSlow;
      // 追魂光球：每帧朝玩家转向，速度大小保持不变
      if (proj.homing && proj.turn) {
        const speed = Math.hypot(proj.vx, proj.vy);
        const cur = Math.atan2(proj.vy, proj.vx);
        const want = Math.atan2(p.y - proj.y, p.x - proj.x);
        const next = turnToward(cur, want, proj.turn * dt);
        proj.vx = Math.cos(next) * speed;
        proj.vy = Math.sin(next) * speed;
      }
      proj.life -= dt;
      proj.x += proj.vx * dt * slow;
      proj.y += proj.vy * dt * slow;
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
  updateBossAbility(e: Enemy, dt: number): void {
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

    // 普通远程攻击：独立于技能状态，每 3 秒朝玩家直线打一发（不追踪），压制拉开距离的走位
    e.bossAtkT -= dt;
    if (e.bossAtkT <= 0) {
      e.bossAtkT = BOSS_ATK_INTERVAL;
      this.fireBossBolt(e);
    }

    if (e.twinT > 0) {
      // 双生幻影追猎期间：真身只追击与普攻，不抽新技能
      this.updateTwin(e, dt);
      return;
    }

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
    const deck = bossSkillDeck(e.bossNo, e.bigLockT <= 0, this.host.threatLevel());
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
        // 落点铺满一圈，再叠少量随机抖动，避免全挤在同一侧；数量按威胁等级继续加密
        const count = ultProjectileCount(BOSS_RIFT_COUNT, this.host.threatLevel());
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
      case BS.SOUL_WINDUP:
        e.bossSkillT = BOSS_SOUL_WINDUP;
        sfx.play('bossFan');
        this.host.fx.ring(e.x, e.y, 110, 0xc04dff);
        this.host.banner('首领 · 追魂光球', '光球会持续转向，别直线逃跑');
        break;
      case BS.PHANTOM_WINDUP: {
        // 前摇阶段就锁定三个幻影的站位，瞄准线在预警时可见
        const p = this.host.playerPos();
        e.phantomPts = phantomRingPoints(
          p.x,
          p.y,
          BOSS_PHANTOM_COUNT,
          BOSS_PHANTOM_RING,
          Math.random() * Math.PI * 2
        );
        e.bossSkillT = BOSS_PHANTOM_WINDUP;
        sfx.play('bossFan');
        this.host.fx.ring(e.x, e.y, 120, 0x6bd6ff);
        this.host.banner('首领 · 幻影合击', '三个幻影同时齐射扇形弹');
        break;
      }
      case BS.TWIN_WINDUP:
        e.bossSkillT = BOSS_TWIN_WINDUP;
        sfx.play('bossRift');
        this.host.fx.ring(e.x, e.y, 130, 0xff5d8f);
        this.host.banner('首领 · 双生幻影', '幻影追击 8 秒，结束时可能交换位置');
        break;
      case BS.TERRAIN_LAVA:
      case BS.TERRAIN_FLAME:
      case BS.TERRAIN_POISON:
      case BS.TERRAIN_BOULDER: {
        // 地形大招：横幅直接报地形事件名，实际落点在释放瞬间铺出
        const def = this.bossTerrainDef(skill);
        e.bossSkillT = BOSS_TERRAIN_WINDUP;
        sfx.play('cast');
        this.host.fx.ring(e.x, e.y, 140, BOSS_SKILL_TINT[skill] ?? 0xff8a5c);
        if (def) this.host.banner(`首领 · ${def.label}`, def.sub);
        break;
      }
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
        this.armBigLock(e);
        break;
      case BS.SWEEP_WINDUP:
        e.bossSkill = BS.SWEEP;
        e.bossSkillT = BOSS_SWEEP_TIME;
        e.sweepHitCd = 0;
        sfx.play('bossRelease');
        break;
      case BS.SWEEP:
        this.endBossSkill(e, BOSS_SWEEP_CD);
        this.armBigLock(e);
        break;
      case BS.SOUL_WINDUP:
        this.fireSoulOrbs(e);
        this.endBossSkill(e, BOSS_SOUL_CD);
        this.armBigLock(e);
        break;
      case BS.PHANTOM_WINDUP:
        this.firePhantomVolley(e);
        this.endBossSkill(e, BOSS_PHANTOM_CD);
        this.armBigLock(e);
        break;
      case BS.TWIN_WINDUP:
        this.startTwin(e);
        this.endBossSkill(e, BOSS_TWIN_CD);
        this.armBigLock(e);
        break;
      case BS.TERRAIN_LAVA:
      case BS.TERRAIN_FLAME:
      case BS.TERRAIN_POISON:
      case BS.TERRAIN_BOULDER: {
        // 释放瞬间铺地形：倍率按首领序号成长，横幅已在前摇报过
        const def = this.bossTerrainDef(e.bossSkill);
        if (def) {
          const ctx = this.bossTerrainCtx(e.bossNo);
          this.triggerSpecial(def, this.planSpecialMarks(def, ctx), ctx, false);
        }
        this.endBossSkill(e, BOSS_TERRAIN_CD);
        this.armBigLock(e);
        break;
      }
      default:
        e.bossSkill = BS.IDLE;
        break;
    }
  }

  /** Boss 技能伤害统一走成长公式；elapsed 取局内时间，bossNo 区分第几只首领 */
  private bossSkillDmg(e: Enemy, base: number): number {
    return bossSkillDamage(base, e.bossNo, this.host.elapsed(), this.host.threatLevel());
  }

  /** 首领固定伤害（普攻 / 幻影接触）：只吃低威胁降压，不随首领序号与局内时间成长 */
  private bossFlatDmg(base: number): number {
    return Math.max(1, Math.round(base * bossThreatEase(this.host.threatLevel())));
  }

  private endBossSkill(e: Enemy, cd: number): void {
    // 专属大招冷却随威胁等级每级 ×0.98，常驻四招不参与
    const threatMul = BOSS_ULTIMATE_SKILLS.has(e.bossSkill)
      ? bossUltimateCooldownMul(this.host.threatLevel())
      : 1;
    e.bossSkill = BS.IDLE;
    e.bossSkillT = 0;
    e.spr.clearTint();
    this.host.bossWarning('', 0);
    // 狂暴压缩技能冷却
    const enrage = bossEnrageTier(e.aliveT);
    e.bossCd = cd * threatMul * Math.max(0.5, 1 - BOSS_ENRAGE_CD * enrage);
  }

  /** 大招共享锁：威胁每提高 1 级同样 ×0.98，让缩短后的冷却真正生效 */
  private armBigLock(e: Enemy): void {
    e.bigLockT = BOSS_BIG_LOCK * bossUltimateCooldownMul(this.host.threatLevel());
  }

  /** 地形大招对应的数据：配置缺失时跳过释放，保证状态机不会卡住 */
  private bossTerrainDef(skill: number): ThreatEventDef | undefined {
    const id = BOSS_TERRAIN_EVENT[skill];
    return id ? THREAT_EVENT_BY_ID.get(id) : undefined;
  }

  /** 追魂光球：一圈高速追踪弹，速度高于玩家，方向持续朝玩家修正 */
  private fireSoulOrbs(e: Enemy): void {
    const p = this.host.playerPos();
    const speed = this.host.playerSpeed() * BOSS_SOUL_SPEED_MUL;
    const dmg = this.bossSkillDmg(e, BOSS_SOUL_DMG);
    const base = Math.atan2(p.y - e.y, p.x - e.x);
    for (let i = 0; i < BOSS_SOUL_COUNT; i++) {
      const a = base + (i / BOSS_SOUL_COUNT) * Math.PI * 2;
      this.spawnEnemyProj(e.x, e.y, a, speed, dmg, 10, BOSS_SOUL_LIFE, 1.2, 0xc04dff, true, {
        turn: BOSS_SOUL_TURN,
      });
    }
    this.host.fx.ring(e.x, e.y, 120, 0xc04dff);
    sfx.play('bossRelease');
  }

  /** 幻影合击：三个幻影各自朝玩家打出扇形弹，弹速为玩家常速的 1.6 倍，弹数随威胁加密 */
  private firePhantomVolley(e: Enemy): void {
    const p = this.host.playerPos();
    const speed = this.host.playerSpeed() * BOSS_PHANTOM_SPEED_MUL;
    const dmg = this.bossSkillDmg(e, BOSS_PHANTOM_DMG);
    const fan = ultProjectileCount(BOSS_PHANTOM_FAN, this.host.threatLevel());
    const half = (fan - 1) / 2;
    for (const pt of e.phantomPts) {
      const base = Math.atan2(p.y - pt.y, p.x - pt.x);
      for (let i = 0; i < fan; i++) {
        const a = base + (i - half) * BOSS_PHANTOM_STEP;
        this.spawnEnemyProj(pt.x, pt.y, a, speed, dmg, 8, 3.5, 1.1, 0x6bd6ff, true);
      }
      this.host.fx.ring(pt.x, pt.y, 44, 0x6bd6ff);
    }
    e.phantomPts = [];
    sfx.play('bossFan');
  }

  /** 双生幻影：在玩家移动反方向生成分身，8 秒内独立追猎 */
  private startTwin(e: Enemy): void {
    const p = this.host.playerPos();
    const pt = twinSpawnPoint(
      p.x,
      p.y,
      e.x,
      e.y,
      this.playerVx,
      this.playerVy,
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
    const spr = this.enemyPool.acquire();
    spr
      .setTexture(this.host.tex('boss'))
      .setPosition(pt.x, pt.y)
      .setDepth(6)
      .setVisible(true)
      .setActive(true)
      .setAlpha(0.55)
      .setRotation(0)
      .setScale(BOSS_SIZE)
      .setBlendMode(this.host.blendMode())
      .setTint(0x8fa8ff);
    e.twinSpr = spr;
    this.host.fx.ring(pt.x, pt.y, 100, 0xff5d8f);
    sfx.play('bossRift');
  }

  /** 双生幻影：幻影追猎、接触伤害、定时弹与结束结算 */
  private updateTwin(e: Enemy, dt: number): void {
    const p = this.host.playerPos();
    const dx = p.x - e.twinX;
    const dy = p.y - e.twinY;
    const d = Math.hypot(dx, dy) || 1;
    // 幻影沿用首领追击速度，紧贴玩家但不会抢真身的出招
    const speed = bossChaseSpeed(this.host.playerSpeed(), this.host.bossSpeedMul(), d, e.bossNo);
    e.twinX += (dx / d) * speed * dt;
    e.twinY += (dy / d) * speed * dt;
    e.twinSpr?.setPosition(e.twinX, e.twinY);

    e.twinContactCd = Math.max(0, e.twinContactCd - dt);
    const touch = e.radius + CONTACT_PAD;
    if (d < touch && e.twinContactCd <= 0 && !this.host.playerInvulnerable()) {
      e.twinContactCd = BOSS_CONTACT_CD;
      this.host.damagePlayer(this.bossFlatDmg(BOSS_CONTACT_DMG * BOSS_TWIN_CONTACT_MUL));
      this.host.fx.spark(p.x, p.y, 0xff5d8f, 1, 0.25);
    }

    // 幻影每 3 秒打一发半伤害普通弹
    e.twinAtkT -= dt;
    if (e.twinAtkT <= 0) {
      e.twinAtkT = BOSS_TWIN_ATK_INTERVAL;
      const angle = Math.atan2(dy, dx);
      this.spawnEnemyProj(
        e.twinX,
        e.twinY,
        angle,
        bossBoltSpeed(this.host.playerSpeed()),
        Math.max(1, Math.round(this.bossSkillDmg(e, BOSS_ATK_DMG) * BOSS_TWIN_ATK_MUL)),
        9,
        5,
        1.15,
        0xffd166,
        true
      );
    }

    e.twinT -= dt;
    if (e.twinT <= 0) this.resolveTwin(e);
  }

  /** 幻影结束：一半概率真身与幻影换位，否则幻影直接消散 */
  private resolveTwin(e: Enemy): void {
    const x = e.twinX;
    const y = e.twinY;
    const swap = e.twinSwitch;
    this.releaseTwin(e);
    if (swap) {
      e.x = x;
      e.y = y;
      e.spr.setPosition(x, y);
      // 落地短冷却，避免换位瞬间贴脸秒人
      e.contactCd = BOSS_TWIN_LAND_CD;
      this.host.fx.ring(x, y, 170, 0xff5d8f);
      this.host.addHitstop(0.02, 120);
      sfx.play('bossRift');
    } else {
      this.host.fx.ring(x, y, 90, 0x8fa8ff);
    }
  }

  /** 回收幻影贴图与计时：重开、复活、首领死亡与幻影消散共用 */
  private releaseTwin(e: Enemy): void {
    if (e.twinSpr) {
      this.enemyPool.release(e.twinSpr);
      e.twinSpr = undefined;
    }
    e.twinT = 0;
    e.twinSwitch = false;
    e.twinAtkT = 0;
    e.twinContactCd = 0;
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

  /** 单波陨石：以玩家预判位置为圆心铺 8 个落点，按固定间隔逐颗引爆 */
  private spawnMeteorWave(dmg: number): void {
    const origin = this.host.playerPos();
    for (let i = 0; i < BOSS_METEOR_PER_WAVE; i++) {
      const t = i * BOSS_METEOR_GAP;
      // 每颗按自己的落地延时预判玩家位置：落点铺在你正在跑向的方向，直线跑动会被追着砸
      const p = predictedCenter(this.terrainEnv, meteorLeadSeconds(i, BOSS_METEOR_GAP));
      const a = Math.random() * Math.PI * 2;
      const r = BOSS_METEOR_MIN_R + Math.random() * (BOSS_METEOR_MAX_R - BOSS_METEOR_MIN_R);
      this.hazards.push({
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
    this.host.fx.ring(origin.x, origin.y, BOSS_METEOR_MAX_R, 0xff8a5c);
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
    const color = BOSS_SKILL_TINT[skill];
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
      this.spawnEnemyProj(x, y, offset + (i / count) * Math.PI * 2, speed, dmg, 10, 3.6, 1.35, undefined, true);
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
      if (h.kind === 'boulder') {
        if (this.updateBoulder(h, dt)) this.hazards.splice(i, 1);
        continue;
      }
      if (h.kind === 'flame' || h.kind === 'lava' || h.kind === 'poison') {
        const duration = h.duration ?? 0;
        // 预警结束的瞬间点一次火 / 起雾，之后进入按 tickInterval 结算的持续伤害
        if (!h.fired && h.t <= duration) {
          h.fired = true;
          // 火墙的起点在墙体一端，点火特效放到墙中心才不会跑到屏幕外
          const cx =
            h.kind === 'lava'
              ? h.x + Math.cos(h.angle ?? 0) * (h.length ?? 0) * 0.5
              : h.x;
          const cy =
            h.kind === 'lava'
              ? h.y + Math.sin(h.angle ?? 0) * (h.length ?? 0) * 0.5
              : h.y;
          const ringR = h.kind === 'poison' ? h.radius * 0.6 : (h.width ?? 0) * 0.6;
          this.host.fx.ring(cx, cy, ringR, h.color);
          sfx.play('cast');
        }
        if (h.t <= 0) {
          this.hazards.splice(i, 1);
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
            h.width = poisonRadius(
              h.widthStart ?? h.width ?? 0,
              h.widthMax,
              activeElapsed / duration
            );
          }
        }
        h.tickT = (h.tickT ?? 0) - dt;
        if ((h.tickT ?? 0) > 0) continue;
        h.tickT = h.tickInterval ?? 0.5;
        const p = this.host.playerPos();
        // 毒雾按圆形范围判定，火柱 / 火墙按线段距离判定
        const hit =
          h.kind === 'poison'
            ? Math.hypot(p.x - h.x, p.y - h.y) <= h.radius
            : flameHit(p.x, p.y, h.x, h.y, h.angle ?? 0, h.length ?? 0, h.width ?? 0);
        if (hit && !this.host.playerInvulnerable()) {
          this.host.damagePlayer(h.dmg);
        }
        continue;
      }
      if (h.t > 0) continue;
      this.host.fx.ring(h.x, h.y, h.radius, h.color);
      // 落点爆炸的火花：外圈词缀色、内层白核，陨石多撒两颗
      for (let j = 0; j < (h.meteor ? 5 : 3); j++) {
        this.host.fx.spark(h.x, h.y, j % 2 === 0 ? 0xffffff : h.color, 0.9, 0.35);
      }
      // 顿帧只留给 Boss 陨石与裂隙
      if (!h.meteor) this.host.addHitstop(0.03, 120);
      // 陨石用短爆音（连续多次不糊成一片），裂隙 / 爆裂沿用大爆炸
      sfx.play(h.meteor ? 'bossMeteorHit' : 'explode');
      const p = this.host.playerPos();
      if (Math.hypot(p.x - h.x, p.y - h.y) < h.radius && !this.host.playerInvulnerable()) {
        this.host.damagePlayer(h.dmg);
      }
      this.hazards.splice(i, 1);
    }
  }

  /** 滚石推进：预警期原地不动，之后按锁定方向直线滚动；返回是否移除 */
  private updateBoulder(h: BossHazard, dt: number): boolean {
    if ((h.warnT ?? 0) > 0) {
      h.warnT = (h.warnT ?? 0) - dt;
      if ((h.warnT ?? 0) > 0) return h.t <= 0;
    }
    h.x += (h.vx ?? 0) * dt;
    h.y += (h.vy ?? 0) * dt;
    h.spin = (h.spin ?? 0) + dt * 4;
    // 接触判定每帧都做，伤害仍按 tickInterval 结算，避免高速穿过去漏伤
    h.tickT = (h.tickT ?? 0) - dt;
    const p = this.host.playerPos();
    if (
      Math.hypot(p.x - h.x, p.y - h.y) <= h.radius &&
      (h.tickT ?? 0) <= 0 &&
      !this.host.playerInvulnerable()
    ) {
      this.host.damagePlayer(h.dmg);
      h.tickT = h.tickInterval ?? 0.5;
    }
    const view = this.scene.cameras.main.worldView;
    const margin = h.radius + 60;
    const outside =
      h.x < view.x - margin ||
      h.x > view.right + margin ||
      h.y < view.y - margin ||
      h.y > view.bottom + margin;
    return outside || h.t <= 0;
  }

  /** 预警层：Boss 前摇范围 / 冲锋路径 / 裂隙落点 / 事件刷怪位置 */
  private drawTelegraphs(): void {
    this.telegraph.clear();
    const view = this.scene.cameras.main.worldView;
    drawTelegraphs(
      this.telegraph,
      this.scene.time.now,
      this.enemies,
      this.hazards,
      this.zaps,
      this.pendingEvent,
      this.posOf,
      this.speedOf,
      view,
      view.width,
      view.height
    );
  }

  /** 每帧重画血条：只画掉过血且屏幕内的敌人，避免几百个 Graphics 对象 */
  private drawEnemyBars(): void {
    drawEnemyBars(this.bars, this.scene.cameras.main.worldView, this.enemies);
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
