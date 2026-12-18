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
