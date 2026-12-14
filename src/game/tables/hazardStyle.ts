/**
 * 危险区绘制配色表：落点主色由每次生成的 color 字段决定，
 * 这里只集中放各形态共用的高光 / 描边 / 亮芯色，避免绘制函数里散落魔法数字。
 */
export const HAZARD_STYLE = {
  /** 预警收缩环与准星高光 */
  ring: 0xffffff,
  /** 滚石描边与裂纹 */
  boulderStroke: 0x2a1c12,
  /** 滚石受光面的高光 */
  boulderHighlight: 0xffe8c0,
  /** 地火喷口 / 火墙的亮芯 */
  fireCore: 0xffe0b0,
  /** 火墙裂纹与喷口根部光点 */
  ember: 0xffd166,
  /** 追魂光球与幻影的高亮色 */
  soulCore: 0xfff1e6,
} as const;
