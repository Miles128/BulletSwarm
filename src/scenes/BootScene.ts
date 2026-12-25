import Phaser from 'phaser';
import { BACKDROP_SIZE, BACKDROP_TEX_SS, paintBackdrop } from '../game/backdrop';
import { THEME_BY_ID, WEAPON_FX, loadTheme, stickerShadow } from '../game/theme';
import type { Palette, ThemeDef, ThemeId } from '../game/theme';
import { TIER_TINT } from '../game/playerAura';

/**
 * 烘焙倍率：贴图全部由 Graphics 矢量指令绘出，按 2 倍分辨率烘焙、再按逻辑尺寸上屏，
 * 等于给位图做超采样——DPR 3 的手机上贴图不再被放大采样，边缘保持矢量级锐利。
 * Canvas 渲染器不能按逻辑尺寸裁 2x 贴图，回退到它时退回 1 倍烘焙。
 */
const TEXTURE_SS = 2;

/** 贴纸主题里需要补白色厚边 + 撞色投影的贴图 */
const STICKER_HALO = [
  'player',
  'player_1',
  'player_2',
  'player_3',
  'player_4',
  'player_5',
  'slime',
  'runner',
  'charger',
  'tank',
  'elite',
  'dagger',
  'bullet',
  'mgbullet',
  'shuriken',
  'drone',
  'droneevo',
  'droneshot',
  'droneevoshot',
  'missile',
  'ballista',
  'fireball',
  'blade',
  'boomerang',
  'mine',
  'bomber',
  'brute',
  'caster',
  'mortar',
  'pouncer',
  'thunder',
  'bulwark',
  'stalker',
  'flame',
  'ebullet',
  'treasure',
  'boss',
  'coin',
  'medkit',
  'gem',
  'shard',
  'chest',
  'coinbag',
  'ticket',
  'barrel',
  'supplybox',
];

/** 金币类贴图固定金黄色，不随皮肤色相漂移，保证货币一眼可辨 */
const COIN_GOLD = 0xffcf3f;
const COIN_DARK = 0xb06a00;
const COIN_HI = 0xfff6c9;

/** 进化无人机：固定淡金机身，与普通蓝色无人机一眼区分 */
const DRONE_EVO = 0xffdf9e;
const DRONE_EVO_DARK = 0xb8862f;
const DRONE_EVO_HI = 0xfff8e0;

/** 玩家进阶形态贴图画布：中心 (48,48)，给翼 / 冠 / 环留出空间；本体中心与原 64px 画布一致 */
const FORM_CENTER = 48;

/**
 * 玩家进阶形态（1~5 档）：中心本体 + 翼 / 尾冠 / 环，全部按当前主题调色板绘制。
 * 只改变剪影与观感，判定半径由物理逻辑单算，不读贴图尺寸。
 */
function drawPlayerForm(g: Phaser.GameObjects.Graphics, p: Palette, tier: number, accent: number): void {
  const c = FORM_CENTER;
  const at = (list: [number, number][]): Phaser.Geom.Point[] =>
    list.map(([dx, dy]) => new Phaser.Geom.Point(c + dx, c + dy));
  const mirror = (list: [number, number][]): [number, number][] => list.map(([dx, dy]): [number, number] => [dx, -dy]);
  const poly = (list: [number, number][], fill: number, lw = 3): void => {
    const pts = at(list);
    g.fillStyle(fill, 1).fillPoints(pts, true, true);
    if (lw > 0) g.lineStyle(lw, p.outline, 1).strokePoints(pts, true, true);
  };
  const stroke = (list: [number, number][], lw = 2, alpha = 0.9): void => {
    g.lineStyle(lw, accent, alpha).strokePoints(at(list), false, false);
  };

  const bodyR = tier === 1 ? 22 : tier === 2 ? 23 : tier === 3 ? 24 : tier === 4 ? 24 : 25;

  // 背景环：4 档起贴在本体背后，5 档补外圈
  if (tier === 4) {
    g.lineStyle(3.5, accent, 0.85).strokeCircle(c, c, 34);
  } else if (tier >= 5) {
    g.lineStyle(3.5, accent, 0.85).strokeCircle(c, c, 36);
    g.lineStyle(2, accent, 0.5).strokeCircle(c, c, 42);
  }

  // 尾冠三尖：3 档起出现在本体后侧，4 档补上下副刺
  if (tier >= 3) {
    poly(
      [
        [-12, -6],
        [-44, 0],
        [-12, 6],
      ],
      accent,
      2.5
    );
    if (tier >= 4) {
      const sideSpike: [number, number][] = [
        [-14, -13],
        [-34, -25],
        [-21, -9],
      ];
      poly(sideSpike, accent, 2.5);
      poly(mirror(sideSpike), accent, 2.5);
    }
  }

  // 主翼：1 档小稳定翼，2 档后掠双翼，3 档继续加宽
  if (tier === 1) {
    const fin: [number, number][] = [
      [-8, -18],
      [-34, -22],
      [-20, -8],
    ];
    poly(fin, p.playerAccent, 3);
    poly(mirror(fin), p.playerAccent, 3);
  } else {
    const wing: [number, number][] =
      tier === 2
        ? [
            [-8, -18],
            [-36, -25],
            [-24, -8],
            [-14, -14],
          ]
        : [
            [-8, -18],
            [-37, -25],
            [-25, -6],
            [-13, -13],
          ];
    poly(wing, p.playerAccent, 3.2);
    poly(mirror(wing), p.playerAccent, 3.2);
    stroke([
      [-12, -17],
      [-31, -22],
    ]);
    stroke(
      mirror([
        [-12, -17],
        [-31, -22],
      ])
    );
  }

  // 4 档第二对前翼，5 档第三对短翼：展开成四翼 / 六翼剪影
  if (tier >= 4) {
    const fore: [number, number][] = [
      [-4, -19],
      [-20, -36],
      [-11, -17],
      [-8, -12],
    ];
    poly(fore, p.playerAccent, 3);
    poly(mirror(fore), p.playerAccent, 3);
    stroke([
      [-6, -18],
      [-17, -31],
    ]);
    stroke(
      mirror([
        [-6, -18],
        [-17, -31],
      ])
    );
  }
  if (tier >= 5) {
    const shortWing: [number, number][] = [
      [-1, -21],
      [-6, -39],
      [1, -22],
    ];
    poly(shortWing, accent, 2.5);
    poly(mirror(shortWing), accent, 2.5);
  }

  // 本体：果冻球 + 高光，3 档起描边更粗，4 档起外套主题亮环
  g.fillStyle(p.player, 1).fillCircle(c, c, bodyR);
  g.lineStyle(tier >= 3 ? 4.5 : 4, p.outline, 1).strokeCircle(c, c, bodyR);
  if (tier >= 4) g.lineStyle(2, accent, 0.9).strokeCircle(c, c, bodyR + 3);
  g.fillStyle(p.playerAccent, 0.4).fillEllipse(c - bodyR * 0.38, c + bodyR * 0.45, bodyR * 1.05, bodyR * 0.36);
  g.fillStyle(0xffffff, 0.6).fillEllipse(c - bodyR * 0.38, c - bodyR * 0.45, bodyR * 0.58, bodyR * 0.34);

  // 胸口核心：前 3 档菱形，4 档起八角星
  if (tier <= 3) {
    const cr = tier === 1 ? 5 : tier === 2 ? 6 : 7;
    poly(
      [
        [0, -cr],
        [cr, 0],
        [0, cr],
        [-cr, 0],
      ],
      accent,
      2
    );
    g.fillStyle(0xffffff, 0.85).fillCircle(c - cr * 0.3, c - cr * 0.3, Math.max(1.4, cr * 0.24));
  } else {
    const outer = tier === 4 ? 10 : 12;
    const inner = outer * 0.45;
    const star: [number, number][] = [];
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      star.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    poly(star, accent, 2.2);
    g.fillStyle(0xffffff, 0.9).fillCircle(c, c, tier === 5 ? 3.4 : 2.8);
  }

  // 朝向箭头：与本体一起旋转，3 档起加长并在内部叠一层形态色
  const base = bodyR - 8;
  const tip = bodyR + (tier >= 3 ? 6 : 4);
  const half = tier >= 3 ? 8 : 7;
  poly(
    [
      [tip, 0],
      [base, -half],
      [base, half],
    ],
    p.outline,
    0
  );
  if (tier >= 3) {
    poly(
      [
        [tip - 3, 0],
        [base + 3, -3],
        [base + 3, 3],
      ],
      accent,
      0
    );
  }
}

/**
 * 所有美术都在运行时用 Graphics 生成，不依赖外部图片资源。
 * 每个主题各生成一套同名贴图（键前缀 candy_ / neon_ / sticker_），切换皮肤只需换键。
 */
export default class BootScene extends Phaser.Scene {
  /** 已生成贴图的主题，切回旧皮肤时不再重复绘制 */
  private static painted = new Set<ThemeId>();

  constructor() {
    super('Boot');
  }

  create(): void {
    BootScene.ensureTheme(this, loadTheme());
    this.scene.start('Game');
  }

  /**
   * 按需生成主题贴图：首屏只画当前皮肤，切换时再补，
   * 避免启动阶段一次性生成预设 + 随机共 5 套纹理。
   */
  static ensureTheme(scene: Phaser.Scene, id: ThemeId): void {
    if (BootScene.painted.has(id)) return;
    const theme = THEME_BY_ID[id];
    if (!theme) return;
    BootScene.drawTheme(scene, theme);
    BootScene.painted.add(id);
  }

  /**
   * 重新生成某个主题的全部贴图：换色（rerollThemeColors）后调用。
   * 先按主题前缀清掉旧纹理，再走同一套绘制流程，保证键与生成逻辑完全一致。
   */
  static repaintTheme(scene: Phaser.Scene, id: ThemeId): void {
    for (const key of scene.textures.getTextureKeys()) {
      if (key.startsWith(`${id}_`)) scene.textures.remove(key);
    }
    BootScene.painted.delete(id);
    BootScene.ensureTheme(scene, id);
  }

  private static drawTheme(scene: Phaser.Scene, theme: ThemeDef): void {
    const g = scene.add.graphics();
    const p = theme.palette;
    // 武器攻击特效统一使用固定配色，不随主题调色板漂移
    const w = WEAPON_FX;
    const buildPrefix = 'build_';
    /** 需要在生成后二次加工的贴图先写入 build_ 临时键，其余贴图直接写最终键 */
    const needBuild = (base: string): boolean =>
      (theme.pixel && base !== 'grid') || (theme.sticker && STICKER_HALO.includes(base));
    const key = (base: string): string =>
      needBuild(base) ? `${buildPrefix}${theme.id}_${base}` : `${theme.id}_${base}`;
    /** 记录本主题生成过的贴图名，供像素化后处理遍历 */
    const bases: string[] = [];
    const ss = scene.sys.game.renderer.type === Phaser.WEBGL ? TEXTURE_SS : 1;
    const make = (base: string, w: number, h: number): void => {
      bases.push(base);
      // 矢量指令整体放大 ss 倍再烘焙，贴图里就有 ss 倍像素可用
      if (ss > 1) g.setScale(ss);
      g.generateTexture(key(base), w * ss, h * ss);
      g.setScale(1);
      g.clear();
      // 需要二次加工（像素化 / 贴纸厚边）的贴图由后处理按自己的最终尺寸回填
      if (!needBuild(base)) BootScene.fitLogicalFrame(scene, key(base), w, h);
    };
    const points = (list: [number, number][]): Phaser.Geom.Point[] => list.map(([x, y]) => new Phaser.Geom.Point(x, y));
    /** 采样二次贝塞尔（SVG 的 Q 指令），返回除起点外的点序列，把曲线转成 Graphics 多边形点 */
    const quad = (
      x0: number,
      y0: number,
      cx: number,
      cy: number,
      x1: number,
      y1: number,
      steps = 10
    ): [number, number][] => {
      const out: [number, number][] = [];
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        out.push([mt * mt * x0 + 2 * mt * t * cx + t * t * x1, mt * mt * y0 + 2 * mt * t * cy + t * t * y1]);
      }
      return out;
    };
    /** 采样三次贝塞尔（SVG 的 C 指令），返回除起点外的点序列 */
    const cubic = (
      x0: number,
      y0: number,
      c1x: number,
      c1y: number,
      c2x: number,
      c2y: number,
      x1: number,
      y1: number,
      steps = 12
    ): [number, number][] => {
      const out: [number, number][] = [];
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const mt = 1 - t;
        const a = mt * mt * mt;
        const b = 3 * mt * mt * t;
        const c = 3 * mt * t * t;
        const d = t * t * t;
        out.push([a * x0 + b * c1x + c * c2x + d * x1, a * y0 + b * c1y + c * c2y + d * y1]);
      }
      return out;
    };

    // 贴纸主题：玩家身后加一圈白色星芒，增强手作拼贴感
    if (theme.sticker) {
      const star: [number, number][] = [];
      for (let i = 0; i < 24; i++) {
        const r = i % 2 === 0 ? 30 : 23;
        const a = (i / 24) * Math.PI * 2;
        star.push([32 + Math.cos(a) * r, 32 + Math.sin(a) * r]);
      }
      g.fillStyle(0xffffff, 0.35).fillPoints(points(star), true, true);
    }

    // 玩家：半径 22 的果冻球 + 朝向箭头，体型明显大于普通小怪
    g.fillStyle(p.player, 1).fillCircle(32, 32, 22);
    g.lineStyle(4, p.outline, 1).strokeCircle(32, 32, 22);
    g.fillStyle(p.playerAccent, 0.4).fillEllipse(32, 42, 24, 8);
    g.fillStyle(0xffffff, 0.6).fillEllipse(23, 22, 13, 8);
    g.fillStyle(p.outline, 1).fillTriangle(58, 32, 46, 25, 46, 39);
    make('player', 64, 64);

    // 玩家进阶形态：1~5 档各一张 96×96 剪影贴图，跟主题一起按需烘焙
    for (let tier = 1; tier <= 5; tier++) {
      drawPlayerForm(g, p, tier, TIER_TINT[tier] ?? 0xffd166);
      make(`player_${tier}`, 96, 96);
    }

    // 史莱姆：小圆 + 眼睛 + 腮红
    g.fillStyle(p.slime, 1).fillCircle(20, 21, 14);
    g.lineStyle(3, p.outline, 1).strokeCircle(20, 21, 14);
    g.fillStyle(0xffffff, 0.85).fillEllipse(14, 15, 10, 6);
    g.fillStyle(p.eye, 1).fillCircle(16, 19, 2.2).fillCircle(24, 19, 2.2);
    if (p.cheek !== 0) {
      g.fillStyle(p.cheek, 0.55).fillCircle(11, 26, 2.6).fillCircle(29, 26, 2.6);
    }
    make('slime', 40, 40);

    // 疾行者：朝右的三角形，会随移动方向旋转
    g.fillStyle(p.runner, 1).fillTriangle(34, 20, 8, 7, 8, 33);
    g.lineStyle(3, p.outline, 1).strokeTriangle(34, 20, 8, 7, 8, 33);
    g.fillStyle(p.eye, 1).fillCircle(20, 20, 2.2);
    make('runner', 40, 40);

    // 冲锋兽：楔形箭头体 + 两只竖眼 + 小高光，无剪刀嘴（造型自 enemy-looks 定稿）
    const chargerBody: [number, number][] = [
      [36, 20],
      [11, 5],
      [16, 20],
      [11, 35],
    ];
    g.fillStyle(p.charger, 1).fillPoints(points(chargerBody), true, true);
    g.lineStyle(2.8, p.outline, 1).strokePoints(points(chargerBody), true, true);
    g.fillStyle(0xffffff, 0.4).fillEllipse(23.5, 14.5, 7.2, 4);
    g.fillStyle(p.eye, 1).fillCircle(18, 15.4, 2.2).fillCircle(18, 24.6, 2.2);
    make('charger', 40, 40);

    // 重甲虫：圆角方块
    g.fillStyle(p.tank, 1).fillRoundedRect(8, 12, 32, 26, 9);
    g.lineStyle(3, p.outline, 1).strokeRoundedRect(8, 12, 32, 26, 9);
    g.fillStyle(0xffffff, 0.35).fillRoundedRect(13, 16, 22, 7, 3.5);
    g.fillStyle(p.eye, 1).fillCircle(19, 30, 2.4).fillCircle(29, 30, 2.4);
    make('tank', 48, 48);

    // 精英：大圆 + 尖角 + 内环
    g.fillStyle(p.eliteAccent, 1).fillTriangle(19, 13, 25, 2, 31, 13);
    g.fillStyle(p.eliteAccent, 1).fillTriangle(33, 13, 39, 2, 45, 13);
    g.fillStyle(p.elite, 1).fillCircle(32, 32, 23);
    g.lineStyle(4, p.outline, 1).strokeCircle(32, 32, 23);
    g.lineStyle(3, p.eliteAccent, 0.95).strokeCircle(32, 32, 14);
    g.fillStyle(p.eye, 1).fillCircle(25, 30, 3).fillCircle(39, 30, 3);
    make('elite', 64, 64);

    // 投射物：飞刀（带描边，浅色底也读得清）
    g.fillStyle(w.dagger, 0.25).fillRoundedRect(1, 1, 24, 6, 3);
    g.fillStyle(w.dagger, 1).fillRoundedRect(3, 2, 18, 4, 2);
    g.lineStyle(1.5, w.outline, 1).strokeRoundedRect(3, 2, 18, 4, 2);
    g.fillStyle(w.daggerHi, 1).fillRoundedRect(4, 3.2, 9, 1.6, 0.8);
    make('dagger', 26, 8);

    // 弹丸：金色菱形
    const bulletPts = points([
      [6, 1],
      [11, 6],
      [6, 11],
      [1, 6],
    ]);
    g.fillStyle(w.bullet, 1).fillPoints(bulletPts, true, true);
    g.lineStyle(1.5, w.outline, 1).strokePoints(bulletPts, true, true);
    make('bullet', 12, 12);

    // 机枪曳光弹：细长金橙弹体 + 白热弹芯，朝右生成，按飞行方向旋转
    g.fillStyle(w.mg, 0.22).fillRoundedRect(0, 2, 18, 6, 3);
    g.fillStyle(w.mg, 1).fillRoundedRect(2, 3, 13, 4, 2);
    g.lineStyle(1.3, w.outline, 1).strokeRoundedRect(2, 3, 13, 4, 2);
    g.fillStyle(w.mgHi, 1).fillTriangle(16, 2, 20, 5, 16, 8);
    g.fillStyle(w.mgHi, 0.95).fillRect(5, 4.2, 6, 1.4);
    make('mgbullet', 20, 10);

    // 散射飞镖：珊瑚四角镖
    const shurikenPts = points([
      [12, 1],
      [15, 9],
      [23, 12],
      [15, 15],
      [12, 23],
      [9, 15],
      [1, 12],
      [9, 9],
    ]);
    g.fillStyle(w.shuriken, 1).fillPoints(shurikenPts, true, true);
    g.lineStyle(1.8, w.outline, 1).strokePoints(shurikenPts, true, true);
    g.fillStyle(w.shurikenHi, 0.95).fillCircle(12, 12, 2.4);
    make('shuriken', 24, 24);

    // 随身无人机：薄荷绿机身 + 旋翼
    g.fillStyle(w.drone, 0.22).fillCircle(14, 14, 13);
    g.fillStyle(w.drone, 1).fillRoundedRect(6, 9, 16, 11, 4);
    g.lineStyle(2, w.outline, 1).strokeRoundedRect(6, 9, 16, 11, 4);
    g.lineStyle(2, w.droneHi, 0.9).lineBetween(4, 7, 10, 7).lineBetween(18, 7, 24, 7);
    g.fillStyle(w.droneHi, 0.95).fillCircle(14, 14, 3);
    make('drone', 28, 28);

    // 进化无人机：淡金机身 + 旋翼（固定配色，不随主题漂移）
    g.fillStyle(DRONE_EVO, 0.22).fillCircle(14, 14, 13);
    g.fillStyle(DRONE_EVO, 1).fillRoundedRect(6, 9, 16, 11, 4);
    g.lineStyle(2, DRONE_EVO_DARK, 1).strokeRoundedRect(6, 9, 16, 11, 4);
    g.lineStyle(2, DRONE_EVO_HI, 0.9).lineBetween(4, 7, 10, 7).lineBetween(18, 7, 24, 7);
    g.fillStyle(DRONE_EVO_HI, 0.95).fillCircle(14, 14, 3);
    make('droneevo', 28, 28);

    // 无人机弹：薄荷绿菱形
    const droneShotPts = points([
      [6, 1],
      [11, 6],
      [6, 11],
      [1, 6],
    ]);
    g.fillStyle(w.droneHi, 1).fillPoints(droneShotPts, true, true);
    g.lineStyle(1.5, w.outline, 1).strokePoints(droneShotPts, true, true);
    make('droneshot', 12, 12);

    // 进化无人机弹：淡金菱形
    g.fillStyle(DRONE_EVO_HI, 1).fillPoints(droneShotPts, true, true);
    g.lineStyle(1.5, DRONE_EVO_DARK, 1).strokePoints(droneShotPts, true, true);
    make('droneevoshot', 12, 12);

    // 追踪导弹：钢灰弹体 + 琥珀尾焰，朝右生成，按飞行方向旋转
    g.fillStyle(w.missileHi, 0.2).fillRoundedRect(1, 2, 24, 10, 5);
    g.fillStyle(w.missile, 1).fillRoundedRect(3, 4, 19, 6, 3);
    g.lineStyle(1.5, w.outline, 1).strokeRoundedRect(3, 4, 19, 6, 3);
    g.fillStyle(w.missileHi, 1).fillTriangle(21, 2, 26, 7, 21, 12);
    g.fillStyle(w.outline, 1).fillTriangle(3, 4, 0, 1, 0, 7);
    make('missile', 28, 14);

    // 破城重弩：粗重弩箭，钢灰箭身 + 淡金箭头，朝右生成
    g.fillStyle(w.ballistaHi, 0.18).fillRoundedRect(2, 3, 34, 6, 3);
    g.fillStyle(w.ballista, 1).fillRoundedRect(4, 4, 26, 4, 2);
    g.lineStyle(1.5, w.outline, 1).strokeRoundedRect(4, 4, 26, 4, 2);
    g.fillStyle(w.ballistaHi, 1).fillTriangle(30, 1, 40, 6, 30, 11);
    g.lineStyle(1.5, w.outline, 1).strokeTriangle(30, 1, 40, 6, 30, 11);
    g.fillStyle(w.outline, 1).fillTriangle(4, 4, 0, 1, 0, 9);
    g.fillStyle(w.ballistaHi, 0.9).fillRect(8, 2, 5, 1.5);
    make('ballista', 40, 12);

    // 火球
    g.fillStyle(w.fire, 0.22).fillCircle(12, 12, 11);
    g.fillStyle(w.fire, 1).fillCircle(12, 12, 9);
    g.fillStyle(w.fireHi, 1).fillCircle(12, 12, 5);
    g.lineStyle(2, w.outline, 1).strokeCircle(12, 12, 9);
    make('fireball', 24, 24);

    // 环绕刀刃：细长叶形刀锋，沿切线方向展开
    g.fillStyle(w.blade, 0.22).fillEllipse(12, 12, 23, 8);
    const bladePts = points([
      [1, 12],
      [12, 9.4],
      [23, 12],
      [12, 14.6],
    ]);
    g.fillStyle(w.blade, 1).fillPoints(bladePts, true, true);
    g.lineStyle(1.5, w.outline, 1).strokePoints(bladePts, true, true);
    g.fillStyle(w.bladeHi, 0.9).fillEllipse(11, 12, 11, 1.8);
    make('blade', 24, 24);

    // 回旋镖：弧形弯刃
    g.lineStyle(9, w.outline, 1);
    g.beginPath();
    g.arc(18, 20, 12, Phaser.Math.DegToRad(-150), Phaser.Math.DegToRad(-30));
    g.strokePath();
    g.lineStyle(5.5, w.boomerang, 1);
    g.beginPath();
    g.arc(18, 20, 12, Phaser.Math.DegToRad(-150), Phaser.Math.DegToRad(-30));
    g.strokePath();
    g.lineStyle(2, w.boomerangHi, 0.9);
    g.beginPath();
    g.arc(18, 20, 12, Phaser.Math.DegToRad(-140), Phaser.Math.DegToRad(-70));
    g.strokePath();
    make('boomerang', 36, 26);

    // 地雷：带尖刺的圆盘
    g.lineStyle(3, w.mineAccent, 1);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.lineBetween(16 + Math.cos(a) * 5, 16 + Math.sin(a) * 5, 16 + Math.cos(a) * 13, 16 + Math.sin(a) * 13);
    }
    g.fillStyle(w.mine, 1).fillCircle(16, 16, 9);
    g.lineStyle(2.5, w.mineAccent, 1).strokeCircle(16, 16, 9);
    g.fillStyle(w.mineCore, 1).fillCircle(16, 16, 3.4);
    make('mine', 32, 32);

    // 自爆虫：圆身地雷 + 脸 + 顶部引线火花（造型自 enemy-looks 定稿）
    g.fillStyle(p.bomber, 1).fillCircle(16, 18, 11);
    g.lineStyle(2.5, p.outline, 1).strokeCircle(16, 18, 11);
    g.fillStyle(p.outline, 0.28).fillEllipse(16, 8, 10, 4.8);
    const bomberFuse: [number, number][] = [[16, 7], ...quad(16, 7, 19, 3.6, 22.6, 3.2)];
    g.lineStyle(2, p.outline, 1).strokePoints(points(bomberFuse), false, false);
    g.fillStyle(p.coin, 1).fillCircle(23.4, 3, 1.9);
    g.lineStyle(1.2, p.outline, 1).strokeCircle(23.4, 3, 1.9);
    g.fillStyle(p.eye, 1).fillCircle(12.4, 16.4, 2.1).fillCircle(19.6, 16.4, 2.1);
    g.fillStyle(p.outline, 1).fillCircle(16, 22.4, 2.2);
    g.lineStyle(1.8, p.outline, 0.45);
    g.lineBetween(8.6, 19, 6.6, 19);
    g.lineBetween(23.4, 19, 25.4, 19);
    make('bomber', 32, 32);

    // 铁甲兽：大圆身 + 胸口装甲板 + 铆钉 + 横排獠牙 + 怒眉（造型自 enemy-looks 定稿）
    g.fillStyle(p.brute, 1).fillCircle(24, 25, 17);
    g.lineStyle(3.2, p.outline, 1).strokeCircle(24, 25, 17);
    g.fillStyle(p.brutePlate, 0.28).fillRoundedRect(13, 16, 22, 8, 4);
    g.fillStyle(p.outline, 0.5).fillCircle(17, 20, 1.4).fillCircle(24, 20, 1.4).fillCircle(31, 20, 1.4);
    g.fillStyle(p.outline, 1).fillRoundedRect(15, 30.5, 18, 5, 2.5);
    g.fillStyle(0xffffff, 1).fillTriangle(19, 30.9, 21, 35.1, 23, 30.9);
    g.fillStyle(0xffffff, 1).fillTriangle(26, 30.9, 28, 35.1, 30, 30.9);
    g.fillStyle(p.eye, 1).fillCircle(18.5, 26.2, 2.5).fillCircle(29.5, 26.2, 2.5);
    g.lineStyle(1.8, p.outline, 1);
    g.lineBetween(14, 22.8, 20, 24.4);
    g.lineBetween(34, 22.8, 28, 24.4);
    make('brute', 48, 48);

    // 法师兽：兜帽 + 圆身 + 正面炮口当嘴（外深内亮），无头顶装饰（造型自 enemy-looks 定稿）
    g.fillStyle(p.caster, 1).fillTriangle(22, 5, 7, 27, 37, 27);
    g.lineStyle(2.8, p.outline, 1).strokeTriangle(22, 5, 7, 27, 37, 27);
    g.fillStyle(p.caster, 1).fillCircle(22, 29, 12);
    g.lineStyle(2.8, p.outline, 1).strokeCircle(22, 29, 12);
    g.fillStyle(p.outline, 1).fillCircle(22, 31, 5);
    g.fillStyle(p.enemyBulletHi, 1).fillCircle(22, 31, 2.8);
    g.fillStyle(p.eye, 1).fillCircle(16.5, 25, 2.1).fillCircle(27.5, 25, 2.1);
    make('caster', 44, 44);

    // 投弹兽：上仰炮管 + 金色炮口环 + 圆底座，和直线射击的法师兽一眼区分（造型自 enemy-looks 定稿）
    const mortarBarrel: [number, number][] = [
      [20, 26],
      [26, 28],
      [35, 11],
      [29, 8],
    ];
    g.fillStyle(p.mortar, 1).fillPoints(points(mortarBarrel), true, true);
    g.lineStyle(2.8, p.outline, 1).strokePoints(points(mortarBarrel), true, true);
    g.fillStyle(p.coin, 1).fillEllipse(32.5, 9.5, 8.8, 6.4);
    g.lineStyle(2.4, p.outline, 1).strokeEllipse(32.5, 9.5, 8.8, 6.4);
    g.fillStyle(p.mortar, 1).fillCircle(20, 31, 11.5);
    g.lineStyle(2.8, p.outline, 1).strokeCircle(20, 31, 11.5);
    g.fillStyle(p.eye, 1).fillCircle(16, 30, 2.1).fillCircle(24, 30, 2.1);
    const mortarMouth: [number, number][] = [[14.5, 35], ...quad(14.5, 35, 20, 37.6, 25.5, 35)];
    g.lineStyle(1.8, p.outline, 0.6).strokePoints(points(mortarMouth), false, false);
    make('mortar', 44, 44);

    // 裂空跃蛛：四长足蜘蛛 + 四眼 + 锯齿口器，蓄力后会瞬移贴脸（造型自 enemy-looks 定稿）
    g.lineStyle(3.2, p.outline, 1);
    g.lineBetween(13, 25, 6, 30);
    g.lineBetween(6, 30, 3, 36);
    g.lineBetween(16, 29, 12, 34);
    g.lineBetween(12, 34, 11.5, 38);
    g.lineBetween(27, 25, 34, 30);
    g.lineBetween(34, 30, 37, 36);
    g.lineBetween(24, 29, 28, 34);
    g.lineBetween(28, 34, 28.5, 38);
    g.fillStyle(p.pouncer, 1).fillCircle(20, 19, 11);
    g.lineStyle(2.8, p.outline, 1).strokeCircle(20, 19, 11);
    g.fillStyle(p.eye, 1).fillCircle(15.5, 15.5, 2.3).fillCircle(24.5, 15.5, 2.3);
    g.fillStyle(p.eye, 1).fillCircle(13, 20.6, 1.4).fillCircle(27, 20.6, 1.4);
    g.lineStyle(1.8, 0xffffff, 1);
    g.lineBetween(16.6, 27.6, 18.2, 24.4);
    g.lineBetween(18.2, 24.4, 19.4, 27.6);
    g.lineBetween(19.4, 27.6, 20.6, 24.4);
    g.lineBetween(20.6, 24.4, 22.2, 27.6);
    make('pouncer', 40, 40);

    // 雷电兽：云团身体 + 头顶闪电 + 锯齿嘴，表示瞬发雷击（造型自 enemy-looks 定稿）
    const thunderCloud: [number, number][] = [
      [9, 31],
      ...quad(9, 31, 4, 31, 4, 26),
      ...quad(4, 26, 4, 21, 9.5, 21),
      ...quad(9.5, 21, 10, 14, 17, 14),
      ...quad(17, 14, 22, 14, 24.5, 18),
      ...quad(24.5, 18, 28, 16, 31, 19),
      ...quad(31, 19, 35, 20, 35, 25.5),
      ...quad(35, 25.5, 35, 31, 30, 31),
    ];
    g.fillStyle(p.thunder, 1).fillPoints(points(thunderCloud), true, true);
    g.lineStyle(2.6, p.outline, 1).strokePoints(points(thunderCloud), true, true);
    const thunderBolt: [number, number][] = [
      [20, 4],
      [15, 14],
      [18.6, 14],
      [17, 21],
      [25, 10],
      [21, 10],
    ];
    g.fillStyle(0xffffff, 1).fillPoints(points(thunderBolt), true, true);
    g.lineStyle(1.4, p.outline, 1).strokePoints(points(thunderBolt), true, true);
    g.lineStyle(2, p.outline, 1);
    g.lineBetween(14, 28, 17.5, 25.6);
    g.lineBetween(17.5, 25.6, 20, 28);
    g.lineBetween(20, 28, 22.5, 25.6);
    g.lineBetween(22.5, 25.6, 26, 28);
    g.fillStyle(p.eye, 1).fillCircle(15.6, 24, 2).fillCircle(24.4, 24, 2);
    make('thunder', 40, 40);

    // 盾牌兽：正面大盾 + 内板 + 铆钉 + 露齿嘴，血量极高的冲锋单位（造型自 enemy-looks 定稿）
    const bulwarkShield: [number, number][] = [
      [11, 8],
      [37, 8],
      ...quad(37, 8, 40, 8, 40, 12),
      [40, 28],
      ...quad(40, 28, 40, 37, 24, 42),
      ...quad(24, 42, 8, 37, 8, 28),
      [8, 12],
      ...quad(8, 12, 8, 8, 11, 8),
    ];
    g.fillStyle(p.bulwark, 1).fillPoints(points(bulwarkShield), true, true);
    g.lineStyle(3.2, p.outline, 1).strokePoints(points(bulwarkShield), true, true);
    const bulwarkInner: [number, number][] = [
      [13, 16],
      [35, 16],
      [35, 29],
      ...quad(35, 29, 35, 33.5, 24, 37),
      ...quad(24, 37, 13, 33.5, 13, 29),
    ];
    g.fillStyle(p.outline, 0.16).fillPoints(points(bulwarkInner), true, true);
    g.fillStyle(p.outline, 0.45).fillCircle(16, 19, 1.9).fillCircle(32, 19, 1.9);
    const bulwarkMouth: [number, number][] = [[17.5, 29.5], ...quad(17.5, 29.5, 24, 36.6, 30.5, 29.5)];
    g.fillStyle(p.outline, 1).fillPoints(points(bulwarkMouth), true, true);
    g.fillStyle(0xffffff, 1).fillTriangle(19.8, 30.2, 21.2, 33.1, 22.6, 30.2);
    g.fillStyle(0xffffff, 1).fillTriangle(25.4, 30.2, 26.8, 33.1, 28.2, 30.2);
    g.fillStyle(p.eye, 1).fillCircle(18, 12, 1.9).fillCircle(30, 12, 1.9);
    make('bulwark', 48, 48);

    // 追击兽：尖耳 + 怒眉 + 大嘴 + 舌头，追得越久跑得越快（造型自 enemy-looks 定稿）
    const stalkerEarL: [number, number][] = [
      [9, 17],
      [8, 2],
      [19, 12],
    ];
    const stalkerEarR: [number, number][] = [
      [31, 17],
      [32, 2],
      [21, 12],
    ];
    g.fillStyle(p.stalker, 1).fillPoints(points(stalkerEarL), true, true);
    g.lineStyle(2.4, p.outline, 1).strokePoints(points(stalkerEarL), true, true);
    g.fillStyle(p.stalker, 1).fillPoints(points(stalkerEarR), true, true);
    g.lineStyle(2.4, p.outline, 1).strokePoints(points(stalkerEarR), true, true);
    g.fillStyle(p.stalker, 1).fillCircle(20, 23, 12);
    g.lineStyle(2.8, p.outline, 1).strokeCircle(20, 23, 12);
    const stalkerMouth: [number, number][] = [[13, 24], ...quad(13, 24, 20, 32, 27, 24)];
    g.fillStyle(p.outline, 1).fillPoints(points(stalkerMouth), true, true);
    const stalkerTongue: [number, number][] = [
      [18.2, 27.8],
      [22.2, 27.8],
      ...quad(22.2, 27.8, 22.6, 31.8, 20.2, 32),
      ...quad(20.2, 32, 17.8, 31.8, 18.2, 27.8),
    ];
    g.fillStyle(p.cheek !== 0 ? p.cheek : 0xff8fb0, 1).fillPoints(points(stalkerTongue), true, true);
    g.lineStyle(1.2, p.outline, 1).strokePoints(points(stalkerTongue), true, true);
    g.fillStyle(p.eye, 1).fillCircle(15.5, 20, 2.3).fillCircle(24.5, 20, 2.3);
    g.lineStyle(1.8, p.outline, 1);
    g.lineBetween(11.4, 16.6, 16, 18.6);
    g.lineBetween(28.6, 16.6, 24, 18.6);
    g.lineStyle(1.6, p.outline, 0.4);
    g.lineBetween(1.5, 18, 5.5, 18);
    g.lineBetween(0.5, 24, 4.5, 24);
    g.lineBetween(2.5, 30, 5.5, 30);
    make('stalker', 40, 40);

    // 火焰兽：火苗本体 + 内焰 + 四周火舌，贴身会持续烫伤（造型自 enemy-looks 定稿，无圆形光晕）
    const flameTongueR: [number, number][] = [
      [29.5, 17],
      ...quad(29.5, 17, 35.5, 13.5, 34.8, 20),
      ...quad(34.8, 20, 34.2, 25, 29.8, 26),
    ];
    const flameTongueL: [number, number][] = [
      [10.5, 21],
      ...quad(10.5, 21, 4.6, 22.8, 5.2, 16.4),
      ...quad(5.2, 16.4, 5.8, 12, 10.4, 15.6),
    ];
    const flameTongueBL: [number, number][] = [
      [14.4, 33.4],
      ...quad(14.4, 33.4, 12, 38.6, 16.6, 37.8),
      ...quad(16.6, 37.8, 19.4, 37.2, 19.8, 33.8),
    ];
    const flameTongueBR: [number, number][] = [
      [25.6, 33.4],
      ...quad(25.6, 33.4, 28, 38.6, 23.4, 37.8),
      ...quad(23.4, 37.8, 20.6, 37.2, 20.2, 33.8),
    ];
    for (const tongue of [flameTongueR, flameTongueL, flameTongueBL, flameTongueBR]) {
      g.fillStyle(p.flame, 1).fillPoints(points(tongue), true, true);
      g.lineStyle(2.2, p.outline, 1).strokePoints(points(tongue), true, true);
    }
    const flameBody: [number, number][] = [
      [20, 2],
      ...cubic(20, 2, 24.6, 8.6, 30.6, 11.6, 29.8, 19.4),
      ...cubic(29.8, 19.4, 29.2, 23.6, 26.8, 25.6, 27.2, 29.2),
      ...cubic(27.2, 29.2, 27.6, 33.4, 24.6, 35.8, 20, 35.8),
      ...cubic(20, 35.8, 15.4, 35.8, 12.4, 33.4, 12.8, 29.2),
      ...cubic(12.8, 29.2, 13.2, 25.6, 10.8, 23.6, 10.2, 19.4),
      ...cubic(10.2, 19.4, 9.4, 11.6, 15.4, 8.6, 20, 2),
    ];
    g.fillStyle(p.flame, 1).fillPoints(points(flameBody), true, true);
    g.lineStyle(2.8, p.outline, 1).strokePoints(points(flameBody), true, true);
    const flameInner: [number, number][] = [
      [20, 12],
      ...cubic(20, 12, 23.4, 17.6, 25.6, 20.8, 24.4, 26),
      ...cubic(24.4, 26, 23.6, 29.6, 20.6, 31, 18.4, 29.4),
      ...cubic(18.4, 29.4, 16.2, 27.8, 16.6, 24.6, 18, 21.6),
      ...cubic(18, 21.6, 18.8, 19.6, 19.4, 16, 20, 12),
    ];
    g.fillStyle(0xffd166, 0.95).fillPoints(points(flameInner), true, true);
    g.fillStyle(p.eye, 1).fillCircle(16.4, 25, 2).fillCircle(23.6, 25, 2);
    const flameMouth: [number, number][] = [[16.6, 29.2], ...quad(16.6, 29.2, 20, 32, 23.4, 29.2)];
    g.lineStyle(2, p.outline, 1).strokePoints(points(flameMouth), false, false);
    make('flame', 40, 40);

    // 敌方慢速弹：紫色光球，深色描边保证浅色主题也清晰
    g.fillStyle(p.enemyBullet, 0.25).fillCircle(10, 10, 10);
    g.fillStyle(p.enemyBullet, 1).fillCircle(10, 10, 6);
    g.lineStyle(2, p.outline, 1).strokeCircle(10, 10, 6);
    g.fillStyle(p.enemyBulletHi, 0.95).fillCircle(8, 8, 2.4);
    make('ebullet', 20, 20);

    // 宝箱虫：金色箱子，击败掉落大量金币
    g.fillStyle(p.treasure, 1).fillRoundedRect(4, 12, 32, 20, 4);
    g.fillStyle(p.coin, 1).fillRoundedRect(4, 12, 32, 8, 3);
    g.lineStyle(3, p.outline, 1).strokeRoundedRect(4, 12, 32, 20, 4);
    g.lineStyle(2.5, p.outline, 1).lineBetween(4, 20, 36, 20);
    g.fillStyle(p.outline, 1).fillRect(17, 18, 6, 8);
    g.fillStyle(p.coinHi, 1).fillCircle(20, 22, 1.8);
    make('treasure', 40, 40);

    // Boss：深渊领主——尖冠 + 弯角 + 巨瞳 + 獠牙，全套贴图里最特别的一只
    // 外层光晕：拉出与其他怪完全不同的体量感
    g.fillStyle(p.bossAccent, 0.1).fillCircle(60, 60, 58);
    g.lineStyle(2, p.bossAccent, 0.3).strokeCircle(60, 60, 52);
    // 尖冠：28 齿锯齿环，深色描边压住金色尖刺
    const crownPts: [number, number][] = [];
    for (let i = 0; i < 28; i++) {
      const r = i % 2 === 0 ? 54 : 43;
      const a = (i / 28) * Math.PI * 2 - Math.PI / 2;
      crownPts.push([60 + Math.cos(a) * r, 60 + Math.sin(a) * r]);
    }
    g.fillStyle(p.bossAccent, 1).fillPoints(points(crownPts), true, true);
    g.lineStyle(3, p.outline, 1).strokePoints(points(crownPts), true, true);
    // 底部双尖刺
    g.fillStyle(p.bossAccent, 1).fillTriangle(44, 84, 54, 108, 60, 88);
    g.fillStyle(p.bossAccent, 1).fillTriangle(76, 84, 66, 108, 60, 88);
    // 左右弯角：先粗描边再叠金色内芯，做出立体弯钩
    const horn = (cx: number, from: number, to: number): void => {
      g.lineStyle(16, p.outline, 1);
      g.beginPath();
      g.arc(cx, 42, 27, Phaser.Math.DegToRad(from), Phaser.Math.DegToRad(to));
      g.strokePath();
      g.lineStyle(9, p.bossAccent, 1);
      g.beginPath();
      g.arc(cx, 42, 27, Phaser.Math.DegToRad(from), Phaser.Math.DegToRad(to));
      g.strokePath();
    };
    horn(41, 150, 255);
    horn(79, -75, 30);
    // 主体
    g.fillStyle(p.boss, 1).fillCircle(60, 60, 34);
    g.lineStyle(4, p.outline, 1).strokeCircle(60, 60, 34);
    // 头冠护甲：压出深色额头与金色镶边
    g.fillStyle(p.outline, 1).fillPoints(
      points([
        [60, 18],
        [88, 32],
        [84, 45],
        [36, 45],
        [32, 32],
      ]),
      true,
      true
    );
    g.lineStyle(2.5, p.bossAccent, 0.9).lineBetween(34, 45, 86, 45);
    // 肩甲：左右各一块斜切护甲，避免画成圆环与巨瞳抢视觉
    const pauldron = (flip: boolean): void => {
      const x = (v: number): number => (flip ? 120 - v : v);
      const plate = points([
        [x(6), 74],
        [x(30), 68],
        [x(38), 84],
        [x(16), 96],
      ]);
      g.fillStyle(p.boss, 1).fillPoints(plate, true, true);
      g.lineStyle(3.5, p.outline, 1).strokePoints(plate, true, true);
      g.lineStyle(3, p.bossAccent, 0.9).lineBetween(x(14), 76, x(32), 72);
      g.fillStyle(p.bossAccent, 1).fillCircle(x(23), 88, 3.2);
    };
    pauldron(false);
    pauldron(true);
    // 巨瞳：金色光晕 + 竖瞳 + 高光
    g.fillStyle(p.bossAccent, 0.25).fillCircle(60, 58, 27);
    g.fillStyle(p.outline, 1).fillCircle(60, 58, 22);
    g.fillStyle(p.bossAccent, 1).fillCircle(60, 58, 16);
    g.lineStyle(2.5, p.outline, 0.8).strokeCircle(60, 58, 11);
    g.fillStyle(p.eye, 1).fillEllipse(60, 58, 7, 22);
    g.fillStyle(0xffffff, 0.9).fillCircle(53, 50, 4);
    // 獠牙巨口
    g.fillStyle(p.outline, 1).fillRoundedRect(42, 82, 36, 15, 7);
    g.fillStyle(p.coinHi, 1);
    g.fillTriangle(47, 83, 56, 83, 51, 92);
    g.fillTriangle(64, 83, 73, 83, 68, 92);
    g.fillTriangle(57, 95, 63, 95, 60, 87);
    make('boss', 120, 120);

    // 金币：固定金黄色圆形硬币 + 面值纹 + 高光，不随皮肤色相漂移（翻转动画在 GameScene 里做）
    g.fillStyle(COIN_DARK, 1).fillCircle(10, 10, 9);
    g.fillStyle(COIN_GOLD, 1).fillCircle(10, 10, 7.8);
    g.lineStyle(1.4, 0x0b1116, 1).strokeCircle(10, 10, 9);
    g.lineStyle(1.2, COIN_DARK, 0.9).strokeCircle(10, 10, 6.1);
    // 币面「¥」：两道斜杠 + 竖干 + 两道横杠
    g.lineStyle(1.3, COIN_DARK, 0.95);
    g.lineBetween(7.2, 6.2, 10, 9.2);
    g.lineBetween(12.8, 6.2, 10, 9.2);
    g.lineBetween(10, 9.2, 10, 13.2);
    g.lineBetween(7.7, 10.6, 12.3, 10.6);
    g.lineBetween(7.7, 11.9, 12.3, 11.9);
    g.fillStyle(COIN_HI, 0.9).fillCircle(6.8, 6.4, 1.8);
    make('coin', 20, 20);

    // 回血包：白底红十字
    g.fillStyle(p.medkit, 1).fillRoundedRect(3, 3, 20, 20, 6);
    g.lineStyle(2.5, p.outline, 1).strokeRoundedRect(3, 3, 20, 20, 6);
    g.fillStyle(0xef6b6b, 1).fillRect(11, 6.5, 4, 13).fillRect(6.5, 11, 13, 4);
    make('medkit', 26, 26);

    // 属性宝石：紫色菱形
    const gemPts = points([
      [13, 2],
      [23, 13],
      [13, 24],
      [3, 13],
    ]);
    g.fillStyle(p.gem, 0.22).fillCircle(13, 13, 13);
    g.fillStyle(p.gem, 1).fillPoints(gemPts, true, true);
    g.lineStyle(2.5, p.outline, 1).strokePoints(gemPts, true, true);
    g.fillStyle(p.gemHi, 0.9).fillPoints(
      points([
        [13, 4],
        [19, 13],
        [13, 13],
        [7, 13],
      ]),
      true,
      true
    );
    make('gem', 26, 26);

    // 额外金币：鼓起的钱袋 + 系带 + 袋面金币纹（固定金黄色）
    g.fillStyle(COIN_GOLD, 1).fillCircle(13, 16, 9);
    g.fillStyle(COIN_GOLD, 1).fillRoundedRect(9, 5, 8, 7, 3);
    g.lineStyle(2.5, COIN_DARK, 1).strokeCircle(13, 16, 9);
    g.lineStyle(2.5, COIN_DARK, 1).strokeRoundedRect(9, 5, 8, 7, 3);
    g.fillStyle(COIN_DARK, 1).fillRect(8.5, 9, 9, 2.5);
    g.fillStyle(COIN_HI, 0.9).fillCircle(9.5, 13.5, 2.4);
    g.lineStyle(1.8, COIN_DARK, 0.9).strokeCircle(14.5, 17.5, 3.2);
    make('coinbag', 26, 26);

    // 额外抽卡机会：卡面 + 2×2 选点
    g.fillStyle(p.coinHi, 1).fillRoundedRect(3, 4, 20, 18, 4);
    g.lineStyle(2.5, p.outline, 1).strokeRoundedRect(3, 4, 20, 18, 4);
    g.fillStyle(p.gem, 1).fillCircle(9.5, 10.5, 2.3);
    g.fillStyle(p.gem, 1).fillCircle(16.5, 10.5, 2.3);
    g.fillStyle(p.gem, 1).fillCircle(9.5, 16, 2.3);
    g.fillStyle(p.gem, 1).fillCircle(16.5, 16, 2.3);
    make('ticket', 26, 26);

    // 武器碎片：橙色菱形
    g.fillStyle(p.shard, 0.22).fillCircle(13, 13, 13);
    g.fillStyle(p.shard, 1).fillPoints(gemPts, true, true);
    g.lineStyle(2.5, p.outline, 1).strokePoints(gemPts, true, true);
    g.fillStyle(p.shardHi, 1).fillRect(11, 8, 3, 10).fillRect(8, 11, 9, 4);
    make('shard', 26, 26);

    // 抽奖宝箱：箱体 + 盖子 + 锁扣，比升级卡牌更「重」的轮廓
    g.fillStyle(p.coin, 1).fillRoundedRect(2, 9, 22, 14, 4);
    g.fillStyle(p.coinHi, 1).fillRoundedRect(2, 3.5, 22, 9, 4);
    g.fillStyle(p.coinHi, 1).fillRect(5, 5, 16, 2);
    g.lineStyle(2, p.outline, 1).lineBetween(2.5, 11, 23.5, 11);
    g.fillStyle(p.outline, 1).fillRoundedRect(10.5, 9.5, 5, 7, 2);
    g.lineStyle(2.5, p.outline, 1).strokeRoundedRect(2, 3, 22, 20, 5);
    make('chest', 26, 26);

    // 爆破桶：红橙桶身 + 金属箍圈 + 火焰警示标，打爆或冲刺撞爆可清群
    g.fillStyle(0xe85d3a, 1).fillRoundedRect(2, 3, 20, 24, 5);
    g.fillStyle(0xff8a5c, 1).fillRoundedRect(4, 5, 5, 20, 2);
    g.fillStyle(0x7a2a1b, 1).fillRect(1.5, 8, 21, 3).fillRect(1.5, 20, 21, 3);
    g.fillStyle(0xffd166, 1).fillCircle(12, 15.5, 4.2);
    g.fillStyle(0xe85d3a, 1).fillCircle(12, 16.8, 2.2);
    g.lineStyle(2.5, p.outline, 1).strokeRoundedRect(2, 3, 20, 24, 5);
    make('barrel', 24, 30);

    // 补给箱：青绿箱身 + 白色十字绷带，玩家触碰直接开箱（与抽奖宝箱金色区分）
    g.fillStyle(0x3aa38a, 1).fillRoundedRect(1.5, 4, 27, 20, 4);
    g.fillStyle(0x63c9ae, 1).fillRoundedRect(3, 5, 24, 6, 2);
    g.fillStyle(0xf4f7f5, 1).fillRect(12.5, 8, 5, 13).fillRect(8.5, 12, 13, 5);
    g.lineStyle(2.5, p.outline, 1).strokeRoundedRect(1.5, 4, 27, 20, 4);
    make('supplybox', 30, 28);

    // 命中火花：四角星（会被 tint 成主题彩纸色）
    const sparkPts = points([
      [6, 0],
      [7.8, 4.2],
      [12, 6],
      [7.8, 7.8],
      [6, 12],
      [4.2, 7.8],
      [0, 6],
      [4.2, 4.2],
    ]);
    g.fillStyle(0xffffff, 1).fillPoints(sparkPts, true, true);
    make('spark', 12, 12);

    // 柔光圆点：投射物拖尾用
    g.fillStyle(0xffffff, 0.12).fillCircle(16, 16, 16);
    g.fillStyle(0xffffff, 0.22).fillCircle(16, 16, 11);
    g.fillStyle(0xffffff, 0.5).fillCircle(16, 16, 6);
    g.fillStyle(0xffffff, 1).fillCircle(16, 16, 3);
    make('dot', 32, 32);

    // 背景不再走 64px 网格：主题背景统一由 makeBackdrop 按 BackdropSpec 烘焙

    // 通用冲击环
    g.lineStyle(4, p.ring, 0.9).strokeCircle(32, 32, 28);
    make('ring', 64, 64);

    // 高阶玩家光环：四段弧线，旋转时可见；白色由 PlayerAura 统一 tint
    g.lineStyle(4, 0xffffff, 1);
    for (let i = 0; i < 4; i++) {
      const start = (i * Math.PI) / 2 + 0.16;
      g.beginPath();
      g.arc(32, 32, 26, start, start + Math.PI / 2 - 0.5);
      g.strokePath();
    }
    make('halo', 64, 64);

    g.destroy();

    if (theme.sticker) {
      for (const base of STICKER_HALO) BootScene.applyStickerHalo(scene, theme, base, ss);
    } else if (theme.pixel) {
      for (const base of bases) BootScene.pixelate(scene, theme.id, base, ss);
    }
    BootScene.makeBackdrop(scene, theme);
  }

  /**
   * 把 2 倍烘焙的贴图按逻辑尺寸上屏：四边形缩到 1/ss，UV 仍铺满整张贴图。
   * 这样显示尺寸、原点、判定范围都和原来一致，只是采样源多了 ss 倍细节。
   */
  private static fitLogicalFrame(scene: Phaser.Scene, key: string, logicalWidth: number, logicalHeight: number): void {
    if (!scene.textures.exists(key)) return;
    const frame = scene.textures.get(key).get();
    frame.setSize(logicalWidth, logicalHeight);
    frame.setUVs(logicalWidth, logicalHeight, 0, 0, 1, 1);
  }

  /** 像素主题：先降采样再最近邻放大，得到硬边像素块，并关闭纹理平滑 */
  private static pixelate(scene: Phaser.Scene, themeId: ThemeId, base: string, ss: number): void {
    const srcKey = `build_${themeId}_${base}`;
    if (!scene.textures.exists(srcKey)) return;
    const src = scene.textures.get(srcKey).getSourceImage() as HTMLCanvasElement;
    const w = src.width;
    const h = src.height;
    // 像素块大小按逻辑尺寸算，烘焙倍率不影响观感
    const factor = Math.max(2, Math.round(Math.max(w, h) / ss / 21));
    const sw = Math.max(1, Math.round(w / ss / factor));
    const sh = Math.max(1, Math.round(h / ss / factor));
    const small = document.createElement('canvas');
    small.width = sw;
    small.height = sh;
    const sctx = small.getContext('2d');
    if (!sctx) return;
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(src, 0, 0, sw, sh);
    const tex = scene.textures.createCanvas(`${themeId}_${base}`, w, h);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, sw, sh, 0, 0, w, h);
    tex.refresh();
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    if (ss > 1) BootScene.fitLogicalFrame(scene, `${themeId}_${base}`, w / ss, h / ss);
    scene.textures.remove(srcKey);
  }

  /** 给贴纸主题的贴图补白色厚边 + 撞色偏移投影，模拟手剪贴纸 */
  private static applyStickerHalo(scene: Phaser.Scene, theme: ThemeDef, base: string, ss: number): void {
    const srcKey = `build_${theme.id}_${base}`;
    if (!scene.textures.exists(srcKey)) return;
    const src = scene.textures.get(srcKey).getSourceImage() as HTMLCanvasElement;
    const w = src.width;
    const h = src.height;
    // 厚边与投影的像素量按烘焙倍率放大，观感上的粗细保持不变
    const pad = 6 * ss;
    const tex = scene.textures.createCanvas(`${theme.id}_${base}`, w + pad * 2, h + pad * 2);
    if (!tex) return;
    const ctx = tex.getContext();

    const silhouette = (fill: string): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const sc = c.getContext('2d');
      if (!sc) return c;
      sc.drawImage(src, 0, 0);
      sc.globalCompositeOperation = 'source-in';
      sc.fillStyle = fill;
      sc.fillRect(0, 0, w, h);
      return c;
    };

    // 先压一层撞色投影，再铺一圈白色厚边，最后叠原图
    ctx.drawImage(silhouette(stickerShadow(theme)), pad + 3 * ss, pad + 4 * ss);
    const white = silhouette('#ffffff');
    const offsets: [number, number][] = [
      [-3, 0],
      [3, 0],
      [0, -3],
      [0, 3],
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2],
      [0, 0],
    ];
    for (const [dx, dy] of offsets) ctx.drawImage(white, pad + dx * ss, pad + dy * ss);
    ctx.drawImage(src, pad, pad);
    tex.refresh();
    if (ss > 1) {
      BootScene.fitLogicalFrame(scene, `${theme.id}_${base}`, w / ss + 12, h / ss + 12);
    }
    scene.textures.remove(srcKey);
  }

  /**
   * 主题背景：远层逻辑平铺周期 384（不透明纯色底 + 大色块与晕染，按 0.35 倍速滚动）、
   * 近景层周期 512（透明底上只留笔触、流体、网点与星点，1:1 滚动），两层叠出视差纵深。
   * 两张贴图都按 BACKDROP_SIZE × BACKDROP_TEX_SS 的方形 2 倍烘焙，场景里用
   * backdropTileScale(layer) / backdropScrollFactor(layer) 换算平铺尺寸与滚动倍率；
   * 绘制逻辑与校验在 src/game/backdrop.ts、backdropPaint.ts。
   */
  private static makeBackdrop(scene: Phaser.Scene, theme: ThemeDef): void {
    BootScene.paintBackdropTexture(scene, `${theme.id}_grid`, theme, 'near');
    BootScene.paintBackdropTexture(scene, `${theme.id}_bgfar`, theme, 'far');
  }

  private static paintBackdropTexture(scene: Phaser.Scene, key: string, theme: ThemeDef, layer: 'near' | 'far'): void {
    // 两层都烘焙成同样的方形高分辨率贴图，平铺周期差异交给 TileSprite 的 tileScale
    const physical = BACKDROP_SIZE * BACKDROP_TEX_SS;
    const tex = scene.textures.createCanvas(key, physical, physical);
    if (!tex) return;
    paintBackdrop(tex.getContext(), theme.backdrop, theme.bg, layer, physical, {
      // 远层铺不透明底，近景层保持透明叠在远层之上
      transparentBase: layer === 'near',
    });
    tex.refresh();
  }
}
