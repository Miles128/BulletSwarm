/**
 * 武器表现配色表：命中色、进化强调色与拖尾取色的唯一来源。
 * 命中 / 弹体 / 拖尾同源，不随主题随机色板变化；
 * 统一取中高饱和色，保证在浅色（糖果 / 贴纸）与深色（霓虹 / 像素）主题下都能看清。
 */

/** 进化后的强调色：无人机弹体与拖尾改为金色 */
export const EVO_GOLD = 0xffd166;

/** 每把武器的固定命中色 */
export const WEAPON_HIT_COLOR: Readonly<Record<string, number>> = {
  dagger: 0xffb020,
  spread: 0xff6a3d,
  fireball: 0xff5a1f,
  chain: 0x9d5cff,
  frost: 0x25b8e6,
  sword: 0x20c8b0,
  laser: 0x14c8a0,
  boomerang: 0x7ad42a,
  orbit: 0x2ee6c8,
  mine: 0xffa030,
  drone: 0x2f9fff,
  missile: 0xffa030,
};

/** 每把武器进化后的强调色：命中特效、拖尾与弹体贴图统一换色 */
export const WEAPON_EVO_COLOR: Readonly<Record<string, number>> = {
  dagger: 0x8cf0ff,
  spread: EVO_GOLD,
  orbit: 0xff7ae0,
  chain: 0x5cf2ff,
  fireball: 0xff2f6d,
  frost: 0xd8f6ff,
  boomerang: 0xe8ff5c,
  mine: 0xff5c8a,
  drone: EVO_GOLD,
  missile: 0xffe066,
  sword: EVO_GOLD,
  laser: EVO_GOLD,
};
