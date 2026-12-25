import { describe, expect, it } from 'vitest';
import type { BackdropShape, BackdropSpec } from './backdrop';
import {
  BACKDROP_SIZE,
  BACKDROP_TEX_SS,
  BACKDROP_TILE,
  backdropContrast,
  backdropScrollFactor,
  backdropTileScale,
  paintBackdrop,
  validateBackdrop,
  waveY,
} from './backdrop';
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

  it('任意色相漂移后四套预设仍然合法（随机换色不越界）', () => {
    // 随机主题会挑一套预设并整体旋转色相：覆盖足够多随机种子，保证各套预设与旋转角都验过
    for (let seed = 1; seed <= 240; seed++) {
      const theme = makeRandomTheme(seed * 7919);
      const issues = validateBackdrop(theme.backdrop, { bg: theme.bg, pixel: Boolean(theme.pixel) });
      expect(issues, `seed ${seed}`).toEqual([]);
    }
    // 像素主题额外要求漂移后的所有硬边块面与底色差 ≤ 24
    for (let seed = 1; seed <= 400; seed++) {
      const theme = makeRandomTheme(seed * 104729);
      if (!theme.pixel) continue;
      for (const shape of [...theme.backdrop.near, ...theme.backdrop.far]) {
        expect(backdropContrast(theme.bg, shape.color, shape.alpha), `seed ${seed} ${shape.kind}`).toBeLessThanOrEqual(
          24
        );
      }
    }
  });

  it('非像素主题不出现任何方框与像素点', () => {
    for (const id of ['candy', 'neon', 'sticker'] as const) {
      const kinds = [...THEME_BY_ID[id].backdrop.near, ...THEME_BY_ID[id].backdrop.far].map((shape) => shape.kind);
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

  it('新形状数量超限会报错', () => {
    const wash: BackdropShape = { kind: 'wash', cx: 10, cy: 10, rx: 20, color: 0x22323d, alpha: 0.1 };
    const spec: BackdropSpec = {
      near: Array.from({ length: 11 }, () => ({ ...wash })),
      far: [wave],
    };
    expect(validateBackdrop(spec, { bg: '#fdf7ea', pixel: false }).join()).toContain('晕染过多：11');
    const strokes: BackdropShape[] = Array.from({ length: 9 }, () => ({
      kind: 'stroke' as const,
      x0: 0,
      y0: 0,
      c1x: 10,
      c1y: 10,
      c2x: 20,
      c2y: 20,
      x1: 30,
      y1: 30,
      width: 6,
      color: 0x22323d,
      alpha: 0.1,
    }));
    expect(validateBackdrop({ near: strokes, far: [wave] }, { bg: '#fdf7ea', pixel: false }).join()).toContain(
      '笔触过多：9'
    );
  });

  it('第二色与描边色也校验对比度', () => {
    const wash: BackdropShape = {
      kind: 'wash',
      cx: 10,
      cy: 10,
      rx: 20,
      color: 0x22323d,
      color2: 0x000000,
      alpha: 0.5,
    };
    expect(validateBackdrop({ near: [wash], far: [wave] }, { bg: '#fdf7ea', pixel: false }).join()).toContain(
      '第二色 对比过强'
    );
    const shard: BackdropShape = {
      kind: 'shard',
      points: [
        [0, 0],
        [10, 0],
        [5, 8],
      ],
      color: 0x22323d,
      alpha: 0.1,
      edge: 0x000000,
      edgeAlpha: 0.9,
    };
    const spec: BackdropSpec = { near: [shard], far: [wave] };
    expect(validateBackdrop(spec, { bg: '#fdf7ea', pixel: false }).join()).toContain('描边 对比过强');
    const ok: BackdropShape = { ...shard, edgeAlpha: 0.1 };
    expect(validateBackdrop({ near: [ok], far: [wave] }, { bg: '#fdf7ea', pixel: false })).toEqual([]);
  });

  it('新形状尺寸 / 顶点非法时报错', () => {
    const cases: [BackdropShape, string][] = [
      [{ kind: 'wash', cx: 10, cy: 10, rx: 0, color: 0x22323d, alpha: 0.1 }, '半径非法'],
      [
        {
          kind: 'stroke',
          x0: 0,
          y0: 0,
          c1x: 10,
          c1y: 10,
          c2x: 20,
          c2y: 20,
          x1: 30,
          y1: 30,
          width: 0,
          color: 0x22323d,
          alpha: 0.1,
        },
        '笔宽非法',
      ],
      [
        { kind: 'flow', x: 0, y: 0, len: 0, angle: 0, amp: 10, waves: 1, width: 10, color: 0x22323d, alpha: 0.1 },
        '尺寸非法',
      ],
      [{ kind: 'halftone', x: 0, y: 0, w: 100, h: 100, gap: 0, r: 4, color: 0x22323d, alpha: 0.1 }, '尺寸非法'],
      [{ kind: 'splatter', cx: 10, cy: 10, r: 10, count: 0, color: 0x22323d, alpha: 0.1 }, '数量或半径非法'],
      [
        {
          kind: 'shard',
          points: [
            [0, 0],
            [10, 10],
          ],
          color: 0x22323d,
          alpha: 0.1,
        },
        '顶点不足',
      ],
    ];
    for (const [shape, message] of cases) {
      const issues = validateBackdrop({ near: [shape], far: [wave] }, { bg: '#fdf7ea', pixel: false });
      expect(issues.join(), shape.kind).toContain(message);
    }
  });

  it('画布质感参数越界会报错', () => {
    const spec: BackdropSpec = {
      near: [wave],
      far: [wave],
      atmosphere: { grain: 1.4, fibers: 80, dither: -0.1, scanlines: 2, weave: -1 },
    };
    const issues = validateBackdrop(spec, { bg: '#0c151d', pixel: false }).join();
    for (const key of ['grain', 'fibers', 'dither', 'scanlines', 'weave']) {
      expect(issues).toContain(`atmosphere.${key} 越界`);
    }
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

  it('平铺参数：两层贴图同样烘焙尺寸，逻辑周期 512 / 384，滚动倍率与 tileScale 互逆', () => {
    const physical = BACKDROP_SIZE * BACKDROP_TEX_SS;
    expect(BACKDROP_TILE).toEqual({ near: 512, far: 384 });
    for (const layer of ['near', 'far'] as const) {
      expect(backdropTileScale(layer) * physical).toBeCloseTo(BACKDROP_TILE[layer]);
      expect(backdropScrollFactor(layer)).toBeCloseTo(1 / backdropTileScale(layer));
      // 逻辑滚动 1 像素 → 贴图 UV 相位前进 1 / 逻辑周期，乘回逻辑周期正好是 1 像素
      const uvShift = backdropScrollFactor(layer) / physical;
      expect(uvShift * BACKDROP_TILE[layer]).toBeCloseTo(1);
    }
  });

  it('曲线在平铺边界严格同相（波长取整为 512 的整数等分）', () => {
    const shape = { y: 100, amp: 20, period: 280, phase: 0.4 };
    for (let x = 0; x <= 64; x += 8) {
      expect(waveY(shape, x + BACKDROP_SIZE)).toBeCloseTo(waveY(shape, x), 10);
      expect(waveY(shape, x - BACKDROP_SIZE)).toBeCloseTo(waveY(shape, x), 10);
    }
    expect(waveY(shape, 0)).not.toBeCloseTo(shape.y);
    // 极短波长也至少保留 1 个完整周期
    const tight = { y: 0, amp: 10, period: 10, phase: 0 };
    expect(waveY(tight, 0)).toBeCloseTo(0);
    expect(waveY(tight, BACKDROP_SIZE)).toBeCloseTo(0);
    expect(Math.max(...Array.from({ length: 65 }, (_, i) => Math.abs(waveY(tight, i * 8))))).toBeCloseTo(10, 5);
  });

  it('透明底近景层不铺底色，只画笔触元素', () => {
    const { ctx, calls } = stubCtx();
    paintBackdrop(ctx, { near: [wave], far: [] }, '#fdf7ea', 'near', 512, { transparentBase: true });
    expect(calls.fillRect).toBe(0);
    expect(calls.stroke).toBe(3);
  });
});

/** 记录全部调用的完整 2D 上下文替身：用来把四套预设的抽象画绘制流程完整跑通 */
function richCtx(): { ctx: CanvasRenderingContext2D; calls: Record<string, number> } {
  const calls: Record<string, number> = {};
  const hit = (name: string): void => {
    calls[name] = (calls[name] ?? 0) + 1;
  };
  const gradient = () => ({ addColorStop: () => hit('addColorStop') });
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    clearRect: () => hit('clearRect'),
    fillRect: () => hit('fillRect'),
    save: () => hit('save'),
    restore: () => hit('restore'),
    scale: () => hit('scale'),
    translate: () => hit('translate'),
    rotate: () => hit('rotate'),
    beginPath: () => hit('beginPath'),
    closePath: () => hit('closePath'),
    moveTo: () => hit('moveTo'),
    lineTo: () => hit('lineTo'),
    quadraticCurveTo: () => hit('quadraticCurveTo'),
    rect: () => hit('rect'),
    clip: () => hit('clip'),
    arc: () => hit('arc'),
    ellipse: () => hit('ellipse'),
    fill: () => hit('fill'),
    stroke: () => hit('stroke'),
    setLineDash: () => hit('setLineDash'),
    createRadialGradient: () => {
      hit('radial');
      return gradient();
    },
    createLinearGradient: () => {
      hit('linear');
      return gradient();
    },
    getImageData: (_x: number, _y: number, w: number, h: number) => {
      hit('getImageData');
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 3; i < data.length; i += 4) data[i] = 255;
      return { data, width: w, height: h } as ImageData;
    },
    putImageData: () => hit('putImageData'),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe('抽象画背景绘制', () => {
  it('四套预设的远层与透明近景层都能完整走通（含纹理叠加）', () => {
    for (const id of PRESETS) {
      const theme = THEME_BY_ID[id];
      const far = richCtx();
      paintBackdrop(far.ctx, theme.backdrop, theme.bg, 'far', 512);
      expect(far.calls.fillRect ?? 0, `${id} 远层铺底`).toBeGreaterThan(0);
      expect(far.calls.getImageData, `${id} 远层颗粒`).toBe(1);
      expect(far.calls.putImageData, `${id} 远层颗粒`).toBe(1);
      const near = richCtx();
      paintBackdrop(near.ctx, theme.backdrop, theme.bg, 'near', 512, { transparentBase: true });
      expect(near.calls.getImageData, `${id} 近景颗粒`).toBe(1);
      expect(near.calls.putImageData, `${id} 近景颗粒`).toBe(1);
      if (theme.pixel) {
        // 像素主题只用硬边块面与像素点，不创建任何平滑渐变
        expect(far.calls.radial ?? 0).toBe(0);
        expect(far.calls.linear ?? 0).toBe(0);
        expect(near.calls.radial ?? 0).toBe(0);
      } else {
        expect(far.calls.addColorStop ?? 0, `${id} 远层渐变`).toBeGreaterThan(0);
      }
    }
  });

  it('画笔触 / 流体 / 网点 / 飞溅 / 剪纸与纸纹不依赖真实 Canvas', () => {
    const spec: BackdropSpec = {
      atmosphere: { grain: 0.5, weave: 0.3, fibers: 12, seed: 5 },
      far: [{ kind: 'wash', cx: 256, cy: 256, rx: 180, ry: 140, color: 0xff8fb8, color2: 0xffd15c, alpha: 0.2 }],
      near: [
        {
          kind: 'stroke',
          x0: 40,
          y0: 80,
          c1x: 120,
          c1y: 20,
          c2x: 260,
          c2y: 180,
          x1: 420,
          y1: 90,
          width: 20,
          color: 0x7fd8ee,
          alpha: 0.22,
          seed: 3,
        },
        {
          kind: 'flow',
          x: 256,
          y: 300,
          len: 300,
          angle: -12,
          amp: 24,
          waves: 1.2,
          width: 40,
          color: 0xff8fb8,
          alpha: 0.2,
        },
        { kind: 'halftone', x: 260, y: 60, w: 180, h: 150, gap: 12, r: 5, color: 0xffd15c, alpha: 0.2, rot: 15 },
        { kind: 'splatter', cx: 120, cy: 360, r: 30, count: 14, color: 0xb79bff, alpha: 0.22, spread: 0.3, seed: 9 },
        {
          kind: 'shard',
          points: [
            [340, 320],
            [400, 300],
            [420, 350],
            [370, 380],
          ],
          color: 0x7fe3c4,
          alpha: 0.2,
          edge: 0xffffff,
          edgeAlpha: 0.5,
          edgeWidth: 3,
          shadow: 0.05,
        },
      ],
    };
    const far = richCtx();
    paintBackdrop(far.ctx, spec, '#fdf7ea', 'far', 512);
    expect(far.calls.radial).toBeGreaterThan(0);
    expect(far.calls.addColorStop ?? 0).toBeGreaterThan(0);
    expect(far.calls.fill).toBeGreaterThan(0);
    const near = richCtx();
    paintBackdrop(near.ctx, spec, '#fdf7ea', 'near', 512, { transparentBase: true });
    expect(near.calls.linear, '笔触 / 流体渐变').toBeGreaterThan(0);
    expect(near.calls.clip, '网点矩形裁切（九宫格重复）').toBe(9);
    expect(near.calls.closePath, '笔触 / 流体 / 剪纸闭合路径').toBeGreaterThan(0);
    expect(near.calls.fill, '飞溅与剪纸填充').toBeGreaterThan(0);
    expect(near.calls.quadraticCurveTo ?? 0, '纸纤维只在远层绘制').toBe(0);
  });
});
