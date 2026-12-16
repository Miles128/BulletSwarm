/**
 * 主题背景（Backdrop）：纯色底 + 曲线 / 淡色块 / 小型装饰。
 * 规格里的坐标一律按 512 的规格空间填写，绘制时按目标贴图尺寸等比缩放，
 * 所有元素都会在九宫格方向重复一遍，保证平铺接缝连续。
 *
 * 硬性约束（见 validateBackdrop）：
 * - 除像素主题外禁止出现方框（block / speck 只在像素主题里合法）；
 * - 任何元素合成到纯色底上后的通道差不超过 BACKDROP_LIMITS.maxContrast，保证"不闪耀"；
 * - 曲线、色块、装饰各自数量上限，避免变成密密麻麻的纹理。
 */

/** 规格空间边长：所有形状坐标都写在这个坐标系里 */
export const BACKDROP_SIZE = 512;

export type BackdropShape =
  /** 正弦曲线：横穿整张图，靠相位错开 */
  | {
      kind: 'wave';
      /** 基准高度 */
      y: number;
      amp: number;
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
  | { kind: 'star'; x: number; y: number; r: number; color: number; alpha: number };

export interface BackdropSpec {
  /** 主层：全部元素，随相机 1:1 滚动 */
  near: BackdropShape[];
  /** 远层：只留大色块与极少点缀，按 0.35 倍速滚动做纵深 */
  far: BackdropShape[];
}

export const BACKDROP_LIMITS = {
  /** 元素合成后与底色的最大通道差，超过就"花"了 */
  maxContrast: 40,
  maxWave: 3,
  maxArc: 3,
  maxRing: 3,
  maxDecor: 16,
  /** 像素主题大块面的最小边长 */
  pixelBlockMin: 48,
} as const;

const rgba = (color: number, alpha: number): string =>
  `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** 元素按自身 alpha 叠加到底色后的最大通道差（0-255），用于校验"是否太跳" */
export function backdropContrast(bg: string, color: number, alpha: number): number {
  const [r, g, b] = hexToRgb(bg);
  const mix = (base: number, c: number): number => Math.abs(base + (c - base) * alpha - base);
  return Math.max(
    mix(r, (color >> 16) & 255),
    mix(g, (color >> 8) & 255),
    mix(b, color & 255)
  );
}

/** 校验一份背景规格，返回问题列表；空数组表示合法 */
export function validateBackdrop(spec: BackdropSpec, opts: { bg: string; pixel: boolean }): string[] {
  const issues: string[] = [];
  const count = { wave: 0, arc: 0, ring: 0, decor: 0 };
  const layers = ['near', 'far'] as const;
  for (const layer of layers) {
    const shapes = spec[layer];
    if (!shapes || shapes.length === 0) {
      issues.push(`${layer} 层为空`);
      continue;
    }
    shapes.forEach((shape, i) => {
      const at = `${layer}[${i}] ${shape.kind}`;
      if (shape.alpha <= 0 || shape.alpha > 1) issues.push(`${at} alpha 越界`);
      else if (backdropContrast(opts.bg, shape.color, shape.alpha) > BACKDROP_LIMITS.maxContrast) {
        issues.push(`${at} 与底色对比过强`);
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
      if (shape.kind === 'wave') count.wave++;
      else if (shape.kind === 'arc') count.arc++;
      else if (shape.kind === 'ring') count.ring++;
      else if (shape.kind === 'dot' || shape.kind === 'star' || shape.kind === 'speck') count.decor++;
    });
  }
  if (count.wave > BACKDROP_LIMITS.maxWave) issues.push(`曲线过多：${count.wave}`);
  if (count.arc > BACKDROP_LIMITS.maxArc) issues.push(`弧线过多：${count.arc}`);
  if (count.ring > BACKDROP_LIMITS.maxRing) issues.push(`圆环过多：${count.ring}`);
  if (count.decor > BACKDROP_LIMITS.maxDecor) issues.push(`小装饰过多：${count.decor}`);
  return issues;
}

const OFFSETS = [-1, 0, 1];

/** 把一层背景画进 ctx：先铺纯色底，再把每个元素按九宫格重复绘制 */
export function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  spec: BackdropSpec,
  bg: string,
  layer: 'near' | 'far',
  size = BACKDROP_SIZE
): void {
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.scale(size / BACKDROP_SIZE, size / BACKDROP_SIZE);
  for (const shape of spec[layer]) {
    if (shape.kind === 'wave') {
      for (const dx of OFFSETS) paintShape(ctx, shape, dx * BACKDROP_SIZE, 0);
    } else {
      for (const dx of OFFSETS) {
        for (const dy of OFFSETS) paintShape(ctx, shape, dx * BACKDROP_SIZE, dy * BACKDROP_SIZE);
      }
    }
  }
  ctx.restore();
}

function paintShape(
  ctx: CanvasRenderingContext2D,
  shape: BackdropShape,
  ox: number,
  oy: number
): void {
  switch (shape.kind) {
    case 'wave':
      paintWave(ctx, shape, ox);
      break;
    case 'arc':
      ctx.strokeStyle = rgba(shape.color, shape.alpha);
      ctx.lineWidth = shape.width;
      ctx.lineCap = 'round';
      ctx.setLineDash(shape.dash > 0 ? [shape.dash, shape.dash * 1.6] : []);
      ctx.beginPath();
      ctx.arc(
        ox + shape.cx,
        oy + shape.cy,
        shape.r,
        (shape.from * Math.PI) / 180,
        (shape.to * Math.PI) / 180
      );
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    case 'ring':
      ctx.strokeStyle = rgba(shape.color, shape.alpha);
      ctx.lineWidth = shape.width;
      ctx.beginPath();
      ctx.arc(ox + shape.cx, oy + shape.cy, shape.r, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'blob':
      ctx.fillStyle = rgba(shape.color, shape.alpha);
      ctx.beginPath();
      ctx.arc(ox + shape.cx, oy + shape.cy, shape.r, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'dot':
      ctx.fillStyle = rgba(shape.color, shape.alpha);
      ctx.beginPath();
      ctx.arc(ox + shape.x, oy + shape.y, shape.r, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'star':
      paintStar(ctx, shape, ox, oy);
      break;
    case 'block':
      ctx.fillStyle = rgba(shape.color, shape.alpha);
      ctx.fillRect(ox + shape.x, oy + shape.y, shape.w, shape.h);
      break;
    case 'speck':
      ctx.fillStyle = rgba(shape.color, shape.alpha);
      ctx.fillRect(ox + shape.x, oy + shape.y, shape.size, shape.size);
      break;
  }
}

function paintWave(
  ctx: CanvasRenderingContext2D,
  shape: Extract<BackdropShape, { kind: 'wave' }>,
  ox: number
): void {
  ctx.strokeStyle = rgba(shape.color, shape.alpha);
  ctx.lineWidth = shape.width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  let first = true;
  for (let x = -24; x <= BACKDROP_SIZE + 24; x += 8) {
    const y = shape.y + Math.sin((x / shape.period) * Math.PI * 2 + shape.phase) * shape.amp;
    if (first) {
      ctx.moveTo(ox + x, y);
      first = false;
    } else {
      ctx.lineTo(ox + x, y);
    }
  }
  ctx.stroke();
}

function paintStar(
  ctx: CanvasRenderingContext2D,
  shape: Extract<BackdropShape, { kind: 'star' }>,
  ox: number,
  oy: number
): void {
  ctx.fillStyle = rgba(shape.color, shape.alpha);
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4;
    const r = k % 2 === 0 ? shape.r : shape.r * 0.4;
    const x = ox + shape.x + Math.cos(ang) * r;
    const y = oy + shape.y + Math.sin(ang) * r;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}
