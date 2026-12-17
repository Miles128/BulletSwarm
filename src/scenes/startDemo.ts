import Phaser from 'phaser';

/** 演示层只从场景取两样东西：场景本体与当前主题的贴图键，不碰局内状态 */
export interface StartDemoHost {
  scene: Phaser.Scene;
  /** 当前主题下的贴图键（自动补皮肤前缀） */
  tex: (base: string) => string;
}

/** 开局能刷出的怪：局内全部非首领种类都可能出现，撑起「怪很多种」的开局观感 */
const FOE_TEX = [
  'slime',
  'runner',
  'charger',
  'bomber',
  'caster',
  'tank',
  'mortar',
  'pouncer',
  'thunder',
  'bulwark',
  'stalker',
  'flame',
  'brute',
];

/** 会随移动方向转头的怪，与局内表现一致 */
const TURNING = new Set(['runner', 'charger', 'stalker', 'pouncer']);
/** 体型偏大、走得慢一点的怪 */
const HEAVY = new Set(['tank', 'brute', 'bulwark']);
/** 高威胁怪，稍微追得快一点 */
const THREAT = new Set(['pouncer', 'thunder', 'bulwark', 'stalker', 'flame']);

/** 同屏小怪上限：演示只要氛围，满了就等下一只 */
const MAX_FOES = 64;
/** 固定刷怪节奏：演示里永不加速，也不会随时间变密 */
const SPAWN_EVERY = 0.12;
/** 玩家自动走位速度 */
const HERO_SPEED = 152;
/** 离边缘留出的安全距离，避免自动走位把玩家顶出画面 */
const SAFE_MARGIN = 74;
/** 进入这个半径的怪会把玩家推开（半径越大越早开始躲） */
const AVOID_RANGE = 250;
/** 自动开火节奏与弹速 */
const FIRE_EVERY = 0.42;
const SHOT_SPEED = 640;
/** 金币被磁吸的加速度与拾取半径 */
const COIN_PULL = 1500;
const COIN_PICK = 24;

interface Foe {
  spr: Phaser.GameObjects.Image;
  speed: number;
  radius: number;
  /** 侧向摆动的相位，让同批怪不沿同一条直线叠在一起 */
  phase: number;
  turn: boolean;
}

interface Shot {
  spr: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  life: number;
}

interface Coin {
  spr: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  life: number;
}

/**
 * 主界面背景的「开局演示」。
 * 玩家自动躲怪、自动开火清怪；刷怪节奏恒定，没有升级、怪也不造成伤害。
 * 纯表现层：不读写局内状态与存档，切到阅读分页时由外部 setPaused(true) 冻结。
 */
export class StartDemo {
  private readonly foes: Foe[] = [];
  private readonly shots: Shot[] = [];
  private readonly coins: Coin[] = [];
  private hero: Phaser.GameObjects.Image | null = null;
  private running = false;
  private frozen = false;
  /** 演示自己的时钟，用来做走位摆动与绕行节奏 */
  private t = 0;
  private spawnT = 0;
  private fireT = 0.25;
  private hx = 0;
  private hy = 0;
  private vx = 0;
  private vy = 0;

  constructor(private readonly host: StartDemoHost) {}

  /**
   * 演示层贴图全部 scrollFactor=0，会随主相机 zoom 一起收缩。
   * 这里把屏幕尺寸换算回缩放后的画布坐标：返回的 left/right/top/bottom 才是
   * 屏幕上真正可见的边缘，cx/cy 仍是屏幕中心，w/h 是按可见范围放大后的尺寸。
   */
  private viewBounds(): {
    left: number;
    top: number;
    right: number;
    bottom: number;
    cx: number;
    cy: number;
    w: number;
    h: number;
  } {
    const scene = this.host.scene;
    const zoom = scene.cameras.main.zoom || 1;
    const sw = scene.scale.width;
    const sh = scene.scale.height;
    const w = sw / zoom;
    const h = sh / zoom;
    const left = (sw - w) / 2;
    const top = (sh - h) / 2;
    return {
      left,
      top,
      right: left + w,
      bottom: top + h,
      cx: sw / 2,
      cy: sh / 2,
      w,
      h,
    };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.frozen = false;
    this.t = 0;
    this.spawnT = 0;
    this.fireT = 0.25;
    const scene = this.host.scene;
    const v = this.viewBounds();
    this.hx = v.cx;
    this.hy = v.cy;
    this.vx = 0;
    this.vy = 0;
    this.hero = scene.add
      .image(this.hx, this.hy, this.host.tex('player'))
      .setScrollFactor(0)
      .setDepth(12)
      .setScale(0.92);
    // 首屏先铺一批已在场上的怪，避免开场只有一只从边缘慢慢走进来
    for (let i = 0; i < 6; i++) this.spawnFoe(true);
  }

  /** 每帧推进演示：走位 → 怪推进 → 弹道 → 金币 → 刷怪 / 开火 */
  update(delta: number): void {
    if (!this.running || this.frozen) return;
    const dt = Math.min(delta, 40) / 1000;
    this.t += dt;
    this.moveHero(dt);
    this.moveFoes(dt);
    this.updateShots(dt);
    this.updateCoins(dt);
    this.spawnT += dt;
    if (this.spawnT >= SPAWN_EVERY) {
      this.spawnT -= SPAWN_EVERY;
      this.spawnFoe();
    }
    this.fireT += dt;
    if (this.fireT >= FIRE_EVERY) {
      this.fireT -= FIRE_EVERY;
      this.fire();
    }
  }

  /** 冻结 / 恢复演示：阅读型分页暂停，回到出战页继续 */
  setPaused(paused: boolean): void {
    if (!this.running || this.frozen === paused) return;
    this.frozen = paused;
    // 清怪时的放大淡出是补间，统一交给场景的补间系统暂停
    const tweens = this.host.scene.tweens;
    if (paused) tweens.pauseAll();
    else tweens.resumeAll();
  }

  /** 主题切换后重新铺一遍，避免残留旧皮肤的贴图 */
  refresh(): void {
    if (!this.running) return;
    this.stop();
    this.start();
  }

  /** 开局时整体销毁，画布交回给正式对局 */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    // 被 setPaused 冻结的补间必须恢复，否则进局后所有动画都是停的
    if (this.frozen) this.host.scene.tweens.resumeAll();
    this.frozen = false;
    this.hero?.destroy();
    this.hero = null;
    for (const foe of this.foes) this.dispose(foe.spr);
    for (const shot of this.shots) this.dispose(shot.spr);
    for (const coin of this.coins) this.dispose(coin.spr);
    this.foes.length = 0;
    this.shots.length = 0;
    this.coins.length = 0;
  }

  /** 销毁一枚演示贴图，同时掐掉还挂在它身上的补间 */
  private dispose(spr: Phaser.GameObjects.Image): void {
    this.host.scene.tweens.killTweensOf(spr);
    spr.destroy();
  }

  /** 自动走位：中心归位 + 躲开附近的怪 + 贴边回推，再限速平滑 */
  private moveHero(dt: number): void {
    const hero = this.hero;
    if (!hero) return;
    const v = this.viewBounds();

    // 想回到屏幕中心附近缓慢游走，别一直贴在角落
    let dx = v.cx + Math.cos(this.t * 0.21) * v.w * 0.16 - this.hx;
    let dy = v.cy + Math.sin(this.t * 0.33) * v.h * 0.14 - this.hy;
    const homeLen = Math.hypot(dx, dy) || 1;
    dx = (dx / homeLen) * 0.5;
    dy = (dy / homeLen) * 0.5;

    // 躲怪：越近推力越大，二次方保证远处的怪只轻微影响
    for (const foe of this.foes) {
      const ox = this.hx - foe.spr.x;
      const oy = this.hy - foe.spr.y;
      const dist = Math.hypot(ox, oy) || 1;
      if (dist > AVOID_RANGE) continue;
      const wgt = (1 - dist / AVOID_RANGE) ** 2 * 2.6;
      dx += (ox / dist) * wgt;
      dy += (oy / dist) * wgt;
    }

    // 贴边回推：靠边时补一股向内的力，避免被怪挤到屏幕外
    if (this.hx < v.left + SAFE_MARGIN) dx += ((v.left + SAFE_MARGIN - this.hx) / SAFE_MARGIN) * 2.2;
    if (this.hx > v.right - SAFE_MARGIN) dx -= ((this.hx - (v.right - SAFE_MARGIN)) / SAFE_MARGIN) * 2.2;
    if (this.hy < v.top + SAFE_MARGIN) dy += ((v.top + SAFE_MARGIN - this.hy) / SAFE_MARGIN) * 2.2;
    if (this.hy > v.bottom - SAFE_MARGIN) dy -= ((this.hy - (v.bottom - SAFE_MARGIN)) / SAFE_MARGIN) * 2.2;

    // 归一化后按固定速度走，再用指数平滑让转向不硬切
    const len = Math.hypot(dx, dy) || 1;
    const tx = (dx / len) * HERO_SPEED;
    const ty = (dy / len) * HERO_SPEED;
    const k = Math.min(1, dt * 7);
    this.vx += (tx - this.vx) * k;
    this.vy += (ty - this.vy) * k;
    this.hx = Phaser.Math.Clamp(this.hx + this.vx * dt, v.left + 40, v.right - 40);
    this.hy = Phaser.Math.Clamp(this.hy + this.vy * dt, v.top + 40, v.bottom - 40);
    hero.setPosition(this.hx, this.hy);
    if (Math.abs(this.vx) > 16) hero.setFlipX(this.vx < 0);
  }

  /** 怪朝玩家推进；贴到身上的直接清掉（对应局内的自带烫伤），不会造成任何伤害 */
  private moveFoes(dt: number): void {
    for (let i = this.foes.length - 1; i >= 0; i--) {
      const foe = this.foes[i];
      const dx = this.hx - foe.spr.x;
      const dy = this.hy - foe.spr.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 26) {
        this.killFoe(i);
        continue;
      }
      // 侧向摆动让一群怪散开成包围圈，而不是排成一条线
      const ang = Math.atan2(dy, dx) + Math.sin(this.t * 1.6 + foe.phase) * 0.22;
      foe.spr.x += Math.cos(ang) * foe.speed * dt;
      foe.spr.y += Math.sin(ang) * foe.speed * dt;
      if (foe.turn) foe.spr.setRotation(ang);
    }
  }

  /** 弹道推进：命中最近碰到的怪就清掉它，超时或飞出画面则回收 */
  private updateShots(dt: number): void {
    const v = this.viewBounds();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      shot.life -= dt;
      shot.spr.x += shot.vx * dt;
      shot.spr.y += shot.vy * dt;
      let hit = -1;
      for (let j = this.foes.length - 1; j >= 0; j--) {
        const foe = this.foes[j];
        if (Math.hypot(foe.spr.x - shot.spr.x, foe.spr.y - shot.spr.y) <= foe.radius + 10) {
          hit = j;
          break;
        }
      }
      if (hit >= 0) this.killFoe(hit);
      const out =
        shot.spr.x < v.left - 60 ||
        shot.spr.x > v.right + 60 ||
        shot.spr.y < v.top - 60 ||
        shot.spr.y > v.bottom + 60;
      if (hit >= 0 || shot.life <= 0 || out) {
        this.dispose(shot.spr);
        this.shots.splice(i, 1);
      }
    }
  }

  /** 金币磁吸：被玩家吸走，模拟局内的拾取手感 */
  private updateCoins(dt: number): void {
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      coin.life -= dt;
      const dx = this.hx - coin.spr.x;
      const dy = this.hy - coin.spr.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < COIN_PICK || coin.life <= 0) {
        this.dispose(coin.spr);
        this.coins.splice(i, 1);
        continue;
      }
      coin.vx += (dx / dist) * COIN_PULL * dt;
      coin.vy += (dy / dist) * COIN_PULL * dt;
      const damp = 1 - Math.min(1, dt * 2.4);
      coin.vx *= damp;
      coin.vy *= damp;
      coin.spr.x += coin.vx * dt;
      coin.spr.y += coin.vy * dt;
      coin.spr.rotation += dt * 6;
    }
  }

  /** 自动开火：朝最近的一只怪甩一枚飞刀 */
  private fire(): void {
    if (this.foes.length === 0) return;
    let target: Foe | null = null;
    let bestD = Infinity;
    for (const foe of this.foes) {
      const d = (foe.spr.x - this.hx) ** 2 + (foe.spr.y - this.hy) ** 2;
      if (d < bestD) {
        bestD = d;
        target = foe;
      }
    }
    if (!target) return;
    const ang = Math.atan2(target.spr.y - this.hy, target.spr.x - this.hx);
    const spr = this.host.scene
      .add.image(this.hx, this.hy, this.host.tex('dagger'))
      .setScrollFactor(0)
      .setDepth(10)
      .setRotation(ang)
      .setScale(0.8);
    this.shots.push({
      spr,
      vx: Math.cos(ang) * SHOT_SPEED,
      vy: Math.sin(ang) * SHOT_SPEED,
      life: 0.9,
    });
  }

  /** 从画面外扔一只怪进来；首屏铺场时直接落在玩家周围 */
  private spawnFoe(warm = false): void {
    if (this.foes.length >= MAX_FOES) return;
    const scene = this.host.scene;
    const v = this.viewBounds();
    const base = FOE_TEX[Phaser.Math.Between(0, FOE_TEX.length - 1)];
    const scale = Phaser.Math.FloatBetween(0.72, 1) * (HEAVY.has(base) ? 0.82 : 1);
    const spr = scene.add
      .image(0, 0, this.host.tex(base))
      .setScrollFactor(0)
      .setDepth(9)
      .setScale(scale);
    if (warm || Math.random() < 0.5) {
      // 首屏铺场，以及后续一半的怪：直接落在画面内的半路上
      // 大屏视野宽度是手机的几倍，全靠边缘刷怪会长时间看不见怪
      const ang = Math.random() * Math.PI * 2;
      const dist = warm ? Phaser.Math.Between(170, 360) : Phaser.Math.Between(380, 720);
      spr
        .setPosition(
          Phaser.Math.Clamp(this.hx + Math.cos(ang) * dist, v.left + 40, v.right - 40),
          Phaser.Math.Clamp(this.hy + Math.sin(ang) * dist, v.top + 40, v.bottom - 40)
        )
        .setAlpha(0.9);
    } else {
      // 从四边之一的画面外进场
      const side = Phaser.Math.Between(0, 3);
      spr.setPosition(
        side === 0 ? v.left - 60 : side === 1 ? v.right + 60 : Phaser.Math.Between(v.left, v.right),
        side === 2 ? v.top - 60 : side === 3 ? v.bottom + 60 : Phaser.Math.Between(v.top, v.bottom)
      );
      spr.setAlpha(0);
      scene.tweens.add({ targets: spr, alpha: 0.9, duration: 520 });
    }
    this.foes.push({
      spr,
      speed:
        Phaser.Math.FloatBetween(30, 46) * (HEAVY.has(base) ? 0.78 : 1) * (THREAT.has(base) ? 1.12 : 1),
      radius: spr.displayWidth * 0.36,
      phase: Math.random() * Math.PI * 2,
      turn: TURNING.has(base),
    });
  }

  /** 清怪：立刻从推进列表里摘掉，播一段放大淡出再销毁（与局内击杀手感一致） */
  private killFoe(index: number): void {
    const foe = this.foes[index];
    if (!foe) return;
    this.foes.splice(index, 1);
    const { spr } = foe;
    const scale = spr.scaleX;
    this.host.scene.tweens.add({
      targets: spr,
      scale: scale * 1.3,
      alpha: 0,
      duration: 200,
      ease: 'Quad.easeOut',
      onComplete: () => this.dispose(spr),
    });
    // 掉落一点金币：演示里也保留「打怪掉钱」的反馈
    if (Math.random() < 0.4) this.dropCoin(spr.x, spr.y);
  }

  private dropCoin(x: number, y: number): void {
    const spr = this.host.scene
      .add.image(x, y, this.host.tex('coin'))
      .setScrollFactor(0)
      .setDepth(8)
      .setScale(0.8)
      .setAlpha(0.95);
    const ang = Math.random() * Math.PI * 2;
    this.coins.push({
      spr,
      vx: Math.cos(ang) * 90,
      vy: Math.sin(ang) * 90,
      life: 3,
    });
  }
}
