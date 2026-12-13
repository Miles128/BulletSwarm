/** 可池化对象的最小契约：归还时需要隐藏自身。 */
export interface Poolable {
  setVisible(value: boolean): unknown;
}

/** 归还时可隐藏的贴图对象（Phaser.GameObjects.Image 等） */
export interface Hideable extends Poolable {
  setActive(value: boolean): unknown;
}

/** 所有实体贴图共用的归还逻辑：隐藏并停用 */
export function hideSprite(spr: Hideable): void {
  spr.setVisible(false);
  spr.setActive(false);
}

/**
 * 通用对象池：敌人 / 弹道 / 掉落物 / 粒子等高频实体复用，
 * 避免在每帧循环里反复 new 与 destroy。
 * 调用方负责在 acquire 后重置纹理、位置、透明度等状态。
 */
export class ObjectPool<T extends Poolable> {
  private readonly free: T[] = [];

  constructor(
    private readonly create: () => T,
    private readonly reset: (item: T) => void
  ) {}

  /** 取出一个空闲对象；池空时新建。 */
  acquire(): T {
    return this.free.pop() ?? this.create();
  }

  /** 归还对象，并执行统一重置，避免复用上一次的残留状态。 */
  release(item: T): void {
    this.reset(item);
    this.free.push(item);
  }

  /** 当前空闲数量，便于调试与测试。 */
  get size(): number {
    return this.free.length;
  }
}
