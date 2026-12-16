import { describe, expect, it } from 'vitest';
import type { BackdropShape, BackdropSpec } from './backdrop';
import { backdropContrast, paintBackdrop, validateBackdrop } from './backdrop';
import { THEME_BY_ID, makeRandomTheme } from './theme';

const PRESETS = ['candy', 'neon', 'sticker', 'pixel'] as const;

/** 记录调用的假 2D 上下文：只统计绘制次数，验证九宫格重复与底色铺设 */
function stubCtx(): {
  ctx: CanvasRenderingContext2D;
  calls: { fillRect: number; arc: number; stroke: number; fill: number };
} {
  const calls = { fillRect: 0, arc: 0, stroke: 0, fill: 0 };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    clearRect: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    scale: () => undefined,
    setLineDash: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    fillRect: () => {
      calls.fillRect++;
    },
    arc: () => {
      calls.arc++;
    },
    stroke: () => {
      calls.stroke++;
    },
    fill: () => {
      calls.fill++;
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const wave: BackdropShape = {
  kind: 'wave',
  y: 100,
  amp: 12,
  period: 240,
  phase: 0,
  color: 0x2ee6ff,
  alpha: 0.1,
  width: 2,
};

describe('主题背景规格', () => {
  it('四套预设的背景都通过校验', () => {
    for (const id of PRESETS) {
      const theme = THEME_BY_ID[id];
      const issues = validateBackdrop(theme.backdrop, {
        bg: theme.bg,
        pixel: Boolean(theme.pixel),
      });
      expect(issues).toEqual([]);
    }
  });

  it('随机主题的背景同样合法且可复现', () => {
    const a = makeRandomTheme(2024);
    const b = makeRandomTheme(2024);
    expect(a.backdrop).toEqual(b.backdrop);
    expect(validateBackdrop(a.backdrop, { bg: a.bg, pixel: Boolean(a.pixel) })).toEqual([]);
  });

  it('非像素主题不出现任何方框与像素点', () => {
    for (const id of ['candy', 'neon', 'sticker'] as const) {
      const kinds = [...THEME_BY_ID[id].backdrop.near, ...THEME_BY_ID[id].backdrop.far].map(
        (shape) => shape.kind
      );
      expect(kinds).not.toContain('block');
      expect(kinds).not.toContain('speck');
    }
  });

  it('像素主题只用与底色极接近的硬边块面', () => {
    const theme = THEME_BY_ID.pixel;
    for (const shape of [...theme.backdrop.near, ...theme.backdrop.far]) {
      expect(['block', 'speck']).toContain(shape.kind);
      expect(backdropContrast(theme.bg, shape.color, shape.alpha)).toBeLessThanOrEqual(24);
    }
  });
});

describe('背景规格校验', () => {
  it('与底色对比过强的元素会报错', () => {
    const spec: BackdropSpec = {
      near: [{ kind: 'dot', x: 10, y: 10, r: 3, color: 0xffffff, alpha: 0.9 }],
      far: [{ kind: 'dot', x: 10, y: 10, r: 3, color: 0xffffff, alpha: 0.1 }],
    };
    expect(validateBackdrop(spec, { bg: '#0c151d', pixel: false }).join()).toContain('对比过强');
  });

  it('曲线数量超限会报错', () => {
    const spec: BackdropSpec = { near: [wave, wave, wave, wave], far: [wave] };
    expect(validateBackdrop(spec, { bg: '#fdf7ea', pixel: false }).join()).toContain('曲线过多');
  });

  it('非像素主题出现方框会报错', () => {
    const spec: BackdropSpec = {
      near: [{ kind: 'block', x: 0, y: 0, w: 80, h: 80, color: 0x141e32, alpha: 0.5 }],
      far: [wave],
    };
    expect(validateBackdrop(spec, { bg: '#0e1424', pixel: false }).join()).toContain('禁止使用方框');
  });

  it('像素主题过小的块面会报错', () => {
    const spec: BackdropSpec = {
      near: [{ kind: 'block', x: 0, y: 0, w: 16, h: 16, color: 0x141e32, alpha: 0.5 }],
      far: [{ kind: 'speck', x: 0, y: 0, size: 4, color: 0x5eead4, alpha: 0.1 }],
    };
    expect(validateBackdrop(spec, { bg: '#0e1424', pixel: true }).join()).toContain('块面小于');
  });
});

describe('背景绘制', () => {
  it('先铺一层纯色底，圆形元素在九宫格方向各画一次', () => {
    const { ctx, calls } = stubCtx();
    const spec: BackdropSpec = {
      near: [{ kind: 'dot', x: 50, y: 50, r: 4, color: 0xff5fa2, alpha: 0.2 }],
      far: [],
    };
    paintBackdrop(ctx, spec, '#fdf7ea', 'near', 512);
    expect(calls.fillRect).toBe(1);
    expect(calls.arc).toBe(9);
  });

  it('曲线只做横向重复，避免上下叠出多余的线', () => {
    const { ctx, calls } = stubCtx();
    paintBackdrop(ctx, { near: [wave], far: [] }, '#fdf7ea', 'near', 512);
    expect(calls.stroke).toBe(3);
  });

  it('远层只画 far 里的元素', () => {
    const { ctx, calls } = stubCtx();
    const spec: BackdropSpec = { near: [wave], far: [] };
    paintBackdrop(ctx, spec, '#fdf7ea', 'far', 384);
    expect(calls.stroke).toBe(0);
    expect(calls.fillRect).toBe(1);
  });
});
