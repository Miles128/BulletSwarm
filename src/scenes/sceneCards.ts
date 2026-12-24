import Phaser from 'phaser';
import { RARE_CARD_BY_ID, UPGRADES, WEAPON_BY_ID } from '../game/config';
import type { UpgradeDef, UpgradeKind, UpgradeOption } from '../game/types';
import type { RunState } from '../game/runState';
import { tickMeters } from '../game/runState';
import { drawUpgradeOptions, findCurse, pickCardCount } from '../game/upgrades';
import type { UpgradeState, WeaponView } from '../game/upgrades';
import { BOSS_RARE_CHANCE_MUL, applyRareCardEffects } from '../game/rareCards';
import { nextCardStep } from '../game/cardQueue';
import { rollChest } from '../game/drops';
import { dmgTakenAfterStack, levelUpVitals, nextXp, rerollCost } from '../game/rules';
import { CD_MUL_FLOOR, HEAL_MIN, HEAL_RATIO, LEECH_KILL_RATIO, LEECH_MAX, REGEN_MAX } from '../game/constants';
import type { WeaponsSystem } from '../game/weapons';
import type { FxSystem } from '../game/fx';
import type { PlayerAura } from '../game/playerAura';
import type { Ui, StatRow } from '../ui/ui';
import { sfx } from '../audio/sfx';

/** 选卡落地的反馈配色：与卡片类别一一对应，与面板上的主题色保持一致 */
const UPGRADE_FX: Record<UpgradeKind, number> = {
  weapon: 0xffd166,
  new: 0x46d8ff,
  stat: 0x7bdff2,
  leech: 0xff7a9c,
  heal: 0x7bd88f,
  curse: 0xff6b6b,
  rare: 0xffd166,
};

/**
 * 升级卡域所需场景状态：卡池快照、面板与 HUD 刷新。
 * 场景以自身实例满足该接口，卡牌结算不反向持有场景其他字段。
 */
export interface CardsHost {
  readonly hostScene: Phaser.Scene;
  readonly ui: Ui;
  readonly weapons: WeaponsSystem;
  readonly fx: FxSystem;
  readonly player: Phaser.GameObjects.Image;
  /** 玩家光环：升级落地时触发一次放大脉冲 */
  readonly aura: PlayerAura;
  /** 玩家本体回弹：与光环脉冲一起强化升级观感，不改判定 */
  pulsePlayer: () => void;
  getRun(): RunState;
  updateHud(): void;
  resumeScene(): void;
  /** 弹面板前清空触屏摇杆：暂停后再恢复时角色不会自己接着跑 */
  clearTouchInput(): void;
}

/** 局外「开局」：逐张弹出与升级面板完全一致的四 / 五选一 */
export function openStartPick(host: CardsHost): void {
  const run = host.getRun();
  if (run.startPicks <= 0 || run.over) return;
  run.startPicks -= 1;
  sfx.play('levelup');
  showPick(host, '开局抽卡！');
}

/**
 * 额外抽卡机会：立即弹一次四选一；面板占用时排队，超过 2 次折算即时卡牌。
 * bossReward=true 来自首领掉落的抽卡券：候选稀有卡概率翻倍（含重抽）。
 */
export function queueExtraPick(host: CardsHost, bossReward = false): void {
  const run = host.getRun();
  if (run.over) return;
  if (run.levelUpOpen) {
    if (bossReward) {
      if (run.pendingBossPicks >= 2) applyInstantCard(host);
      else run.pendingBossPicks += 1;
      return;
    }
    if (run.pendingPicks >= 2) {
      applyInstantCard(host);
      return;
    }
    run.pendingPicks += 1;
    return;
  }
  sfx.play('levelup');
  if (bossReward) showPick(host, '首领奖励 · 稀有概率翻倍', BOSS_RARE_CHANCE_MUL);
  else showPick(host, '额外抽卡！');
}

/** 局外「遗产」的随机属性卡：与升级卡共用同一套定义、结算与层数上限 */
export function applyRandomStatBuff(host: CardsHost): string {
  const run = host.getRun();
  const pool = UPGRADES.filter((u) => (run.statStacks.get(u.id) ?? 0) < u.max);
  if (pool.length === 0) {
    const heal = Math.max(HEAL_MIN, Math.round(run.maxHp * HEAL_RATIO));
    run.hp = Math.min(run.maxHp, run.hp + heal);
    return '属性已满，回复生命';
  }
  const up = pool[Math.floor(Math.random() * pool.length)];
  applyStatUpgrade(host, up, true);
  return up.name;
}

/** 拾取经验：溢出时立刻升级 */
export function gainXp(host: CardsHost, n: number): void {
  const run = host.getRun();
  run.xp += n;
  if (run.xp >= run.xpNext && !run.over) levelUp(host);
}

/** 升级：提升生命上限并回复 5% 最大生命，随后弹四选一 */
export function levelUp(host: CardsHost): void {
  const run = host.getRun();
  run.xp -= run.xpNext;
  run.level += 1;
  run.xpNext = nextXp(run.level, run.threat);
  // 每次升级固定提升生命上限，并回复最大生命的 5%
  const vitals = levelUpVitals(run.maxHp, run.hp);
  run.maxHp = vitals.maxHp;
  run.hp = vitals.hp;
  sfx.play('levelup');
  showPick(host, '升级！');
}

/** 四选一面板：升级与首领奖励共用同一套选择 / 重抽 / 恢复逻辑 */
function showPick(host: CardsHost, title: string, rareChanceMul = 1): void {
  const run = host.getRun();
  run.levelUpOpen = true;
  // 面板会暂停场景，先清掉摇杆方向，否则恢复后角色会朝残留方向继续跑
  host.clearTouchInput();
  host.hostScene.scene.pause();
  host.ui.showLevelUp(
    buildOptions(host, true, rareChanceMul),
    (opt) => {
      const cur = host.getRun();
      cur.levelUpOpen = false;
      cur.firstPickDone = true;
      applyUpgrade(host, opt);
      upgradeBurst(host, opt);
      host.ui.hideOverlay();
      host.resumeScene();
      host.updateHud();
      advanceCardQueue(host);
    },
    {
      coins: run.coins,
      cost: rerollCost(run.level),
      onReroll: () => {
        // 重抽价格随等级上涨，金币不足时不生效
        const live = host.getRun();
        const cost = rerollCost(live.level);
        if (live.coins < cost) return null;
        live.coins -= cost;
        sfx.play('coin');
        host.updateHud();
        return {
          options: buildOptions(host, true, rareChanceMul),
          coins: live.coins,
          cost,
        };
      },
    },
    title
  );
}

/** 小怪即时卡牌 / 赏金契约 / 抽卡溢出：不立即结算，排队弹面板由玩家自选 */
export function applyInstantCard(host: CardsHost): void {
  const run = host.getRun();
  if (run.over) return;
  run.pendingFlips += 1;
  pumpFlips(host);
}

/** 玩家自选翻面：每次只弹一张，面板占用期间其余牌等待 */
function pumpFlips(host: CardsHost): void {
  const run = host.getRun();
  if (run.over || run.levelUpOpen || run.pendingFlips <= 0) return;
  run.pendingFlips -= 1;
  run.levelUpOpen = true;
  host.clearTouchInput();
  host.hostScene.scene.pause();
  const opts = buildOptions(host, true);
  host.ui.showLevelUp(opts, (opt) => resolveInstantFlip(host, opt), undefined, '卡牌翻面！');
}

/** 宝箱自动翻面：只有拾取宝箱才触发，剔除诅咒后走轮盘动画自动落地开奖 */
function pumpChestFlips(host: CardsHost): void {
  const run = host.getRun();
  if (run.over || run.levelUpOpen || run.pendingChestFlips <= 0) return;
  run.pendingChestFlips -= 1;
  run.levelUpOpen = true;
  host.clearTouchInput();
  host.hostScene.scene.pause();
  const opts = buildOptions(host, false);
  const idx = Math.floor(Math.random() * opts.length);
  host.ui.showAutoPick(opts, idx, () => resolveInstantFlip(host, opts[idx]));
}

/** 翻面选中的卡牌落地，并继续结算队列 / 额外抽卡 / 溢出经验 */
function resolveInstantFlip(host: CardsHost, opt: UpgradeOption): void {
  const run = host.getRun();
  applyUpgrade(host, opt);
  run.firstPickDone = true;
  run.levelUpOpen = false;
  host.ui.hideOverlay();
  instantCardBurst(host, opt);
  host.resumeScene();
  host.updateHud();
  advanceCardQueue(host);
}

/**
 * 选卡落地后的队列推进：待翻面的即时卡先结算完，再逐张弹开局抽卡，
 * 接着用完额外抽卡机会，最后才结算溢出的经验升级。
 */
function advanceCardQueue(host: CardsHost): void {
  const run = host.getRun();
  switch (nextCardStep(run)) {
    case 'flip':
      pumpFlips(host);
      return;
    case 'chestFlip':
      pumpChestFlips(host);
      return;
    case 'bossPick':
      run.pendingBossPicks -= 1;
      showPick(host, '首领奖励 · 稀有概率翻倍', BOSS_RARE_CHANCE_MUL);
      return;
    case 'startPick':
      openStartPick(host);
      return;
    case 'extraPick':
      run.pendingPicks -= 1;
      showPick(host, '额外抽卡！');
      return;
    case 'levelUp':
      levelUp(host);
      return;
    case 'idle':
      return;
  }
}

/** 即时卡牌落地的战斗反馈：卡名飘字 + 冲击环 + 光环脉冲 */
function instantCardBurst(host: CardsHost, opt: UpgradeOption): void {
  const curse = opt.kind === 'curse';
  host.fx.text(host.player.x, host.player.y - 28, opt.name, curse ? '#ff6b6b' : '#c4b5fd');
  host.fx.ring(host.player.x, host.player.y, 60, curse ? 0xff6b6b : 0xa78bfa);
  host.aura.celebrate();
}

/**
 * 抽奖宝箱：每箱独立结算，8% 直接给一张局内属性卡，
 * 否则按公式给 0-5 张牌，每张牌进宝箱自动翻面队列；空箱 / 属性卡仍用鉴宝展示。
 */
export function openChest(host: CardsHost): void {
  const result = rollChest();
  const statName = result.upgrade ? applyRandomStatBuff(host) : '';
  if (result.cards > 0) {
    host.getRun().pendingChestFlips += result.cards;
    pumpChestFlips(host);
  } else {
    host.ui.showChest({ upgrade: result.upgrade, cards: result.cards, statName });
  }
  host.updateHud();
}

/**
 * 升级落地动画：双层冲击环 + 星火 + 等级飘字，
 * 同时让玩家光环进入一次脉冲，强化「人物变强」的即时观感。
 */
function upgradeBurst(host: CardsHost, opt: UpgradeOption): void {
  const run = host.getRun();
  const px = host.player.x;
  const py = host.player.y;
  const color = UPGRADE_FX[opt.kind] ?? 0xffd166;
  host.fx.ring(px, py, 120, color);
  host.fx.ring(px, py, 64, 0xffd166);
  for (let i = 0; i < 12; i++) {
    host.fx.spark(px, py, i % 3 === 0 ? 0xffd166 : color, 1, 0.4);
  }
  host.fx.text(px, py - 46, `Lv.${run.level}`, '#ffd166', 1.4);
  host.pulsePlayer();
  host.aura.celebrate();
}

/** 当前构建卡池所需的只读状态快照 */
function upgradeState(host: CardsHost, rareChanceMul = 1): UpgradeState {
  const run = host.getRun();
  const weapons: WeaponView[] = host.weapons.views();
  return {
    weapons,
    statStacks: run.statStacks,
    curseStacks: run.curseStacks,
    leechStacks: run.leechStacks,
    elapsed: run.elapsed,
    threat: run.threat,
    rareStacks: run.rareStacks,
    guaranteeNewWeapon: !run.firstPickDone,
    rareChanceMul,
  };
}

function buildOptions(host: CardsHost, allowCurse = true, rareChanceMul = 1): UpgradeOption[] {
  const run = host.getRun();
  return drawUpgradeOptions(upgradeState(host, rareChanceMul), Math.random, pickCardCount(run.pickBonus), allowCurse);
}

/** 卡牌落地：新武器 / 武器升级 / 吸血 / 回血 / 稀有 / 诅咒 / 属性 */
function applyUpgrade(host: CardsHost, opt: UpgradeOption): void {
  const run = host.getRun();
  if (opt.kind === 'new') {
    host.weapons.add(opt.id);
  } else if (opt.kind === 'weapon') {
    const [weaponId, trackId] = opt.id.split(':');
    const evoName = host.weapons.levelUp(weaponId, trackId);
    if (evoName) showEvolution(host, evoName, WEAPON_BY_ID.get(weaponId)?.name ?? weaponId);
  } else if (opt.kind === 'leech') {
    run.leechStacks = Math.min(LEECH_MAX, run.leechStacks + 1);
  } else if (opt.kind === 'heal') {
    const heal = Math.max(HEAL_MIN, Math.round(run.maxHp * HEAL_RATIO));
    run.hp = Math.min(run.maxHp, run.hp + heal);
  } else if (opt.kind === 'rare') {
    applyRareCard(host, opt.id);
  } else if (opt.kind === 'curse') {
    const c = findCurse(opt.id);
    if (!c) return;
    run.curseStacks.set(c.id, (run.curseStacks.get(c.id) ?? 0) + 1);
    run.enemyHpMul *= 1 + c.enemyHp;
    run.enemySpeedMul *= 1 + c.enemySpeed;
    run.bossSpeedMul *= 1 + c.bossSpeed;
    run.enemyDmgMul *= 1 + c.enemyDmg;
    run.coinMul *= 1 + c.coin;
    run.xpMul *= 1 + c.xp;
    if (c.playerAtkSpeed !== 0) {
      run.cdMul = Math.max(CD_MUL_FLOOR, run.cdMul / Math.max(0.1, 1 + c.playerAtkSpeed));
    }
    if (c.playerCrit > 0) {
      run.critChance = Math.min(0.75, run.critChance + c.playerCrit);
    }
    if (c.playerSpeed !== 0) run.speedMul *= 1 + c.playerSpeed;
    if (c.playerRegen > 0) run.curseRegen += c.playerRegen;
    if (c.playerHp > 0) {
      run.maxHp = Math.max(20, Math.round(run.maxHp * (1 - c.playerHp)));
      run.hp = Math.min(run.hp, run.maxHp);
    }
    if (c.playerDmg > 0) run.dmgMul *= 1 + c.playerDmg;
  } else {
    const up = UPGRADES.find((u) => u.id === opt.id);
    if (up) applyStatUpgrade(host, up, true);
  }
}

/** 稀有卡落地：叠层合并进本局参数，并把冲刺 / 护盾的即时状态补齐 */
function applyRareCard(host: CardsHost, id: string): void {
  const def = RARE_CARD_BY_ID.get(id);
  if (!def) return;
  const run = host.getRun();
  run.rareStacks.set(def.id, (run.rareStacks.get(def.id) ?? 0) + 1);
  run.rareEffects = applyRareCardEffects(run.rareEffects, def);
  const eff = run.rareEffects;
  // 金币价值直接并进本局金币倍率，与诅咒金币倍率同一乘区
  if (def.effect.coinMul !== undefined) run.coinMul *= def.effect.coinMul;
  // 备用冲刺：上限提高后补满次数
  if (def.effect.dashCharges !== undefined) {
    run.dashMaxCharges = eff.dashCharges;
    run.dashCharges = Math.min(eff.dashCharges, run.dashCharges + def.effect.dashCharges);
  }
  // 相位护盾：拿到就按当前上限补满
  if (def.effect.shieldMax !== undefined) {
    run.shieldCharges = eff.shieldMax;
    run.shieldRechargeT = 0;
  }
  sfx.play('evolve');
  host.ui.showBanner(`稀有 · ${def.name}`, def.desc);
  host.fx.text(host.player.x, host.player.y - 44, def.name, '#ffd166');
  host.fx.ring(host.player.x, host.player.y, 80, 0xffd166);
}

/** 满级特效自动触发时的表现：音效 + 顶部横幅 + 金色飘字与冲击环 */
function showEvolution(host: CardsHost, name: string, weaponName: string): void {
  sfx.play('evolve');
  host.ui.showBanner(`进化 · ${name}`, `${weaponName} 觉醒为超级版武器`);
  host.fx.text(host.player.x, host.player.y - 44, name, '#ffd166');
  host.fx.ring(host.player.x, host.player.y, 70, 0xffd166);
}

/** 属性卡效果落地：升级卡与属性宝石共用这一套结算；体质卡（fromCard）额外叠 1 层再生 */
export function applyStatUpgrade(host: CardsHost, up: UpgradeDef, fromCard = false): void {
  const run = host.getRun();
  run.statStacks.set(up.id, (run.statStacks.get(up.id) ?? 0) + 1);
  switch (up.stat) {
    case 'dmg':
      run.dmgMul *= 1 + up.value;
      break;
    case 'atkSpeed':
      run.cdMul = Math.max(CD_MUL_FLOOR, run.cdMul / (1 + up.value));
      break;
    case 'area':
      run.areaMul *= 1 + up.value;
      break;
    case 'crit':
      run.critChance = Math.min(0.75, run.critChance + up.value);
      break;
    case 'critDmg':
      run.critMult += up.value;
      break;
    case 'pierce':
      run.bonusPierce += up.value;
      break;
    case 'hp': {
      const gain = Math.max(1, Math.round(run.maxHp * up.value));
      run.maxHp += gain;
      run.hp += gain;
      if (fromCard) run.regenStacks = Math.min(REGEN_MAX, run.regenStacks + 1);
      break;
    }
    // 减伤按乘区叠加：每层把受到伤害再乘 0.92
    case 'dmgTaken':
      run.playerDmgTakenMul = dmgTakenAfterStack(run.playerDmgTakenMul, up.value);
      break;
    default:
      break;
  }
}

/** HUD 属性面板：当前值 + 相对角色初始值的加成（紧凑排版） */
export function statRows(host: CardsHost): StatRow[] {
  const run = host.getRun();
  const b = run.baseStats;
  // 倍率型属性统一显示为 ×当前值 与百分比加成
  const mulRow = (name: string, cur: number, base: number): StatRow => {
    const pct = Math.round((cur / base - 1) * 100);
    return {
      name,
      value: `×${Number(cur.toFixed(2))}`,
      delta: pct === 0 ? '' : `${pct > 0 ? '+' : ''}${pct}%`,
      up: pct > 0,
    };
  };
  // 加法型属性（暴击率 / 穿透 / 生命）显示差值
  const addRow = (name: string, cur: number, base: number, unit = ''): StatRow => {
    const diff = Math.round((cur - base) * 100) / 100;
    return {
      name,
      value: `${cur}${unit}`,
      delta: diff === 0 ? '' : `${diff > 0 ? '+' : ''}${diff}${unit}`,
      up: diff > 0,
    };
  };
  const rows: StatRow[] = [
    mulRow('伤害', run.dmgMul, b.dmgMul),
    mulRow('攻速', 1 / run.cdMul, 1 / b.cdMul),
    mulRow('射程', run.areaMul, b.areaMul),
    addRow('暴击', Math.round(run.critChance * 100), Math.round(b.critChance * 100), '%'),
    mulRow('暴伤', run.critMult, b.critMult),
    addRow('穿透', run.bonusPierce, b.bonusPierce),
    addRow('生命', run.maxHp, b.maxHp),
  ];
  // 减伤以角色被动结算后的受伤倍率为基准，展示叠乘后的实际减免比例
  const cut = Math.round((1 - run.playerDmgTakenMul / b.dmgTakenMul) * 100);
  if (cut > 0) rows.push({ name: '减伤', value: `${cut}%`, delta: '', up: true });
  // 再生同时包含局内层数与局外每 4 秒的小数恢复
  const regen = run.regenStacks + run.metaRegen;
  if (regen > 0 || b.regen > 0) {
    const diff = run.regenStacks - b.regen;
    rows.push({
      name: '再生',
      value: `+${Number(regen.toFixed(1))}`,
      delta: diff === 0 ? '' : `${diff > 0 ? '+' : ''}${diff}`,
      up: diff > 0,
    });
  }
  if (run.leechStacks > 0) {
    const pct = Number((run.leechStacks * LEECH_KILL_RATIO * 100).toFixed(3));
    rows.push({ name: '吸血', value: `${pct}%/杀`, delta: '', up: true });
  }
  return rows;
}

/** 实时 DPS / HPS：伤害在结算出入口累加，治疗按生命差统计（覆盖再生 / 吸血 / 拾取 / 复活） */
export function updateMeters(host: CardsHost, dt: number): void {
  const run = host.getRun();
  const m = run.meters;
  const heal = Math.max(0, run.hp - m.lastHp);
  m.lastHp = run.hp;
  // 生命差同时用于成就的「累计回复生命」，覆盖再生 / 吸血 / 拾取 / 复活
  run.healedTotal += heal;
  tickMeters(m, dt, 0, heal);
}
