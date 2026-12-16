import type Phaser from 'phaser';
import { loadTheme } from '../game/theme';
import type { ThemeId } from '../game/theme';

/**
 * 主界面美术桥：把 BootScene 用 Graphics 画好的主题贴图导出成数据 URL，
 * 直接塞进 DOM。主界面因此和局内共用同一套贴图，不再另造一套美术。
 */
export interface SpriteBook {
  /** 切皮肤后指向新主题的贴图前缀 */
  setTheme(id: ThemeId): void;
  /** 取一张主题贴图的数据 URL；该主题没有这张贴图时返回 null */
  url(base: string): string | null;
  /** 换色后贴图内容会变但键不变，清掉缓存才能拿到新图 */
  clear(): void;
}

export function createSpriteBook(textures: Phaser.Textures.TextureManager): SpriteBook {
  const cache = new Map<string, string | null>();
  let theme: ThemeId = loadTheme();
  return {
    setTheme(id) {
      theme = id;
    },
    clear() {
      cache.clear();
    },
    url(base) {
      const key = `${theme}_${base}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      let out: string | null = null;
      if (textures.exists(key)) {
        const source = textures.get(key).getSourceImage();
        if (source instanceof HTMLCanvasElement) out = source.toDataURL('image/png');
        else if (source instanceof HTMLImageElement) out = source.src;
      }
      cache.set(key, out);
      return out;
    },
  };
}

/** UI 模块共用一本贴图册；未注入（如单测环境）时所有贴图查询都返回 null */
let book: SpriteBook | null = null;

export function setSpriteBook(next: SpriteBook | null): void {
  book = next;
}

/** 跟随局内皮肤切换，主界面的贴图配色与局内保持一致 */
export function setSpriteTheme(id: ThemeId): void {
  book?.setTheme(id);
}

/** 主题换色后调用：贴图键不变但内容已重绘，旧缓存必须失效 */
export function clearSpriteCache(): void {
  book?.clear();
}

/** 重新填充页面上所有由 spriteSpan 生成的贴图：切肤 / 换色后无需重建整个开始页 */
export function refreshSpriteDom(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('.gspr[data-spr]').forEach((el) => {
    const base = el.dataset.spr;
    const url = base ? spriteUrl(base) : null;
    if (url) el.style.backgroundImage = `url('${url}')`;
  });
}

export function spriteUrl(base: string): string | null {
  return book?.url(base) ?? null;
}

/** 贴图元素：缺失时返回空串，调用方用 `|| 字符图标` 回退 */
export function spriteSpan(base: string | undefined, cls = ''): string {
  if (!base) return '';
  const url = spriteUrl(base);
  if (!url) return '';
  return `<span class="gspr ${cls}" data-spr="${base}" style="background-image:url('${url}')"></span>`;
}

/** 角色 → 玩家贴图：各角色共用同一个果冻球，靠色相区分 */
export const CHARACTER_HUE: Readonly<Record<string, number>> = {
  ranger: 0,
  guardian: 190,
  warlock: 280,
  huntsman: 40,
  volley: 95,
  bombardier: 340,
  frostcaller: 225,
  radiance: 320,
  machinist: 130,
};

/** 武器 id → 贴图名：贴图沿用武器本身的弹体 / 形体 */
export const WEAPON_ART: Readonly<Record<string, string>> = {
  dagger: 'dagger',
  spread: 'shuriken',
  orbit: 'blade',
  chain: 'spark',
  fireball: 'fireball',
  frost: 'ring',
  boomerang: 'boomerang',
  mine: 'mine',
  drone: 'drone',
  missile: 'missile',
};

/** 大招 id → 贴图名 */
export const ULT_ART: Readonly<Record<string, string>> = {
  frenzy: 'dagger',
  rush: 'shuriken',
  ironwall: 'blade',
  smite: 'missile',
  timelapse: 'ring',
  sanctuary: 'medkit',
  execute: 'ebullet',
};

/** 局外强化 id → 贴图名 */
export const META_ART: Readonly<Record<string, string>> = {
  vitality: 'medkit',
  edge: 'dagger',
  swift: 'shuriken',
  study: 'gem',
  haste: 'ring',
  legacy: 'coinbag',
  headstart: 'ticket',
  undying: 'shard',
  multipick: 'ticket',
  regen: 'gem',
  resist: 'shard',
  loot: 'chest',
};

/** 成就分类 → 贴图名 */
export const ACH_ART: Readonly<Record<string, string>> = {
  survival: 'coin',
  combat: 'dagger',
  build: 'chest',
  challenge: 'boss',
  collection: 'treasure',
  evolution: 'shard',
};

/** 主界面背景漂浮的怪：贴图名 + 位置 / 尺寸 / 动画节奏全固定，避免每次渲染跳动 */
export const STAGE_FOES: ReadonlyArray<{
  base: string;
  x: number;
  y: number;
  size: number;
  hue: number;
  dur: number;
  delay: number;
}> = [
  { base: 'boss', x: 2, y: 76, size: 148, hue: -8, dur: 16, delay: -3 },
  { base: 'tank', x: 10, y: 10, size: 70, hue: 260, dur: 13, delay: -6 },
  { base: 'slime', x: 88, y: 8, size: 58, hue: 24, dur: 11, delay: -1.2 },
  { base: 'runner', x: 94, y: 36, size: 44, hue: 180, dur: 9, delay: -4 },
  { base: 'bomber', x: 56, y: 2, size: 42, hue: 40, dur: 10, delay: -2.5 },
  { base: 'caster', x: 70, y: 74, size: 54, hue: 300, dur: 14, delay: -5 },
  { base: 'charger', x: 30, y: 84, size: 50, hue: 110, dur: 12, delay: -7 },
  { base: 'brute', x: 90, y: 62, size: 62, hue: 210, dur: 15, delay: -3.5 },
  { base: 'mortar', x: 13, y: 40, size: 54, hue: 0, dur: 13, delay: -8 },
  { base: 'pouncer', x: 79, y: 20, size: 44, hue: 150, dur: 9.5, delay: -1.5 },
  { base: 'thunder', x: 63, y: 88, size: 48, hue: 55, dur: 12.5, delay: -6.5 },
  { base: 'flame', x: 32, y: 22, size: 40, hue: 330, dur: 11.5, delay: -9 },
];

/** 背景里漂着的弹体与掉落物：金币 / 宝石 / 飞刀 / 火球，一眼看出是打怪掉宝的玩法 */
export const STAGE_ITEMS: ReadonlyArray<{
  base: string;
  x: number;
  y: number;
  size: number;
  dur: number;
  delay: number;
}> = [
  { base: 'coin', x: 11, y: 88, size: 26, dur: 7, delay: -1 },
  { base: 'gem', x: 93, y: 46, size: 24, dur: 8, delay: -3 },
  { base: 'dagger', x: 5, y: 26, size: 34, dur: 9, delay: -2 },
  { base: 'shuriken', x: 96, y: 72, size: 28, dur: 8.5, delay: -5 },
  { base: 'fireball', x: 88, y: 90, size: 32, dur: 7.5, delay: -4 },
  { base: 'boomerang', x: 22, y: 4, size: 30, dur: 9.5, delay: -6 },
  { base: 'missile', x: 63, y: 95, size: 36, dur: 8, delay: -0.5 },
  { base: 'mine', x: 3, y: 58, size: 26, dur: 6.5, delay: -3.5 },
  { base: 'medkit', x: 90, y: 14, size: 22, dur: 7.6, delay: -2.2 },
  { base: 'shard', x: 76, y: 3, size: 22, dur: 8.8, delay: -4.6 },
];
