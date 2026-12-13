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

  it('clear 之后旧对象不再被查到', () => {
    const hash = new SpatialHash<P>(64);
    hash.insert(point(1, 0, 0));
    hash.clear();
    expect(idsNear(hash, 0, 0, 100)).toEqual([]);
  });
});
