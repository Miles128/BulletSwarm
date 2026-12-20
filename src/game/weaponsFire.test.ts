import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    BlendModes: { NORMAL: 0, ADD: 1 },
    Math: {
      DegToRad: (deg: number) => (deg * Math.PI) / 180,
      Angle: { Wrap: (rad: number) => rad },
      Between: (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1)),
      FloatBetween: (min: number, max: number) => min + Math.random() * (max - min),
    },
  },
}));

import { WEAPON_BY_ID } from './config';
import type { Enemy, Proj } from './entities';
import { resolveWeapon } from './rules';
import { fireBoomerang } from './weaponsFire';
import type { WeaponsCore } from './weaponsFire';

class FakeSprite {
  setTexture() {
    return this;
  }
  setPosition() {
    return this;
  }
  setDepth() {
    return this;
  }
  setVisible() {
    return this;
  }
  setActive() {
    return this;
  }
  setAlpha() {
    return this;
  }
  clearTint() {
    return this;
  }
  setRotation() {
    return this;
  }
  setScale() {
    return this;
  }
  setBlendMode() {
    return this;
  }
  setTint() {
    return this;
  }
}

function makeCore(hasTarget: boolean) {
  const nearest = vi.fn((_x: number, _y: number, _range: number) => (hasTarget ? ({ hp: 1 } as Enemy) : null));
  const projs: Proj[] = [];
  const sprite = new FakeSprite() as unknown as Proj['spr'];
  const core = {
    host: {
      tex: (key: string) => key,
      blendMode: () => 0,
      playerPos: () => ({ x: 0, y: 0 }),
      facing: () => 0,
      areaMul: () => 1,
      fx: { spark: () => {} },
    },
    projs,
    projPool: { acquire: () => sprite, release: () => {} },
    nearestEnemy: nearest,
    active: null,
  } as unknown as WeaponsCore;
  return { core, nearest };
}

describe('回旋镖空场不掷出', () => {
  const lv = resolveWeapon(WEAPON_BY_ID.get('boomerang')!, [0, 0, 0]);

  it('射程 2 倍内没有敌人时不开火且不生成弹体', () => {
    const { core, nearest } = makeCore(false);
    expect(fireBoomerang(core, lv)).toBe(false);
    expect(nearest).toHaveBeenCalledWith(0, 0, lv.range * 2);
    expect(core.projs).toHaveLength(0);
  });

  it('射程 2 倍内有敌人时正常掷出', () => {
    const { core } = makeCore(true);
    expect(fireBoomerang(core, lv)).toBe(true);
    expect(core.projs).toHaveLength(1);
    expect(core.projs[0].boomerang).toBe(true);
  });
});
