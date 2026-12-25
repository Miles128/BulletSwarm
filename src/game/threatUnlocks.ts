import { RARE_CARDS, TERRAIN_FEATURES, THREAT_EVENTS, WEAPONS } from './config';

/** 一次威胁升级解锁的内容：等级 + 该级新增的条目 */
export interface ThreatUnlockGroup {
  level: number;
  items: string[];
}

/**
 * 汇总 from → to 期间每一级威胁新解锁的内容。
 * 每个等级固定额外解锁 1 种首领专属大招，因此 items 永远不会为空。
 */
export function threatUnlocks(from: number, to: number): ThreatUnlockGroup[] {
  const groups: ThreatUnlockGroup[] = [];
  const start = Math.max(0, Math.floor(from));
  const end = Math.max(start, Math.floor(to));
  for (let level = start + 1; level <= end; level++) {
    const items: string[] = [];
    for (const def of WEAPONS) {
      if (def.unlockThreat !== level) continue;
      items.push(`新武器 · ${def.name}`);
    }
    for (const ev of THREAT_EVENTS) {
      if (ev.unlockThreat === level) items.push(`地形事件 · ${ev.label}`);
    }
    for (const feat of TERRAIN_FEATURES) {
      if (feat.unlockThreat === level) items.push(`随机地形 · ${feat.name}`);
    }
    for (const card of RARE_CARDS) {
      if (card.unlockThreat === level) items.push(`稀有卡 · ${card.name}`);
    }
    items.push('首领专属大招 +1 种');
    groups.push({ level, items });
  }
  return groups;
}
