import type { BackdropAtmosphere, BackdropShape, BackdropSpec } from './backdrop';

/** 规格空间边长：所有形状坐标都写在这个坐标系里 */
export const BACKDROP_SIZE = 512;

/**
 * 背景贴图烘焙倍率：TileSprite 以贴图像素作为平铺周期，
 * 所以这里按 2 倍分辨率烘焙，场景里再配 tileScale = 逻辑周期 / 贴图边长还原平铺尺寸，
 * 视网膜屏上高频笔触与纸纹不会发虚。
 */
export const BACKDROP_TEX_SS = 2;

/** 逻辑平铺周期（CSS 像素）：近景 512、远层 384（远层更密更慢，配合视差显出纵深） */
export const BACKDROP_TILE = { near: 512, far: 384 } as const;

/** TileSprite 贴图缩放：把 BACKDROP_SIZE × BACKDROP_TEX_SS 的方形贴图还原到该层的逻辑平铺周期 */
export function backdropTileScale(layer: 'near' | 'far'): number {
  return BACKDROP_TILE[layer] / (BACKDROP_SIZE * BACKDROP_TEX_SS);
}

/** tilePosition 倍率：TileSprite 以贴图像素计滚动偏移，乘以它才等于逻辑滚动距离 */
export function backdropScrollFactor(layer: 'near' | 'far'): number {
  return (BACKDROP_SIZE * BACKDROP_TEX_SS) / BACKDROP_TILE[layer];
}

export interface PaintBackdropOptions {
  /** 透明底：近景层只画笔触与色块，透出远层，形成真正的双层视差 */
  transparentBase?: boolean;
}

type WashShape = Extract<BackdropShape, { kind: 'wash' }>;
type StrokeShape = Extract<BackdropShape, { kind: 'stroke' }>;
type FlowShape = Extract<BackdropShape, { kind: 'flow' }>;
type HalftoneShape = Extract<BackdropShape, { kind: 'halftone' }>;
type SplatterShape = Extract<BackdropShape, { kind: 'splatter' }>;
type ShardShape = Extract<BackdropShape, { kind: 'shard' }>;
type WaveShape = Extract<BackdropShape, { kind: 'wave' }>;
type StarShape = Extract<BackdropShape, { kind: 'star' }>;

const OFFSETS = [-1, 0, 1];
const TAU = Math.PI * 2;

const rgba = (color: number, alpha: number): string =>
  `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** 两色线性混合：给渐变停靠 / 干笔高光补过渡色 */
function mixColor(a: number, b: number, t: number): number {
  const k = clamp(t, 0, 1);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k)
  );
}

/** 32 位整数哈希 → [0,1)，用于稳定的飞溅 / 纸纤维 / 颗粒分布 */
function hash01(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function hexLuma(hex: string): number {
  const v = parseInt(hex.replace('#', ''), 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
}

/**
 * 把一层背景画进 ctx：先按需铺纯色底，再把元素按九宫格方向重复绘制保证无缝平铺，
 * 最后叠整层画布质感（颗粒 / 织纹 / 纤维 / 扫描线 / 抖动）。
 */
export function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  spec: BackdropSpec,
  bg: string,
  layer: 'near' | 'far',
  size = BACKDROP_SIZE,
  opts: PaintBackdropOptions = {}
): void {
  const transparent = opts.transparentBase === true;
  ctx.clearRect(0, 0, size, size);
  if (!transparent) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
  }
  const scale = size / BACKDROP_SIZE;
  ctx.save();
  ctx.scale(scale, scale);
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
  if (spec.atmosphere) paintAtmosphere(ctx, spec.atmosphere, bg, size, layer, scale);
}

function paintShape(ctx: CanvasRenderingContext2D, shape: BackdropShape, ox: number, oy: number): void {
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
      ctx.arc(ox + shape.cx, oy + shape.cy, shape.r, (shape.from * Math.PI) / 180, (shape.to * Math.PI) / 180);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    case 'ring':
      ctx.strokeStyle = rgba(shape.color, shape.alpha);
      ctx.lineWidth = shape.width;
      ctx.beginPath();
      ctx.arc(ox + shape.cx, oy + shape.cy, shape.r, 0, TAU);
      ctx.stroke();
      break;
    case 'blob':
      ctx.fillStyle = rgba(shape.color, shape.alpha);
      ctx.beginPath();
      ctx.arc(ox + shape.cx, oy + shape.cy, shape.r, 0, TAU);
      ctx.fill();
      break;
    case 'dot':
      ctx.fillStyle = rgba(shape.color, shape.alpha);
      ctx.beginPath();
      ctx.arc(ox + shape.x, oy + shape.y, shape.r, 0, TAU);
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
    case 'wash':
      paintWash(ctx, shape, ox, oy);
      break;
    case 'stroke':
      paintStroke(ctx, shape, ox, oy);
      break;
    case 'flow':
      paintFlow(ctx, shape, ox, oy);
      break;
    case 'halftone':
      paintHalftone(ctx, shape, ox, oy);
      break;
    case 'splatter':
      paintSplatter(ctx, shape, ox, oy);
      break;
    case 'shard':
      paintShard(ctx, shape, ox, oy);
      break;
  }
}

/** 曲线在 x 处的纵坐标：波长取整为 512 的整数等分，f(x + 512) 严格等于 f(x)，平铺接缝连续 */
export function waveY(shape: Pick<WaveShape, 'y' | 'amp' | 'period' | 'phase'>, x: number): number {
  const cycles = Math.max(1, Math.round(BACKDROP_SIZE / shape.period));
  return shape.y + Math.sin((x / BACKDROP_SIZE) * TAU * cycles + shape.phase) * shape.amp;
}

function paintWave(ctx: CanvasRenderingContext2D, shape: WaveShape, ox: number): void {
  ctx.strokeStyle = rgba(shape.color, shape.alpha);
  ctx.lineWidth = shape.width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  let first = true;
  for (let x = -24; x <= BACKDROP_SIZE + 24; x += 8) {
    const y = waveY(shape, x);
    if (first) {
      ctx.moveTo(ox + x, y);
      first = false;
    } else {
      ctx.lineTo(ox + x, y);
    }
  }
  ctx.stroke();
}

function paintStar(ctx: CanvasRenderingContext2D, shape: StarShape, ox: number, oy: number): void {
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

/**
 * 晕染：主色团 + 两个确定性副团，径向渐变由内向外透出；边缘可再叠一圈积色，
 * 水彩的通透与干边、星云的亮核都在这一种形状里完成。
 */
function paintWash(ctx: CanvasRenderingContext2D, s: WashShape, ox: number, oy: number): void {
  const rx = s.rx;
  const ry = s.ry ?? s.rx;
  const rot = ((s.rot ?? 0) * Math.PI) / 180;
  const hard = clamp(s.hardness ?? 0, 0, 0.92);
  const bloom = clamp(s.bloom ?? (hard > 0 ? 0 : 0.32), 0, 1);
  const seed = s.seed ?? Math.round(s.cx * 3.1 + s.cy * 5.7);
  const c0 = s.color;
  const c1 = s.color2 ?? s.color;

  const profile: [number, number][] =
    hard > 0
      ? [
          [0, 0.94],
          [hard * 0.58, 0.86],
          [Math.min(0.96, hard * 0.58 + 0.24), 0.6],
          [1, 0],
        ]
      : [
          [0, 0.82],
          [0.42, 0.68],
          [0.72, 0.42],
          [0.9, 0.2],
          [1, 0],
        ];
  // 主色团 + 两个小副团：打破正圆轮廓，像颜料在湿纸上自然洇开
  const lobes: [number, number, number, number][] = [
    [0, 0, 1, 1],
    [-0.24 + (hash01(seed, 1, 11) - 0.5) * 0.16, 0.14 + (hash01(seed, 2, 11) - 0.5) * 0.14, 0.62, 0.46],
    [0.27 + (hash01(seed, 3, 11) - 0.5) * 0.16, -0.15 + (hash01(seed, 4, 11) - 0.5) * 0.14, 0.52, 0.38],
  ];

  ctx.save();
  ctx.translate(ox + s.cx, oy + s.cy);
  if (rot !== 0) ctx.rotate(rot);
  ctx.scale(1, ry / rx);
  for (const [dx, dy, k, weight] of lobes) {
    const lx = dx * rx;
    const ly = dy * rx;
    const lr = rx * k;
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
    for (const [t, m] of profile) g.addColorStop(t, rgba(mixColor(c0, c1, t), s.alpha * m * weight));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, TAU);
    ctx.fill();
  }
  if (bloom > 0 && hard === 0) {
    // 水彩干边：颜料在边缘聚拢成略深的一圈，中间保持通透
    const ring = ctx.createRadialGradient(0, 0, rx * 0.52, 0, 0, rx);
    ring.addColorStop(0, rgba(c1, 0));
    ring.addColorStop(0.72, rgba(c1, s.alpha * bloom * 0.5));
    ring.addColorStop(0.93, rgba(c1, s.alpha * bloom));
    ring.addColorStop(1, rgba(c1, 0));
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

interface StrokeSample {
  x: number;
  y: number;
  nx: number;
  ny: number;
  w: number;
}

function cubicPoint(s: StrokeShape, t: number): [number, number] {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return [a * s.x0 + b * s.c1x + c * s.c2x + d * s.x1, a * s.y0 + b * s.c1y + c * s.c2y + d * s.y1];
}

function cubicDeriv(s: StrokeShape, t: number): [number, number] {
  const mt = 1 - t;
  const a = 3 * mt * mt;
  const b = 6 * mt * t;
  const c = 3 * t * t;
  return [
    a * (s.c1x - s.x0) + b * (s.c2x - s.c1x) + c * (s.x1 - s.c2x),
    a * (s.c1y - s.y0) + b * (s.c2y - s.c1y) + c * (s.y1 - s.c2y),
  ];
}

/** 笔触：沿三次贝塞尔扫出宽窄变化的笔腹，再叠几道干笔飞白 */
function paintStroke(ctx: CanvasRenderingContext2D, s: StrokeShape, ox: number, oy: number): void {
  const steps = 30;
  const taper = Math.max(0.15, s.taper ?? 0.5);
  const seed = s.seed ?? 7;
  const pts: StrokeSample[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [px, py] = cubicPoint(s, t);
    const [dx, dy] = cubicDeriv(s, t);
    const len = Math.hypot(dx, dy) || 1;
    const profile = Math.pow(Math.max(0, Math.sin(Math.PI * t)), taper);
    const wobble = 1 + Math.sin(t * Math.PI * 3 + seed * 0.9) * 0.07;
    pts.push({
      x: ox + px,
      y: oy + py,
      nx: -dy / len,
      ny: dx / len,
      w: Math.max(0.02, s.width * profile * wobble),
    });
  }
  const c0 = s.color;
  const c2 = s.color2 ?? mixColor(c0, 0xffffff, 0.14);
  const g = ctx.createLinearGradient(ox + s.x0, oy + s.y0, ox + s.x1, oy + s.y1);
  g.addColorStop(0, rgba(c0, s.alpha * 0.82));
  g.addColorStop(0.45, rgba(c2, s.alpha));
  g.addColorStop(1, rgba(c0, s.alpha * 0.86));

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const x = p.x + p.nx * p.w * 0.5;
    const y = p.y + p.ny * p.w * 0.5;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    ctx.lineTo(p.x - p.nx * p.w * 0.5, p.y - p.ny * p.w * 0.5);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  const dry = clamp(s.dry ?? 0.45, 0, 1);
  if (dry > 0) {
    const hi = mixColor(c2, 0xffffff, 0.34);
    const bristles = 3 + Math.round(dry * 4);
    ctx.lineCap = 'round';
    for (let b = 0; b < bristles; b++) {
      if ((b * 3 + seed) % 5 === 0) continue; // 留出干笔的断丝
      const q = ((b + 0.5) / bristles - 0.5) * 1.72;
      ctx.strokeStyle = rgba(hi, s.alpha * (0.18 + dry * 0.16));
      ctx.lineWidth = Math.max(0.35, s.width * (0.04 + dry * 0.045));
      ctx.beginPath();
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const x = p.x + p.nx * p.w * 0.5 * q;
        const y = p.y + p.ny * p.w * 0.5 * q;
        if (i === 1) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 流体飘带：正弦摆动的宽丝带 + 两条高光丝，模拟大理石纹或极光 */
function paintFlow(ctx: CanvasRenderingContext2D, s: FlowShape, ox: number, oy: number): void {
  const steps = 36;
  const ang = (s.angle * Math.PI) / 180;
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const nx = -dy;
  const ny = dx;
  const phase = s.phase ?? 0;
  const centers: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const env = Math.sin(Math.PI * t);
    const along = (t - 0.5) * s.len;
    const side = Math.sin(t * TAU * s.waves + phase) * s.amp * Math.pow(env, 0.75);
    centers.push([ox + s.x + dx * along + nx * side, oy + s.y + dy * along + ny * side]);
  }
  const halfOffsets: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const half = s.width * Math.pow(Math.sin(Math.PI * t), 0.55) * 0.5;
    const a = centers[Math.max(0, i - 1)];
    const b = centers[Math.min(steps, i + 1)];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    halfOffsets.push([(-ty / tl) * half, (tx / tl) * half]);
  }

  const c0 = s.color;
  const c1 = s.color2 ?? mixColor(c0, 0xffffff, 0.25);
  const start = centers[0];
  const end = centers[steps];
  const g = ctx.createLinearGradient(start[0], start[1], end[0], end[1]);
  g.addColorStop(0, rgba(c0, s.alpha * 0.55));
  g.addColorStop(0.5, rgba(c1, s.alpha));
  g.addColorStop(1, rgba(c0, s.alpha * 0.55));

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = centers[i][0] + halfOffsets[i][0];
    const y = centers[i][1] + halfOffsets[i][1];
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    ctx.lineTo(centers[i][0] - halfOffsets[i][0], centers[i][1] - halfOffsets[i][1]);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  const hi = mixColor(c1, 0xffffff, 0.3);
  ctx.strokeStyle = rgba(hi, s.alpha * 0.55);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.5, s.width * 0.04);
  for (const q of [-0.28, 0.26]) {
    ctx.beginPath();
    for (let i = 2; i <= steps - 2; i++) {
      const x = centers[i][0] + halfOffsets[i][0] * q;
      const y = centers[i][1] + halfOffsets[i][1] * q;
      if (i === 2) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** 半调网点：旋转网格里按投影方向渐变的圆点群，单次路径填充，剪裁在矩形内 */
function paintHalftone(ctx: CanvasRenderingContext2D, s: HalftoneShape, ox: number, oy: number): void {
  const gap = Math.max(2, s.gap);
  const rot = ((s.rot ?? 0) * Math.PI) / 180;
  const grad = ((s.angle ?? 0) * Math.PI) / 180;
  const gx = Math.cos(grad);
  const gy = Math.sin(grad);
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const half = Math.hypot(s.w, s.h) / 2 + gap;
  const span = Math.abs(s.w * gx) + Math.abs(s.h * gy) || 1;

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox + s.x, oy + s.y, s.w, s.h);
  ctx.clip();
  ctx.translate(ox + s.x + s.w / 2, oy + s.y + s.h / 2);
  ctx.rotate(rot);
  ctx.fillStyle = rgba(s.color, s.alpha);
  ctx.beginPath();
  for (let iy = -half; iy <= half; iy += gap) {
    for (let ix = -half; ix <= half; ix += gap) {
      const sx = ix * cosR - iy * sinR;
      const sy = ix * sinR + iy * cosR;
      const t = clamp(((sx + s.w / 2) * gx + (sy + s.h / 2) * gy) / span, 0, 1);
      const rad = s.r * Math.sqrt(t);
      if (rad < 0.35) continue;
      ctx.moveTo(ix + rad, iy);
      ctx.arc(ix, iy, rad, 0, TAU);
    }
  }
  ctx.fill();
  ctx.restore();
}

/** 颜料飞溅：整体沿角度拉伸，中心墨团 + 大小不一的卫星墨点 */
function paintSplatter(ctx: CanvasRenderingContext2D, s: SplatterShape, ox: number, oy: number): void {
  const seed = s.seed ?? Math.round(s.cx * 2.3 + s.cy * 4.1);
  const stretch = clamp(s.spread ?? 0.3, 0, 0.85);
  const ang = ((s.angle ?? 0) * Math.PI) / 180;
  const count = Math.max(1, Math.min(60, Math.round(s.count)));
  ctx.save();
  ctx.translate(ox + s.cx, oy + s.cy);
  ctx.rotate(ang);
  ctx.scale(1 + stretch, 1 - stretch * 0.35);
  ctx.fillStyle = rgba(s.color, s.alpha);
  ctx.beginPath();
  const core = s.r * 0.3;
  ctx.moveTo(core, 0);
  ctx.arc(0, 0, core, 0, TAU);
  for (let i = 0; i < count; i++) {
    const h1 = hash01(i, 3, seed);
    const h2 = hash01(i, 5, seed);
    const h3 = hash01(i, 7, seed);
    const dist = s.r * (0.26 + Math.pow(h1, 0.72) * 1.62);
    const a = h2 * TAU;
    const drop = s.r * (0.035 + Math.pow(h3, 2.4) * 0.22) * (1 - Math.min(0.6, dist / (s.r * 2.6)));
    const x = Math.cos(a) * dist;
    const y = Math.sin(a) * dist;
    ctx.moveTo(x + drop, y);
    ctx.arc(x, y, drop, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

/** 剪贴色块：不规则多边形 + 可选右下软投影 + 可选描边 */
function paintShard(ctx: CanvasRenderingContext2D, s: ShardShape, ox: number, oy: number): void {
  if (s.points.length < 3) return;
  const trace = (dx: number, dy: number): void => {
    ctx.beginPath();
    for (let i = 0; i < s.points.length; i++) {
      const x = ox + s.points[i][0] + dx;
      const y = oy + s.points[i][1] + dy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  ctx.save();
  ctx.lineJoin = 'round';
  if (s.shadow && s.shadow > 0) {
    trace(3.5, 4.5);
    ctx.fillStyle = rgba(0x000000, s.shadow);
    ctx.fill();
  }
  trace(0, 0);
  ctx.fillStyle = rgba(s.color, s.alpha);
  ctx.fill();
  if (s.edge !== undefined && (s.edgeWidth ?? 2) > 0) {
    ctx.strokeStyle = rgba(s.edge, s.edgeAlpha ?? s.alpha);
    ctx.lineWidth = s.edgeWidth ?? 2;
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------- 整层画布质感 ----------------

function paintAtmosphere(
  ctx: CanvasRenderingContext2D,
  air: BackdropAtmosphere,
  bg: string,
  size: number,
  layer: 'near' | 'far',
  scale: number
): void {
  const grain = air.grain ?? 0;
  const weave = air.weave ?? 0;
  const scanlines = air.scanlines ?? 0;
  const dither = air.dither ?? 0;
  const seed = Math.round(air.seed ?? 1);
  if (grain > 0 || weave > 0 || scanlines > 0 || dither > 0) {
    applySurfaceTexture(ctx, size, scale, { grain, weave, scanlines, dither }, seed);
  }
  const fibers = Math.round(air.fibers ?? 0);
  if (fibers > 0 && layer === 'far') paintFibers(ctx, fibers, bg, seed, scale);
}

interface SurfaceStrength {
  grain: number;
  weave: number;
  scanlines: number;
  dither: number;
}

/**
 * 逐像素叠颗粒 / 画布织纹 / 扫描线 / 棋盘抖动：只改已有像素的 RGB，不动 alpha，
 * 所以透明近景层只会让已画出的笔触带上颗粒，不会凭空铺满噪点。
 */
function applySurfaceTexture(
  ctx: CanvasRenderingContext2D,
  size: number,
  scale: number,
  strength: SurfaceStrength,
  seed: number
): void {
  if (typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') return;
  let img: ImageData;
  try {
    img = ctx.getImageData(0, 0, size, size);
  } catch {
    return;
  }
  const data = img.data;
  const { grain, weave, scanlines, dither } = strength;
  const period = Math.max(2, Math.round(4 * scale));

  // 棋盘抖动按 4 逻辑像素的格预计算，避免逐像素做三角函数
  const cell = Math.max(2, Math.round(4 * scale));
  const cols = Math.ceil(size / cell) + 1;
  let ditherVals: Float32Array | null = null;
  if (dither > 0) {
    ditherVals = new Float32Array(cols * cols);
    for (let cy = 0; cy < cols; cy++) {
      const ly = ((cy + 0.5) * cell) / scale;
      for (let cx = 0; cx < cols; cx++) {
        const lx = ((cx + 0.5) * cell) / scale;
        // 频率取 512 的整数等分（4 / 8 个周期），平铺边界处抖动相位同样连续
        const wave = 0.5 + 0.5 * Math.sin((lx / 128) * TAU + Math.sin((ly / 64) * TAU) * 1.5);
        const checker = (cx + cy) & 1 ? 1 : -1;
        ditherVals[cx + cy * cols] = checker * (wave - 0.45);
      }
    }
  }
  const scanPeriod = Math.max(2, Math.round(4 * scale));
  const scanBand = Math.max(1, Math.round(scale));
  const seed2 = seed + 101;

  for (let y = 0; y < size; y++) {
    const scanRow = scanlines > 0 && y % scanPeriod < scanBand;
    const wy = weave > 0 ? Math.sin((y / period) * TAU) * weave * 14 : 0;
    const cy = Math.floor(y / cell);
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (data[i + 3] === 0) continue;
      let delta = 0;
      if (grain > 0) {
        // 两次均匀分布相加减 1：近似三角分布的细颗粒
        const n = hash01(x, y, seed) + hash01(x, y, seed2) - 1;
        delta += n * grain * 14;
      }
      if (weave > 0) {
        delta += wy * Math.sin((x / period) * TAU);
      }
      if (scanRow) delta -= scanlines * 22;
      if (ditherVals) {
        delta += ditherVals[Math.floor(x / cell) + cy * cols] * dither * 24;
      }
      if (delta !== 0) {
        data[i] = data[i] + delta;
        data[i + 1] = data[i + 1] + delta;
        data[i + 2] = data[i + 2] + delta;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** 纸纤维 / 飞白短丝：每根随机成弧，近边缘的丝按九宫格重复保证无缝 */
function paintFibers(ctx: CanvasRenderingContext2D, count: number, bg: string, seed: number, scale: number): void {
  const light = hexLuma(bg) > 0.55;
  const tone = light ? '72,50,30' : '255,255,255';
  const baseAlpha = light ? 0.05 : 0.036;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = hash01(i, 13, seed) * BACKDROP_SIZE;
    const y = hash01(i, 17, seed) * BACKDROP_SIZE;
    const len = 4 + hash01(i, 19, seed) * 17;
    const ang = hash01(i, 23, seed) * Math.PI + (i % 4 === 0 ? 0.5 : 0);
    const bend = (hash01(i, 29, seed) - 0.5) * len * 0.5;
    const ex = x + Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;
    const mx = (x + ex) / 2 - Math.sin(ang) * bend;
    const my = (y + ey) / 2 + Math.cos(ang) * bend;
    ctx.strokeStyle = `rgba(${tone},${baseAlpha * (0.55 + hash01(i, 31, seed) * 0.7)})`;
    ctx.lineWidth = 0.7 + hash01(i, 37, seed) * 0.5;
    for (const dx of OFFSETS) {
      for (const dy of OFFSETS) {
        const ax = x + dx * BACKDROP_SIZE;
        const ay = y + dy * BACKDROP_SIZE;
        if (ax < -26 || ax > BACKDROP_SIZE + 26 || ay < -26 || ay > BACKDROP_SIZE + 26) continue;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(
          mx + dx * BACKDROP_SIZE,
          my + dy * BACKDROP_SIZE,
          ex + dx * BACKDROP_SIZE,
          ey + dy * BACKDROP_SIZE
        );
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
