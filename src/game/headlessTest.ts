/**
 * 仅测试用的无头 Phaser 替身：不依赖 DOM / Canvas，提供链式 Image / Graphics 与最小 Scene。
 * 运行时集成测试通过它直接驱动 EnemySystem / LootSystem / PlayerController / runFlow。
 */
import type Phaser from 'phaser';
import { vi } from 'vitest';
import type { Enemy } from './entities';
import type { FxSystem } from './fx';

export interface FakeImageState {
  x: number;
  y: number;
  rotation: number;
  scale: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
  visible: boolean;
  active: boolean;
  texture: string;
  tint?: number;
  tintFill?: number;
  destroyed: boolean;
}

/** 链式 `Image` 替身：常用的位置 / 显隐 / 染色方法会更新状态，其余未知方法返回自身 */
export function fakeImage(initial: Partial<FakeImageState> = {}): Phaser.GameObjects.Image {
  const state: FakeImageState = {
    x: 0,
    y: 0,
    rotation: 0,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    alpha: 1,
    visible: true,
    active: true,
    texture: '',
    destroyed: false,
    ...initial,
  };
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    setPosition: (x, y) => {
      state.x = Number(x);
      if (y !== undefined) state.y = Number(y);
      return proxy;
    },
    setScale: (sx, sy) => {
      state.scale = Number(sx);
      state.scaleX = Number(sx);
      state.scaleY = sy === undefined ? Number(sx) : Number(sy);
      return proxy;
    },
    setRotation: (r) => {
      state.rotation = Number(r);
      return proxy;
    },
    setAlpha: (a) => {
      state.alpha = Number(a);
      return proxy;
    },
    setVisible: (v) => {
      state.visible = Boolean(v);
      return proxy;
    },
    setActive: (v) => {
      state.active = Boolean(v);
      return proxy;
    },
    setTexture: (t) => {
      state.texture = String(t);
      return proxy;
    },
    setTint: (c) => {
      state.tint = Number(c);
      return proxy;
    },
    setTintFill: (c) => {
      state.tintFill = Number(c);
      return proxy;
    },
    clearTint: () => {
      state.tint = undefined;
      state.tintFill = undefined;
      return proxy;
    },
    destroy: () => {
      state.destroyed = true;
      return proxy;
    },
  };
  const proxy: unknown = new Proxy(state, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in methods) return methods[prop];
      if (typeof prop !== 'string') return Reflect.get(target, prop);
      if (prop in target) return Reflect.get(target, prop);
      // 其余 Phaser 链式方法（setDepth / setBlendMode / setSize 等）统一返回自身
      return () => proxy;
    },
    set(target, prop, value) {
      return Reflect.set(target, prop, value);
    },
  });
  return proxy as Phaser.GameObjects.Image;
}

/** 链式 `Graphics` 替身：所有绘制方法均为空实现并返回自身 */
export function fakeGraphics(): Phaser.GameObjects.Graphics {
  return fakeImage() as unknown as Phaser.GameObjects.Graphics;
}

export interface FakeSceneHandle {
  scene: Phaser.Scene;
  time: { now: number };
  worldView: {
    x: number;
    y: number;
    width: number;
    height: number;
    right: number;
    bottom: number;
  };
  shake: ReturnType<typeof vi.fn>;
  centerOn: ReturnType<typeof vi.fn>;
}

/** 最小 Scene 替身：相机视野 800×600 居中于原点，绘制与补间静默执行 */
export function fakeScene(): FakeSceneHandle {
  const time = { now: 0 };
  const worldView = { x: -400, y: -300, width: 800, height: 600, right: 400, bottom: 300 };
  const shake = vi.fn();
  const centerOn = vi.fn();
  const pause = vi.fn();
  const resume = vi.fn();
  const scene = {
    time,
    cameras: { main: { worldView, shake, centerOn } },
    add: {
      image: (x = 0, y = 0, texture = '') => fakeImage({ x, y, texture }),
      graphics: () => fakeGraphics(),
      tileSprite: () => fakeImage(),
    },
    tweens: { add: vi.fn() },
    scene: { pause, resume },
  } as unknown as Phaser.Scene;
  return { scene, time, worldView, shake, centerOn };
}

/** FxSystem 替身：只保证调用不抛错并暴露基础计数字段 */
export function fakeFx(): FxSystem {
  return {
    text: vi.fn(),
    ring: vi.fn(),
    spark: vi.fn(),
    trail: vi.fn(),
    clearSparks: vi.fn(),
    clear: vi.fn(),
    update: vi.fn(),
    setTextStroke: vi.fn(),
    setTextResolution: vi.fn(),
    setFontFamily: vi.fn(),
    randomSparkColor: () => 0xffffff,
    sparkCount: 0,
  } as unknown as FxSystem;
}

/** 构造一个带必要默认字段的敌人实体：测试只关心实际用到的属性 */
export function fakeEnemy(init: Partial<Enemy> = {}): Enemy {
  const enemy: Partial<Enemy> = {
    x: 0,
    y: 0,
    radius: 12,
    hp: 100,
    maxHp: 100,
    speed: 60,
    dmg: 10,
    dmgBonus: 0,
    kind: 'slime',
    xp: 5,
    coins: 3,
    bossNo: 0,
    slowUntil: 0,
    slowMul: 1,
    flashUntil: 0,
    burnT: 0,
    vulnMul: 1,
    vulnUntil: 0,
    spr: fakeImage(),
    ...init,
  };
  return enemy as Enemy;
}
