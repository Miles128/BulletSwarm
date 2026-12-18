import { describe, expect, it } from 'vitest';
import { SpatialHash } from './spatial';

interface P {
  id: number;
  x: number;
  y: number;
  radius: number;
}

const point = (id: number, x: number, y: number): P => ({ id, x, y, radius: 4 });

function idsNear(hash: SpatialHash<P>, x: number, y: number, r: number): number[] {
  const found: number[] = [];
  hash.forEachNear(x, y, r, (e) => found.push(e.id));
  return found.sort((a, b) => a - b);
}

describe('SpatialHash', () => {
  it('只命中查询半径内邻近格子里的对象', () => {
    const hash = new SpatialHash<P>(64);
    hash.insert(point(1, 0, 0));
    hash.insert(point(2, 30, 0));
    hash.insert(point(3, 300, 0));
    expect(idsNear(hash, 0, 0, 50)).toEqual([1, 2]);
  });

  it('负坐标区域同样可以命中', () => {
    const hash = new SpatialHash<P>(64);
    hash.insert(point(1, -100, -100));
    expect(idsNear(hash, -90, -90, 30)).toEqual([1]);
  });

  it('哈希冲突的相邻格子只回调一次', () => {
    const hash = new SpatialHash<P>(72);
    // 格子 (-1,-1) 与 (1,1) 共用同一个哈希桶，查询范围会同时覆盖两者
    hash.insert(point(1, -72, -72));
    hash.insert(point(2, 72, 72));
    const hits: number[] = [];
    hash.forEachNear(0, 0, 200, (e) => hits.push(e.id));
    expect(hits.sort()).toEqual([1, 2]);
  });

  it('clear 之后旧对象不再被查到', () => {
    const hash = new SpatialHash<P>(64);
    hash.insert(point(1, 0, 0));
    hash.clear();
    expect(idsNear(hash, 0, 0, 100)).toEqual([]);
  });

  it('反复 clear 复用桶数组且不会残留旧数据', () => {
    const hash = new SpatialHash<P>(64);
    for (let frame = 0; frame < 5; frame++) {
      hash.insert(point(frame + 1, frame * 10, frame * 10));
      expect(idsNear(hash, frame * 10, frame * 10, 10)).toEqual([frame + 1]);
      hash.clear();
      expect(idsNear(hash, frame * 10, frame * 10, 10)).toEqual([]);
    }
  });
});
