import {
  AFFIXES,
  CURSES,
  ENEMIES,
  EVOLUTIONS,
  RARE_CARDS,
  THREAT_EVENTS,
  ULTIMATES,
  UPGRADES,
  WEAPONS,
} from '../game/config';
import {
  BOSS_CHARGE_CHAIN_DMG,
  BOSS_CHARGE_CHAIN_RANGE,
  BOSS_CHARGE_MUL,
  BOSS_CHARGE_WINDUP,
  BOSS_ENDLESS_INTERVAL,
  BOSS_ENRAGE_TIME,
  BOSS_ENRAGE_TIME_2,
  BOSS_FAN_COUNT,
  BOSS_FAN_SPEED_MUL,
  BOSS_FAN_STEP,
  BOSS_RING_COUNT,
  BOSS_RING_SPEED_MUL,
  BOSS_RIFT_DELAY,
  BOSS_TIMES,
  BOSS_ULT_PER_BOSS,
  EVO_LEVELS_REQUIRED,
} from '../game/constants';
import { BOSS_ULTIMATE_TIERS, BS, bossUnlockedSkillCount } from '../game/bossSkills';
import { RARE_CARD_CHANCE } from '../game/rareCards';
import type { UltimateDef } from '../game/types';
import { DISABLED_WEAPONS } from '../game/upgrades';
import { fmtNum } from './dom';

/** 武器基础数值的中文标签；未列出的扩展字段不展示 */
const WEAPON_STAT_LABELS: Record<string, string> = {
  dmg: '伤害',
  cd: '冷却(秒)',
  range: '射程',
  speed: '弹速',
  count: '数量',
  pierce: '穿透',
  spread: '散射(rad)',
  aoe: '爆炸半径',
  jumps: '跳跃次数',
  jumpRange: '跳跃距离',
  slow: '减速',
  slowDur: '减速(秒)',
  arc: '扇角(°)',
  width: '宽度',
  fuse: '引信(秒)',
};

/** 怪物行为速览：图鉴文案，数值仍以 JSON 数据为准 */
const ENEMY_TIPS: Record<string, string> = {
  slime: '基础近战，移动慢、数量多',
  runner: '高速近战，血量低',
  tank: '高血量高伤害，推进缓慢',
  bomber: '贴身自爆，保持距离',
  brute: '后期重甲，血厚伤高',
  charger: '远距离蓄力后直线冲锋',
  caster: '保持中距离发射法术弹',
  mortar: '超远抛射炸弹，落点有预警',
  pouncer: '蓄力瞬移后扑击',
  thunder: '保持中距离，预警后瞬发雷击',
  bulwark: '高血量，无前摇追踪冲锋',
  stalker: '追击越久速度越快',
  flame: '身周火环，并在脚下留下熔渣',
  treasure: '不攻击，击杀获得大量金币与宝物',
  boss: '终极首领，拥有陨石雨 / 旋光扫射等技能',
};

/** 属性卡的中文属性标签 */
const STAT_LABELS: Record<string, string> = {
  dmg: '伤害',
  atkSpeed: '攻速',
  area: '射程',
  crit: '暴击',
  critDmg: '暴伤',
  hp: '生命',
  dmgTaken: '减伤',
};

/** 首领常驻招式速览：数值取自 boss-skills.json 经 constants 转出的常量 */
const bossSkillGuides = (): ReadonlyArray<{ name: string; desc: string }> => [
  {
    name: '冲锋',
    desc: `前摇 ${BOSS_CHARGE_WINDUP} 秒后以 ${BOSS_CHARGE_MUL} 倍速度突进；玩家仍在 ${BOSS_CHARGE_CHAIN_RANGE} 像素内时会以 ${Math.round(
      BOSS_CHARGE_CHAIN_DMG * 100
    )}% 伤害再冲一次。`,
  },
  {
    name: '环爆弹幕',
    desc: `${BOSS_RING_COUNT} 颗弹幕均匀铺满一圈，弹速为玩家当前移速的 ${BOSS_RING_SPEED_MUL} 倍，可穿过缝隙躲避。`,
  },
  {
    name: '扇形瞄准',
    desc: `朝玩家发射 ${BOSS_FAN_COUNT} 发扇形弹，每发间隔 ${BOSS_FAN_STEP} rad，弹速为玩家当前移速的 ${BOSS_FAN_SPEED_MUL} 倍。`,
  },
  { name: '深渊裂隙', desc: `在玩家周围预判落点，延迟 ${BOSS_RIFT_DELAY} 秒后爆炸。` },
  {
    name: '狂暴',
    desc: `存活 ${BOSS_ENRAGE_TIME} 秒与 ${BOSS_ENRAGE_TIME_2} 秒时进入两段狂暴，提升移速并压缩技能冷却。`,
  },
];

/** 专属大招的中文名：按 bossSkills.ts 的状态编号映射，分组顺序读 BOSS_ULTIMATE_TIERS */
const ULT_NAMES: Readonly<Record<number, string>> = {
  [BS.METEOR_WINDUP]: '陨石·天降',
  [BS.SWEEP_WINDUP]: '旋光扫射',
  [BS.TERRAIN_LAVA]: '熔岩火墙',
  [BS.TERRAIN_LIGHTNING]: '天罚落雷',
  [BS.TERRAIN_FLAME]: '地火喷口',
  [BS.SOUL_WINDUP]: '追魂光球',
  [BS.PHANTOM_WINDUP]: '幻影合击',
  [BS.TWIN_WINDUP]: '双生幻影',
  [BS.TERRAIN_POISON]: '毒雾扩散',
  [BS.TERRAIN_BOULDER]: '滚石碾过',
};

/** 数字展示：整数直出，小数最多两位 */
const statVal = (v: number): string => (Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2))));

/** 武器卡：折叠展示基础数值与三条升级轨的全部等级效果；已停用武器在标签位注明 */
const weaponCard = (def: (typeof WEAPONS)[number]): string => {
  const stats = Object.entries(def.base)
    .filter(([k, v]) => typeof v === 'number' && WEAPON_STAT_LABELS[k])
    .map(
      ([k, v]) => `<span class="wstat">${WEAPON_STAT_LABELS[k]} <b>${statVal(v as number)}</b></span>`
    )
    .join('');
  const tracks = def.tracks
    .map(
      (t) => `<details class="wtrack">
        <summary>${t.name}</summary>
        ${t.levels
          .map((lv, i) => `<div class="wlv"><i>Lv.${i + 1}</i><span>${lv.desc}</span></div>`)
          .join('')}
      </details>`
    )
    .join('');
  const off = DISABLED_WEAPONS.has(def.id);
  return `<details class="wcard">
    <summary>
      <span class="wicon">${def.icon}</span>
      <span class="wname">${def.name}</span>
      <span class="wtag">${off ? '已停用 · ' : ''}${def.tag}</span>
    </summary>
    <div class="wdesc">${def.desc}</div>
    <div class="wbase">${stats}</div>
    ${tracks}
  </details>`;
};

/** 进化卡：显示来源武器与进化效果；来源武器已停用时一并注明 */
const evoCard = (def: (typeof EVOLUTIONS)[number]): string => {
  const weapon = WEAPONS.find((w) => w.id === def.weaponId);
  const name = weapon?.name ?? def.weaponId;
  return `<div class="ecard">
    <div class="ehead"><b>${def.name}</b><span class="eid">${
      DISABLED_WEAPONS.has(def.weaponId) ? `${name} · 已停用` : name
    }</span></div>
    <div class="etip">${def.desc}</div>
  </div>`;
};

/** 怪物图鉴卡：基础数值 + 行为速览 + 威胁 / 同屏限制 */
const enemyCard = (def: (typeof ENEMIES)[number]): string => {
  const tags = [
    def.minThreat !== undefined ? `威胁 ≥${def.minThreat} 解锁` : '',
    def.maxOnScreen !== undefined ? `同屏 ≤${def.maxOnScreen}` : '',
  ]
    .filter(Boolean)
    .map((t) => `<span class="etag">${t}</span>`)
    .join('');
  return `<div class="ecard">
    <div class="ehead"><b>${def.name}</b><span class="eid">${def.id}</span></div>
    <div class="etags">${tags}</div>
    <div class="etip">${ENEMY_TIPS[def.id] ?? ''}</div>
    <div class="estats">
      <span>生命 <b>${fmtNum(def.hp)}</b></span>
      <span>伤害 <b>${fmtNum(def.dmg)}</b></span>
      <span>移速 <b>${Math.round(def.speed)}</b></span>
      <span>经验 <b>${def.xp}</b></span>
      <span>金币 <b>${def.coins}</b></span>
    </div>
  </div>`;
};

/** 属性卡图鉴：属性、层数上限与等级门槛 */
const upgradeCard = (def: (typeof UPGRADES)[number]): string => `<div class="ecard">
    <div class="ehead"><b>${def.name}</b><span class="eid">${STAT_LABELS[def.stat] ?? def.stat} · ${def.max} 层</span></div>
    <div class="etip">${def.desc}</div>
  </div>`;

/** 稀有卡图鉴：解锁威胁与叠层上限，未解锁置灰 */
const rareCard = (def: (typeof RARE_CARDS)[number], level: number): string => {
  const locked = level < def.unlockThreat;
  return `<div class="ecard${locked ? ' locked' : ''}">
    <div class="ehead"><b>${def.icon} ${def.name}</b><span class="eid">${
      def.maxStacks > 1 ? `最多 ${def.maxStacks} 层` : '唯一'
    }</span></div>
    <div class="etags"><span class="etag">威胁 Lv.${def.unlockThreat} 解锁</span><span class="etag">单张 ${(
      RARE_CARD_CHANCE * 100
    ).toFixed(1)}%</span></div>
    <div class="etip">${def.desc}</div>
  </div>`;
};

/** 大招图鉴：效果与持续时间 */
const ultEntry = (def: UltimateDef): string => `<div class="ecard">
  <div class="ehead"><b>${def.icon} ${def.name}</b><span class="eid">${
    def.duration > 0 ? `持续 ${def.duration} 秒` : '瞬发'
  }</span></div>
  <div class="etip">${def.desc}</div>
</div>`;

/** 地形事件图鉴：解锁威胁与独立冷却 */
const eventCard = (def: (typeof THREAT_EVENTS)[number]): string => `<div class="ecard">
  <div class="ehead"><b>${def.label}</b><span class="eid">威胁 ≥${def.unlockThreat}</span></div>
  <div class="etip">${def.sub}</div>
  <div class="estats"><span>单事件冷却 <b>${def.cooldown} 秒</b></span></div>
</div>`;

/** 图鉴页：首领、怪物、武器、进化、属性卡、稀有卡、大招、地形事件、词缀与诅咒 */
export function codexPane(threatLv: number): string {
  const monsters = ENEMIES.filter((e) => e.id !== 'boss');
  const bosses = ENEMIES.filter((e) => e.id === 'boss');
  return `
    <h3 class="mup-title">首领（${bosses.length}）</h3>
    <p class="mech-p">首只 ${BOSS_TIMES[0] / 60} 分钟出现，之后每 ${
      BOSS_ENDLESS_INTERVAL / 60
    } 分钟再出一只。每多一只首领解锁 ${BOSS_ULT_PER_BOSS} 种专属大招，威胁每 +1 级再额外解锁 1 种；当前威胁 Lv.${threatLv} 下累计 ${
      bossUnlockedSkillCount(1, threatLv)
    } 种威胁额外大招。</p>
    <div class="mech-grid">${bosses.map(enemyCard).join('')}
      ${bossSkillGuides()
        .map(
          (s) =>
            `<div class="ecard"><div class="ehead"><b>${s.name}</b><span class="eid">常驻</span></div><div class="etip">${s.desc}</div></div>`
        )
        .join('')}
    </div>
    <div class="mech-list">
      ${BOSS_ULTIMATE_TIERS.map(
        (skills, i) =>
          `<div class="mech-row"><b>第 ${i + 2} 只首领</b><span>${skills
            .map((s) => ULT_NAMES[s] ?? `技能 ${s}`)
            .join('、')}</span></div>`
      ).join('')}
    </div>
    <h3 class="mup-title">怪物图鉴（${monsters.length}）</h3>
    <p class="mech-p">以下为基础数值，实际生命 / 伤害还会被时间、威胁与事件倍率放大。</p>
    <div class="mech-grid">${monsters.map(enemyCard).join('')}</div>
    <h3 class="mup-title">武器（${WEAPONS.length - DISABLED_WEAPONS.size} 可用 · 共 ${WEAPONS.length}）</h3>
    <p class="mech-p">基础数值为 1 级状态；每把 ${WEAPONS[0].tracks.length} 条轨 × 每条 ${
      WEAPONS[0].tracks[0].levels.length
    } 级，展开可查看逐级效果。标注「已停用」的武器数据保留但不会进入卡池。</p>
    <div class="mech-grid">${WEAPONS.map(weaponCard).join('')}</div>
    <h3 class="mup-title">进化超武 · ${WEAPONS[0].tracks.length} 条轨合计 ${EVO_LEVELS_REQUIRED} 级自动进化（${
      EVOLUTIONS.length - EVOLUTIONS.filter((e) => DISABLED_WEAPONS.has(e.weaponId)).length
    } 可用）</h3>
    <div class="mech-grid">${EVOLUTIONS.map(evoCard).join('')}</div>
    <h3 class="mup-title">属性卡（${UPGRADES.length}）</h3>
    <p class="mech-p">升级四选一与掉落即时卡共用这一套属性卡。</p>
    <div class="mech-grid">${UPGRADES.map(upgradeCard).join('')}</div>
    <h3 class="mup-title">稀有卡（${RARE_CARDS.length}）</h3>
    <p class="mech-p">混在普通卡池里，每张卡的出现概率固定为 ${(
      RARE_CARD_CHANCE * 100
    ).toFixed(1)}%；不可叠的卡抽到后永久移出卡池，其他卡的概率不受影响。</p>
    <div class="mech-grid">${RARE_CARDS.map((c) => rareCard(c, threatLv)).join('')}</div>
    <h3 class="mup-title">大招（${ULTIMATES.length}）</h3>
    <div class="mech-grid">${ULTIMATES.map(ultEntry).join('')}</div>
    <h3 class="mup-title">地形事件（${THREAT_EVENTS.length}）</h3>
    <div class="mech-grid">${THREAT_EVENTS.map(eventCard).join('')}</div>
    <h3 class="mup-title">精英词缀</h3>
    <div class="mech-grid">${AFFIXES.map(
      (a) => `<div class="ecard">
        <div class="ehead"><b>${a.name}</b><span class="eid">${a.id}</span></div>
        <div class="etip">${a.desc}</div>
      </div>`
    ).join('')}</div>
    <h3 class="mup-title">诅咒</h3>
    <div class="mech-grid">${CURSES.map(
      (c) => `<div class="ecard">
        <div class="ehead"><b>${c.name}</b><span class="eid">最多 ${c.max} 层</span></div>
        <div class="etip">${c.desc}</div>
      </div>`
    ).join('')}</div>`;
}
