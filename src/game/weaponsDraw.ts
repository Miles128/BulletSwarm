import type Phaser from 'phaser';
import type { BurstFx } from './weapons';
import type { Proj, VortexZone } from './entities';
import { WEAPON_FX } from './theme';
import { WEAPON_HIT_COLOR } from './tables/weaponVisuals';
import { LIGHTNING_FX_TIME } from './weaponsFire';

/**
 * 武器表现层逐帧绘制所需的状态视图：与 WeaponsSystem 结构兼容，
 * 只读取形状 / 投射物队列并推进闪电与 AOE 计时。
 */
export interface WeaponsDrawState {
  readonly projs: readonly Proj[];
  readonly bursts: BurstFx[];
  readonly vortices: readonly VortexZone[];
  readonly lightningPts: readonly { x: number; y: number }[];
  readonly lightningForks: readonly { x: number; y: number }[][];
  lightningT: number;
}

/** 把折线每段再插两个抖动点，生成锯齿电弧；jitter 越大越噼啪 */
function jitterPath(pts: readonly { x: number; y: number }[], jitter: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [{ ...pts[0] }];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    for (let k = 1; k <= 2; k++) {
      const t = k / 3;
      out.push({
        x: a.x + (b.x - a.x) * t + (Math.random() - 0.5) * jitter,
        y: a.y + (b.y - a.y) * t + (Math.random() - 0.5) * jitter,
      });
    }
    out.push(b);
  }
  return out;
}

/** 画一条折线：闪电主路径与 AOE 电弧共用 */
function strokePolyline(
  gfx: Phaser.GameObjects.Graphics,
  pts: readonly { x: number; y: number }[],
  width: number,
  color: number,
  alpha: number
): void {
  if (pts.length < 2) return;
  gfx.lineStyle(width, color, alpha);
  gfx.beginPath();
  gfx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
  gfx.strokePath();
}

/** 闪电 / AOE 形状的逐帧绘制：一次性 AOE、地雷引信、绞肉漩涡与电弧 */
export function drawWeapons(sys: WeaponsDrawState, gfx: Phaser.GameObjects.Graphics, dt: number): void {
  gfx.clear();
  // 一次性 AOE 形状：火团 / 十字 / 电弧，各自跑独立寿命
  for (let i = sys.bursts.length - 1; i >= 0; i--) {
    const b = sys.bursts[i];
    b.t -= dt;
    if (b.t <= 0) {
      sys.bursts.splice(i, 1);
      continue;
    }
    drawBurst(gfx, b, b.t / b.max);
  }
  // 地雷引信：虚线圈标出真实爆炸半径，闪烁随引信变快
  for (const p of sys.projs) {
    if (!p.timed || p.aoe <= 0) continue;
    const elapsed = p.maxLife - p.life;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * (14 + (1 - p.life / p.maxLife) * 24));
    gfx.lineStyle(2, WEAPON_FX.mineAccent, 0.16 + pulse * 0.26);
    for (let s = 0; s < 12; s++) {
      const a0 = (s / 12) * Math.PI * 2 + elapsed * 0.5;
      gfx.beginPath();
      gfx.arc(p.x, p.y, p.aoe, a0, a0 + 0.24);
      gfx.strokePath();
    }
  }
  // 绞肉漩涡：内部柔光 + 旋入碎屑 + 三条螺旋臂，外缘不描硬圈
  for (const z of sys.vortices) {
    const fade = Math.min(1, (z.t / z.dur) * 2.4);
    // 进化「奇点」换成暗核吸积盘，一眼能看出与基础漩涡不同
    if (z.singular) {
      drawSingularity(gfx, z, fade);
      continue;
    }
    softGlow(gfx, z.x, z.y, z.r, WEAPON_FX.vortex, fade * 0.18);
    softHalo(gfx, z.x, z.y, z.r, z.r * 0.3, WEAPON_FX.vortex, fade * 0.68);
    // 旋入碎屑：位置由自身相位推导，逐帧不新建对象
    for (let s = 0; s < 12; s++) {
      const ph = (z.spin * 0.14 + s / 12) % 1;
      const a = z.spin * 0.6 + (s * Math.PI * 2) / 12 + ph * 2.4;
      const rr = z.r * (1 - ph * 0.82);
      gfx.fillStyle(s % 3 === 0 ? WEAPON_FX.vortexHi : WEAPON_FX.vortex, fade * (1 - ph) * 0.9);
      gfx.fillCircle(z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr, 2.6 + ph * 4.4);
    }
    for (let arm = 0; arm < 3; arm++) {
      const a0 = z.spin + (arm * Math.PI * 2) / 3;
      for (let seg = 0; seg < 3; seg++) {
        const rr = z.r * (0.24 + seg * 0.26);
        const wide = 5 - seg * 1.2;
        gfx.lineStyle(wide, seg === 2 ? WEAPON_FX.vortexHi : WEAPON_FX.vortex, fade * (0.78 - seg * 0.14));
        gfx.beginPath();
        gfx.arc(z.x, z.y, rr, a0 + seg * 0.5, a0 + seg * 0.5 + 1.1);
        gfx.strokePath();
      }
    }
    // 中心亮核：被撕碎的吸力中心
    softGlow(gfx, z.x, z.y, z.r * 0.2, WEAPON_FX.vortexHi, fade * 0.5);
  }
  if (sys.lightningT > 0) {
    sys.lightningT -= dt;
    const alpha = Math.max(0, sys.lightningT / LIGHTNING_FX_TIME);
    const pts = sys.lightningPts;
    if (pts.length > 1) {
      // 主电弧：外层紫光晕 → 中层电浆 → 白色白芯，宽度整体加粗
      const main = jitterPath(pts, 26);
      strokePolyline(gfx, main, 34, 0x7b3bff, alpha * 0.2);
      strokePolyline(gfx, main, 16, 0xa26bff, alpha * 0.45);
      strokePolyline(gfx, main, 7, 0xc4a2ff, alpha * 0.8);
      strokePolyline(gfx, main, 3, 0xffffff, alpha);
      // 分叉电弧：抖动更大、更细，叠一层噼啪感
      const branch = jitterPath(pts, 64);
      strokePolyline(gfx, branch, 12, 0xb388ff, alpha * 0.18);
      strokePolyline(gfx, branch, 4, 0xe8dcff, alpha * 0.55);
      // 落点辉光：每个受击点亮一圈光斑，强化连锁路径与命中落点
      gfx.fillStyle(0xc4a2ff, alpha * 0.3);
      for (let i = 1; i < pts.length; i++) gfx.fillCircle(pts[i].x, pts[i].y, 16);
      gfx.fillStyle(0xffffff, alpha * 0.75);
      for (let i = 1; i < pts.length; i++) gfx.fillCircle(pts[i].x, pts[i].y, 6);
    }
    // 分叉闪电：主链之外再画几道更细的紫白电弧
    for (const fork of sys.lightningForks) {
      const path = jitterPath(fork, 14);
      strokePolyline(gfx, path, 9, 0xa26bff, alpha * 0.35);
      strokePolyline(gfx, path, 3.5, 0xe8dcff, alpha * 0.75);
    }
  }
}

/** 绘制一次性 AOE 形状：火球 / 地雷 / 冰霜走粒子配方，电弧与凿击痕单独绘制 */
function drawBurst(gfx: Phaser.GameObjects.Graphics, b: BurstFx, k: number): void {
  if (b.kind === 'fire' || b.kind === 'mine' || b.kind === 'mineDrop' || b.kind === 'frost') {
    drawParts(gfx, b);
    return;
  }
  if (b.kind === 'frostEcho') {
    drawFrostNova(gfx, b, k);
    return;
  }
  if (b.kind === 'pierce') {
    drawPierceBurst(gfx, b, k);
    return;
  }
  if (!b.paths) return;
  for (const path of b.paths) strokePolyline(gfx, path, 9, WEAPON_FX.voltDeep, k * 0.25);
  for (const path of b.paths) strokePolyline(gfx, path, 6, WEAPON_FX.volt, k * 0.6);
  for (const path of b.paths) strokePolyline(gfx, path, 3, WEAPON_FX.voltHi, k * 0.9);
  gfx.fillStyle(WEAPON_FX.voltHi, k * 0.8);
  gfx.fillCircle(b.x, b.y, 3 + 8 * k);
}

/** 径向柔光团：多层同心圆按覆盖面积分配透明度，叠加后接近预览稿的径向渐变 */
function softGlow(
  gfx: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  color: number,
  alpha: number
): void {
  if (r <= 1) return;
  const layers = 12;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    gfx.fillStyle(color, Math.min(1, (alpha * 2 * (1 - t)) / layers));
    gfx.fillCircle(x, y, r * (1 - t * 0.92));
  }
}

/** 柔边光带：在半径 r 附近叠一组钟形透明度的同心圆环，边界完全羽化 */
function softHalo(
  gfx: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  width: number,
  color: number,
  alpha: number
): void {
  const layers = 9;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const w = Math.sin(Math.PI * t);
    if (w <= 0.04) continue;
    // 羽化带向内外各铺 2.2 倍线宽，透明度走钟形，不读成一条硬环
    gfx.lineStyle(Math.max(1, width * (0.5 + 0.5 * w)), color, alpha * w * 0.5);
    gfx.strokeCircle(x, y, Math.max(1, r - width * 2.2 + width * 4.4 * t));
  }
}

/**
 * 奇点：暗核 + 高亮视界环 + 倾斜吸积盘 + 向内坍缩的引力流线。
 * 与基础漩涡的青绿螺旋拉开差异：光被「吞掉」，中心不再有亮核。
 */
function drawSingularity(gfx: Phaser.GameObjects.Graphics, z: VortexZone, fade: number): void {
  // 外圈引力雾：青绿柔光向外散开，衬出中间的暗核
  softGlow(gfx, z.x, z.y, z.r, WEAPON_FX.vortex, fade * 0.14);
  // 倾斜吸积盘：内外两圈反向旋转的椭圆轨，用压扁比例伪造俯视视角
  const cosT = Math.cos(0.55);
  const sinT = Math.sin(0.55);
  for (let ring = 0; ring < 2; ring++) {
    const rr = z.r * (0.58 + ring * 0.2);
    const dir = ring === 0 ? 1 : -1;
    const a0 = z.spin * (1.1 + ring * 0.7) * dir;
    gfx.lineStyle(
      ring === 0 ? 5 : 2.5,
      ring === 0 ? WEAPON_FX.vortex : WEAPON_FX.vortexHi,
      fade * (ring === 0 ? 0.5 : 0.8)
    );
    gfx.beginPath();
    for (let i = 0; i <= 26; i++) {
      const a = a0 + (i / 26) * Math.PI * 2;
      const ex = Math.cos(a) * rr;
      const ey = Math.sin(a) * rr * 0.38;
      const px = z.x + ex * cosT - ey * sinT;
      const py = z.y + ex * sinT + ey * cosT;
      if (i === 0) gfx.moveTo(px, py);
      else gfx.lineTo(px, py);
    }
    gfx.strokePath();
  }
  // 引力流线：外侧短划向内收，越靠内越亮，读作正在被吸进去
  for (let i = 0; i < 14; i++) {
    const ph = (z.spin * 0.22 + i / 14) % 1;
    const a = z.spin * 0.5 + (i * Math.PI * 2) / 14;
    const r1 = z.r * (0.96 - ph * 0.6);
    const r0 = r1 + z.r * (0.16 + ph * 0.12);
    gfx.lineStyle(2.4 - ph * 1.2, i % 4 === 0 ? WEAPON_FX.vortexHi : WEAPON_FX.vortex, fade * (0.22 + ph * 0.6));
    gfx.lineBetween(z.x + Math.cos(a) * r0, z.y + Math.sin(a) * r0, z.x + Math.cos(a) * r1, z.y + Math.sin(a) * r1);
  }
  // 事件视界：暗核压住所有光，边缘只留一道细亮环
  gfx.fillStyle(0x0a0616, fade * 0.92);
  gfx.fillCircle(z.x, z.y, z.r * 0.3);
  gfx.lineStyle(3, WEAPON_FX.vortexHi, fade * 0.85);
  gfx.strokeCircle(z.x, z.y, z.r * 0.32);
  // 核心余晖：被吞掉的光在中心留一点微亮
  softGlow(gfx, z.x, z.y, z.r * 0.14, WEAPON_FX.vortexHi, fade * 0.3);
}

/** 按预览稿配方绘制爆炸粒子：光团 / 星火 / 冰晶 / 钢片 / 光条逐帧推进 */
function drawParts(gfx: Phaser.GameObjects.Graphics, b: BurstFx): void {
  const parts = b.parts;
  if (!parts) return;
  const elapsed = b.max - b.t;
  for (const p of parts) {
    const at = elapsed - p.delay;
    if (at <= 0 || at > p.life) continue;
    const kk = at / p.life;
    const fade = p.alpha * (1 - kk);
    if (fade <= 0.004) continue;
    // 阻尼位移闭式解：等价于预览稿每帧 v *= 1 - drag * dt
    const d = p.drag > 0 ? (p.sp / p.drag) * (1 - Math.exp(-p.drag * at)) : p.sp * at;
    const dist = p.inward ? Math.max(0, p.dist0 - d) : p.dist0 + d;
    const x = b.x + Math.cos(p.ang) * dist;
    const y = b.y + Math.sin(p.ang) * dist;
    const ease = 1 - (1 - kk) * (1 - kk);
    if (p.kind === 'glow') {
      softGlow(gfx, x, y, p.r0 + (p.r1 - p.r0) * ease, p.color, fade);
      continue;
    }
    if (p.kind === 'halo') {
      const w = Math.max(2, p.size * 1.6 * (1 - 0.4 * kk));
      softHalo(gfx, x, y, p.r0 + (p.r1 - p.r0) * ease, w, p.color, fade * 0.72);
      continue;
    }
    if (p.kind === 'spark') {
      drawStar(gfx, x, y, p.size * (0.45 + 0.55 * (1 - kk)), p.spin * at, p.color, fade);
      continue;
    }
    if (p.kind === 'dot') {
      gfx.fillStyle(p.color, fade);
      gfx.fillCircle(x, y, Math.max(0.4, p.size * (1 - 0.5 * kk)));
      continue;
    }
    if (p.kind === 'shard') {
      drawFragment(gfx, x, y, p.size, p.size * 0.62, p.spin * at, p.color, fade, true);
      continue;
    }
    if (p.kind === 'plate') {
      drawFragment(gfx, x, y, p.size, p.size * 0.32, p.spin * at, p.color, fade, false);
      continue;
    }
    if (p.kind === 'streak') {
      const len = p.len * (0.4 + 0.6 * ease);
      const nx = Math.cos(p.ang);
      const ny = Math.sin(p.ang);
      gfx.lineStyle(Math.max(1, p.size * (1 - 0.62 * kk)), p.color, fade * 0.9);
      gfx.lineBetween(x + nx * len * 0.12, y + ny * len * 0.12, x + nx * len, y + ny * len);
      continue;
    }
    if (p.kind === 'spike') {
      const r = p.r0 + (p.r1 - p.r0) * ease;
      const nx = Math.cos(p.ang);
      const ny = Math.sin(p.ang);
      gfx.lineStyle(Math.max(0.8, p.size * (1 - 0.6 * kk)), p.color, fade * 0.85);
      gfx.lineBetween(x + nx * r * 0.18, y + ny * r * 0.18, x + nx * r, y + ny * r);
      continue;
    }
    if (p.kind === 'cross') {
      const len = p.len * (0.45 + 0.55 * ease);
      gfx.lineStyle(Math.max(1.2, p.size * (1 - 0.5 * kk)), p.color, fade);
      gfx.lineBetween(x - len, y, x + len, y);
      gfx.lineBetween(x, y - len, x, y + len);
      continue;
    }
    // 雪花：六主枝 + 侧枝，按自转缓慢旋转
    drawSnowflake(gfx, x, y, p.r0 + (p.r1 - p.r0) * ease, p.spin * at, fade * 0.9);
  }
}

/** 四角星火星：长短半径交替的八边形，按自转旋转 */
function drawStar(
  gfx: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  rot: number,
  color: number,
  alpha: number
): void {
  if (r <= 0.5) return;
  gfx.save();
  gfx.translateCanvas(x, y);
  gfx.rotateCanvas(rot);
  gfx.fillStyle(color, alpha);
  gfx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.34;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) gfx.moveTo(px, py);
    else gfx.lineTo(px, py);
  }
  gfx.closePath();
  gfx.fillPath();
  gfx.restore();
}

/** 旋转碎片：冰晶为四角梭形，钢片为长条矩形 */
function drawFragment(
  gfx: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  half: number,
  rot: number,
  color: number,
  alpha: number,
  shard: boolean
): void {
  if (size <= 0.5) return;
  gfx.save();
  gfx.translateCanvas(x, y);
  gfx.rotateCanvas(rot);
  gfx.fillStyle(color, alpha);
  gfx.beginPath();
  if (shard) {
    gfx.moveTo(size, 0);
    gfx.lineTo(size * 0.25, half);
    gfx.lineTo(-size, 0);
    gfx.lineTo(size * 0.25, -half);
  } else {
    gfx.moveTo(-size, -half);
    gfx.lineTo(size, -half);
    gfx.lineTo(size, half);
    gfx.lineTo(-size, half);
  }
  gfx.closePath();
  gfx.fillPath();
  gfx.restore();
}

/**
 * 冰霜新星：冰面柔光铺底 + 一条柔边冰环 + 六角雪花 + 抛射冰晶。
 * 主脉冲向外扩张、回响向内收缩；只有一条光带（=真实半径），边界靠多层圆环羽化，不描硬边。
 */
function drawFrostNova(gfx: Phaser.GameObjects.Graphics, b: BurstFx, k: number): void {
  const echo = b.kind === 'frostEcho';
  const grow = 1 - k;
  const r = echo ? b.r * (1 - 0.35 * grow) : b.r * (0.45 + 0.55 * grow);
  // 冰面：极淡冷蓝铺满范围，边缘自然消失
  softGlow(gfx, b.x, b.y, r, WEAPON_FX.frostField, k * (echo ? 0.08 : 0.12));
  // 唯一一条柔边冰带
  softHalo(gfx, b.x, b.y, r, r * 0.26, WEAPON_FX.frost, k * 0.9);
  // 雪花：六主枝 + 侧枝，主脉冲放大旋转、回响反向收缩
  const spin = (b.max - b.t) * (echo ? -1.5 : 1.1);
  drawSnowflake(gfx, b.x, b.y, r * (echo ? 0.66 : 0.42 + 0.3 * grow), spin, k * 0.8);
  // 中心冰核
  softGlow(gfx, b.x, b.y, r * (echo ? 0.16 : 0.24), WEAPON_FX.frostHi, k * 0.9);
  drawParts(gfx, b);
}

/** 雪花：六条主枝，每枝两侧两根侧枝，越靠外越短 */
function drawSnowflake(
  gfx: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  spin: number,
  alpha: number
): void {
  const core = Math.max(1.5, r * 0.04);
  for (let i = 0; i < 6; i++) {
    const a = spin + (i / 6) * Math.PI * 2;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    gfx.lineStyle(core, WEAPON_FX.frostHi, alpha);
    gfx.lineBetween(x, y, x + nx * r, y + ny * r);
    for (const side of [-1, 1]) {
      const ba = a + side * 0.62;
      const bx = Math.cos(ba);
      const by = Math.sin(ba);
      for (const f of [0.45, 0.72]) {
        const px = x + nx * r * f;
        const py = y + ny * r * f;
        const len = r * (0.34 - f * 0.2);
        gfx.lineStyle(Math.max(1, core * 0.7), WEAPON_FX.frost, alpha);
        gfx.lineBetween(px, py, px + bx * len, py + by * len);
      }
    }
  }
}

/** 破城重弩命中：沿箭矢方向拉出一道钢青凿击痕 + 金属碎屑，不铺圆环 */
function drawPierceBurst(gfx: Phaser.GameObjects.Graphics, b: BurstFx, k: number): void {
  const ang = b.ang ?? 0;
  const nx = Math.cos(ang);
  const ny = Math.sin(ang);
  const len = b.r * (1.15 - 0.55 * (1 - k));
  const spread = 0.45;
  for (const side of [-1, 1]) {
    const a = ang + side * spread;
    gfx.lineStyle(9, WEAPON_HIT_COLOR.ballista, k * 0.35);
    gfx.lineBetween(
      b.x - Math.cos(a) * len * 0.55,
      b.y - Math.sin(a) * len * 0.55,
      b.x + Math.cos(a) * len,
      b.y + Math.sin(a) * len
    );
  }
  gfx.lineStyle(7, WEAPON_FX.ballistaHi, k * 0.55);
  gfx.lineBetween(b.x - nx * len * 0.5, b.y - ny * len * 0.5, b.x + nx * len, b.y + ny * len);
  gfx.lineStyle(2.5, 0xffffff, k * 0.8);
  gfx.lineBetween(b.x - nx * len * 0.3, b.y - ny * len * 0.3, b.x + nx * len * 0.7, b.y + ny * len * 0.7);
}
