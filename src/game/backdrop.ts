/**
 * 主题背景（Backdrop）规格与校验：
 * 每套主题由远层（不透明画面底 + 大色块）与近景层（透明底上的笔触 / 细部）叠成，
 * 两层各自平铺并随相机做不同速度的视差滚动，像一幅会跟着走的抽象画。
 *
 * 硬性约束（见 validateBackdrop）：
 * - 除像素主题外禁止出现方框（block / speck 只在像素主题里合法）；
 * - 任何元素合成到纯色底上后的通道差不超过 BACKDROP_LIMITS.maxContrast，保证“不闪耀”；
 * - 曲线 / 晕染 / 笔触 / 流体 / 网点 / 飞溅 / 碎片 / 装饰各自数量上限，避免变成密密麻麻的纹理。
 *
 * 具体绘制在 backdropPaint.ts（Canvas 2D 程序化绘画），这里只放类型与纯校验，方便单测。
 */

/** 规格空间边长：所有形状坐标都写在这个坐标系里（贴图按 BACKDROP_TEX_SS 倍烘焙） */
export {
  BACKDROP_SIZE,
  BACKDROP_TEX_SS,
  BACKDROP_TILE,
  backdropScrollFactor,
  backdropTileScale,
  paintBackdrop,
  waveY,
} from './backdropPaint';
export type { PaintBackdropOptions } from './backdropPaint';

export type BackdropShape =
  /** 正弦曲线：横穿整张图，靠相位错开 */
  | {
      kind: 'wave';
      /** 基准高度 */
      y: number;
      amp: number;
      /** 期望波长：绘制时取整为 512 的整数等分，保证平铺边界严格连续 */
      period: number;
      phase: number;
      color: number;
      alpha: number;
      width: number;
    }
  /** 圆弧：角度用度，dash 为虚线间隔，0 表示实线 */
  | {
      kind: 'arc';
      cx: number;
      cy: number;
      r: number;
      from: number;
      to: number;
      color: number;
      alpha: number;
      width: number;
      dash: number;
    }
  /** 整圆描边 */
  | { kind: 'ring'; cx: number; cy: number; r: number; color: number; alpha: number; width: number }
  /** 淡色大圆 */
  | { kind: 'blob'; cx: number; cy: number; r: number; color: number; alpha: number }
  /** 像素主题的大块面 */
  | { kind: 'block'; x: number; y: number; w: number; h: number; color: number; alpha: number }
  /** 像素主题的 4×4 级小方块 */
  | { kind: 'speck'; x: number; y: number; size: number; color: number; alpha: number }
  /** 小圆点 */
  | { kind: 'dot'; x: number; y: number; r: number; color: number; alpha: number }
  /** 四角星 */
  | { kind: 'star'; x: number; y: number; r: number; color: number; alpha: number }
  /** 晕染：水彩 / 星云 / 极光色团，径向渐变 + 不规则副团 + 可选干边积色 */
  | {
      kind: 'wash';
      cx: number;
      cy: number;
      rx: number;
      /** 纵向半径，省略时为正圆 */
      ry?: number;
      /** 旋转角（度） */
      rot?: number;
      color: number;
      /** 外围过渡色，默认与 color 相同 */
      color2?: number;
      alpha: number;
      /** 0~1：0 为通透水彩晕染，越大边缘越硬（水粉 / 星云核） */
      hardness?: number;
      /** 水彩干边积色强度 0~1，watercolor 默认 0.32，hardness > 0 时默认不积色 */
      bloom?: number;
      seed?: number;
    }
  /** 笔触：三次贝塞尔走向的宽笔，带笔锋收尖与干笔飞白 */
  | {
      kind: 'stroke';
      x0: number;
      y0: number;
      c1x: number;
      c1y: number;
      c2x: number;
      c2y: number;
      x1: number;
      y1: number;
      /** 笔腹最宽处宽度 */
      width: number;
      color: number;
      /** 笔触中段的过渡色，默认自动提亮 */
      color2?: number;
      alpha: number;
      /** 干笔飞白强度 0~1，默认 0.45 */
      dry?: number;
      /** 两端收尖程度，默认 0.5，越大越尖 */
      taper?: number;
      seed?: number;
    }
  /** 流体飘带：正弦摆动的大理石纹 / 极光带，带走向渐变与高光丝 */
  | {
      kind: 'flow';
      x: number;
      y: number;
      /** 沿基线方向的总长度 */
      len: number;
      /** 基线方向（度） */
      angle: number;
      /** 横向摆动幅度 */
      amp: number;
      /** 波动次数 */
      waves: number;
      phase?: number;
      width: number;
      color: number;
      color2?: number;
      alpha: number;
    }
  /** 半调网点：波普 / Risograph 印刷渐变，圆点由小到大 */
  | {
      kind: 'halftone';
      x: number;
      y: number;
      w: number;
      h: number;
      /** 网点间距 */
      gap: number;
      /** 最大网点半径 */
      r: number;
      color: number;
      alpha: number;
      /** 网点由小到大的方向（度） */
      angle?: number;
      /** 网点网格旋转角（度） */
      rot?: number;
    }
  /** 颜料飞溅：中心墨团 + 定向散开的墨点 */
  | {
      kind: 'splatter';
      cx: number;
      cy: number;
      r: number;
      count: number;
      color: number;
      alpha: number;
      /** 拉长方向（度） */
      angle?: number;
      /** 拉长比例 0~0.8，0 为圆形溅开 */
      spread?: number;
      seed?: number;
    }
  /** 剪纸色块：不规则多边形，可带描边与轻投影，像剪贴 / 玻璃切面 */
  | {
      kind: 'shard';
      /** 512 规格空间里的顶点（至少 3 个） */
      points: [number, number][];
      color: number;
      alpha: number;
      edge?: number;
      edgeAlpha?: number;
      edgeWidth?: number;
      /** 投影不透明度 0~0.3，0 不画；偏移方向固定右下 */
      shadow?: number;
    };

/** 整层画布质感：纸纹、画布织纹、纤维、CRT 扫描线与像素抖动 */
export interface BackdropAtmosphere {
  /** 纸面 / 胶片颗粒强度 0~1 */
  grain?: number;
  /** 亚麻画布经纬纹强度 0~1（周期 4 逻辑像素） */
  weave?: number;
  /** 纸纤维 / 飞白短丝数量 0~64（仅远层绘制，方向与长短由种子决定） */
  fibers?: number;
  /** CRT 扫描线强度 0~1（每 4 逻辑像素压暗 1 行，像素主题用） */
  scanlines?: number;
  /** 有序抖动强度 0~1（4 逻辑像素棋盘格 + 慢波，像素主题用） */
  dither?: number;
  /** 纹理随机种子：同一主题每次烘焙一致，换色后纹理保持稳定 */
  seed?: number;
}

export interface BackdropSpec {
  /** 近景层：透明底上的笔触与细部，随相机 1:1 滚动 */
  near: BackdropShape[];
  /** 远层：不透明纯色底 + 大色块与大面积晕染，按 0.35 倍速滚动做纵深 */
  far: BackdropShape[];
  /** 整层画布质感，两层共用；省略时是干净纯色底 */
  atmosphere?: BackdropAtmosphere;
}

export const BACKDROP_LIMITS = {
  /** 元素合成后与底色的最大通道差，超过就“花”了 */
  maxContrast: 40,
  maxWave: 3,
  maxArc: 3,
  maxRing: 3,
  maxDecor: 32,
  maxWash: 10,
  maxStroke: 8,
  maxFlow: 4,
  maxHalftone: 3,
  maxSplatter: 4,
  maxShard: 5,
  /** 像素主题大块面的最小边长 */
  pixelBlockMin: 48,
} as const;

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** 元素按自身 alpha 叠加到底色后的最大通道差（0-255），用于校验“是否太跳” */
export function backdropContrast(bg: string, color: number, alpha: number): number {
  const [r, g, b] = hexToRgb(bg);
  const mix = (base: number, c: number): number => Math.abs(base + (c - base) * alpha - base);
  return Math.max(mix(r, (color >> 16) & 255), mix(g, (color >> 8) & 255), mix(b, color & 255));
}

/** 校验一份背景规格，返回问题列表；空数组表示合法 */
export function validateBackdrop(spec: BackdropSpec, opts: { bg: string; pixel: boolean }): string[] {
  const issues: string[] = [];
  const count: Record<string, number> = {};
  const bump = (kind: string): void => {
    count[kind] = (count[kind] ?? 0) + 1;
  };
  const layers = ['near', 'far'] as const;
  for (const layer of layers) {
    const shapes = spec[layer];
    if (!shapes || shapes.length === 0) {
      issues.push(`${layer} 层为空`);
      continue;
    }
    shapes.forEach((shape, i) => {
      const at = `${layer}[${i}] ${shape.kind}`;
      const checkContrast = (label: string, color: number, alpha: number): void => {
        if (alpha <= 0 || alpha > 1) issues.push(`${at}${label} alpha 越界`);
        else if (backdropContrast(opts.bg, color, alpha) > BACKDROP_LIMITS.maxContrast) {
          issues.push(`${at}${label} 对比过强`);
        }
      };
      checkContrast('', shape.color, shape.alpha);
      if ((shape.kind === 'wash' || shape.kind === 'stroke' || shape.kind === 'flow') && shape.color2 !== undefined) {
        checkContrast(' 第二色', shape.color2, shape.alpha);
      }
      if (shape.kind === 'shard' && shape.edge !== undefined) {
        const edgeAlpha = shape.edgeAlpha ?? shape.alpha;
        checkContrast(' 描边', shape.edge, edgeAlpha);
        if (shape.edgeAlpha !== undefined && (shape.edgeAlpha <= 0 || shape.edgeAlpha > 1)) {
          issues.push(`${at} 描边 alpha 越界`);
        }
      }
      if (opts.pixel) {
        if (shape.kind !== 'block' && shape.kind !== 'speck') {
          issues.push(`${at} 像素主题只允许硬边块面与像素点`);
        }
        if (shape.kind === 'block' && Math.min(shape.w, shape.h) < BACKDROP_LIMITS.pixelBlockMin) {
          issues.push(`${at} 块面小于 ${BACKDROP_LIMITS.pixelBlockMin}`);
        }
      } else if (shape.kind === 'block' || shape.kind === 'speck') {
        issues.push(`${at} 非像素主题禁止使用方框`);
      }
      switch (shape.kind) {
        case 'wave':
          bump('wave');
          break;
        case 'arc':
          bump('arc');
          break;
        case 'ring':
          bump('ring');
          break;
        case 'dot':
        case 'star':
        case 'speck':
          bump('decor');
          break;
        case 'wash':
          bump('wash');
          if (shape.rx <= 0 || (shape.ry !== undefined && shape.ry <= 0)) issues.push(`${at} 半径非法`);
          if (shape.hardness !== undefined && (shape.hardness < 0 || shape.hardness > 1)) {
            issues.push(`${at} hardness 越界`);
          }
          if (shape.bloom !== undefined && (shape.bloom < 0 || shape.bloom > 1)) issues.push(`${at} bloom 越界`);
          break;
        case 'stroke':
          bump('stroke');
          if (shape.width <= 0) issues.push(`${at} 笔宽非法`);
          if (shape.dry !== undefined && (shape.dry < 0 || shape.dry > 1)) issues.push(`${at} dry 越界`);
          if (shape.taper !== undefined && shape.taper <= 0) issues.push(`${at} taper 非法`);
          break;
        case 'flow':
          bump('flow');
          if (shape.width <= 0 || shape.len <= 0) issues.push(`${at} 尺寸非法`);
          if (shape.waves <= 0) issues.push(`${at} waves 非法`);
          break;
        case 'halftone':
          bump('halftone');
          if (shape.w <= 0 || shape.h <= 0 || shape.gap <= 0 || shape.r <= 0) issues.push(`${at} 尺寸非法`);
          break;
        case 'splatter':
          bump('splatter');
          if (shape.r <= 0 || shape.count < 1 || shape.count > 60) issues.push(`${at} 数量或半径非法`);
          if (shape.spread !== undefined && (shape.spread < 0 || shape.spread > 0.8)) {
            issues.push(`${at} spread 越界`);
          }
          break;
        case 'shard':
          bump('shard');
          if (shape.points.length < 3) issues.push(`${at} 顶点不足 3 个`);
          if (shape.edge !== undefined && shape.edgeWidth !== undefined && shape.edgeWidth <= 0) {
            issues.push(`${at} 描边宽度非法`);
          }
          if (shape.shadow !== undefined && (shape.shadow < 0 || shape.shadow > 0.3)) {
            issues.push(`${at} shadow 越界`);
          }
          break;
        default:
          break;
      }
    });
  }
  const limit = (kind: string, max: number, label: string): void => {
    const n = count[kind] ?? 0;
    if (n > max) issues.push(`${label}过多：${n}`);
  };
  limit('wave', BACKDROP_LIMITS.maxWave, '曲线');
  limit('arc', BACKDROP_LIMITS.maxArc, '弧线');
  limit('ring', BACKDROP_LIMITS.maxRing, '圆环');
  limit('decor', BACKDROP_LIMITS.maxDecor, '小装饰');
  limit('wash', BACKDROP_LIMITS.maxWash, '晕染');
  limit('stroke', BACKDROP_LIMITS.maxStroke, '笔触');
  limit('flow', BACKDROP_LIMITS.maxFlow, '流体');
  limit('halftone', BACKDROP_LIMITS.maxHalftone, '网点');
  limit('splatter', BACKDROP_LIMITS.maxSplatter, '飞溅');
  limit('shard', BACKDROP_LIMITS.maxShard, '碎片');

  const air = spec.atmosphere;
  if (air) {
    for (const key of ['grain', 'weave', 'scanlines', 'dither'] as const) {
      const v = air[key];
      if (v !== undefined && (!Number.isFinite(v) || v < 0 || v > 1)) issues.push(`atmosphere.${key} 越界`);
    }
    if (air.fibers !== undefined && (!Number.isFinite(air.fibers) || air.fibers < 0 || air.fibers > 64)) {
      issues.push('atmosphere.fibers 越界');
    }
    if (air.seed !== undefined && !Number.isFinite(air.seed)) issues.push('atmosphere.seed 非法');
  }
  return issues;
}
