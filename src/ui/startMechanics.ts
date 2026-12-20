import { ENEMIES, THREAT_EVENTS, WEAPONS } from '../game/config';
import { eventGapBounds, spawnRate, spawnTuning, threatScaling, threatXpToNext } from '../game/rules';
import {
  BOSS_EVENT_RESUME_GAP,
  BOSS_TIMES,
  COMBO_COIN_GAIN,
  COMBO_COIN_MAX,
  COMBO_COIN_STEP,
  COMBO_WINDOW,
  COMBO_XP_GAIN,
  COMBO_XP_MAX,
  COMBO_XP_STEP,
  ELITE_AFFIX_CAP,
  ELITE_AFFIX_FIRST,
  ELITE_INTERVAL_MIN,
  ELITE_SLOT_COST,
  ELITE_THREAT_RATE,
  ENEMY_CAP_BASE,
  ENEMY_UNLOCK_THREAT_PUSH,
  EVO_LEVELS_REQUIRED,
  EVENT_SUPPLY_AT,
  GEM_BONUS,
  HIGH_THREAT_RAMP_SECONDS,
  LEVEL_UP_HEAL_RATIO,
  LEVEL_UP_HP_GAIN,
  REROLL_COST,
  REROLL_MAX,
  REROLL_STEP,
  REROLL_STEP_LEVELS,
  REVIVE_COST_GROWTH,
  REVIVE_COST_RATIO,
  REVIVE_HEAL,
  REVIVE_IFRAME,
  REVIVE_MAX,
  SPAWN_LINEAR_PER_MIN,
  TERRAIN_THREAT_COUNT,
  TERRAIN_THREAT_DMG,
  TERRAIN_THREAT_DMG_MAX,
  TERRAIN_THREAT_SIZE,
  THREAT_DROP_RATE,
  THREAT_MIN_SECONDS,
  THREAT_SPAWN_CAP,
  THREAT_XP_COST,
  THREAT_XP_GROWTH,
  THREAT_XP_PER_POINT,
} from '../game/constants';
import { BOSS_DROPS } from '../game/drops';
import type { PickupKind } from '../game/drops';
import { WALLET_CARRY_RATE } from '../game/meta';
import {
  CHEST_DROP_RATE,
  CHEST_UPGRADE_CHANCE,
  ELITE_CHEST_RATE,
} from '../game/constants';
import { RARE_CARD_CHANCE } from '../game/rareCards';
import { OPTION_COUNT } from '../game/upgrades';

/** 掉落物中文名：机制页的首领掉落文案按 BOSS_DROPS 动态拼装 */
const PICKUP_LABELS: Record<PickupKind, string> = {
  heal: '回血',
  gem: '宝石',
  coins: '金币',
  chest: '抽奖宝箱',
  draw: '抽卡券',
};

/** 相邻同名掉落合并成「3 宝石」 */
function describeDrops(kinds: readonly PickupKind[]): string {
  const parts: string[] = [];
  for (const kind of kinds) {
    const last = parts[parts.length - 1];
    const name = PICKUP_LABELS[kind];
    if (last?.endsWith(name)) {
      const n = Number(last.slice(0, -name.length).trim() || 1) + 1;
      parts[parts.length - 1] = `${n} ${name}`;
    } else {
      parts.push(name);
    }
  }
  return parts.join(' + ');
}

/**
 * 资料页分节：机制与图鉴共用同一份结构，左侧锚点导航按数组顺序渲染。
 * 渲染成 #cdx-<id>，导航按钮用 data-sec 指回这里。
 */
export interface DocSection {
  /** 锚点 id，最终渲染为 #cdx-<id> */
  id: string;
  /** 导航分组：机制 / 图鉴 */
  group: '机制' | '图鉴';
  /** 分节标题 */
  title: string;
  /** 标题右侧的小字补充 */
  count?: string;
  /** 段首说明段落 */
  note?: string;
  /** 段落正文 HTML */
  body: string;
}

/** 分钟口径：整分钟直接输出，否则保留一位小数 */
const mins = (sec: number): string => {
  const m = sec / 60;
  return Number.isInteger(m) ? String(m) : m.toFixed(1);
};

/** 百分比口径：倍率 1.3 → 30，最大 +100% 之类的口径统一走这里 */
const pct = (mul: number): number => Math.round((mul - 1) * 100);

/** 比例口径：0.35 → 35 */
const p = (ratio: number): number => Math.round(ratio * 100);

/** 刷怪预算：占用多份配额的怪种一览，数据取自 enemies.json 的 slotCost */
const slotBrief = (): string =>
  ENEMIES.filter((e) => (e.slotCost ?? 1) > 1)
    .map((e) => `${e.name} ×${e.slotCost}`)
    .join(' · ');

/** 机制行：左侧固定标签 + 右侧说明 */
const row = (name: string, desc: string): string =>
  `<div class="mech-row"><b>${name}</b><span>${desc}</span></div>`;

/** 机制段落：若干行包成一组 */
const rows = (...items: string[]): string => `<div class="mech-list">${items.join('')}</div>`;

/**
 * 机制分节：只讲规则；怪物 / 首领 / 卡牌 / 大招等数据统一放图鉴分节，
 * 两批分节在 docsPane 里按顺序拼成资料页。
 */
export function mechanicSections(threat: number): DocSection[] {
  const ts = threatScaling(threat);
  const tracks = WEAPONS[0]?.tracks.length ?? 3;
  const levelsPerTrack = WEAPONS[0]?.tracks[0]?.levels.length ?? 4;
  const gap = eventGapBounds(threat);
  const gapMin = Math.round(gap.min);
  const gapMax = Math.round(gap.max);
  return [
    {
      id: 'basic',
      group: '机制',
      title: '基础玩法',
      note: `金币同时提供经验，经验满后暂停并 ${OPTION_COUNT} 选一升级；首只首领在 ${mins(
        BOSS_TIMES[0]
      )} 分钟出现。`,
      body: rows(
        row(
          '操作',
          'WASD / 方向键移动，空格或 Shift 冲刺，R 大招；触屏在空白处按下即出现摇杆，拖动移动（拖得越远走得越快），松手隐藏，轻点补一小步。升级面板内 R 重抽，T 换肤，M 静音，Esc 暂停。'
        ),
        row(
          '升级',
          `升级时从 ${OPTION_COUNT} 张卡中选一张（局外「多选」有概率变 ${OPTION_COUNT + 1} 选一）；武器卡每条 ${levelsPerTrack} 级，属性卡提升伤害、攻速、射程、暴击、生命等。每次升级生命上限 +${LEVEL_UP_HP_GAIN} 并回复 ${Math.round(LEVEL_UP_HEAL_RATIO * 100)}% 最大生命。`
        ),
        row(
          '连杀',
          `${COMBO_WINDOW} 秒内连续击杀累计连杀：每 ${COMBO_COIN_STEP} 连金币加成 +${p(COMBO_COIN_GAIN)}%（上限 +${p(
            COMBO_COIN_MAX
          )}%），每 ${COMBO_XP_STEP} 连经验加成 +${p(COMBO_XP_GAIN)}%（上限 +${p(COMBO_XP_MAX)}%）。`
        ),
        row(
          '进化',
          `有进化条目的武器在 ${tracks} 条轨合计投入 ${EVO_LEVELS_REQUIRED} 级后自动进化，不占卡牌位。`
        ),
        row(
          '稀有卡',
          `混在普通卡池，单张 ${(RARE_CARD_CHANCE * 100).toFixed(1)}%；不可叠的卡抽到后永久移出卡池，其他卡的概率不受影响，部分需要威胁等级解锁。`
        ),
        row(
          '重抽',
          `升级 / 首领奖励面板可花金币刷新一次：${REROLL_COST} 金币起，每 ${REROLL_STEP_LEVELS} 级 +${REROLL_STEP}，封顶 ${REROLL_MAX}。`
        ),
        row(
          '复活',
          `阵亡后可花本局金币复活，最多 ${REVIVE_MAX} 次；费用按该时间点预估累计金币的 ${p(
            REVIVE_COST_RATIO
          )} 计算，随威胁等级提高，每次复活再 ×${REVIVE_COST_GROWTH}；回复 ${p(
            REVIVE_HEAL
          )}% 生命并无敌 ${REVIVE_IFRAME} 秒。`
        ),
        row(
          '局外',
          `结算时本局剩余金币的 ${p(WALLET_CARRY_RATE)}% 进入钱包，用于局外强化、解锁角色与领取成就奖励。`
        )
      ),
    },
    {
      id: 'threat',
      group: '机制',
      title: '威胁',
      count: `当前 Lv.${threat}`,
      body: rows(
        row('敌人强化', `生命 +${pct(ts.hp)}% · 伤害 +${pct(ts.dmg)}% · 移速不变；每级按 ×1.1 累乘，刷怪速率整条曲线与生命同倍率放大。`),
        row(
          '同屏上限',
          `开局 ${spawnTuning(0, 0).cap} 只，随局内时间平滑抬高；跨局威胁每级把硬顶再 +${THREAT_SPAWN_CAP}（基准 ${ENEMY_CAP_BASE}），两者取较小值。`
        ),
        row(
          '刷怪节奏',
          `开局 ${spawnRate(0).toFixed(2)} 只/秒，每分钟 +${SPAWN_LINEAR_PER_MIN} 只，10 分钟约 ${spawnRate(600).toFixed(1)} 只/秒；当前威胁开局约 ${spawnRate(0, threat).toFixed(2)} 只/秒。`
        ),
        row(
          '刷怪预算',
          `大体型 / 高阶怪一只占用多份刷怪配额（普通小怪 1 份），份数越高刷新间隔越长：${slotBrief()}；精英固定占 ${ELITE_SLOT_COST} 份。`
        ),
        row(
          '怪种解锁',
          `怪种按局内时间从史莱姆起陆续加入刷怪池；跨局威胁每级让解锁时间提前约 ${p(ENEMY_UNLOCK_THREAT_PUSH)}%。`
        ),
        row(
          '高威胁怪',
          `需跨局威胁达到各自门槛才进池（见「怪物」页），且开局 ${mins(
            HIGH_THREAT_RAMP_SECONDS
          )} 分钟内出场权重按时间从 0 线性放开。`
        ),
        row('金币与经验', `威胁不加金币收益；局内升级所需经验每级 ×${(1 + THREAT_XP_COST).toFixed(2)}（累乘）。`),
        row(
          '宝物掉落',
          `非首领怪物的非金币掉落每级 ×${(1 - THREAT_DROP_RATE).toFixed(2)} 累乘下降；首领固定掉落不受影响。`
        ),
        row(
          '威胁点',
          `每 ${THREAT_XP_PER_POINT} 点本局原始经验记 1 点，折算余数跨局累计、单局不封顶；存活满 ${mins(
            THREAT_MIN_SECONDS
          )} 分钟保底 1 点。威胁升级首级需 ${threatXpToNext(0) / THREAT_XP_PER_POINT} 经验点（${threatXpToNext(
            0
          )} 原始经验），之后每级 ×${(1 + THREAT_XP_GROWTH).toFixed(2)} 累乘。`
        )
      ),
    },
    {
      id: 'event',
      group: '机制',
      title: '事件池',
      count: `每 ${gapMin}–${gapMax} 秒一次（随威胁加快） · ${THREAT_EVENTS.length} 种地形事件`,
      note: `普通与地形事件共用一个池，全部等概率；地形事件触发后进入各自冷却，冷却期内该条目不会被再次抽到。事件间隔随威胁等级缩短：当前威胁 ${threat} 级为 ${gapMin}–${gapMax} 秒。`,
      body: rows(
        row('普通事件', `合围、宝箱虫、多精英开局即可出现；空投补给在 ${mins(EVENT_SUPPLY_AT)} 分钟后加入。`),
        row('地形事件', `共 ${THREAT_EVENTS.length} 种，按跨局威胁等级逐个解锁；具体形态与预警见下方「地形事件」。`),
        row(
          '威胁成长',
          `地形事件数量与尺寸从解锁等级起每级 +${p(TERRAIN_THREAT_SIZE)}%（数量 +${p(
            TERRAIN_THREAT_COUNT
          )}%），地形伤害每级 +${p(TERRAIN_THREAT_DMG)}%（最高 +${p(TERRAIN_THREAT_DMG_MAX)}%）。`
        ),
        row('首领压制', `首领存活期间暂停地形事件，首领死亡 ${BOSS_EVENT_RESUME_GAP} 秒后恢复抽取。`)
      ),
    },
    {
      id: 'elite',
      group: '机制',
      title: '精英与掉落',
      body: rows(
        row(
          '精英',
          `精英拥有更高血量与伤害，出生间隔随局内时间与威胁逐步缩短（跨局威胁按 1 + 等级 × ${p(
            ELITE_THREAT_RATE
          )}% 折算，硬底 ${ELITE_INTERVAL_MIN} 秒），并占 ${ELITE_SLOT_COST} 份刷怪预算；词缀概率只随威胁提升：0 级恒为白板，1 级 ${p(
            ELITE_AFFIX_FIRST
          )}%，之后增速递减、封顶 ${p(ELITE_AFFIX_CAP)}%，多精英事件里每只独立判定。`
        ),
        row(
          '普通掉落',
          `金币必掉；另有回血、属性宝石（一次免费随机属性卡，+${p(GEM_BONUS)}%）、抽奖宝箱与抽卡券等稀有掉落。`
        ),
        row(
          '抽奖宝箱',
          `小怪按掉落等级 ${CHEST_DROP_RATE.map((v) => (v * 100).toFixed(2)).join(' / ')}% 掉落，精英 ${(ELITE_CHEST_RATE * 100).toFixed(1)}%，宝箱虫与首领固定 1 个；每箱独立结算：10% 空箱、60% 给 1 张、20% 给 2 张、6.7% 给 3 张，之后每多 1 张概率 ÷3，另有 ${(CHEST_UPGRADE_CHANCE * 100).toFixed(0)}% 直接给一张局内属性卡。`
        ),
        row('首领掉落', `首领固定掉落 ${describeDrops(BOSS_DROPS)}，不受威胁掉率衰减影响。`)
      ),
    },
  ];
}
