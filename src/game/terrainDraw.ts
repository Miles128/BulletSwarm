import type Phaser from 'phaser';
import type { TerrainPillar, TerrainSpikeTrap, TerrainWall } from './terrainField';

/**
 * 随机地形表现层：纯绘制，不持状态。
 * 岩柱 / 缓行石墙画在角色下方（阴影 + 厚边石块 + 裂纹），地刺机关按阶段画出预警圈 / 收起底座 / 弹刺。
 */
export function drawTerrain(
  pillarGfx: Phaser.GameObjects.Graphics,
  trapGfx: Phaser.GameObjects.Graphics,
  pillars: readonly TerrainPillar[],
  walls: readonly TerrainWall[],
  traps: readonly TerrainSpikeTrap[],
  animT: number
): void {
  trapGfx.clear();
  for (let i = 0; i < traps.length; i++) drawSpikeTrap(trapGfx, traps[i], animT);

  pillarGfx.clear();
  for (let i = 0; i < pillars.length; i++) drawPillar(pillarGfx, pillars[i], animT);
  for (let i = 0; i < walls.length; i++) drawWall(pillarGfx, walls[i], animT);
}

function drawPillar(g: Phaser.GameObjects.Graphics, p: TerrainPillar, animT: number): void {
  const r = p.radius;
  // 快消失时闪烁淡出，让玩家知道掩体即将碎裂
  const fade = p.ttl < 3 ? 0.45 + 0.35 * Math.sin(animT * 18 + p.x * 0.01) : 1;
  g.fillStyle(0x000000, 0.2 * fade).fillEllipse(p.x, p.y + r * 0.4, r * 2.05, r * 0.85);
  g.fillStyle(p.color, fade).fillCircle(p.x, p.y, r);
  g.lineStyle(4, 0x3d352a, 0.9 * fade).strokeCircle(p.x, p.y, r);
  // 岩面高光与厚边，和地面贴花拉开层次
  g.fillStyle(0xffffff, 0.13 * fade).fillCircle(p.x - r * 0.25, p.y - r * 0.28, r * 0.44);
  g.lineStyle(2, 0x3d352a, 0.45 * fade);
  const seed = (p.x * 0.013 + p.y * 0.017) % (Math.PI * 2);
  for (let i = 0; i < 3; i++) {
    const a = seed + (i / 3) * Math.PI * 2;
    g.lineBetween(
      p.x + Math.cos(a) * r * 0.18,
      p.y + Math.sin(a) * r * 0.18,
      p.x + Math.cos(a + 0.35) * r * 0.72,
      p.y + Math.sin(a + 0.35) * r * 0.72
    );
  }
}

function drawWall(g: Phaser.GameObjects.Graphics, w: TerrainWall, animT: number): void {
  const fade = w.ttl < 3 ? 0.45 + 0.35 * Math.sin(animT * 18 + w.x * 0.01) : 1;
  const cos = Math.cos(w.angle);
  const sin = Math.sin(w.angle);
  const x1 = w.x - cos * w.halfLen;
  const y1 = w.y - sin * w.halfLen;
  const x2 = w.x + cos * w.halfLen;
  const y2 = w.y + sin * w.halfLen;
  const thick = w.radius * 2;
  // 落地投影
  g.lineStyle(thick, 0x000000, 0.18 * fade).lineBetween(x1 + 5, y1 + 8, x2 + 5, y2 + 8);
  g.fillStyle(0x000000, 0.18 * fade);
  g.fillCircle(x1 + 5, y1 + 8, w.radius);
  g.fillCircle(x2 + 5, y2 + 8, w.radius);
  // 外轮廓 + 石墙主体 + 圆角端头
  g.lineStyle(thick + 8, 0x3d352a, 0.9 * fade).lineBetween(x1, y1, x2, y2);
  g.fillStyle(0x3d352a, 0.9 * fade)
    .fillCircle(x1, y1, w.radius + 4)
    .fillCircle(x2, y2, w.radius + 4);
  g.lineStyle(thick, w.color, fade).lineBetween(x1, y1, x2, y2);
  g.fillStyle(w.color, fade).fillCircle(x1, y1, w.radius).fillCircle(x2, y2, w.radius);
  // 内层高光带与等距石缝，让它看起来是一段砌起来的墙
  const nx = -sin;
  const ny = cos;
  g.lineStyle(Math.max(3, w.radius * 0.35), 0xffffff, 0.12 * fade).lineBetween(
    x1 - nx * w.radius * 0.35,
    y1 - ny * w.radius * 0.35,
    x2 - nx * w.radius * 0.35,
    y2 - ny * w.radius * 0.35
  );
  g.lineStyle(2, 0x3d352a, 0.45 * fade);
  const step = 42;
  for (let d = -w.halfLen + step; d < w.halfLen; d += step) {
    const cx = w.x + cos * d;
    const cy = w.y + sin * d;
    g.lineBetween(
      cx - nx * w.radius * 0.82,
      cy - ny * w.radius * 0.82,
      cx + nx * w.radius * 0.82,
      cy + ny * w.radius * 0.82
    );
  }
}

function drawSpikeTrap(g: Phaser.GameObjects.Graphics, t: TerrainSpikeTrap, animT: number): void {
  const pulse = 0.55 + 0.35 * Math.sin(animT * 10 + t.x * 0.02);
  if (t.phase === 'warn') {
    const left = t.warnT > 0 ? Math.max(0, Math.min(1, t.phaseT / t.warnT)) : 0;
    g.fillStyle(t.color, 0.06 + 0.05 * pulse).fillCircle(t.x, t.y, t.radius);
    g.lineStyle(3, t.color, 0.4 + 0.35 * pulse).strokeCircle(t.x, t.y, t.radius);
    g.lineStyle(2, 0xffffff, 0.55 + 0.25 * pulse).strokeCircle(t.x, t.y, t.radius * left);
    // 预警期先画一圈小刺孔，提示机关位置
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rr = t.radius * 0.68;
      g.fillStyle(t.color, 0.55).fillCircle(t.x + Math.cos(a) * rr, t.y + Math.sin(a) * rr, 2.6);
    }
    return;
  }
  g.fillStyle(0x1c1a26, 0.45).fillCircle(t.x, t.y, t.radius);
  g.lineStyle(3, t.color, t.phase === 'active' ? 0.85 : 0.4).strokeCircle(t.x, t.y, t.radius);
  const spikes = Math.max(8, Math.floor(t.radius / 5));
  if (t.phase === 'idle') {
    // 收起状态：只露一圈短刺座
    g.lineStyle(2, t.color, 0.5);
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2;
      const r0 = t.radius * 0.55;
      const r1 = t.radius * 0.72;
      g.lineBetween(t.x + Math.cos(a) * r0, t.y + Math.sin(a) * r0, t.x + Math.cos(a) * r1, t.y + Math.sin(a) * r1);
    }
    return;
  }
  // 弹出状态：外圈亮刺 + 中心刺簇
  g.fillStyle(t.color, 0.18 + 0.08 * pulse).fillCircle(t.x, t.y, t.radius * 0.82);
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * Math.PI * 2 + (i % 2) * 0.12;
    const bx = t.x + Math.cos(a) * t.radius * 0.5;
    const by = t.y + Math.sin(a) * t.radius * 0.5;
    const tx = t.x + Math.cos(a) * t.radius * 0.94;
    const ty = t.y + Math.sin(a) * t.radius * 0.94;
    const nx = -Math.sin(a) * 5;
    const ny = Math.cos(a) * 5;
    g.fillStyle(t.color, 0.95).fillTriangle(bx + nx, by + ny, bx - nx, by - ny, tx, ty);
  }
  g.fillStyle(0xffffff, 0.7 + 0.25 * pulse).fillCircle(t.x, t.y, Math.max(4, t.radius * 0.18));
}
