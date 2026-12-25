import Phaser from 'phaser';
import { BS } from './bossSkills';
import {
  BOSS_CHARGE_DMG,
  BOSS_CHARGE_MUL,
  BOSS_CONTACT_CD,
  BOSS_ENRAGE_SPEED,
  BOSS_EVENT_RESUME_GAP,
  BOSS_SLOW_FLOOR,
  BOSS_TIMES,
  BOSS_WINDUP_MOVE,
  CONTACT_PAD,
  ENEMY_CAP_BASE,
  ENEMY_PROJ_MAX,
  SURROUND_MARGIN,
  ULT_SLOW_BOSS_RATIO,
} from './constants';
import { EVENT_INFO, EVENT_TUNING } from './eventTuning';
import type { EnemyKind, EnemyKindId, ThreatEventDef } from './types';
import type { BossHazard, Enemy, EnemyProj, EventMark, PendingEvent } from './entities';
import { ObjectPool, hideSprite } from './pool';
import { SpatialHash } from './spatial';
import type { FxSystem } from './fx';
import { AFFIX_BY_ID, THREAT_EVENTS } from './config';
import {
  bossEnrageTier,
  bossSkillDamage,
  bossChaseSpeed,
  eliteEventCount,
  eventGap,
  eventPool,
  eventScaling,
  firstEventAt,
  huntSpeedMul,
  surroundChargerRatio,
  surroundCount,
  surroundGapLateral,
  surroundGapWidth,
  surroundLayout,
  turnToward,
} from './rules';
import type { EventKindId } from './rules';
import { pickEventCandidate, specialEventAlertSeconds, specialEventPool } from './threatEvents';
import { sfx } from '../audio/sfx';
import { drawEnemyBars, drawTelegraphs } from './enemyDraw';
import { planSpecialMarks, terrainCtx, triggerSpecial, updateThreatWaves } from './terrainEvents';
import type { TerrainEnv, ThreatWave } from './terrainEvents';
import { spawnEnemies, spawnEnemy, updateBossSpawn } from './enemySpawn';
import type { SpawnEnv, SpawnState } from './enemySpawn';
import { createBehaviors, restoreTint, updateSwiftElite } from './enemyBehaviors';
import type { EnemyBehavior } from './enemyBehaviors';
import { releaseTwin, updateBossAbility as updateBossAbilityFlow, updateBossEffects } from './bossRuntime';
import type { BossEnv } from './bossRuntime';

/** 周期事件类型：解锁时间由 rules 的 eventPool 统一维护 */
type EventKind = EventKindId;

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
  /** 随机地形阻挡：把敌人圆形碰撞体推出岩柱（Boss 无视阻挡） */
  blockBody?: (body: { x: number; y: number }, radius: number) => void;
  /** 随机地形阻挡：敌方弹体是否撞上岩柱 */
  blockShot?: (x: number, y: number, radius: number) => boolean;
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
  private readonly bossEnv: BossEnv;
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
    this.bossEnv = {
      host,
      scene,
      enemyPool: this.enemyPool,
      hazards: this.hazards,
      meteorWaves: this.meteorWaves,
      enemyProjs: this.enemyProjs,
      terrainEnv: this.terrainEnv,
      playerVx: () => this.playerVx,
      playerVy: () => this.playerVy,
      spawnEnemyProj: (x, y, angle, speed, dmg, radius, life, scale, tint, boss, homing) =>
        this.spawnEnemyProj(x, y, angle, speed, dmg, radius, life, scale, tint, boss, homing),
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
      releaseTwin(this.bossEnv, e);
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
    for (const e of this.enemies) if (e.kind === 'boss') releaseTwin(this.bossEnv, e);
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
    for (const e of this.enemies) if (e.kind === 'boss') releaseTwin(this.bossEnv, e);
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
    spawnEnemies(this.spawnEnv, dt);
    updateBossSpawn(this.spawnEnv);
    this.updateEvents(dt);
    updateBossEffects(this.bossEnv, dt);
    this.updateEnemies(dt);
    // 预警与血条是纯表现层，隔帧重绘即可；命中与碰撞仍按每帧逻辑结算
    this.drawParity ^= 1;
    if (this.drawParity === 0) {
      this.drawTelegraphs();
      this.drawEnemyBars();
    }
    this.rebuildHash();
  }

  /** 生成一只敌人（实现在 enemySpawn.ts），返回新实体供调用方继续定制；容量满时由调用方自行节流 */
  spawnEnemy(
    kindId: EnemyKindId,
    elite = false,
    at?: { x: number; y: number },
    eventScale?: { hpMul: number; dmgAdd: number },
    angle?: number
  ): Enemy {
    return spawnEnemy(this.spawnEnv, kindId, elite, at, eventScale, angle);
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
    updateThreatWaves(this.terrainEnv, dt);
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
      const ctx = terrainCtx(this.host.threatLevel(), def);
      this.host.eventAlert('special', def.label, def.sub, specialEventAlertSeconds(def), def.icon, def.color);
      triggerSpecial(this.terrainEnv, def, planSpecialMarks(this.terrainEnv, def, ctx), ctx);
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
    return specialEventPool(threat, THREAT_EVENTS).filter((def) => (this.specialCd.get(def.id) ?? 0) <= elapsed);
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

  private triggerEvent(kind: EventKind, marks: EventMark[], surround?: PendingEvent['surround']): void {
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
      // 缺口方向固定为从玩家指向缺口中心；合拢时同侧敌人沿通道两边推进，不会把缺口合死
      const gapAngle = Math.atan2(layout.gap.y, layout.gap.x);
      const ux = Math.cos(gapAngle);
      const uy = Math.sin(gapAngle);
      const nx = -uy;
      const ny = ux;
      for (const pt of layout.points) {
        const e = this.spawnEnemy(pt.charger ? 'charger' : 'runner', false, { x: p.x + pt.x, y: p.y + pt.y }, scale);
        const lat = pt.x * nx + pt.y * ny;
        e.surroundGap = {
          ux,
          uy,
          halfWidth: layout.gapWidth / 2 + e.radius,
          side: lat >= 0 ? 1 : -1,
        };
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
      // 限时追猎目标：移动由场地玩法接管，不执行普通追击 AI，也不会反咬玩家造成接触伤害
      if (e.hunted) {
        e.spr.setPosition(e.x, e.y);
        continue;
      }
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      // 高频主循环：平方和开方比 Math.hypot 少一次参数规约，避免精度损失的常规写法
      const d = Math.sqrt(dx * dx + dy * dy) || 1;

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
      if (((behavior.freezeOnWindup || swift) && e.windupT > 0) || (behavior.freezeOnRecover && e.recoverT > 0)) {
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
      if (e.surroundGap) {
        const g = e.surroundGap;
        const rx = e.x - p.x;
        const ry = e.y - p.y;
        const along = rx * g.ux + ry * g.uy;
        if (along <= 0) {
          // 已推进到玩家身侧或身后：恢复普通追击，通道仍由前方敌人维持
          e.surroundGap = undefined;
        } else {
          const gnx = -g.uy;
          const gny = g.ux;
          const lat = rx * gnx + ry * gny;
          const clamped = surroundGapLateral(along, lat, g.halfWidth, g.side);
          if (clamped !== lat) {
            e.x += (clamped - lat) * gnx;
            e.y += (clamped - lat) * gny;
          }
        }
      }
      if (e.kind !== 'boss') this.host.blockBody?.(e, e.radius);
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
                ? Math.round(bossSkillDamage(BOSS_CHARGE_DMG, e.bossNo, this.host.elapsed()) * e.chargePower)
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
        const child = this.spawnEnemy('runner', false, {
          x: e.x + Math.cos(a) * 34,
          y: e.y + Math.sin(a) * 34,
        });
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

      if (this.host.blockShot?.(proj.x, proj.y, proj.radius)) {
        this.host.fx.spark(proj.x, proj.y, 0xc04dff, 0.8, 0.2);
        this.enemyProjPool.release(proj.spr);
        this.enemyProjs.splice(i, 1);
        continue;
      }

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

  /** Boss 技能状态机（实现在 bossRuntime.ts）：待机时按牌组抽技能 */
  updateBossAbility(e: Enemy, dt: number): void {
    updateBossAbilityFlow(this.bossEnv, e, dt);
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
