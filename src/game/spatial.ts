/**
 * 简单空间哈希：每帧重建，用于怪物密度查询（武器命中、范围伤害）。
 * 怪物数量在几百级，无需更复杂的索引结构。
 */
export interface HasPos {
  x: number;
  y: number;
  radius: number;
}

export class SpatialHash<T extends HasPos> {
  private cell: number;
  private map = new Map<number, T[]>();
  /** 本次查询已访问的桶：哈希存在碰撞，同一数组可能被查到多次 */
  private visited = new Set<number>();
  /** 复用的桶数组：每帧 clear 时回收，避免重建哈希反复分配数组触发 GC */
  private readonly buckets: T[][] = [];
  /** 空闲桶上限：防止极端分散后的容量永久驻留 */
  private static readonly MAX_FREE_BUCKETS = 512;

  constructor(cell: number) {
    this.cell = cell;
  }

  clear(): void {
    for (const arr of this.map.values()) {
      arr.length = 0;
      if (this.buckets.length < SpatialHash.MAX_FREE_BUCKETS) this.buckets.push(arr);
    }
    this.map.clear();
  }

  private key(ix: number, iy: number): number {
    return (ix * 73856093) ^ (iy * 19349663);
  }

  insert(item: T): void {
    const k = this.key(Math.floor(item.x / this.cell), Math.floor(item.y / this.cell));
    let arr = this.map.get(k);
    if (!arr) {
      arr = this.buckets.pop() ?? [];
      this.map.set(k, arr);
    }
    arr.push(item);
  }

  forEachNear(x: number, y: number, r: number, cb: (item: T) => void): void {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c);
    const y1 = Math.floor((y + r) / c);
    this.visited.clear();
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        const k = this.key(ix, iy);
        // 不同坐标可能哈希到同一个桶，只遍历一次，避免范围伤害重复结算
        if (this.visited.has(k)) continue;
        this.visited.add(k);
        const arr = this.map.get(k);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) cb(arr[i]);
      }
    }
  }
}
