import { describe, expect, it } from 'vitest';
import { ObjectPool } from './pool';

interface Item {
  visible: boolean;
  setVisible(v: boolean): Item;
}

function makePool(): { pool: ObjectPool<Item>; created: () => number } {
  let created = 0;
  const pool = new ObjectPool<Item>(
    () => {
      created += 1;
      return {
        visible: true,
        setVisible(v: boolean) {
          this.visible = v;
          return this;
        },
      };
    },
    (item) => {
      item.setVisible(false);
    }
  );
  return { pool, created: () => created };
}

describe('ObjectPool', () => {
  it('池空时新建对象', () => {
    const { pool, created } = makePool();
    expect(pool.size).toBe(0);
    const item = pool.acquire();
    expect(created()).toBe(1);
    expect(item.visible).toBe(true);
  });

  it('归还时隐藏，并能复用同一实例', () => {
    const { pool, created } = makePool();
    const item = pool.acquire();
    pool.release(item);
    expect(item.visible).toBe(false);
    expect(pool.size).toBe(1);

    const again = pool.acquire();
    expect(again).toBe(item);
    expect(created()).toBe(1);
  });

});
