import { ACHIEVEMENTS } from '../game/config';
import { achievementMaxedCount } from '../game/meta';
import type { MetaProgress } from '../game/meta';
import type { AchievementCategory, CharacterDef, UltimateDef } from '../game/types';
import { ULTIMATE_MAX_CD_LEVEL, ultimateCdCost } from '../game/ultimates';
import { threatProgress, ultimateCooldown } from '../game/rules';
import { ULT_UNLOCK_COST } from '../game/constants';
import { sfx } from '../audio/sfx';
import { fmtNum, fmtTime } from './dom';
import { achievementsPane } from './startAchievements';
import { codexPane } from './startCodex';
import { mechanicsPane } from './startMechanics';
import { upgradePane } from './startUpgrades';
import type { Hud } from './hud';
import type { Overlay } from './overlay';

/** 开始页的全部交互回调：用对象收口，避免 5 个位置参数错位 */
export interface StartPanelHandlers {
  /** 选角确认并开始本局 */
  onStart: (charId: string) => void;
  /** 购买局外升级，返回新存档用于刷新面板 */
  onBuy: (id: string) => MetaProgress | null;
  /** 解锁大招 */
  onUltBuy: (id: string) => MetaProgress | null;
  /** 强化大招冷却 */
  onUltUpgrade: (id: string) => MetaProgress | null;
  /** 切换装备的大招 */
  onUltSelect: (id: string) => void;
}

/** 开始页分栏 */
type StartTab = 'play' | 'upgrade' | 'mechanics' | 'codex' | 'achievements';

/** 开始页：开始游戏、局外强化、机制、图鉴、成就五个分栏；图鉴文案在 startCodex.ts */
export class StartPanel {
  constructor(
    private readonly overlay: Overlay,
    private readonly hud: Hud
  ) {}

  showStart(
    meta: MetaProgress,
    characters: CharacterDef[],
    selected: string,
    ultimates: UltimateDef[],
    selectedUlt: string | null,
    handlers: StartPanelHandlers
  ): void {
    let sel = characters.some((c) => c.id === selected) ? selected : characters[0].id;
    // 未选择或选中的未解锁时，默认指向第一个已解锁的大招
    let selUlt: string | null =
      selectedUlt && meta.ultimateUnlocks.includes(selectedUlt)
        ? selectedUlt
        : (ultimates.find((u) => meta.ultimateUnlocks.includes(u.id))?.id ?? null);
    // 开始页分栏：开始游戏（选角色 / 大招）、升级（局外强化）、机制（规则）、图鉴（数据）、成就
    let tab: StartTab = 'play';
    /** 成就面板当前的分类筛选 */
    let achCat: AchievementCategory | 'all' = 'all';
    this.overlay.element.classList.add('show');

    /** 大招格：未解锁显示解锁价，已解锁显示降温价与当前冷却 */
    const ultCard = (def: UltimateDef, m: MetaProgress): string => {
      const unlocked = m.ultimateUnlocks.includes(def.id);
      const lv = m.ultimateCdLevels[def.id] ?? 0;
      const maxed = lv >= ULTIMATE_MAX_CD_LEVEL;
      const upCost = ultimateCdCost(lv);
      const canUp = unlocked && !maxed && m.wallet >= upCost;
      const canBuy = !unlocked && m.wallet >= ULT_UNLOCK_COST;
      return `<div class="ult${unlocked && def.id === selUlt ? ' sel' : ''}${unlocked ? '' : ' locked'}">
        <button class="ult-main" data-ult="${def.id}" ${unlocked ? '' : 'disabled'}>
          <div class="uicon">${def.icon}</div>
          <div class="uname">${def.name}</div>
          <div class="udesc">${def.desc}</div>
          <div class="ucd">冷却 ${fmtTime(ultimateCooldown(lv))}${
            maxed ? ' · 已满级' : ` · 强化 ${lv}/${ULTIMATE_MAX_CD_LEVEL}`
          }</div>
        </button>
        ${
          unlocked
            ? `<button class="ult-cost" data-upg="${def.id}" ${canUp ? '' : 'disabled'}>${
                maxed ? '冷却已满' : `降温 ${fmtTime(ultimateCooldown(lv + 1))} · ${upCost}`
              }</button>`
            : `<button class="ult-cost" data-buy="${def.id}" ${canBuy ? '' : 'disabled'}>解锁 · ${ULT_UNLOCK_COST}</button>`
        }
      </div>`;
    };

    const render = (m: MetaProgress): void => {
      const { level: threat } = threatProgress(m.threatPoints);
      this.overlay.element.innerHTML = `
        <div class="panel start-panel">
          <div class="start-head">
            <div class="start-tabs">
              <button class="start-tab ${tab === 'play' ? 'sel' : ''}" data-tab="play">开始游戏</button>
              <button class="start-tab ${tab === 'upgrade' ? 'sel' : ''}" data-tab="upgrade">升级</button>
              <button class="start-tab ${tab === 'mechanics' ? 'sel' : ''}" data-tab="mechanics">机制</button>
              <button class="start-tab ${tab === 'codex' ? 'sel' : ''}" data-tab="codex">图鉴</button>
              <button class="start-tab ${tab === 'achievements' ? 'sel' : ''}" data-tab="achievements">成就</button>
            </div>
            <div class="start-title-row">
              <h1>弹幕幸存者</h1>
              <div class="start-stats">
                <span class="threat-badge">威胁 Lv.<b>${threat}</b></span>
                <span>钱包 <b>${fmtNum(m.wallet)}</b></span>
                <span>累计 <b>${fmtNum(m.lifetimeCoins)}</b></span>
                <span>最佳 <b>${fmtTime(m.bestTime)}</b></span>
                <span class="stat-link" data-goto="achievements">成就 <b>${achievementMaxedCount(m)}/${ACHIEVEMENTS.length}</b></span>
              </div>
            </div>
          </div>
          <div class="start-body">
            <section class="start-pane ${tab === 'play' ? 'active' : ''}" data-pane="play">
              <h3 class="mup-title">角色</h3>
              <div class="chars">
                ${characters
                  .map((c) => {
                    const locked = m.lifetimeCoins < c.unlock;
                    return `<button class="char ${c.id === sel ? 'sel' : ''} ${locked ? 'locked' : ''}" data-id="${
                      c.id
                    }" ${locked ? 'disabled' : ''}>
                      <div class="cicon">${c.icon}</div>
                      <div class="cname">${c.name}</div>
                      <div class="cdesc">${locked ? `累计 ${c.unlock} 金币解锁` : c.desc}</div>
                    </button>`;
                  })
                  .join('')}
              </div>
              <h3 class="mup-title">大招 · 每局 1 个</h3>
              <div class="ult-grid">${ultimates.map((def) => ultCard(def, m)).join('')}</div>
            </section>
            <section class="start-pane ${tab === 'upgrade' ? 'active' : ''}" data-pane="upgrade">
              ${upgradePane(m)}
            </section>
            <section class="start-pane ${tab === 'mechanics' ? 'active' : ''}" data-pane="mechanics">
              ${mechanicsPane(threat)}
            </section>
            <section class="start-pane ${tab === 'codex' ? 'active' : ''}" data-pane="codex">
              ${codexPane(threat)}
            </section>
            <section class="start-pane ${tab === 'achievements' ? 'active' : ''}" data-pane="achievements">
              ${achievementsPane(m, achCat)}
            </section>
          </div>
          <div class="start-foot">
            <div class="hint">WASD 移动 · 空格冲刺 · R 大招 · ESC 暂停</div>
            <button class="btn" id="btn-start">开始游戏</button>
          </div>
        </div>`;

      const switchTab = (next: StartTab): void => {
        tab = next;
        this.overlay.element
          .querySelectorAll<HTMLButtonElement>('.start-tab')
          .forEach((b) => b.classList.toggle('sel', b.dataset.tab === tab));
        this.overlay.element
          .querySelectorAll<HTMLElement>('.start-pane')
          .forEach((p) => p.classList.toggle('active', p.dataset.pane === tab));
      };
      const tabOf = (v: string | undefined): StartTab =>
        v === 'upgrade' || v === 'mechanics' || v === 'codex' || v === 'achievements' ? v : 'play';
      this.overlay.element.querySelectorAll<HTMLButtonElement>('.start-tab').forEach((btn) => {
        btn.onclick = () => {
          switchTab(tabOf(btn.dataset.tab));
          sfx.play('click');
        };
      });
      // 顶栏「成就 x/y」是快捷入口，点击直接跳到成就页
      this.overlay.element.querySelectorAll<HTMLElement>('.stat-link').forEach((el) => {
        el.onclick = () => {
          switchTab('achievements');
          sfx.play('click');
        };
      });
      this.overlay.element.querySelectorAll<HTMLButtonElement>('.ach-chip').forEach((btn) => {
        btn.onclick = () => {
          const cat = btn.dataset.cat;
          achCat = cat && cat !== 'all' ? (cat as AchievementCategory) : 'all';
          sfx.play('click');
          render(m);
        };
      });
      this.overlay.element.querySelectorAll<HTMLButtonElement>('.char').forEach((btn) => {
        btn.onclick = () => {
          if (btn.disabled) return;
          sel = btn.dataset.id ?? sel;
          this.overlay.element
            .querySelectorAll<HTMLButtonElement>('.char')
            .forEach((b) => b.classList.toggle('sel', b === btn));
          sfx.play('click');
        };
      });
      this.overlay.element.querySelectorAll<HTMLButtonElement>('.mup').forEach((btn) => {
        btn.onclick = () => {
          const next = handlers.onBuy(btn.dataset.up ?? '');
          if (!next) return;
          sfx.play('coin');
          render(next);
        };
      });
      this.overlay.element.querySelectorAll<HTMLButtonElement>('.ult-main').forEach((btn) => {
        btn.onclick = () => {
          if (btn.disabled) return;
          const id = btn.dataset.ult;
          if (!id) return;
          selUlt = id;
          handlers.onUltSelect(id);
          this.overlay.element.querySelectorAll<HTMLElement>('.ult').forEach((el) => el.classList.remove('sel'));
          btn.closest('.ult')?.classList.add('sel');
          sfx.play('click');
        };
      });
      this.overlay.element.querySelectorAll<HTMLButtonElement>('.ult-cost').forEach((btn) => {
        btn.onclick = () => {
          if (btn.disabled) return;
          const buy = btn.dataset.buy;
          const upg = btn.dataset.upg;
          const next = buy ? handlers.onUltBuy(buy) : upg ? handlers.onUltUpgrade(upg) : null;
          if (!next) return;
          sfx.play('coin');
          // 解锁后立刻装备，避免买了还要再点一次
          if (buy) {
            selUlt = buy;
            handlers.onUltSelect(buy);
          }
          render(next);
        };
      });
      const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
      startBtn.onclick = () => {
        sfx.unlock();
        sfx.play('click');
        if (selUlt) handlers.onUltSelect(selUlt);
        this.overlay.hide();
        this.hud.show();
        handlers.onStart(sel);
      };
    };

    render(meta);
  }
}
