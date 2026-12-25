/**
 * 可切换的美术主题：
 * - candy：糖果卡通（默认）——浅奶油底、粗深描边、高饱和糖果色
 * - neon：柔和霓虹——保留原版暗色底与辉光，但去掉全屏闪白
 * - sticker：贴纸涂鸦——暖色渐变 + 半调网点，白色贴纸厚边与撞色偏移阴影
 * - pixel：像素街机——低分辨率贴图整倍放大 + 深色 CRT 底 + 扫描线
 * - random：随机——随机挑一套预设打底，整体旋转色相；刷新页面后重新随机
 */
import type { BackdropShape, BackdropSpec } from './backdrop';

export type ThemeId = 'candy' | 'neon' | 'sticker' | 'pixel' | 'random';

/** 贴图绘制用的数值调色板，交给 BootScene 的 Graphics 使用 */
export interface Palette {
  /** 统一描边色 */
  outline: number;
  /** 背景网格线与装饰点 */
  grid: number;
  gridAlpha: number;
  player: number;
  playerAccent: number;
  /** 腮红，0 表示不画 */
  cheek: number;
  slime: number;
  runner: number;
  tank: number;
  elite: number;
  eliteAccent: number;
  bomber: number;
  brute: number;
  brutePlate: number;
  /** 冲锋兽 */
  charger: number;
  /** 法师兽与它的慢速弹 */
  caster: number;
  /** 投弹兽与它的抛射落点 */
  mortar: number;
  /** 高威胁怪：裂空跃蛛 / 雷电兽 / 盾牌兽 / 追击兽 / 火焰兽 */
  pouncer: number;
  thunder: number;
  bulwark: number;
  stalker: number;
  flame: number;
  enemyBullet: number;
  enemyBulletHi: number;
  treasure: number;
  boss: number;
  bossAccent: number;
  dagger: number;
  daggerHi: number;
  bullet: number;
  fire: number;
  fireHi: number;
  blade: number;
  bladeHi: number;
  boomerang: number;
  boomerangHi: number;
  mine: number;
  mineAccent: number;
  mineCore: number;
  coin: number;
  coinHi: number;
  coinOutline: number;
  orb: number;
  orbHi: number;
  medkit: number;
  gem: number;
  gemHi: number;
  shard: number;
  shardHi: number;
  ring: number;
  eye: number;
}

/**
 * 武器攻击特效的固定配色：
 * 不参与启动色相漂移，也不随随机主题旋转色相，
 * 保证每次启动、每套皮肤下的弹体、拖尾、爆炸与命中特效颜色一致。
 * 各武器使用独立色相：飞刀金、飞镖珊瑚、火球橙红、刀刃银白、回旋镖青柠、
 * 地雷钢灰 + 红芯、无人机天蓝、导弹钢灰 + 琥珀尾焰。
 */
/** 全局字体：缝合像素字体 12px（OFL-1.1），与 style.css 的 @font-face 同名 */
export const UI_FONT = '"Fusion Pixel", "PingFang SC", system-ui, sans-serif';

export const WEAPON_FX = {
  outline: 0x22323d,
  dagger: 0xffd166,
  daggerHi: 0xfff3c4,
  bullet: 0xffd166,
  shuriken: 0xff8a5c,
  shurikenHi: 0xffd0a0,
  fire: 0xff5a1f,
  fireHi: 0xffe14d,
  blade: 0xf2ffff,
  bladeHi: 0x5cffe8,
  boomerang: 0xaaff5c,
  boomerangHi: 0xeeffb0,
  mine: 0x2f3d4a,
  mineSteel: 0x9fb4c8,
  mineAccent: 0xffc04d,
  mineCore: 0xff4d4d,
  /** 闪电末端爆裂：紫电三层，与火球 / 地雷的爆炸色明确区分 */
  volt: 0x9d5cff,
  voltHi: 0xc4a2ff,
  voltDeep: 0x6b2bff,
  /** 冰霜新星：冰蓝主色 + 冰白高光 + 深冰蓝轮廓 + 冰面淡蓝，主脉冲与回响共用 */
  frost: 0x8fdcff,
  frostHi: 0xf4fbff,
  frostDeep: 0x2f6bd8,
  frostField: 0x63c4ff,
  drone: 0x54c7ff,
  droneHi: 0xd6f2ff,
  missile: 0x9fb4c8,
  missileHi: 0xffc04d,
  /** 绞肉漩涡：旋涡青绿与高亮色，与冰霜的冰蓝区分开 */
  vortex: 0x39f0c8,
  vortexHi: 0xd6fff4,
  /** 破城重弩：重钢弩箭的暗钢与箭头高光 */
  ballista: 0x6b7f95,
  ballistaHi: 0xffe9a8,
  /** 机关枪：枪口金橙弹体 + 白热弹芯，与琥珀地雷 / 珊瑚飞镖的暖色阶区分 */
  mg: 0xffb43c,
  mgHi: 0xfff3d1,
  /** 武器命中 / 伤害反馈的固定色，不随主题彩纸色板随机 */
  damage: 0xffd166,
  critSpark: 0xffd166,
  /** 击杀彩纸的固定三色，保证每套主题下的战斗反馈颜色一致且都够醒目 */
  killSparks: [0xffb020, 0xff6a3d, 0x2f9fff],
  explodeSpark: 0xffb066,
  /** 弹道拖尾：同族武器按色相拉开，暖色（金 / 珊瑚 / 琥珀）留给物理投射物，
   *  导弹改玫瑰红、重弩改钢青，避免弹道在怪群里混成一片橙色 */
  trailDagger: 0xffcf4d,
  trailShuriken: 0xff7a4d,
  trailFire: 0xff7a33,
  trailMissile: 0xff5470,
  trailBoomerang: 0xaaff5c,
  trailDrone: 0xa7e3ff,
  trailMine: 0xff8a50,
  trailBallista: 0x9fb8d0,
  trailMg: 0xffc84d,
  trailDefault: 0x9fe8ff,
} as const;

export interface ThemeDef {
  id: ThemeId;
  /** 中文短名，挂在 HUD 按钮上 */
  name: string;
  /** 相机与页面底色 */
  bg: string;
  /** 背景层规格：纯色底之上的曲线 / 淡色块 / 小装饰 */
  backdrop: BackdropSpec;
  /** 飘字描边色 */
  textStroke: string;
  /** 霓虹主题用加色混合做辉光；糖果主题用普通混合，避免浅色底图泛白 */
  addBlend: boolean;
  /** 贴纸主题：生成贴图后自动补白色厚边与撞色投影 */
  sticker: boolean;
  /** 像素主题：贴图生成后降采样再整倍放大，得到硬边像素块 */
  pixel?: boolean;
  /** 飘字字体：与 DOM 界面共用同一套像素字体，保证局内外观一致 */
  font?: string;
  /** 浅色主题：飘字换成深色填充 */
  darkText: boolean;
  /** 本次启动累计的色相漂移角度，贴纸投影等附属色跟随它旋转 */
  hueShift?: number;
  /** 命中 / 击杀彩纸颜色 */
  sparks: number[];
  palette: Palette;
}

/**
 * 各主题背景：像一幅能无缝平铺的抽象画——
 * 远层铺不透明底色 + 大面积水彩 / 星云 / 拼贴 / 像素块，
 * 近景层透明只留笔触、流体、网点、飞溅与星点，两层异速滚动形成纵深。
 * 坐标写在 512 规格空间里，颜色压到与底色通道差 ≤ 40，保证画面丰富但不抢弹幕。
 */
const CANDY_BACKDROP: BackdropSpec = {
  // 水彩纸：细颗粒 + 亚麻织纹 + 纸纤维
  atmosphere: { grain: 0.55, weave: 0.34, fibers: 36, seed: 11 },
  far: [
    // 大面积水彩晕染：蜜桃粉 / 晴空蓝 / 柠檬黄 / 薰衣草紫，叠出通透底色
    {
      kind: 'wash',
      cx: 104,
      cy: 86,
      rx: 250,
      ry: 208,
      rot: -18,
      color: 0xff6fa8,
      color2: 0xffb347,
      alpha: 0.22,
      bloom: 0.36,
    },
    {
      kind: 'wash',
      cx: 420,
      cy: 408,
      rx: 262,
      ry: 220,
      rot: 22,
      color: 0x6fd1e8,
      color2: 0xb79bff,
      alpha: 0.23,
      bloom: 0.32,
    },
    { kind: 'wash', cx: 386, cy: 108, rx: 168, ry: 134, rot: 28, color: 0xffd15c, color2: 0xff8fb8, alpha: 0.2 },
    { kind: 'wash', cx: 132, cy: 404, rx: 196, ry: 168, rot: -24, color: 0xb79bff, color2: 0x6fd1e8, alpha: 0.28 },
    { kind: 'wash', cx: 256, cy: 262, rx: 132, ry: 104, rot: 10, color: 0x7fe3c4, alpha: 0.2 },
    // 流体大理石纹：两道宽飘带横穿画面
    {
      kind: 'flow',
      x: 250,
      y: 258,
      len: 430,
      angle: -20,
      amp: 34,
      waves: 1.25,
      phase: 0.4,
      width: 66,
      color: 0xff8fb8,
      color2: 0xffd15c,
      alpha: 0.24,
    },
    {
      kind: 'flow',
      x: 220,
      y: 176,
      len: 340,
      angle: 16,
      amp: 24,
      waves: 1.1,
      phase: 1.8,
      width: 42,
      color: 0x8fdcf2,
      color2: 0xb79bff,
      alpha: 0.22,
    },
    // 细波浪线：像水彩笔随手勾的线
    { kind: 'wave', y: 138, amp: 18, period: 280, phase: 0.3, color: 0xff6fa8, alpha: 0.16, width: 3 },
    { kind: 'wave', y: 304, amp: 22, period: 320, phase: 1.2, color: 0x5ac8e8, alpha: 0.16, width: 2.6 },
    { kind: 'wave', y: 402, amp: 14, period: 214, phase: 2.2, color: 0xb79bff, alpha: 0.16, width: 2.4 },
  ],
  near: [
    // 近景薄涂与亮色光斑
    { kind: 'wash', cx: 78, cy: 302, rx: 118, ry: 96, color: 0xffc93c, alpha: 0.16, bloom: 0.3 },
    { kind: 'wash', cx: 432, cy: 212, rx: 108, ry: 92, color: 0x5ac8e8, alpha: 0.16, bloom: 0.3 },
    // 细流体纹：更小更亮的两道大理石丝
    {
      kind: 'flow',
      x: 306,
      y: 386,
      len: 272,
      angle: -16,
      amp: 20,
      waves: 1.35,
      phase: 0.9,
      width: 28,
      color: 0xff9cc2,
      color2: 0x9fe3f2,
      alpha: 0.28,
    },
    {
      kind: 'flow',
      x: 118,
      y: 138,
      len: 232,
      angle: 24,
      amp: 18,
      waves: 1.2,
      phase: 2.4,
      width: 22,
      color: 0xe3c7ff,
      color2: 0x9fe3f2,
      alpha: 0.28,
    },
    // 水粉笔触：宽笔扫过 + 亮色收笔
    {
      kind: 'stroke',
      x0: 38,
      y0: 236,
      c1x: 130,
      c1y: 150,
      c2x: 232,
      c2y: 330,
      x1: 330,
      y1: 214,
      width: 30,
      color: 0xff8fb8,
      color2: 0xffd15c,
      alpha: 0.2,
      dry: 0.55,
      seed: 3,
    },
    {
      kind: 'stroke',
      x0: 240,
      y0: 438,
      c1x: 320,
      c1y: 360,
      c2x: 400,
      c2y: 430,
      x1: 478,
      y1: 346,
      width: 22,
      color: 0x7fd8ee,
      color2: 0xb79bff,
      alpha: 0.24,
      dry: 0.5,
      seed: 5,
    },
    {
      kind: 'stroke',
      x0: 336,
      y0: 74,
      c1x: 392,
      c1y: 52,
      c2x: 436,
      c2y: 90,
      x1: 482,
      y1: 62,
      width: 12,
      color: 0xffd15c,
      color2: 0xff8fb8,
      alpha: 0.24,
      dry: 0.35,
      seed: 8,
    },
    {
      kind: 'stroke',
      x0: 54,
      y0: 446,
      c1x: 68,
      c1y: 420,
      c2x: 86,
      c2y: 412,
      x1: 102,
      y1: 396,
      width: 4.5,
      color: 0xff6fa8,
      alpha: 0.26,
      dry: 0.15,
      seed: 9,
    },
    // 剪纸色块：白边 + 轻投影，像马蒂斯剪贴
    {
      kind: 'shard',
      points: [
        [352, 252],
        [386, 236],
        [416, 250],
        [424, 276],
        [398, 292],
        [362, 284],
      ],
      color: 0x7fd8ee,
      alpha: 0.24,
      edge: 0xffffff,
      edgeAlpha: 0.5,
      edgeWidth: 3,
      shadow: 0.05,
    },
    {
      kind: 'shard',
      points: [
        [150, 56],
        [178, 44],
        [200, 62],
        [188, 88],
        [160, 92],
        [140, 76],
      ],
      color: 0xff8fb8,
      alpha: 0.2,
      edge: 0xffffff,
      edgeAlpha: 0.5,
      edgeWidth: 2.6,
      shadow: 0.04,
    },
    {
      kind: 'shard',
      points: [
        [240, 300],
        [276, 286],
        [296, 306],
        [282, 336],
        [252, 338],
        [232, 320],
      ],
      color: 0xffd15c,
      alpha: 0.22,
      edge: 0xffffff,
      edgeAlpha: 0.5,
      edgeWidth: 2.6,
      shadow: 0.04,
    },
    // 颜料飞溅与金粉星点
    {
      kind: 'splatter',
      cx: 420,
      cy: 56,
      r: 34,
      count: 14,
      color: 0xff6fa8,
      alpha: 0.22,
      angle: -20,
      spread: 0.25,
      seed: 13,
    },
    { kind: 'splatter', cx: 62, cy: 176, r: 26, count: 10, color: 0x5ac8e8, alpha: 0.2, spread: 0.1, seed: 17 },
    { kind: 'dot', x: 52, y: 148, r: 3.2, color: 0xff6fa8, alpha: 0.24 },
    { kind: 'dot', x: 168, y: 62, r: 2.6, color: 0x5ac8e8, alpha: 0.2 },
    { kind: 'dot', x: 292, y: 132, r: 3.6, color: 0xffc93c, alpha: 0.2 },
    { kind: 'dot', x: 372, y: 274, r: 2.8, color: 0xff6fa8, alpha: 0.24 },
    { kind: 'dot', x: 88, y: 292, r: 3.4, color: 0x5ac8e8, alpha: 0.2 },
    { kind: 'dot', x: 232, y: 396, r: 3, color: 0xffc93c, alpha: 0.2 },
    { kind: 'dot', x: 448, y: 168, r: 2.4, color: 0xb79bff, alpha: 0.28 },
    { kind: 'dot', x: 320, y: 448, r: 3.2, color: 0x7fd8ee, alpha: 0.22 },
    { kind: 'star', x: 246, y: 196, r: 7, color: 0xff6fa8, alpha: 0.24 },
    { kind: 'star', x: 414, y: 344, r: 6, color: 0x7fd8ee, alpha: 0.24 },
    { kind: 'star', x: 148, y: 468, r: 5, color: 0xffd15c, alpha: 0.24 },
  ],
};

const NEON_BACKDROP: BackdropSpec = {
  // 暗色胶片：细颗粒 + 极轻织纹 + 星尘纤维
  atmosphere: { grain: 0.34, weave: 0.12, fibers: 26, seed: 23 },
  far: [
    // 深空星云：靛蓝 / 暗青 / 紫罗兰大块晕染，硬度略高像发光色团
    {
      kind: 'wash',
      cx: 138,
      cy: 118,
      rx: 258,
      ry: 198,
      rot: -20,
      color: 0x142c44,
      color2: 0x163448,
      alpha: 0.8,
      hardness: 0.15,
    },
    {
      kind: 'wash',
      cx: 418,
      cy: 392,
      rx: 280,
      ry: 226,
      rot: 24,
      color: 0x1f2a55,
      color2: 0x242858,
      alpha: 0.6,
      hardness: 0.1,
    },
    {
      kind: 'wash',
      cx: 286,
      cy: 168,
      rx: 190,
      ry: 118,
      rot: -24,
      color: 0x11505a,
      color2: 0x154858,
      alpha: 0.55,
      hardness: 0.1,
    },
    {
      kind: 'wash',
      cx: 112,
      cy: 404,
      rx: 196,
      ry: 138,
      rot: 20,
      color: 0x3e2358,
      color2: 0x2a2454,
      alpha: 0.45,
      hardness: 0.1,
    },
    // 极光带：半透明宽波 + 细波
    { kind: 'wave', y: 176, amp: 44, period: 430, phase: 0.4, color: 0x2c8fa3, alpha: 0.22, width: 32 },
    { kind: 'wave', y: 246, amp: 30, period: 326, phase: 1.6, color: 0x5a4fb0, alpha: 0.2, width: 24 },
    { kind: 'wave', y: 118, amp: 34, period: 512, phase: 2.6, color: 0x1f7a8a, alpha: 0.25, width: 44 },
  ],
  near: [
    // 极光流体飘带
    {
      kind: 'flow',
      x: 262,
      y: 148,
      len: 348,
      angle: -18,
      amp: 26,
      waves: 1.35,
      phase: 0.6,
      width: 74,
      color: 0x2f8fa8,
      color2: 0x4f45a8,
      alpha: 0.25,
    },
    {
      kind: 'flow',
      x: 206,
      y: 302,
      len: 420,
      angle: 12,
      amp: 34,
      waves: 1.15,
      phase: 2.1,
      width: 90,
      color: 0x394fae,
      color2: 0x2b8a9a,
      alpha: 0.2,
    },
    // 亮核光晕
    { kind: 'wash', cx: 284, cy: 152, rx: 120, ry: 64, rot: -22, color: 0x7cf9ff, alpha: 0.1, bloom: 0.2 },
    { kind: 'wash', cx: 388, cy: 312, rx: 104, ry: 74, rot: 18, color: 0x9d6bff, alpha: 0.1, bloom: 0.2 },
    // 发光笔触（带干笔飞白）
    {
      kind: 'stroke',
      x0: 52,
      y0: 214,
      c1x: 168,
      c1y: 118,
      c2x: 318,
      c2y: 264,
      x1: 468,
      y1: 152,
      width: 12,
      color: 0x7cf9ff,
      alpha: 0.16,
      dry: 0.65,
      seed: 2,
    },
    {
      kind: 'stroke',
      x0: 74,
      y0: 404,
      c1x: 180,
      c1y: 360,
      c2x: 320,
      c2y: 330,
      x1: 436,
      y1: 336,
      width: 16,
      color: 0x9d6bff,
      alpha: 0.14,
      dry: 0.55,
      seed: 4,
    },
    {
      kind: 'stroke',
      x0: 300,
      y0: 468,
      c1x: 350,
      c1y: 420,
      c2x: 410,
      c2y: 440,
      x1: 464,
      y1: 404,
      width: 7,
      color: 0xffd166,
      alpha: 0.15,
      dry: 0.3,
      seed: 6,
    },
    {
      kind: 'stroke',
      x0: 44,
      y0: 96,
      c1x: 90,
      c1y: 60,
      c2x: 140,
      c2y: 84,
      x1: 178,
      y1: 54,
      width: 6,
      color: 0xffd166,
      alpha: 0.13,
      dry: 0.3,
      seed: 9,
    },
    // 星轨弧线与轨道环
    { kind: 'arc', cx: 36, cy: 486, r: 232, from: -114, to: -16, color: 0x7cf9ff, alpha: 0.13, width: 1.6, dash: 12 },
    { kind: 'arc', cx: 36, cy: 486, r: 274, from: -104, to: -28, color: 0x9d6bff, alpha: 0.12, width: 1.4, dash: 0 },
    { kind: 'arc', cx: 430, cy: 76, r: 136, from: 24, to: 152, color: 0x7cf9ff, alpha: 0.12, width: 1.5, dash: 0 },
    { kind: 'ring', cx: 372, cy: 150, r: 34, color: 0xffd166, alpha: 0.15, width: 1.8 },
    { kind: 'ring', cx: 372, cy: 150, r: 68, color: 0x7cf9ff, alpha: 0.11, width: 1.5 },
    { kind: 'ring', cx: 372, cy: 150, r: 102, color: 0x9d6bff, alpha: 0.09, width: 1.4 },
    // 星尘飞溅与星点
    {
      kind: 'splatter',
      cx: 116,
      cy: 318,
      r: 56,
      count: 26,
      color: 0x7cf9ff,
      alpha: 0.1,
      spread: 0.35,
      angle: -30,
      seed: 21,
    },
    {
      kind: 'splatter',
      cx: 392,
      cy: 300,
      r: 48,
      count: 18,
      color: 0x9d6bff,
      alpha: 0.12,
      spread: 0.25,
      angle: 40,
      seed: 27,
    },
    { kind: 'dot', x: 60, y: 396, r: 2.2, color: 0x7cf9ff, alpha: 0.14 },
    { kind: 'dot', x: 148, y: 84, r: 2.6, color: 0x7cf9ff, alpha: 0.14 },
    { kind: 'dot', x: 236, y: 320, r: 2, color: 0x9d6bff, alpha: 0.12 },
    { kind: 'dot', x: 296, y: 56, r: 2.4, color: 0x7cf9ff, alpha: 0.14 },
    { kind: 'dot', x: 424, y: 300, r: 2.2, color: 0x9d6bff, alpha: 0.12 },
    { kind: 'dot', x: 472, y: 180, r: 2.6, color: 0x7cf9ff, alpha: 0.12 },
    { kind: 'dot', x: 380, y: 452, r: 2, color: 0xffd166, alpha: 0.12 },
    { kind: 'dot', x: 200, y: 456, r: 2.4, color: 0x9d6bff, alpha: 0.11 },
    { kind: 'star', x: 96, y: 250, r: 6, color: 0x7cf9ff, alpha: 0.15 },
    { kind: 'star', x: 300, y: 96, r: 5, color: 0xffd166, alpha: 0.13 },
    { kind: 'star', x: 456, y: 344, r: 6, color: 0x9d6bff, alpha: 0.12 },
  ],
};

const STICKER_BACKDROP: BackdropSpec = {
  // 丝网印刷纸：颗粒 + 轻微织纹 + 短纤维
  atmosphere: { grain: 0.42, weave: 0.1, fibers: 18, seed: 31 },
  far: [
    // Risograph 油墨底色：柠檬黄 / 天蓝 / 亮粉 / 紫，叠出撞色底
    { kind: 'wash', cx: 96, cy: 76, rx: 230, ry: 190, rot: -18, color: 0xffcf5c, color2: 0xffd166, alpha: 0.42 },
    { kind: 'wash', cx: 414, cy: 400, rx: 252, ry: 214, rot: 24, color: 0x49c3f0, color2: 0x9b7bff, alpha: 0.2 },
    { kind: 'wash', cx: 392, cy: 92, rx: 160, ry: 126, rot: 22, color: 0xff5d8f, color2: 0xffcf5c, alpha: 0.34 },
    { kind: 'wash', cx: 118, cy: 404, rx: 190, ry: 156, rot: -22, color: 0x9b7bff, color2: 0x49c3f0, alpha: 0.2 },
    // 半调网点：奶油色与深墨两片旋转网点，做印刷渐变
    {
      kind: 'halftone',
      x: 268,
      y: 58,
      w: 224,
      h: 180,
      gap: 13,
      r: 5.6,
      color: 0xfff0d8,
      alpha: 0.26,
      angle: 35,
      rot: 18,
    },
    {
      kind: 'halftone',
      x: 22,
      y: 250,
      w: 204,
      h: 216,
      gap: 11,
      r: 4.6,
      color: 0x241227,
      alpha: 0.15,
      angle: -20,
      rot: -14,
    },
    // 撕纸拼贴大色块：奶油 / 柠檬黄 / 湖蓝，带深墨描边与轻投影
    {
      kind: 'shard',
      points: [
        [40, 180],
        [108, 142],
        [190, 158],
        [214, 208],
        [176, 248],
        [92, 240],
        [42, 226],
      ],
      color: 0xfff0d8,
      alpha: 0.24,
      edge: 0x241227,
      edgeAlpha: 0.14,
      edgeWidth: 2.5,
      shadow: 0.07,
    },
    {
      kind: 'shard',
      points: [
        [356, 368],
        [430, 342],
        [486, 380],
        [474, 436],
        [408, 458],
        [350, 424],
      ],
      color: 0xffcf5c,
      alpha: 0.42,
      edge: 0x241227,
      edgeAlpha: 0.14,
      edgeWidth: 2.5,
      shadow: 0.07,
    },
    {
      kind: 'shard',
      points: [
        [430, 170],
        [494, 206],
        [456, 260],
        [412, 224],
      ],
      color: 0x49c3f0,
      alpha: 0.2,
      edge: 0x241227,
      edgeAlpha: 0.14,
      edgeWidth: 2.2,
      shadow: 0.06,
    },
    // 马克笔波浪线
    { kind: 'wave', y: 150, amp: 26, period: 300, phase: 0.3, color: 0x241227, alpha: 0.15, width: 7 },
    { kind: 'wave', y: 300, amp: 18, period: 220, phase: 1.5, color: 0xfff0d8, alpha: 0.24, width: 5 },
    { kind: 'wave', y: 406, amp: 22, period: 340, phase: 2.4, color: 0x241227, alpha: 0.12, width: 5 },
    // 手账涂鸦弧线、虚线圈
    { kind: 'arc', cx: 470, cy: 470, r: 170, from: -150, to: -30, color: 0x241227, alpha: 0.15, width: 3, dash: 14 },
    { kind: 'arc', cx: 40, cy: 60, r: 150, from: 10, to: 130, color: 0x241227, alpha: 0.14, width: 3, dash: 0 },
    { kind: 'arc', cx: 270, cy: 150, r: 110, from: -60, to: 40, color: 0xfff0d8, alpha: 0.24, width: 2.5, dash: 8 },
    { kind: 'ring', cx: 250, cy: 250, r: 96, color: 0xfff0d8, alpha: 0.22, width: 6 },
  ],
  near: [
    // 马克笔 / 水粉粗笔触
    {
      kind: 'stroke',
      x0: 40,
      y0: 140,
      c1x: 120,
      c1y: 86,
      c2x: 220,
      c2y: 138,
      x1: 308,
      y1: 92,
      width: 16,
      color: 0x241227,
      alpha: 0.15,
      dry: 0.5,
      seed: 2,
    },
    {
      kind: 'stroke',
      x0: 200,
      y0: 400,
      c1x: 286,
      c1y: 348,
      c2x: 366,
      c2y: 430,
      x1: 478,
      y1: 330,
      width: 24,
      color: 0xff5d8f,
      color2: 0xffcf5c,
      alpha: 0.32,
      dry: 0.45,
      seed: 4,
    },
    {
      kind: 'stroke',
      x0: 44,
      y0: 448,
      c1x: 96,
      c1y: 410,
      c2x: 140,
      c2y: 470,
      x1: 196,
      y1: 420,
      width: 22,
      color: 0xffcf5c,
      color2: 0xffd166,
      alpha: 0.42,
      dry: 0.5,
      seed: 6,
    },
    {
      kind: 'stroke',
      x0: 330,
      y0: 196,
      c1x: 376,
      c1y: 164,
      c2x: 430,
      c2y: 214,
      x1: 482,
      y1: 172,
      width: 14,
      color: 0x49c3f0,
      color2: 0x9b7bff,
      alpha: 0.2,
      dry: 0.45,
      seed: 7,
    },
    {
      kind: 'stroke',
      x0: 28,
      y0: 58,
      c1x: 66,
      c1y: 26,
      c2x: 108,
      c2y: 66,
      x1: 150,
      y1: 30,
      width: 8,
      color: 0xfff0d8,
      alpha: 0.26,
      dry: 0.3,
      seed: 8,
    },
    // 一道撞色流体笔刷
    {
      kind: 'flow',
      x: 252,
      y: 244,
      len: 356,
      angle: -12,
      amp: 28,
      waves: 1.2,
      phase: 0.4,
      width: 34,
      color: 0xffcf5c,
      color2: 0xff5d8f,
      alpha: 0.32,
    },
    // 近景网点贴片
    {
      kind: 'halftone',
      x: 374,
      y: 262,
      w: 124,
      h: 128,
      gap: 10,
      r: 4.2,
      color: 0xfff0d8,
      alpha: 0.26,
      angle: 160,
      rot: 24,
    },
    // 油墨飞溅
    { kind: 'splatter', cx: 96, cy: 246, r: 36, count: 16, color: 0x241227, alpha: 0.14, spread: 0.15, seed: 37 },
    { kind: 'splatter', cx: 360, cy: 70, r: 28, count: 12, color: 0xfff0d8, alpha: 0.26, spread: 0.2, seed: 41 },
    // 剪纸小贴片
    {
      kind: 'shard',
      points: [
        [236, 60],
        [272, 40],
        [300, 56],
        [288, 92],
        [252, 104],
        [228, 86],
      ],
      color: 0x2ee6c8,
      alpha: 0.18,
      edge: 0x241227,
      edgeAlpha: 0.14,
      edgeWidth: 2.2,
      shadow: 0.06,
    },
    {
      kind: 'shard',
      points: [
        [120, 320],
        [156, 300],
        [186, 322],
        [174, 358],
        [136, 366],
        [112, 344],
      ],
      color: 0xff5d8f,
      alpha: 0.34,
      edge: 0x241227,
      edgeAlpha: 0.14,
      edgeWidth: 2.2,
      shadow: 0.06,
    },
    // 彩纸屑与四角星
    { kind: 'dot', x: 66, y: 196, r: 2.4, color: 0x241227, alpha: 0.15 },
    { kind: 'dot', x: 178, y: 74, r: 2.2, color: 0x241227, alpha: 0.15 },
    { kind: 'dot', x: 300, y: 180, r: 2.6, color: 0xfff0d8, alpha: 0.26 },
    { kind: 'dot', x: 404, y: 96, r: 2.2, color: 0x241227, alpha: 0.14 },
    { kind: 'dot', x: 132, y: 356, r: 2.8, color: 0xff5d8f, alpha: 0.34 },
    { kind: 'dot', x: 356, y: 330, r: 2.4, color: 0xfff0d8, alpha: 0.26 },
    { kind: 'dot', x: 470, y: 232, r: 2.4, color: 0x49c3f0, alpha: 0.2 },
    { kind: 'dot', x: 250, y: 400, r: 2.8, color: 0xffd166, alpha: 0.45 },
    { kind: 'dot', x: 30, y: 330, r: 2.2, color: 0x9b7bff, alpha: 0.22 },
    { kind: 'star', x: 246, y: 62, r: 8, color: 0xfff0d8, alpha: 0.26 },
    { kind: 'star', x: 92, y: 424, r: 6, color: 0xffd166, alpha: 0.45 },
    { kind: 'star', x: 444, y: 386, r: 7, color: 0xff5d8f, alpha: 0.34 },
  ],
};

const PIXEL_BACKDROP: BackdropSpec = {
  // CRT 底色：细颗粒 + 扫描线 + 像素棋盘抖动
  atmosphere: { grain: 0.14, scanlines: 0.2, dither: 0.45, seed: 41 },
  far: [
    // 像素建筑群 / 色域：低对比大块面层层错位
    { kind: 'block', x: 24, y: 56, w: 292, h: 184, color: 0x16233a, alpha: 0.85 },
    { kind: 'block', x: 252, y: 204, w: 180, h: 96, color: 0x172640, alpha: 0.78 },
    { kind: 'block', x: 52, y: 276, w: 144, h: 132, color: 0x131d31, alpha: 0.9 },
    { kind: 'block', x: 356, y: 44, w: 120, h: 72, color: 0x131b30, alpha: 0.9 },
    { kind: 'block', x: 408, y: 272, w: 96, h: 192, color: 0x1d2f45, alpha: 0.55 },
    { kind: 'block', x: 188, y: 388, w: 196, h: 96, color: 0x16203a, alpha: 0.8 },
    { kind: 'block', x: 276, y: 128, w: 96, h: 56, color: 0x1a3340, alpha: 0.55 },
    { kind: 'block', x: 64, y: 216, w: 72, h: 62, color: 0x3a1c3e, alpha: 0.45 },
    { kind: 'block', x: 332, y: 320, w: 68, h: 68, color: 0x3e3420, alpha: 0.48 },
    // 像素星点
    { kind: 'speck', x: 372, y: 96, size: 4, color: 0x5eead4, alpha: 0.1 },
    { kind: 'speck', x: 96, y: 300, size: 4, color: 0xffd166, alpha: 0.08 },
    { kind: 'speck', x: 268, y: 328, size: 4, color: 0x78a0dc, alpha: 0.11 },
    { kind: 'speck', x: 452, y: 240, size: 4, color: 0x5eead4, alpha: 0.1 },
    { kind: 'speck', x: 156, y: 128, size: 4, color: 0xffd166, alpha: 0.08 },
    { kind: 'speck', x: 40, y: 420, size: 4, color: 0xa8c8ff, alpha: 0.09 },
    { kind: 'speck', x: 480, y: 40, size: 4, color: 0xff63d8, alpha: 0.08 },
    { kind: 'speck', x: 220, y: 116, size: 4, color: 0x78a0dc, alpha: 0.1 },
  ],
  near: [
    // 近景像素碎片：与远层错位，滚动时形成像素视差
    { kind: 'block', x: 360, y: 140, w: 104, h: 56, color: 0x26304a, alpha: 0.6 },
    { kind: 'block', x: 20, y: 106, w: 60, h: 68, color: 0x2a2438, alpha: 0.6 },
    { kind: 'block', x: 224, y: 300, w: 64, h: 56, color: 0x2a1f2e, alpha: 0.6 },
    { kind: 'block', x: 420, y: 178, w: 56, h: 70, color: 0x3a2a1a, alpha: 0.5 },
    { kind: 'block', x: 136, y: 444, w: 76, h: 52, color: 0x1b3a3a, alpha: 0.5 },
    // 星座与闪烁像素
    { kind: 'speck', x: 336, y: 64, size: 4, color: 0x5eead4, alpha: 0.1 },
    { kind: 'speck', x: 410, y: 124, size: 4, color: 0xffd166, alpha: 0.08 },
    { kind: 'speck', x: 70, y: 176, size: 4, color: 0xff5d73, alpha: 0.085 },
    { kind: 'speck', x: 300, y: 252, size: 4, color: 0xa8c8ff, alpha: 0.09 },
    { kind: 'speck', x: 180, y: 356, size: 4, color: 0xff63d8, alpha: 0.08 },
    { kind: 'speck', x: 444, y: 328, size: 4, color: 0xf6a54a, alpha: 0.08 },
    { kind: 'speck', x: 124, y: 244, size: 4, color: 0x78a0dc, alpha: 0.11 },
    { kind: 'speck', x: 248, y: 472, size: 4, color: 0xffd166, alpha: 0.08 },
    { kind: 'speck', x: 460, y: 112, size: 8, color: 0x5eead4, alpha: 0.09 },
    { kind: 'speck', x: 152, y: 36, size: 8, color: 0x9d6bff, alpha: 0.09 },
    { kind: 'speck', x: 392, y: 452, size: 8, color: 0x78a0dc, alpha: 0.1 },
  ],
};

const CANDY: ThemeDef = {
  id: 'candy',
  name: '糖果',
  bg: '#fdf7ea',
  backdrop: CANDY_BACKDROP,
  textStroke: '#fffdf5',
  addBlend: false,
  sticker: false,
  font: UI_FONT,
  darkText: true,
  sparks: [0xff5fa2, 0xffd400, 0x2ee6ff, 0xa26bff],
  palette: {
    outline: 0x22323d,
    grid: 0x22323d,
    gridAlpha: 0.08,
    player: 0x00e0c0,
    playerAccent: 0x9cfff0,
    cheek: 0xff8fb0,
    slime: 0x3ce96f,
    runner: 0xff9a00,
    tank: 0x9d6bff,
    elite: 0xff4d6d,
    eliteAccent: 0xffd400,
    bomber: 0xff4d6d,
    brute: 0x7a8ff0,
    brutePlate: 0xffffff,
    charger: 0xff4fd8,
    caster: 0x35c2ff,
    mortar: 0xffa03d,
    pouncer: 0xb06bff,
    thunder: 0x4fc3ff,
    bulwark: 0x8fa4b8,
    stalker: 0xff3d6e,
    flame: 0xff5a1f,
    enemyBullet: 0xc04dff,
    enemyBulletHi: 0xffd6ff,
    treasure: 0xc07a1a,
    boss: 0xc2183c,
    bossAccent: 0xffd400,
    dagger: 0xdaf7ff,
    daggerHi: 0xffd400,
    bullet: 0xffd400,
    fire: 0xff6a00,
    fireHi: 0xffe14d,
    blade: 0xeafffb,
    bladeHi: 0x5cffe8,
    boomerang: 0xffd400,
    boomerangHi: 0xfff78a,
    mine: 0x3a4a58,
    mineAccent: 0xffa000,
    mineCore: 0xff4d6d,
    coin: 0xffcf00,
    coinHi: 0xfff78a,
    coinOutline: 0xc47a00,
    orb: 0x00e0b8,
    orbHi: 0xd0fff5,
    medkit: 0xffffff,
    gem: 0xa26bff,
    gemHi: 0xe8dcff,
    shard: 0xffa000,
    shardHi: 0xfff0d0,
    ring: 0x00f0d0,
    eye: 0x22323d,
  },
};

const NEON: ThemeDef = {
  id: 'neon',
  name: '霓虹',
  bg: '#0c151d',
  backdrop: NEON_BACKDROP,
  textStroke: '#0b1116',
  addBlend: true,
  sticker: false,
  font: UI_FONT,
  darkText: false,
  sparks: [0x7cf9ff, 0xffd400, 0x9d6bff, 0xff5fa2],
  palette: {
    outline: 0x0b1116,
    grid: 0xffffff,
    gridAlpha: 0.05,
    player: 0x2ef0d8,
    playerAccent: 0xd0fff5,
    cheek: 0,
    slime: 0x4cf07a,
    runner: 0xffa018,
    tank: 0x9d6bff,
    elite: 0xff4d6d,
    eliteAccent: 0xffd400,
    bomber: 0xff5566,
    brute: 0x54687a,
    brutePlate: 0x8fa4b8,
    charger: 0xff45e0,
    caster: 0x3fd0ff,
    mortar: 0xffa04a,
    pouncer: 0xb06bff,
    thunder: 0x5ee0ff,
    bulwark: 0x7f92a8,
    stalker: 0xff3d6e,
    flame: 0xff5a1f,
    enemyBullet: 0xff5fa2,
    enemyBulletHi: 0xffffff,
    treasure: 0xa06a22,
    boss: 0xb01e35,
    bossAccent: 0xffd400,
    dagger: 0xe8f7ff,
    daggerHi: 0x7cf9ff,
    bullet: 0xffd400,
    fire: 0xff7a00,
    fireHi: 0xffd400,
    blade: 0xb9f2ff,
    bladeHi: 0xffffff,
    boomerang: 0xffd400,
    boomerangHi: 0xfff6d0,
    mine: 0x33404d,
    mineAccent: 0xffa040,
    mineCore: 0xff5566,
    coin: 0xffcf00,
    coinHi: 0xfff6d0,
    coinOutline: 0xa8731a,
    orb: 0x2ef0d8,
    orbHi: 0xffffff,
    medkit: 0xffffff,
    gem: 0x9d6bff,
    gemHi: 0xe9dcff,
    shard: 0xffa040,
    shardHi: 0xfff1d6,
    ring: 0x7cf9ff,
    eye: 0x0b1116,
  },
};

const STICKER: ThemeDef = {
  id: 'sticker',
  name: '贴纸涂鸦',
  bg: '#ff8a5b',
  backdrop: STICKER_BACKDROP,
  textStroke: '#ffffff',
  addBlend: false,
  sticker: true,
  font: UI_FONT,
  darkText: true,
  sparks: [0xff5d8f, 0x7be089, 0xffb347, 0x9b7bff, 0x5eead4],
  palette: {
    outline: 0x241227,
    grid: 0x241227,
    gridAlpha: 0.1,
    player: 0x2ee6c8,
    playerAccent: 0xbffcf3,
    cheek: 0xff8fa8,
    slime: 0x7be089,
    runner: 0xffb347,
    tank: 0x9b7bff,
    elite: 0xff5d6c,
    eliteAccent: 0xffd166,
    bomber: 0xff5d6c,
    brute: 0x8b9bb4,
    brutePlate: 0xffffff,
    charger: 0xff63d8,
    caster: 0x49c3f0,
    mortar: 0xffb347,
    pouncer: 0x9b7bff,
    thunder: 0x5ec8f0,
    bulwark: 0x9aa7b8,
    stalker: 0xe0556b,
    flame: 0xff7a3d,
    enemyBullet: 0xff5d8f,
    enemyBulletHi: 0xffffff,
    treasure: 0x8b5a2b,
    boss: 0xc22a44,
    bossAccent: 0xffd166,
    dagger: 0xfff7d6,
    daggerHi: 0xff8a5b,
    bullet: 0xfff7d6,
    fire: 0xff8a5b,
    fireHi: 0xffd166,
    blade: 0xfffbe8,
    bladeHi: 0xffffff,
    boomerang: 0xffd166,
    boomerangHi: 0xfffbe8,
    mine: 0x4b3a55,
    mineAccent: 0xffb347,
    mineCore: 0xff5d6c,
    coin: 0xffd166,
    coinHi: 0xfffbe8,
    coinOutline: 0xb9670e,
    orb: 0x5eead4,
    orbHi: 0xffffff,
    medkit: 0xffffff,
    gem: 0x9b7bff,
    gemHi: 0xe9dcff,
    shard: 0xffb347,
    shardHi: 0xfff1d6,
    ring: 0xff5d8f,
    eye: 0x241227,
  },
};

const PIXEL: ThemeDef = {
  id: 'pixel',
  name: '像素街机',
  bg: '#0e1424',
  backdrop: PIXEL_BACKDROP,
  textStroke: '#0b1120',
  addBlend: false,
  sticker: false,
  pixel: true,
  font: UI_FONT,
  darkText: false,
  sparks: [0x5eead4, 0xffd166, 0xff5d73, 0x9d6bff],
  palette: {
    outline: 0x0b1120,
    grid: 0x3b5a8c,
    gridAlpha: 0.14,
    player: 0x5eead4,
    playerAccent: 0xc8fff5,
    cheek: 0,
    slime: 0x7bd88f,
    runner: 0xf6a54a,
    tank: 0x9d6bff,
    elite: 0xff5d73,
    eliteAccent: 0xffd166,
    bomber: 0xff7b4d,
    brute: 0x54687a,
    brutePlate: 0x8fa4b8,
    charger: 0xff63d8,
    caster: 0x4fc8f0,
    mortar: 0xf6a54a,
    pouncer: 0x9d6bff,
    thunder: 0x4fc8f0,
    bulwark: 0x8fa4b8,
    stalker: 0xd94a5e,
    flame: 0xff7a00,
    enemyBullet: 0xff5d73,
    enemyBulletHi: 0xfff1d6,
    treasure: 0xd9912b,
    boss: 0xff4d6d,
    bossAccent: 0xffd166,
    dagger: 0xe8f7ff,
    daggerHi: 0x5eead4,
    bullet: 0xffd166,
    fire: 0xff7a00,
    fireHi: 0xffd166,
    blade: 0xb9f2ff,
    bladeHi: 0xffffff,
    boomerang: 0xffd166,
    boomerangHi: 0xfff6d0,
    mine: 0x33404d,
    mineAccent: 0xffa040,
    mineCore: 0xff5566,
    coin: 0xffd166,
    coinHi: 0xfff6d0,
    coinOutline: 0xa8731a,
    orb: 0x5eead4,
    orbHi: 0xffffff,
    medkit: 0xffffff,
    gem: 0x9d6bff,
    gemHi: 0xe9dcff,
    shard: 0xffa040,
    shardHi: 0xfff1d6,
    ring: 0x5eead4,
    eye: 0x0b1120,
  },
};

const PRESETS: ThemeDef[] = [CANDY, NEON, STICKER, PIXEL];

/** 32 位种子随机数：同一种子得到同一套配色，便于复现与测试 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const toHex = (c: number): string => `#${(c >>> 0).toString(16).padStart(6, '0')}`;
const toNum = (hex: string): number => parseInt(hex.slice(1), 16);

function toHsl(c: number): [number, number, number] {
  const r = ((c >> 16) & 255) / 255;
  const g = ((c >> 8) & 255) / 255;
  const b = (c & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): number {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  const ch = (v: number): number => Math.round(Math.max(0, Math.min(1, v + m)) * 255);
  return (ch(r) << 16) | (ch(g) << 8) | ch(b);
}

/** 只旋转色相：低饱和度的描边 / 高光保持原样，避免整套皮肤发脏 */
function rotateHue(color: number, deg: number): number {
  const [h, s, l] = toHsl(color);
  return s < 0.08 ? color : fromHsl(h + deg, s, l);
}

const rotateHex = (hex: string, deg: number): string => toHex(rotateHue(toNum(hex), deg));

/** 单个背景元素整体旋转色相：主色与可选的第二色 / 描边色一起转，保持配色关系 */
function driftShape(shape: BackdropShape, deg: number): BackdropShape {
  switch (shape.kind) {
    case 'wash':
    case 'stroke':
    case 'flow':
      return {
        ...shape,
        color: rotateHue(shape.color, deg),
        ...(shape.color2 !== undefined ? { color2: rotateHue(shape.color2, deg) } : {}),
      };
    case 'shard':
      return {
        ...shape,
        color: rotateHue(shape.color, deg),
        ...(shape.edge !== undefined ? { edge: rotateHue(shape.edge, deg) } : {}),
      };
    default:
      return { ...shape, color: rotateHue(shape.color, deg) };
  }
}

/** 背景元素跟着调色板一起旋转色相，随机皮肤下背景与实体保持同色系 */
function driftBackdrop(spec: BackdropSpec, deg: number): BackdropSpec {
  return {
    ...spec,
    near: spec.near.map((shape) => driftShape(shape, deg)),
    far: spec.far.map((shape) => driftShape(shape, deg)),
  };
}

/** 把一套预设整体旋转色相：保留明暗、描边与质感，只换颜色 */
function driftTheme(base: ThemeDef, deg: number): ThemeDef {
  const palette = {} as Palette;
  for (const key of Object.keys(base.palette) as (keyof Palette)[]) {
    palette[key] = rotateHue(base.palette[key], deg);
  }
  return {
    ...base,
    bg: rotateHex(base.bg, deg),
    textStroke: rotateHex(base.textStroke, deg),
    sparks: base.sparks.map((c) => rotateHue(c, deg)),
    backdrop: driftBackdrop(base.backdrop, deg),
    hueShift: (base.hueShift ?? 0) + deg,
    palette,
  };
}

/**
 * 生成随机主题：随机挑一套预设打底，整体旋转色相。
 * 保留原套装的明暗关系、描边与混合模式，只换颜色，不改变可读性。
 */
export function makeRandomTheme(seed: number): ThemeDef {
  const rand = mulberry32(seed);
  const base = PRESETS[Math.floor(rand() * PRESETS.length)] ?? CANDY;
  return { ...driftTheme(base, rand() * 360), id: 'random', name: '随机' };
}

/** 四套预设每次启动各自漂移一次：一局内稳定，刷新后换色 */
const DRIFTED = PRESETS.map((base) => driftTheme(base, Math.random() * 360));

/** 随机主题单独用种子生成，保证同种子可复现 */
let randomTheme = makeRandomTheme((Math.random() * 0xffffffff) >>> 0);

export const THEMES: ThemeDef[] = [...DRIFTED, randomTheme];

export const THEME_BY_ID: Record<ThemeId, ThemeDef> = {
  candy: DRIFTED[0] ?? CANDY,
  neon: DRIFTED[1] ?? NEON,
  sticker: DRIFTED[2] ?? STICKER,
  pixel: DRIFTED[3] ?? PIXEL,
  random: randomTheme,
};

/**
 * 重新换色：保留当前主题的明暗与质感，只重新随机一次色相。
 * 随机主题会重新抽一套预设打底。调用方需要接着重绘贴图并刷新实体。
 */
export function rerollThemeColors(id: ThemeId): void {
  if (id === 'random') {
    randomTheme = makeRandomTheme((Math.random() * 0xffffffff) >>> 0);
    THEME_BY_ID.random = randomTheme;
    THEMES[THEMES.length - 1] = randomTheme;
    return;
  }
  const idx = PRESETS.findIndex((t) => t.id === id);
  const base = PRESETS[idx];
  if (!base) return;
  const next = driftTheme(base, Math.random() * 360);
  THEME_BY_ID[id] = next;
  THEMES[idx] = next;
}

/** 浅色皮肤上把飘字压暗，随机配色同样保证可读 */
export function readableTextColor(color: string, def: ThemeDef): string {
  if (!def.darkText) return color;
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  if (color.toLowerCase() === '#ffffff') return toHex(def.palette.outline);
  const [h, s, l] = toHsl(toNum(color));
  return toHex(fromHsl(h, s, Math.max(0.28, l * 0.52)));
}

function mixHex(a: string, b: string, t: number): string {
  const ca = toNum(a);
  const cb = toNum(b);
  const blend = (shift: number): number => {
    const va = (ca >> shift) & 255;
    const vb = (cb >> shift) & 255;
    return Math.round(va + (vb - va) * t) << shift;
  };
  return toHex(blend(16) | blend(8) | blend(0));
}

/** 贴纸厚边的撞色投影：随色相漂移，保持与调色板一致 */
export function stickerShadow(def: ThemeDef): string {
  return rotateHex('#6c1b64', def.hueShift ?? 0);
}

/** 界面统一底色：所有面板 / 卡片 / 按钮共用同一套深色表面，主题只改强调色 */
const UI_BG = '#0b141c';
const UI_PANEL = '#121f2a';
const UI_PANEL_2 = '#0d1822';
const UI_SUNK = '#0a1218';
const UI_TEXT = '#e8f2f8';
const UI_MUTED = '#93a9b8';

/** 按调色板推导 HUD 变量：四套预设的漂移态与随机主题共用同一套映射 */
function themeCssVars(def: ThemeDef): Record<string, string> {
  const p = def.palette;
  const rgba = (hex: string, a: number): string => {
    const c = toNum(hex);
    return `rgba(${(c >> 16) & 255}, ${(c >> 8) & 255}, ${c & 255}, ${a})`;
  };
  const accent = toHex(p.orb);
  return {
    '--bg': UI_BG,
    '--panel': UI_PANEL,
    '--panel-2': UI_PANEL_2,
    '--panel-hi': '#1a2b3a',
    '--border': '#1c2d3b',
    '--text': UI_TEXT,
    '--muted': UI_MUTED,
    '--accent': accent,
    '--hp': toHex(p.elite),
    '--xp': toHex(p.orb),
    '--coin': toHex(p.coin),
    '--hud-panel': rgba(UI_PANEL, 0.88),
    '--hud-panel-strong': rgba(UI_PANEL, 0.94),
    '--hud-panel-soft': rgba(UI_PANEL, 0.82),
    '--chip-bg': UI_SUNK,
    '--bar-bg': '#091117',
    '--pips-off': '#2c4557',
    '--tag-bg': mixHex(UI_PANEL_2, accent, 0.24),
    '--tag-border': mixHex(accent, UI_PANEL_2, 0.45),
    '--overlay-bg': 'rgba(6, 12, 18, 0.82)',
    '--btn-ink': '#06121a',
    '--sticker-border': toHex(p.outline),
    '--sticker-shadow': stickerShadow(def),
  };
}

const CSS_KEYS = Object.keys(themeCssVars(randomTheme));

/** 把皮肤同步到 DOM：预设类负责字体与质感，颜色统一用内联变量覆盖 */
export function syncDocumentTheme(id: ThemeId): void {
  const body = document.body;
  body.classList.remove('theme-candy', 'theme-neon', 'theme-sticker', 'theme-pixel', 'theme-random');
  for (const key of CSS_KEYS) body.style.removeProperty(key);
  const def = THEME_BY_ID[id];
  body.classList.add(id === 'random' ? 'theme-random' : `theme-${id}`);
  // 贴纸厚边 / 像素扫描线等质感沿用对应预设的样式类
  if (def.sticker) body.classList.add('theme-sticker');
  if (def.pixel) body.classList.add('theme-pixel');
  const vars = themeCssVars(def);
  for (const key of CSS_KEYS) body.style.setProperty(key, vars[key] ?? '');
}

const STORAGE_KEY = 'bulletswarm.theme';

export function loadTheme(): ThemeId {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    const hit = THEMES.find((t) => t.id === v);
    if (hit) return hit.id;
  } catch {
    // 隐私模式下 localStorage 可能不可用，忽略即可
  }
  return 'candy';
}

export function saveTheme(id: ThemeId): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // 同上
  }
}
