import Phaser from 'phaser';
import { BOSS_TERRAIN_EVENT, BS } from './bossSkills';
import {
  BOSS_CHARGE_MUL,
  BOSS_CHARGE_TIME,
  BOSS_CHARGE_WINDUP,
  BOSS_PHANTOM_WINDUP,
  BOSS_RIFT_WINDUP,
  BOSS_RING_COUNT,
  BOSS_RING_WINDUP,
  BOSS_SLAM_RADIUS,
  BOSS_SOUL_COUNT,
  BOSS_SOUL_WINDUP,
  BOSS_SWEEP_BEAMS,
  BOSS_SWEEP_DARK,
  BOSS_SWEEP_LEN,
  BOSS_SWEEP_LIT,
  BOSS_SWEEP_SPEED,
  BOSS_SWEEP_TIME,
  BOSS_SWEEP_WINDUP,
  BOSS_TERRAIN_WINDUP,
  BOSS_TWIN_WARN,
  BOSS_TWIN_WINDUP,
} from './constants';
import { EVENT_INFO } from './eventTuning';
import { HAZARD_STYLE } from './tables/hazardStyle';
import { AFFIX_BY_ID, ENEMY_BY_ID } from './config';
import type { BossHazard, Enemy, PendingEvent } from './entities';
import type { EnemyDef, EnemyKind } from './types';

/** 雷电兽光弧的存留时长（秒） */
export const ZAP_FX_TIME = 0.16;

/** 火焰兽光环参数：数据层保证存在，缺失时不画 */
const FLAME_AURA = (ENEMY_BY_ID.get('flame') as EnemyDef | undefined)?.aura;

export const BOSS_SKILL_TINT: Record<number, number> = {
  [BS.CHARGE_WINDUP]: 0xff6b6b,
  [BS.RING_WINDUP]: 0xb06bff,
  [BS.FAN_WINDUP]: 0x4fc3ff,
  [BS.RIFT_WINDUP]: 0xff7a45,
  [BS.METEOR_WINDUP]: 0xff8a5c,
  [BS.SWEEP_WINDUP]: 0x4fc3ff,
  [BS.SOUL_WINDUP]: 0xc04dff,
  [BS.PHANTOM_WINDUP]: 0x6bd6ff,
  [BS.TWIN_WINDUP]: 0xff5d8f,
  [BS.TERRAIN_LAVA]: 0xff5252,
  [BS.TERRAIN_LIGHTNING]: 0x4fc3ff,
  [BS.TERRAIN_FLAME]: 0xff7a45,
  [BS.TERRAIN_POISON]: 0x9adf6b,
  [BS.TERRAIN_BOULDER]: 0xb0a48f,
};

/**
 * 预警层：一次画完首领前摇、词缀光环、火焰兽光环、雷击光弧、读招图标、
 * 危险区与事件落点。绘制顺序与拆分前完全一致。
 */
export function drawTelegraphs(
  g: Phaser.GameObjects.Graphics,
  now: number,
  enemies: readonly Enemy[],
  hazards: readonly BossHazard[],
  zaps: readonly { x1: number; y1: number; x2: number; y2: number; t: number }[],
  pendingEvent: PendingEvent | null,
  playerPos: () => { x: number; y: number },
  playerSpeed: () => number,
  view: Phaser.Geom.Rectangle,
  scaleWidth: number,
  scaleHeight: number
): void {
  const pulse = 0.45 + 0.4 * Math.sin(now * 0.012);
  drawBossTelegraphs(g, now, pulse, enemies, playerPos, playerSpeed);
  drawAffixTelegraphs(g, now, pulse, view, enemies, playerPos);
  drawEnemyAuras(g, pulse, enemies);
  drawZaps(g, zaps);
  drawWindupIcons(g, now, view, enemies);
  drawHazardTelegraphs(g, pulse, hazards);
  if (pendingEvent) drawEventTelegraph(g, pulse, pendingEvent, playerPos, scaleWidth, scaleHeight);
}

/**
 * 蓄力读招图标：在正在前摇的怪头顶画一枚机制小图标，
 * 让玩家不看名字也能读出「它要出什么招」，与收尾闪白分工。
 */
function drawWindupIcons(
  g: Phaser.GameObjects.Graphics,
  now: number,
  view: Phaser.Geom.Rectangle,
  enemies: readonly Enemy[]
): void {
  for (const e of enemies) {
    if (e.windupT <= 0) continue;
    if (e.x < view.x - 40 || e.x > view.right + 40 || e.y < view.y - 80 || e.y > view.bottom + 40) {
      continue;
    }
    const cx = e.x;
    const cy = e.y - e.radius - 26 + Math.sin(now * 0.02) * 2;
    g.fillStyle(0x0b1116, 0.42).fillCircle(cx, cy, 9);
    drawMechanicIcon(g, e.kind, cx, cy);
  }
}

/** 按怪种画出对应机制图标（纯线条 / 圆，零每帧对象分配） */
function drawMechanicIcon(g: Phaser.GameObjects.Graphics, kind: EnemyKind, cx: number, cy: number): void {
  switch (kind) {
    case 'charger':
    case 'elite': {
      // » 双箭头：直线突进
      g.lineStyle(2.4, 0xff5fd8, 1);
      g.lineBetween(cx - 6, cy - 5, cx - 1, cy);
      g.lineBetween(cx - 1, cy, cx - 6, cy + 5);
      g.lineBetween(cx - 1, cy - 5, cx + 4, cy);
      g.lineBetween(cx + 4, cy, cx - 1, cy + 5);
      break;
    }
    case 'caster': {
      // ● 圆心 + 外环：远程慢速弹
      g.fillStyle(0x35c2ff, 1).fillCircle(cx, cy, 3.2);
      g.lineStyle(1.8, 0x35c2ff, 1).strokeCircle(cx, cy, 6);
      break;
    }
    case 'mortar': {
      // ⌒ 拱形 + 两脚：抛射落点
      g.lineStyle(2.4, 0xffa03d, 1);
      g.beginPath();
      g.arc(cx, cy + 2, 5.5, Phaser.Math.DegToRad(180), Phaser.Math.DegToRad(360));
      g.strokePath();
      g.lineBetween(cx - 5.5, cy + 2, cx - 5.5, cy + 5);
      g.lineBetween(cx + 5.5, cy + 2, cx + 5.5, cy + 5);
      break;
    }
    case 'pouncer': {
      // ⟲ 环 + 箭头：瞬移扑击
      g.lineStyle(2.4, 0xb06bff, 1);
      g.beginPath();
      g.arc(cx, cy, 5.5, Phaser.Math.DegToRad(40), Phaser.Math.DegToRad(320));
      g.strokePath();
      const a = Phaser.Math.DegToRad(320);
      const ax = cx + Math.cos(a) * 5.5;
      const ay = cy + Math.sin(a) * 5.5;
      g.fillStyle(0xb06bff, 1).fillTriangle(ax, ay, ax + 4, ay - 3, ax + 2, ay + 3);
      break;
    }
    case 'thunder': {
      // ⚡ 折线闪电：瞬发雷击
      g.lineStyle(2.4, 0x4fc3ff, 1);
      g.lineBetween(cx + 2, cy - 6, cx - 3, cy);
      g.lineBetween(cx - 3, cy, cx + 1, cy);
      g.lineBetween(cx + 1, cy, cx - 2, cy + 6);
      break;
    }
    default:
      break;
  }
}

/** 火焰兽：贴身暖色光晕（多层同心半透明圆叠出柔和辉光）+ 伤害边界环 */
function drawEnemyAuras(
  g: Phaser.GameObjects.Graphics,
  pulse: number,
  enemies: readonly Enemy[]
): void {
  if (!FLAME_AURA) return;
  for (const e of enemies) {
    if (e.kind !== 'flame') continue;
    const r = e.radius;
    // Graphics 没有渐变，用三层不同半径的半透明圆叠出由内到外的光晕
    g.fillStyle(0xff7a33, 0.14 + 0.1 * pulse).fillCircle(e.x, e.y, r * 2.1);
    g.fillStyle(0xff7a33, 0.13 + 0.1 * pulse).fillCircle(e.x, e.y, r * 1.6);
    g.fillStyle(0xffd166, 0.1 + 0.1 * pulse).fillCircle(e.x, e.y, r * 1.25);
    // 伤害边界环：标出贴身持续伤害的真实范围
    g.lineStyle(2, FLAME_AURA.slagColor, 0.32 + 0.3 * pulse).strokeCircle(e.x, e.y, FLAME_AURA.radius);
  }
}

/** 雷电兽雷击光弧：短暂存留的折线，让瞬发伤害有可读的来源 */
function drawZaps(
  g: Phaser.GameObjects.Graphics,
  zaps: readonly { x1: number; y1: number; x2: number; y2: number; t: number }[]
): void {
  for (const z of zaps) {
    const a = Phaser.Math.Clamp(z.t / ZAP_FX_TIME, 0, 1);
    const mx = (z.x1 + z.x2) * 0.5 + (z.y2 - z.y1) * 0.08;
    const my = (z.y1 + z.y2) * 0.5 - (z.x2 - z.x1) * 0.08;
    g.lineStyle(5, 0x9fe8ff, 0.2 * a);
    g.lineBetween(z.x1, z.y1, mx, my);
    g.lineBetween(mx, my, z.x2, z.y2);
    g.lineStyle(2, 0xffffff, 0.85 * a);
    g.lineBetween(z.x1, z.y1, mx, my);
    g.lineBetween(mx, my, z.x2, z.y2);
  }
}

/** 首领技能预警：砸地危险区、冲锋光带、环爆、扇形、裂隙与扫射光束 */
function drawBossTelegraphs(
  g: Phaser.GameObjects.Graphics,
  now: number,
  pulse: number,
  enemies: readonly Enemy[],
  playerPos: () => { x: number; y: number },
  playerSpeed: () => number
): void {
  for (const e of enemies) {
    if (e.kind !== 'boss') continue;
    const x = e.x;
    const y = e.y;

    // 砸地：半透明危险区 + 收缩倒计时圈
    if (e.charging) {
      const k = Phaser.Math.Clamp(1 - e.chargeT / 0.7, 0, 1);
      g.fillStyle(0xef6b6b, 0.08 + 0.06 * pulse).fillCircle(x, y, BOSS_SLAM_RADIUS);
      g.lineStyle(4, 0xef6b6b, 0.55 + 0.35 * pulse).strokeCircle(x, y, BOSS_SLAM_RADIUS);
      g.lineStyle(2, 0xffffff, 0.75).strokeCircle(
        x,
        y,
        BOSS_SLAM_RADIUS - (BOSS_SLAM_RADIUS - 30) * k
      );
    }

    if (e.bossSkill === BS.CHARGE_WINDUP) {
      // 冲锋：宽光带 + 滚动箭头 + 终点落点圈
      const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_CHARGE_WINDUP, 0, 1);
      const dx = Math.cos(e.bossDashDir);
      const dy = Math.sin(e.bossDashDir);
      const len = playerSpeed() * BOSS_CHARGE_MUL * BOSS_CHARGE_TIME + 40;
      const x2 = x + dx * len;
      const y2 = y + dy * len;
      g.lineStyle(42, 0xff3b3b, 0.1 + 0.08 * pulse).lineBetween(x, y, x2, y2);
      g.lineStyle(10, 0xff6b6b, 0.35 + 0.25 * pulse).lineBetween(x, y, x2, y2);
      g.lineStyle(3, 0xffe8e8, 0.85).lineBetween(x, y, x2, y2);
      const nx = -dy;
      const ny = dx;
      const scroll = 0.15 + ((now * 0.0009) % 0.25);
      for (let i = 0; i < 4; i++) {
        const t = (scroll + i * 0.25) % 1;
        const px = x + dx * len * t;
        const py = y + dy * len * t;
        g.fillStyle(0xffd166, 0.55 + 0.35 * pulse);
        g.fillTriangle(
          px + dx * 15,
          py + dy * 15,
          px - dx * 7 + nx * 11,
          py - dy * 7 + ny * 11,
          px - dx * 7 - nx * 11,
          py - dy * 7 - ny * 11
        );
      }
      g.lineStyle(4, 0xff6b6b, pulse).strokeCircle(x2, y2, 36);
      g.lineStyle(2, 0xffffff, 0.7).strokeCircle(x, y, 70 - 40 * k);
    } else if (e.bossSkill === BS.RING_WINDUP) {
      // 环爆：危险区填充 + 收缩环 + 逐发刻度
      const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_RING_WINDUP, 0, 1);
      g.fillStyle(0xb06bff, 0.06 + 0.05 * pulse).fillCircle(x, y, 200);
      g.lineStyle(4, 0xb06bff, 0.5 + 0.4 * pulse).strokeCircle(x, y, 200);
      g.lineStyle(2, 0xffffff, 0.75).strokeCircle(x, y, 200 - 160 * k);
      for (let i = 0; i < BOSS_RING_COUNT; i++) {
        const a = (i / BOSS_RING_COUNT) * Math.PI * 2 + now * 0.0006;
        g.lineStyle(3, 0xb06bff, 0.35 + 0.35 * pulse);
        g.lineBetween(
          x + Math.cos(a) * 178,
          y + Math.sin(a) * 178,
          x + Math.cos(a) * 206,
          y + Math.sin(a) * 206
        );
      }
    } else if (e.bossSkill === BS.FAN_WINDUP) {
      // 扇形：填充预警锥 + 三条边界射线
      const p = playerPos();
      const a = Math.atan2(p.y - y, p.x - x);
      const radius = 440;
      g.fillStyle(0x4fc3ff, 0.07 + 0.05 * pulse);
      for (let i = 0; i < 8; i++) {
        const a0 = a - 0.6 + (i / 8) * 1.2;
        const a1 = a - 0.6 + ((i + 1) / 8) * 1.2;
        g.fillTriangle(
          x,
          y,
          x + Math.cos(a0) * radius,
          y + Math.sin(a0) * radius,
          x + Math.cos(a1) * radius,
          y + Math.sin(a1) * radius
        );
      }
      g.lineStyle(3, 0x4fc3ff, 0.55 + 0.35 * pulse);
      g.lineBetween(x, y, x + Math.cos(a - 0.6) * radius, y + Math.sin(a - 0.6) * radius);
      g.lineBetween(x, y, x + Math.cos(a + 0.6) * radius, y + Math.sin(a + 0.6) * radius);
      g.lineBetween(x, y, x + Math.cos(a) * radius, y + Math.sin(a) * radius);
    } else if (e.bossSkill === BS.PHANTOM_WINDUP) {
      // 幻影合击：三个幻影站位 + 朝玩家的瞄准线，读招时就能规划走位
      const p = playerPos();
      const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_PHANTOM_WINDUP, 0, 1);
      for (const pt of e.phantomPts) {
        const a = Math.atan2(p.y - pt.y, p.x - pt.x);
        g.lineStyle(3, 0x6bd6ff, 0.2 + 0.35 * k);
        g.lineBetween(pt.x, pt.y, pt.x + Math.cos(a) * 420, pt.y + Math.sin(a) * 420);
        g.fillStyle(0x6bd6ff, 0.12 + 0.12 * pulse).fillCircle(pt.x, pt.y, 26);
        g.lineStyle(3, 0x6bd6ff, 0.5 + 0.4 * pulse).strokeCircle(pt.x, pt.y, 26 + 8 * k);
      }
    } else if (e.bossSkill === BS.TWIN_WINDUP) {
      // 双生幻影：本体周围浮现两个交叠的虚影环，提示分身即将出现
      const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_TWIN_WINDUP, 0, 1);
      g.lineStyle(3, 0xff5d8f, 0.25 + 0.4 * pulse).strokeCircle(x, y, 90 - 40 * k);
      g.lineStyle(2, 0x8fa8ff, 0.2 + 0.3 * pulse).strokeCircle(x, y, 110 - 30 * k);
    } else if (e.bossSkill === BS.SOUL_WINDUP) {
      // 追魂光球：绕本体旋转的六点，提示即将成圈射出
      const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_SOUL_WINDUP, 0, 1);
      for (let i = 0; i < BOSS_SOUL_COUNT; i++) {
        const a = (i / BOSS_SOUL_COUNT) * Math.PI * 2 + now * 0.004;
        g.fillStyle(0xc04dff, 0.45 + 0.4 * pulse).fillCircle(
          x + Math.cos(a) * (40 + 50 * k),
          y + Math.sin(a) * (40 + 50 * k),
          6
        );
      }
      g.lineStyle(2, 0xc04dff, 0.35 + 0.35 * pulse).strokeCircle(x, y, 60 + 20 * k);
    } else if (BOSS_TERRAIN_EVENT[e.bossSkill] !== undefined) {
      // 地形大招：本体脚下扩张的地形色警示圈，真正落点由地形事件自带预警负责
      const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_TERRAIN_WINDUP, 0, 1);
      const color = BOSS_SKILL_TINT[e.bossSkill] ?? 0xff8a5c;
      g.lineStyle(4, color, 0.4 + 0.45 * pulse).strokeCircle(x, y, 60 + 90 * k);
      g.fillStyle(color, 0.05 + 0.05 * pulse).fillCircle(x, y, 60 + 90 * k);
    } else if (e.bossSkill === BS.RIFT_WINDUP) {
      // 裂隙起手：本体脚下快速收缩的警示圈
      const k = Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_RIFT_WINDUP, 0, 1);
      g.lineStyle(3, 0xff7a45, pulse).strokeCircle(x, y, 96 - 56 * k);
    } else if (e.bossSkill === BS.SWEEP_WINDUP || e.bossSkill === BS.SWEEP) {
      // 旋光扫射：前摇画虚线辐条，持续期间画分段光束（亮段命中、暗段安全）
      const active = e.bossSkill === BS.SWEEP;
      const angle = e.sweepAngle + e.sweepDir * BOSS_SWEEP_SPEED * (active ? BOSS_SWEEP_TIME - e.bossSkillT : 0);
      const k = active ? 1 : Phaser.Math.Clamp(1 - e.bossSkillT / BOSS_SWEEP_WINDUP, 0, 1);
      const alpha = active ? 1 : 0.35 + 0.45 * k;
      // 本体光环：前摇时收缩、输出时高频旋光，提示「力量源自这只首领」
      g.lineStyle(3, 0x9be7ff, (0.25 + 0.45 * k) * pulse).strokeCircle(x, y, 62);
      g.lineStyle(2, 0x4fc3ff, 0.18 + 0.25 * pulse).strokeCircle(x, y, 82 + 6 * Math.sin(now * 0.008));
      for (let i = 0; i < BOSS_SWEEP_BEAMS; i++) {
        const a = angle + (i / BOSS_SWEEP_BEAMS) * Math.PI * 2;
        drawSweepBeam(g, x, y, a, alpha, active, now * 0.014);
      }
    }

    // 双生幻影：换位前 0.45 秒在幻影落点画收缩警示圈
    if (e.twinT > 0 && e.twinSwitch && e.twinT <= BOSS_TWIN_WARN) {
      const k = Phaser.Math.Clamp(1 - e.twinT / BOSS_TWIN_WARN, 0, 1);
      g.fillStyle(0xff5d8f, 0.1 + 0.12 * pulse).fillCircle(e.twinX, e.twinY, 110);
      g.lineStyle(4, 0xff5d8f, 0.5 + 0.4 * pulse).strokeCircle(
        e.twinX,
        e.twinY,
        110 * (1 - k) + 30
      );
    }
  }
}

/** 精英词缀光环：同色呼吸圈 + 三点环绕，扫一眼就能区分白板与带词缀 */
function drawAffixTelegraphs(
  g: Phaser.GameObjects.Graphics,
  now: number,
  pulse: number,
  view: Phaser.Geom.Rectangle,
  enemies: readonly Enemy[],
  playerPos: () => { x: number; y: number }
): void {
  for (const e of enemies) {
    const affix = e.affix ? AFFIX_BY_ID.get(e.affix) : undefined;
    if (!affix) continue;
    if (
      e.x < view.x - 60 ||
      e.x > view.right + 60 ||
      e.y < view.y - 60 ||
      e.y > view.bottom + 60
    ) {
      continue;
    }
    const r = e.radius + 13;
    g.lineStyle(2, affix.color, 0.22 + 0.18 * pulse).strokeCircle(e.x, e.y, r);
    for (let i = 0; i < 3; i++) {
      const a = now * 0.0032 + (i / 3) * Math.PI * 2;
      g.fillStyle(affix.color, 0.5 + 0.3 * pulse).fillCircle(
        e.x + Math.cos(a) * r,
        e.y + Math.sin(a) * r,
        3.2
      );
    }
    // 迅捷前摇：朝锁定方向画一条冲刺轨迹，提示该往哪边闪
    if (affix.id === 'swift' && e.windupT > 0) {
      const pp = playerPos();
      const a = Math.atan2(pp.y - e.y, pp.x - e.x);
      const k = Phaser.Math.Clamp(1 - e.windupT / affix.dashWindup, 0, 1);
      g.lineStyle(5, affix.color, 0.18 + 0.4 * k);
      g.lineBetween(e.x, e.y, e.x + Math.cos(a) * 260, e.y + Math.sin(a) * 260);
    }
  }
}

/** 危险区预警：落点填充 + 收缩环 + 十字准星，陨石额外画出拖尾 */
function drawHazardTelegraphs(
  g: Phaser.GameObjects.Graphics,
  pulse: number,
  hazards: readonly BossHazard[]
): void {
  for (const h of hazards) {
    if (h.kind === 'lightning') {
      drawLightningHazard(g, h, pulse);
      continue;
    }
    if (h.kind === 'flame' || h.kind === 'lava') {
      drawBeamHazard(g, h, pulse);
      continue;
    }
    if (h.kind === 'poison') {
      drawPoisonHazard(g, h, pulse);
      continue;
    }
    if (h.kind === 'boulder') {
      drawBoulderHazard(g, h, pulse);
      continue;
    }
    const k = Phaser.Math.Clamp(1 - h.t / h.delay, 0, 1);
    g.fillStyle(h.color, 0.1 + 0.1 * pulse).fillCircle(h.x, h.y, h.radius);
    g.lineStyle(4, h.color, 0.5 + 0.4 * pulse).strokeCircle(h.x, h.y, h.radius);
    g.lineStyle(2, HAZARD_STYLE.ring, 0.8).strokeCircle(h.x, h.y, h.radius * (1 - k) + 6);
    const cross = h.radius * 0.42;
    g.lineStyle(2, 0xffe8e8, 0.6 + 0.3 * pulse);
    g.lineBetween(h.x - cross, h.y, h.x + cross, h.y);
    g.lineBetween(h.x, h.y - cross, h.x, h.y + cross);
    // 陨石：右上方斜插进来，拖尾随倒计时收拢，落地瞬间最亮
    if (h.meteor) {
      const d = (1 - k) * 300 + 26;
      const hx = h.x + d * 0.5;
      const hy = h.y - d * 0.87;
      g.lineStyle(7, h.color, 0.12 + 0.32 * k);
      g.lineBetween(hx + 15, hy - 26, hx, hy);
      g.fillStyle(0xfff1e6, 0.55 + 0.45 * k).fillCircle(hx, hy, 6 + 4 * k);
      g.lineStyle(2, h.color, 0.4 + 0.4 * k).strokeCircle(hx, hy, 12 + 6 * k);
    }
  }
}

/** 落雷：地面雷圈 + 固定的折线闪电，越接近落点越亮 */
function drawLightningHazard(g: Phaser.GameObjects.Graphics, h: BossHazard, pulse: number): void {
  const k = Phaser.Math.Clamp(1 - h.t / h.delay, 0, 1);
  g.fillStyle(h.color, 0.08 + 0.12 * pulse).fillCircle(h.x, h.y, h.radius);
  g.lineStyle(4, h.color, 0.45 + 0.4 * pulse).strokeCircle(h.x, h.y, h.radius);
  g.lineStyle(2, HAZARD_STYLE.ring, 0.65 + 0.25 * k).strokeCircle(h.x, h.y, h.radius * (1 - k) + 6);
  // 固定折线避免每帧随机抖动；从目标上方劈到圆心
  const top = h.y - h.radius - 120;
  g.lineStyle(4, h.color, 0.3 + 0.6 * k);
  g.beginPath();
  g.moveTo(h.x + 18, top);
  g.lineTo(h.x + 22, top + 30);
  g.lineTo(h.x - 18, top + 60);
  g.lineTo(h.x + 14, top + 90);
  g.lineTo(h.x - 8, top + 120);
  g.lineTo(h.x, h.y);
  g.strokePath();
  g.lineStyle(1.5, HAZARD_STYLE.ring, 0.3 + 0.5 * k);
  g.strokeCircle(h.x, h.y, h.radius * 0.35);
}

/** 毒雾：多层半透明圆模拟扩散，预警画外圈与收缩环，激活后加毒泡 */
function drawPoisonHazard(g: Phaser.GameObjects.Graphics, h: BossHazard, pulse: number): void {
  const active = h.t <= (h.duration ?? 0);
  const k = Phaser.Math.Clamp(1 - h.t / h.delay, 0, 1);
  if (!active) {
    g.fillStyle(h.color, 0.05 + 0.05 * pulse).fillCircle(h.x, h.y, h.radius);
    g.lineStyle(3, h.color, 0.45 + 0.35 * pulse).strokeCircle(h.x, h.y, h.radius);
    g.lineStyle(2, HAZARD_STYLE.ring, 0.6 + 0.25 * pulse).strokeCircle(
      h.x,
      h.y,
      h.radius * (1 - k) + 6
    );
    return;
  }
  g.fillStyle(h.color, 0.16 + 0.1 * pulse).fillCircle(h.x, h.y, h.radius);
  g.fillStyle(h.color, 0.12 + 0.08 * pulse).fillCircle(h.x, h.y, h.radius * 0.62);
  g.lineStyle(3, h.color, 0.4 + 0.25 * pulse).strokeCircle(h.x, h.y, h.radius);
  // 固定位置的毒泡：颜色跟随危险区配色，火焰兽熔渣复用同一形态
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + h.x * 0.01;
    const rr = h.radius * (0.3 + 0.12 * ((i * 37) % 5));
    const cx = h.x + Math.cos(a) * rr;
    const cy = h.y + Math.sin(a) * rr;
    g.fillStyle(h.color, 0.16 + 0.1 * pulse).fillCircle(cx, cy, h.radius * 0.16);
  }
}

/** 滚石：预警期画路径光带与落点圈，滚动阶段画厚边石块与旋转裂纹 */
function drawBoulderHazard(g: Phaser.GameObjects.Graphics, h: BossHazard, pulse: number): void {
  const r = h.radius;
  const vx = h.vx ?? 0;
  const vy = h.vy ?? 0;
  const speed = Math.hypot(vx, vy) || 1;
  const dx = vx / speed;
  const dy = vy / speed;
  if ((h.warnT ?? 0) > 0) {
    const k = Phaser.Math.Clamp(1 - (h.warnT ?? 0) / (h.delay || 1), 0, 1);
    const len = 980;
    g.lineStyle(r * 1.5, h.color, 0.06 + 0.05 * pulse);
    g.lineBetween(h.x, h.y, h.x + dx * len, h.y + dy * len);
    g.lineStyle(3, h.color, 0.4 + 0.35 * pulse);
    g.lineBetween(h.x, h.y, h.x + dx * len, h.y + dy * len);
    g.fillStyle(h.color, 0.1 + 0.1 * pulse).fillCircle(h.x, h.y, r);
    g.lineStyle(4, h.color, 0.55 + 0.35 * pulse).strokeCircle(h.x, h.y, r);
    g.lineStyle(2, HAZARD_STYLE.ring, 0.7).strokeCircle(h.x, h.y, r * (1 - k) + 6);
    return;
  }
  // 滚动阶段：厚边石块 + 旋转裂纹 + 高光
  g.fillStyle(h.color, 0.92).fillCircle(h.x, h.y, r);
  g.lineStyle(4, HAZARD_STYLE.boulderStroke, 0.8).strokeCircle(h.x, h.y, r);
  g.lineStyle(2, HAZARD_STYLE.boulderStroke, 0.6);
  const spin = h.spin ?? 0;
  for (let i = 0; i < 3; i++) {
    const a = spin + (i / 3) * Math.PI * 2;
    g.lineBetween(
      h.x + Math.cos(a) * r * 0.2,
      h.y + Math.sin(a) * r * 0.2,
      h.x + Math.cos(a) * r * 0.85,
      h.y + Math.sin(a) * r * 0.85
    );
  }
  g.fillStyle(HAZARD_STYLE.boulderHighlight, 0.25).fillCircle(h.x - r * 0.3, h.y - r * 0.3, r * 0.28);
}

/** 地火喷口 / 熔岩火墙：预警画危险带与方向，激活后画亮芯 */
function drawBeamHazard(g: Phaser.GameObjects.Graphics, h: BossHazard, pulse: number): void {
  const angle = h.angle ?? 0;
  const length = h.length ?? 0;
  const width = h.width ?? 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const ex = h.x + cos * length;
  const ey = h.y + sin * length;
  const nx = -sin * width * 0.5;
  const ny = cos * width * 0.5;
  const active = h.t <= (h.duration ?? 0);
  // 危险带四边形；地火前摇用固定透明度，不呼吸闪烁
  const fillAlpha =
    h.kind === 'flame' && !active ? 0.11 : active ? 0.2 + 0.12 * pulse : 0.06 + 0.05 * pulse;
  g.fillStyle(h.color, fillAlpha);
  g.beginPath();
  g.moveTo(h.x + nx, h.y + ny);
  g.lineTo(ex + nx, ey + ny);
  g.lineTo(ex - nx, ey - ny);
  g.lineTo(h.x - nx, h.y - ny);
  g.closePath();
  g.fillPath();
  if (!active) {
    if (h.kind === 'flame') {
      // 地火前摇：稳定显示方向线、喷口圈与末端箭头
      g.lineStyle(3, h.color, 0.7).lineBetween(h.x, h.y, ex, ey);
      g.lineStyle(2, HAZARD_STYLE.ring, 0.8).strokeCircle(h.x, h.y, 9);
      const ax = ex - cos * 8;
      const ay = ey - sin * 8;
      g.lineStyle(3, h.color, 0.85);
      g.lineBetween(ex, ey, ax - sin * 9, ay + cos * 9);
      g.lineBetween(ex, ey, ax + sin * 9, ay - cos * 9);
      return;
    }
    // 预警：中心方向线 + 喷口圈 + 末端箭头
    g.lineStyle(3, h.color, 0.45 + 0.35 * pulse).lineBetween(h.x, h.y, ex, ey);
    g.lineStyle(2, HAZARD_STYLE.ring, 0.55 + 0.3 * pulse).strokeCircle(h.x, h.y, 9);
    return;
  }
  // 喷火：亮芯 + 根部光点
  g.fillStyle(HAZARD_STYLE.fireCore, 0.16 + 0.12 * pulse);
  g.beginPath();
  g.moveTo(h.x + nx * 0.45, h.y + ny * 0.45);
  g.lineTo(ex + nx * 0.45, ey + ny * 0.45);
  g.lineTo(ex - nx * 0.45, ey - ny * 0.45);
  g.lineTo(h.x - nx * 0.45, h.y - ny * 0.45);
  g.closePath();
  g.fillPath();
  g.lineStyle(4, h.color, 0.65 + 0.25 * pulse).lineBetween(h.x, h.y, ex, ey);
  if (h.kind === 'lava') {
    // 火墙：沿墙体加横向裂纹，和短火柱区分开
    g.lineStyle(2, HAZARD_STYLE.ember, 0.3 + 0.2 * pulse);
    for (let d = 40; d < length; d += 70) {
      const cx = h.x + cos * d;
      const cy = h.y + sin * d;
      g.lineBetween(cx + nx * 0.8, cy + ny * 0.8, cx - nx * 0.8, cy - ny * 0.8);
    }
  } else {
    g.fillStyle(HAZARD_STYLE.ember, 0.75 + 0.2 * pulse).fillCircle(h.x, h.y, 10);
  }
}

/** 事件波预警：合围收缩圈 / 落点脉冲圈 */
function drawEventTelegraph(
  g: Phaser.GameObjects.Graphics,
  pulse: number,
  pendingEvent: PendingEvent,
  playerPos: () => { x: number; y: number },
  scaleWidth: number,
  scaleHeight: number
): void {
  const p = playerPos();
  const color = EVENT_INFO[pendingEvent.kind].color;
  if (pendingEvent.kind === 'surround') {
    // 合围：整圈收缩提示，四面同时压上
    const r = Math.max(scaleWidth, scaleHeight) * 0.5 + 70;
    g.lineStyle(3, color, pulse).strokeCircle(p.x, p.y, r);
    g.lineStyle(1, color, pulse * 0.6).strokeCircle(p.x, p.y, r - 40);
  } else {
    // 宝箱 / 精英 / 补给：落点脉冲圈，与实际落点一致
    for (const m of pendingEvent.marks) {
      g.lineStyle(3, color, pulse).strokeCircle(m.x, m.y, 38);
      g.fillStyle(color, 0.08 + 0.1 * pulse).fillCircle(m.x, m.y, 38);
    }
  }
}

/** 扫射光束：亮段 110px / 暗段 70px，用分段线画出可卡位的缝隙 */
function drawSweepBeam(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  a: number,
  alpha: number,
  active: boolean,
  phase: number
): void {
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const step = BOSS_SWEEP_LIT + BOSS_SWEEP_DARK;
  let idx = 0;
  for (let d = 0; d < BOSS_SWEEP_LEN; d += step, idx++) {
    const end = Math.min(BOSS_SWEEP_LEN, d + BOSS_SWEEP_LIT);
    const x1 = x + cos * d;
    const y1 = y + sin * d;
    const x2 = x + cos * end;
    const y2 = y + sin * end;
    // 亮段沿长度方向流动的能量脉动，让光束看起来在「输出」而不是静止贴图
    const flick = 0.72 + 0.28 * Math.sin(phase - idx * 0.9);
    if (active) g.lineStyle(20, 0x4fc3ff, 0.12 * alpha * flick).lineBetween(x1, y1, x2, y2);
    g.lineStyle(
      active ? 6 : 2,
      active ? 0x9be7ff : 0x4fc3ff,
      (active ? 0.7 : 0.4) * alpha * flick
    );
    g.lineBetween(x1, y1, x2, y2);
    // 亮段中心加一颗白核，命中判定区域一眼可辨
    if (active) {
      g.fillStyle(0xffffff, 0.45 * alpha * flick).fillCircle((x1 + x2) / 2, (y1 + y2) / 2, 3.2);
    }
  }
}

/** 每帧重画血条：只画掉过血且屏幕内的敌人，避免几百个 Graphics 对象 */
export function drawEnemyBars(
  bars: Phaser.GameObjects.Graphics,
  view: Phaser.Geom.Rectangle,
  enemies: readonly Enemy[]
): void {
  bars.clear();
  for (const e of enemies) {
    // 满血怪不显示血条，只有掉过血的才画
    if (e.hp <= 0 || e.hp >= e.maxHp) continue;
    if (e.x < view.x - 40 || e.x > view.right + 40 || e.y < view.y - 40 || e.y > view.bottom + 40) {
      continue;
    }
    const w = Math.max(26, e.radius * 2.2);
    const h = e.kind === 'elite' ? 6 : 4;
    const x = e.x - w / 2;
    const y = e.y - e.radius - (e.kind === 'elite' ? 20 : 13);
    const ratio = Phaser.Math.Clamp(e.hp / e.maxHp, 0, 1);
    bars.fillStyle(0x0b1116, 0.8).fillRect(x - 1, y - 1, w + 2, h + 2);
    bars.fillStyle(0x24384a, 1).fillRect(x, y, w, h);
    // 带词缀的精英血条跟随词缀配色，一眼分辨它带了什么
    const affix = e.affix ? AFFIX_BY_ID.get(e.affix) : undefined;
    const color = affix?.color ?? (ratio > 0.6 ? 0x7bd88f : ratio > 0.3 ? 0xffd166 : 0xef6b6b);
    bars.fillStyle(color, 1).fillRect(x, y, w * ratio, h);
  }
}
