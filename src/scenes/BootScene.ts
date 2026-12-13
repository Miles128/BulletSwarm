import Phaser from 'phaser';
import { THEMES, WEAPON_FX, stickerShadow } from '../game/theme';
import type { ThemeDef, ThemeId } from '../game/theme';

/** 贴纸主题里需要补白色厚边 + 撞色投影的贴图 */
const STICKER_HALO = [
  'player',
  'slime',
  'runner',
  'charger',
  'tank',
  'elite',
  'dagger',
  'bullet',
  'shuriken',
  'drone',
  'droneshot',
  'missile',
  'fireball',
  'blade',
  'boomerang',
  'mine',
  'bomber',
  'brute',
  'caster',
  'mortar',
  'ebullet',
  'treasure',
  'boss',
  'coin',
  'medkit',
  'gem',
  'shard',
  'card',
  'coinbag',
  'ticket',
];

/** 金币类贴图固定金黄色，不随皮肤色相漂移，保证货币一眼可辨 */
const COIN_GOLD = 0xffcf3f;
const COIN_DARK = 0xb06a00;
const COIN_HI = 0xfff6c9;

/**
 * 所有美术都在运行时用 Graphics 生成，不依赖外部图片资源。
 * 每个主题各生成一套同名贴图（键前缀 candy_ / neon_ / sticker_），切换皮肤只需换键。
 */
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    for (const theme of THEMES) this.drawTheme(theme);
    this.scene.start('Game');
  }

  private drawTheme(theme: ThemeDef): void {
    const g = this.add.graphics();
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
    const make = (base: string, w: number, h: number): void => {
      bases.push(base);
      g.generateTexture(key(base), w, h);
      g.clear();
    };
    const points = (list: [number, number][]): Phaser.Geom.Point[] =>
      list.map(([x, y]) => new Phaser.Geom.Point(x, y));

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

    // 冲锋兽：楔形头部 + 速度尾迹，冲锋时按方向旋转
    g.fillStyle(p.charger, 0.22).fillTriangle(3, 20, 15, 13, 15, 27);
    g.fillStyle(p.charger, 1).fillCircle(17, 20, 11);
    g.lineStyle(3, p.outline, 1).strokeCircle(17, 20, 11);
    g.fillStyle(p.charger, 1).fillTriangle(36, 20, 21, 9, 21, 31);
    g.lineStyle(3, p.outline, 1).strokeTriangle(36, 20, 21, 9, 21, 31);
    g.fillStyle(0xffffff, 0.5).fillEllipse(13, 16, 8, 5);
    g.fillStyle(p.eye, 1).fillCircle(20, 17, 2.2).fillCircle(26, 19, 2.2);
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

    // 追踪导弹：钢灰弹体 + 琥珀尾焰，朝右生成，按飞行方向旋转
    g.fillStyle(w.missileHi, 0.2).fillRoundedRect(1, 2, 24, 10, 5);
    g.fillStyle(w.missile, 1).fillRoundedRect(3, 4, 19, 6, 3);
    g.lineStyle(1.5, w.outline, 1).strokeRoundedRect(3, 4, 19, 6, 3);
    g.fillStyle(w.missileHi, 1).fillTriangle(21, 2, 26, 7, 21, 12);
    g.fillStyle(w.outline, 1).fillTriangle(3, 4, 0, 1, 0, 7);
    make('missile', 28, 14);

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

    // 自爆虫：红色带引信
    g.fillStyle(p.bomber, 1).fillCircle(16, 17, 11);
    g.lineStyle(2.5, p.outline, 1).strokeCircle(16, 17, 11);
    g.fillStyle(p.coin, 1).fillCircle(16, 7, 3.2);
    make('bomber', 32, 32);

    // 铁甲兽：装甲圆盘
    g.fillStyle(p.brute, 1).fillCircle(24, 24, 18);
    g.lineStyle(3, p.outline, 1).strokeCircle(24, 24, 18);
    g.fillStyle(p.brutePlate, 0.55).fillRoundedRect(12, 19, 24, 8, 4);
    g.fillStyle(p.coin, 1).fillCircle(24, 23, 3);
    make('brute', 48, 48);

    // 法师兽：兜帽法袍 + 蓄力核心，一眼能读出远程单位
    g.fillStyle(p.caster, 0.18).fillCircle(22, 26, 19);
    g.fillStyle(p.caster, 1).fillTriangle(22, 6, 8, 26, 36, 26);
    g.lineStyle(3, p.outline, 1).strokeTriangle(22, 6, 8, 26, 36, 26);
    g.fillStyle(p.caster, 1).fillCircle(22, 29, 12);
    g.lineStyle(3, p.outline, 1).strokeCircle(22, 29, 12);
    g.fillStyle(p.enemyBulletHi, 1).fillCircle(22, 29, 4);
    g.fillStyle(p.outline, 1).fillCircle(17, 25, 2).fillCircle(27, 25, 2);
    make('caster', 44, 44);

    // 投弹兽：短粗炮管 + 圆底座 + 炮口亮环，和直线射击的法师兽一眼区分
    g.fillStyle(p.mortar, 0.18).fillCircle(22, 26, 20);
    g.fillStyle(p.outline, 1).fillRoundedRect(15, 4, 14, 26, 7);
    g.fillStyle(p.mortar, 1).fillRoundedRect(17, 7, 10, 21, 5);
    g.fillStyle(p.coin, 1).fillCircle(22, 11, 5);
    g.lineStyle(2.5, p.outline, 1).strokeCircle(22, 11, 5);
    g.fillStyle(p.mortar, 1).fillCircle(22, 31, 13);
    g.lineStyle(3, p.outline, 1).strokeCircle(22, 31, 13);
    g.fillStyle(p.eye, 1).fillCircle(17, 31, 2.2).fillCircle(27, 31, 2.2);
    make('mortar', 44, 44);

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

    // 升级卡牌：圆角卡面 + 中央星标
    g.fillStyle(p.coinHi, 1).fillRoundedRect(3, 2, 20, 22, 5);
    g.lineStyle(2.5, p.outline, 1).strokeRoundedRect(3, 2, 20, 22, 5);
    g.fillStyle(p.coin, 1).fillRoundedRect(6.5, 6, 13, 15, 3);
    g.fillStyle(p.coinHi, 1).fillPoints(
      points([
        [13, 7.5],
        [14.41, 11.06],
        [18.23, 11.3],
        [15.28, 13.74],
        [16.23, 17.45],
        [13, 15.4],
        [9.77, 17.45],
        [10.72, 13.74],
        [7.77, 11.3],
        [11.59, 11.06],
      ]),
      true,
      true
    );
    make('card', 26, 26);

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

    // 背景网格（64px）：贴纸主题改用 makeStickerBackdrop 生成的大图，像素主题用硬边棋盘格
    if (theme.pixel) {
      for (let y = 0; y < 64; y += 16) {
        for (let x = 0; x < 64; x += 16) {
          if ((x / 16 + y / 16) % 2 === 0) g.fillStyle(p.grid, 0.1).fillRect(x, y, 16, 16);
        }
      }
      make('grid', 64, 64);
    } else if (!theme.sticker) {
      g.lineStyle(1, p.grid, p.gridAlpha);
      g.lineBetween(0, 0, 64, 0);
      g.lineBetween(0, 0, 0, 64);
      g.fillStyle(p.grid, p.gridAlpha * 1.8).fillCircle(32, 32, 1.4);
      make('grid', 64, 64);
    }

    // 通用冲击环
    g.lineStyle(4, p.ring, 0.9).strokeCircle(32, 32, 28);
    make('ring', 64, 64);

    g.destroy();

    if (theme.sticker) {
      for (const base of STICKER_HALO) this.applyStickerHalo(theme, base);
      this.makeStickerBackdrop(theme);
    } else if (theme.pixel) {
      for (const base of bases) this.pixelate(theme.id, base);
    }
  }

  /** 像素主题：先降采样再最近邻放大，得到硬边像素块，并关闭纹理平滑 */
  private pixelate(themeId: ThemeId, base: string): void {
    const srcKey = `build_${themeId}_${base}`;
    if (!this.textures.exists(srcKey)) return;
    const src = this.textures.get(srcKey).getSourceImage() as HTMLCanvasElement;
    const w = src.width;
    const h = src.height;
    const factor = Math.max(2, Math.round(Math.max(w, h) / 21));
    const sw = Math.max(1, Math.round(w / factor));
    const sh = Math.max(1, Math.round(h / factor));
    const small = document.createElement('canvas');
    small.width = sw;
    small.height = sh;
    const sctx = small.getContext('2d');
    if (!sctx) return;
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(src, 0, 0, sw, sh);
    const tex = this.textures.createCanvas(`${themeId}_${base}`, w, h);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, sw, sh, 0, 0, w, h);
    tex.refresh();
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.textures.remove(srcKey);
  }

  /** 给贴纸主题的贴图补白色厚边 + 撞色偏移投影，模拟手剪贴纸 */
  private applyStickerHalo(theme: ThemeDef, base: string): void {
    const srcKey = `build_${theme.id}_${base}`;
    if (!this.textures.exists(srcKey)) return;
    const src = this.textures.get(srcKey).getSourceImage() as HTMLCanvasElement;
    const w = src.width;
    const h = src.height;
    const pad = 6;
    const tex = this.textures.createCanvas(`${theme.id}_${base}`, w + pad * 2, h + pad * 2);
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
    ctx.drawImage(silhouette(stickerShadow(theme)), pad + 3, pad + 4);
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
    for (const [dx, dy] of offsets) ctx.drawImage(white, pad + dx, pad + dy);
    ctx.drawImage(src, pad, pad);
    tex.refresh();
    this.textures.remove(srcKey);
  }

  /** 贴纸背景：暖色渐变 + 半调网点，无缝平铺；取主题调色板，随机皮肤也能匹配 */
  private makeStickerBackdrop(theme: ThemeDef): void {
    const size = 512;
    const p = theme.palette;
    const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
    const rgb = (c: number): string => `${(c >> 16) & 255},${(c >> 8) & 255},${c & 255}`;
    const tex = this.textures.createCanvas(`${theme.id}_grid`, size, size);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.fillStyle = hex(p.fire);
    ctx.fillRect(0, 0, size, size);

    const blob = (x: number, y: number, r: number, color: string, fade: string): void => {
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, color);
      gr.addColorStop(1, fade);
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    const corners: [number, number][] = [
      [0, 0],
      [size, 0],
      [0, size],
      [size, size],
    ];
    const coin = rgb(p.coin);
    for (const [x, y] of corners) blob(x, y, 300, `rgba(${coin},0.95)`, `rgba(${coin},0)`);
    const bullet = rgb(p.enemyBullet);
    blob(256, 256, 340, `rgba(${bullet},0.85)`, `rgba(${bullet},0)`);

    ctx.fillStyle = `rgba(${rgb(p.outline)},0.14)`;
    for (let y = 8; y < size; y += 16) {
      const row = (y - 8) / 16;
      for (let x = row % 2 === 0 ? 8 : 16; x < size; x += 16) {
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    tex.refresh();
  }
}
