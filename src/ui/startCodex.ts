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
  BOSS_ATK_INTERVAL,
  BOSS_ATK_SPEED_MUL,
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
  BOSS_RIFT_COUNT,
  BOSS_RIFT_DELAY,
  BOSS_SLAM_CD,
  BOSS_SLAM_RADIUS,
  BOSS_SPAWN_RATE_MUL,
  BOSS_TIMES,
  BOSS_ULT_PER_BOSS,
} from '../game/constants';
import { BOSS_ULTIMATE_TIERS, BS, bossUnlockedSkillCount } from '../game/bossSkills';
import { ultProjectileCount } from '../game/rules';
import { BOSS_RARE_CHANCE_MUL, RARE_CARD_CHANCE } from '../game/rareCards';
import type { UltimateDef } from '../game/types';
import { fmtNum, fmtTime } from './dom';
import { ULT_ART, WEAPON_ART, spriteSpan } from './sprites';
import { mechanicSections } from './startMechanics';
import type { DocSection } from './startMechanics';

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
  dur: '持续(秒)',
  tick: '结算间隔(秒)',
  pull: '牵引速度',
  vuln: '破甲',
  vulnDur: '破甲(秒)',
  omniEveryMin: '全向弹间隔下限(发)',
  omniEveryMax: '全向弹间隔上限(发)',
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
  {
    name: '深渊裂隙',
    desc: `在玩家周围预判 ${ultProjectileCount(BOSS_RIFT_COUNT, 0)} 处落点（威胁每 2 级再 +1），延迟 ${BOSS_RIFT_DELAY} 秒后爆炸。`,
  },
  {
    name: '重砸',
    desc: `贴身蓄力 0.7 秒后重砸，半径 ${BOSS_SLAM_RADIUS} 像素，冷却 ${BOSS_SLAM_CD} 秒。`,
  },
  {
    name: '直射弹',
    desc: `每 ${BOSS_ATK_INTERVAL} 秒朝玩家锁定一发直射弹，弹速为玩家当前移速的 ${BOSS_ATK_SPEED_MUL} 倍，不会追踪。`,
  },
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
  [BS.TERRAIN_FLAME]: '地火喷口',
  [BS.SOUL_WINDUP]: '追魂光球',
  [BS.PHANTOM_WINDUP]: '幻影合击',
  [BS.TWIN_WINDUP]: '双生幻影',
  [BS.TERRAIN_POISON]: '毒雾扩散',
  [BS.TERRAIN_BOULDER]: '滚石碾过',
};

/** 数字展示：整数直出，小数最多两位 */
const statVal = (v: number): string => (Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2))));

/** 折叠卡：图鉴统一形态，默认收起，点开后看描述与数值；locked 为未解锁置灰 */
const fold = (
  icon: string,
  name: string,
  tag: string,
  body: string,
  locked = false
): string => `<details class="fold${locked ? ' locked' : ''}">
  <summary><span class="fi">${icon}</span>${name}${tag ? `<span class="ftag">${tag}</span>` : ''}</summary>
  <div class="fbody">${body}</div>
</details>`;

/** 折叠卡内部的数值条：键值对按顺序平铺 */
const stats = (pairs: ReadonlyArray<readonly string[]>): string =>
  `<div class="fstats">${pairs.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('')}</div>`;

/** 怪物折叠卡：基础数值 + 行为速览 + 威胁 / 同屏限制 */
const enemyFold = (def: (typeof ENEMIES)[number]): string => {
  const tags = [
    def.minThreat !== undefined ? `威胁 ≥${def.minThreat}` : '',
    def.maxOnScreen !== undefined ? `同屏 ≤${def.maxOnScreen}` : '',
    def.unlockAt !== undefined ? `出现 ${fmtTime(def.unlockAt)}` : '',
    def.slotCost !== undefined ? `预算 ×${def.slotCost}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const fallback = def.id === 'boss' ? '首领' : def.id === 'treasure' ? '宝物' : '';
  return fold(
    spriteSpan(def.id) || def.name.slice(0, 1),
    def.name,
    tags || fallback,
    `${ENEMY_TIPS[def.id] ?? ''}${stats([
      ['生命', fmtNum(def.hp)],
      ['伤害', fmtNum(def.dmg)],
      ['移速', String(Math.round(def.speed))],
      ['经验', String(def.xp)],
      ['金币', String(def.coins)],
    ])}`
  );
};

/** 武器折叠卡：基础数值与三条升级轨的全部等级效果；未解锁在标签位注明 */
const weaponFold = (def: (typeof WEAPONS)[number], level: number): string => {
  const base = stats(
    Object.entries(def.base)
      .filter(([k, v]) => typeof v === 'number' && WEAPON_STAT_LABELS[k])
      .map(([k, v]) => [WEAPON_STAT_LABELS[k], statVal(v as number)] as const)
  );
  const tracks = def.tracks
    .map(
      (t) =>
        `<div class="wtrack"><b class="wtname">${t.name}</b>${t.levels
          .map((lv, i) => `<div class="wlv"><i>Lv.${i + 1}</i><span>${lv.desc}</span></div>`)
          .join('')}</div>`
    )
    .join('');
  const locked = def.unlockThreat > level;
  const tag = `${locked ? `威胁 Lv.${def.unlockThreat} 解锁 · ` : ''}${def.tag}`;
  return fold(spriteSpan(WEAPON_ART[def.id]) || def.icon, def.name, tag, `${def.desc}${base}${tracks}`, locked);
};

/** 进化折叠卡：来源武器与进化效果 */
const evoFold = (def: (typeof EVOLUTIONS)[number]): string => {
  const weapon = WEAPONS.find((w) => w.id === def.weaponId);
  const name = weapon?.name ?? def.weaponId;
  return fold(spriteSpan(WEAPON_ART[def.weaponId]) || weapon?.icon || '超', def.name, `源自 ${name}`, def.desc);
};

/** 属性卡折叠卡：属性、层数上限与等级门槛 */
const upgradeFold = (def: (typeof UPGRADES)[number]): string =>
  fold(def.name.slice(0, 1), def.name, `${STAT_LABELS[def.stat] ?? def.stat} · ${def.max} 层`, def.desc);

/** 稀有卡折叠卡：解锁威胁与叠层上限，未解锁置灰 */
const rareFold = (def: (typeof RARE_CARDS)[number], level: number): string => {
  const locked = level < def.unlockThreat;
  return `<details class="fold${locked ? ' locked' : ''}">
    <summary><span class="fi">${def.icon}</span>${def.name}<span class="ftag">稀有 · ${
      def.maxStacks > 1 ? `最多 ${def.maxStacks} 层` : '唯一'
    }</span></summary>
    <div class="fbody">${def.desc}${stats([
      ['解锁', `威胁 Lv.${def.unlockThreat}`],
      ['概率', `${(RARE_CARD_CHANCE * 100).toFixed(1)}%`],
    ])}</div>
  </details>`;
};

/** 大招折叠卡：效果与持续时间 */
const ultFold = (def: UltimateDef): string =>
  fold(
    spriteSpan(ULT_ART[def.id]) || def.icon,
    def.name,
    def.duration > 0 ? `持续 ${def.duration} 秒` : '瞬发',
    def.desc
  );

/** 地形事件折叠卡：解锁威胁与独立冷却 */
const eventFold = (def: (typeof THREAT_EVENTS)[number]): string =>
  fold(
    def.label.slice(0, 1),
    def.label,
    `威胁 ≥${def.unlockThreat}`,
    `${def.sub}${stats([['单事件冷却', `${def.cooldown} 秒`]])}`
  );

/** 图鉴分节：首领、怪物、地形事件、武器、进化、卡牌、大招、词缀与诅咒 */
export function codexSections(threatLv: number): DocSection[] {
  const monsters = ENEMIES.filter((e) => e.id !== 'boss');
  const bosses = ENEMIES.filter((e) => e.id === 'boss');
  return [
    {
      id: 'terrain',
      group: '图鉴',
      title: '地形事件',
      count: `${THREAT_EVENTS.length} 种 · 按威胁逐级解锁`,
      note: '事件池与单事件冷却规则见「事件池」；下方条目列出各事件的解锁威胁与冷却时间。',
      body: `<div class="cdx-grid">${THREAT_EVENTS.map(eventFold).join('')}</div>`,
    },
    {
      id: 'boss',
      group: '图鉴',
      title: '首领',
      count: `首只 ${BOSS_TIMES[0] / 60} 分钟 · 之后每 ${BOSS_ENDLESS_INTERVAL / 60} 分钟`,
      note: `第 3 只后询问是否结算。首领存活期间常规刷怪速率 ×${BOSS_SPAWN_RATE_MUL}，地形事件暂停。每多一只首领解锁 ${BOSS_ULT_PER_BOSS} 种专属大招，威胁每 +1 级再额外解锁 1 种；当前威胁 Lv.${threatLv} 下累计 ${bossUnlockedSkillCount(
        1,
        threatLv
      )} 种威胁额外大招。`,
      body: `<div class="cdx-grid">${bosses.map(enemyFold).join('')}${bossSkillGuides()
        .map((s) => fold('招', s.name, '常驻', s.desc))
        .join('')}</div>
        <div class="mech-list">${BOSS_ULTIMATE_TIERS.map(
          (skills, i) =>
            `<div class="mech-row"><b>第 ${i + 2} 只首领</b><span>${skills
              .map((s) => ULT_NAMES[s] ?? `技能 ${s}`)
              .join('、')}</span></div>`
        ).join('')}</div>`,
    },
    {
      id: 'enemy',
      group: '图鉴',
      title: '怪物',
      count: `${monsters.length} 种`,
      note: '以下为基础数值，实际生命 / 伤害还会被时间、威胁与事件倍率放大。「出现」是进入常规刷怪池的局内时间，「预算」是一只占用的刷怪配额份数，份数越高刷新间隔越长。',
      body: `<div class="cdx-grid">${monsters.map(enemyFold).join('')}</div>`,
    },
    {
      id: 'weapon',
      group: '图鉴',
      title: '武器',
      count: `${WEAPONS.length} 把`,
      note: `基础数值为 1 级状态；每把 ${WEAPONS[0].tracks.length} 条轨 × 每条 ${WEAPONS[0].tracks[0].levels.length} 级，展开可查看逐级效果。初始可用 5 把，威胁每提升 1 级再解锁 1 把。`,
      body: `<div class="cdx-grid">${WEAPONS.map((def) => weaponFold(def, threatLv)).join('')}</div>`,
    },
    {
      id: 'evo',
      group: '图鉴',
      title: '进化超武',
      count: `${EVOLUTIONS.length} 条`,
      note: '进化规则见「基础玩法 · 进化」；下方列出各超武的来源与效果。',
      body: `<div class="cdx-grid">${EVOLUTIONS.map(evoFold).join('')}</div>`,
    },
    {
      id: 'card',
      group: '图鉴',
      title: '卡牌',
      count: `属性 ${UPGRADES.length} · 稀有 ${RARE_CARDS.length}`,
      note: `升级四选一与抽奖宝箱的 8% 属性卡共用这套属性卡；稀有卡混在普通卡池，单张 ${(
        RARE_CARD_CHANCE * 100
      ).toFixed(1)}%（首领掉落的专属抽卡券开启四选一时翻倍至 ${(RARE_CARD_CHANCE * BOSS_RARE_CHANCE_MUL * 100).toFixed(
        1
      )}%），完整规则见「基础玩法 · 稀有卡」。`,
      body: `<h4 class="cdx-h4">属性卡</h4>
        <div class="cdx-grid">${UPGRADES.map(upgradeFold).join('')}</div>
        <h4 class="cdx-h4">稀有卡</h4>
        <div class="cdx-grid">${RARE_CARDS.map((c) => rareFold(c, threatLv)).join('')}</div>`,
    },
    {
      id: 'ult',
      group: '图鉴',
      title: '大招',
      count: `${ULTIMATES.length} 种 · 每局 1 个`,
      body: `<div class="cdx-grid">${ULTIMATES.map(ultFold).join('')}</div>`,
    },
    {
      id: 'affix',
      group: '图鉴',
      title: '精英词缀与诅咒',
      count: `词缀 ${AFFIXES.length} · 诅咒 ${CURSES.length}`,
      note: '精英词缀随跨局威胁等级提高出现概率，诅咒卡在升级面板里以负面代价换取强力收益。',
      body: `<h4 class="cdx-h4">精英词缀</h4>
        <div class="cdx-grid">${AFFIXES.map((a) => fold(a.name.slice(0, 1), a.name, '词缀', a.desc)).join('')}</div>
        <h4 class="cdx-h4">诅咒</h4>
        <div class="cdx-grid">${CURSES.map((c) => fold(c.icon, c.name, `诅咒 · 最多 ${c.max} 层`, c.desc)).join(
          ''
        )}</div>`,
    },
  ];
}

/** 资料页：机制分节 + 图鉴分节合成一套按组划分的左侧锚点导航 */
export function docsPane(threat: number): string {
  const sections = [...mechanicSections(threat), ...codexSections(threat)];
  const groups: ReadonlyArray<{ title: DocSection['group']; sections: DocSection[] }> = [
    { title: '机制', sections: sections.filter((s) => s.group === '机制') },
    { title: '图鉴', sections: sections.filter((s) => s.group === '图鉴') },
  ];
  const firstId = sections[0]?.id;
  return `<div class="codex-layout">
    <nav class="codex-nav">${groups
      .map(
        (g) => `<div class="codex-group">
          <span class="codex-group-t">${g.title}</span>
          ${g.sections
            .map((s) => `<button class="${s.id === firstId ? 'sel' : ''}" data-sec="${s.id}">${s.title}</button>`)
            .join('')}
        </div>`
      )
      .join('')}</nav>
    <div class="codex-content">${sections
      .map(
        (s) => `<div class="cdx-sec" id="cdx-${s.id}" data-sec="${s.id}">
          <h3>${s.title}${s.count ? `<span class="cnt">${s.count}</span>` : ''}</h3>
          ${s.note ? `<p class="mech-p">${s.note}</p>` : ''}
          ${s.body}
        </div>`
      )
      .join('')}</div>
  </div>`;
}
