import { ACHIEVEMENTS, WEAPONS } from '../game/config';
import { achievementMaxedCount } from '../game/meta';
import type { MetaProgress } from '../game/meta';
import type { AchievementCategory, CharacterDef, UltimateDef } from '../game/types';
import { ULTIMATE_MAX_CD_LEVEL, ultimateCdCost } from '../game/ultimates';
import { characterUnlocked, threatProgress, threatScaling, ultimateCooldown } from '../game/rules';
import { ULT_UNLOCK_COST } from '../game/constants';
import { sfx } from '../audio/sfx';
import { fmtNum, fmtTime } from './dom';
import { CHARACTER_HUE, STAGE_FOES, STAGE_ITEMS, ULT_ART, spriteSpan } from './sprites';
import { achievementsPane } from './startAchievements';
import { docsPane } from './startCodex';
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
  /** 切换分栏：出战页背景演示继续跑，阅读型分页由场景暂停 */
  onTab?: (tab: StartTab) => void;
}

/** 开始页分栏：出战 / 强化 / 资料，成就从顶栏入口进入 */
type StartTab = 'play' | 'upgrade' | 'docs' | 'achievements';

/** 起手武器名：角色表里存的是武器 id，展示时换成中文名 */
const weaponName = (id: string): string => WEAPONS.find((w) => w.id === id)?.name ?? id;

/** 开始页：出战、强化、资料三分栏，成就与图鉴文案在各自模块里 */
export class StartPanel {
  constructor(
    private readonly overlay: Overlay,
    private readonly hud: Hud,
    /** 打开设置面板：右上角设置按钮与 HUD 设置按钮共用同一个面板 */
    private readonly openSettings: () => void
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
    let tab: StartTab = 'play';
    /** 成就面板当前的分类筛选 */
    let achCat: AchievementCategory | 'all' = 'all';
    this.overlay.element.classList.add('show');
    // 每次回到开始页都从出战页出发，顺带清掉上次留下的高不透明度状态
    this.overlay.element.classList.remove('start-dense');

    /** 角色解锁条件：累计金币与跨局威胁等级同时满足才算解锁 */
    const unlockNeeds = (def: CharacterDef, m: MetaProgress, threat: number): string[] => {
      const need: string[] = [];
      if (m.lifetimeCoins < def.unlock) need.push(`累计 ${fmtNum(def.unlock)} 金币`);
      if (threat < def.unlockThreat) need.push(`威胁 ${def.unlockThreat} 级`);
      return need;
    };

    /** 角色横卡：图标 + 名称 / 说明 + 选中标记，未解锁置灰并提示解锁条件；folded 卡在手机上折叠 */
    const charCard = (
      def: CharacterDef,
      m: MetaProgress,
      threat: number,
      folded: boolean
    ): string => {
      const need = unlockNeeds(def, m, threat);
      const locked = need.length > 0;
      const on = def.id === sel;
      // 角色图标直接用局内的玩家贴图，靠色相区分各角色
      const art = spriteSpan('player') || def.icon;
      return `<button class="char ${on ? 'sel' : ''}${locked ? ' locked' : ''}" data-id="${def.id}" ${
        locked ? 'disabled' : ''
      }${folded ? ' data-fold="1"' : ''}>
        <span class="cicon" style="--h:${CHARACTER_HUE[def.id] ?? 0}deg">${art}</span>
        <span class="cmain">
          <b>${def.name}</b>
          <i>${locked ? `${need.join(' · ')}解锁 · 起手 ${weaponName(def.weapon)}` : `起手 ${weaponName(def.weapon)} · ${def.desc}`}</i>
        </span>
        <span class="ctag">${locked ? '未解锁' : on ? '已选' : ''}</span>
      </button>`;
    };

    /** 角色列表：已解锁全显示，未解锁显示前四个，其余折叠（手机端可展开） */
    const charCards = (m: MetaProgress, threat: number): string => {
      let lockedSeen = 0;
      return characters
        .map((c) => {
          const locked = unlockNeeds(c, m, threat).length > 0;
          const folded = locked && lockedSeen++ >= 4;
          return charCard(c, m, threat, folded);
        })
        .join('');
    };

    /** 已解锁大招的胶囊：图标 + 名称 + 当前冷却 */
    const ultChip = (def: UltimateDef, m: MetaProgress): string => {
      const lv = m.ultimateCdLevels[def.id] ?? 0;
      return `<button class="uchip ${def.id === selUlt ? 'sel' : ''}" data-chip="${def.id}">
        <span class="ui">${spriteSpan(ULT_ART[def.id]) || def.icon}</span>${def.name}<i>${fmtTime(
          ultimateCooldown(lv)
        )}</i>
      </button>`;
    };

    /** 大招商店格：未解锁显示解锁价，已解锁显示降温价与当前冷却 */
    const ultCard = (def: UltimateDef, m: MetaProgress): string => {
      const unlocked = m.ultimateUnlocks.includes(def.id);
      const lv = m.ultimateCdLevels[def.id] ?? 0;
      const maxed = lv >= ULTIMATE_MAX_CD_LEVEL;
      const upCost = ultimateCdCost(lv);
      const canUp = unlocked && !maxed && m.wallet >= upCost;
      const canBuy = !unlocked && m.wallet >= ULT_UNLOCK_COST;
      return `<div class="ult${unlocked && def.id === selUlt ? ' sel' : ''}${unlocked ? '' : ' locked'}">
        <button class="ult-main" data-ult="${def.id}" ${unlocked ? '' : 'disabled'}>
          <div class="uicon">${spriteSpan(ULT_ART[def.id]) || def.icon}</div>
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
      const ts = threatScaling(threat);
      const pct = (mul: number): number => Math.round((mul - 1) * 100);
      const unlockedChars = characters.filter((c) =>
        characterUnlocked(c, m.lifetimeCoins, threat)
      ).length;
      const unlockedUlts = ultimates.filter((u) => m.ultimateUnlocks.includes(u.id));
      const curChar = characters.find((c) => c.id === sel) ?? characters[0];
      const curUlt = ultimates.find((u) => u.id === selUlt) ?? null;
      const cdLevel = curUlt ? (m.ultimateCdLevels[curUlt.id] ?? 0) : 0;
      // 舞台漂浮怪：直接用局内贴图铺一层低透明度背景，营造弹幕海
      const stageFoes = STAGE_FOES.map((f) => {
        const art = spriteSpan(f.base);
        return art
          ? `<span class="stage-foe" style="left:${f.x}%;top:${f.y}%;width:${f.size}px;height:${f.size}px;--h:${f.hue}deg;--d:${f.dur}s;--dl:${f.delay}s">${art}</span>`
          : '';
      }).join('');
      // 弹体与掉落物：金币、宝石、飞刀、火球在背景里缓缓流动
      const stageItems = STAGE_ITEMS.map((it) => {
        const art = spriteSpan(it.base);
        return art
          ? `<span class="stage-foe item" style="left:${it.x}%;top:${it.y}%;width:${it.size}px;height:${it.size}px;--d:${it.dur}s;--dl:${it.delay}s">${art}</span>`
          : '';
      }).join('');
      // 标题上方的英雄展示：玩家居中带光环，两侧各两只小怪
      const heroPlayer = spriteSpan('player', 'hero-player');
      const heroStrip = heroPlayer
        ? `<div class="hero-strip" aria-hidden="true">
            ${spriteSpan('slime', 'hero-foe f1')}
            ${spriteSpan('runner', 'hero-foe f2')}
            <span class="hero-core">${spriteSpan('ring', 'hero-ring')}${heroPlayer}</span>
            ${spriteSpan('tank', 'hero-foe f3')}
            ${spriteSpan('bomber', 'hero-foe f4')}
          </div>`
        : '';
      this.overlay.element.innerHTML = `
        <div class="panel start-panel">
          <button class="start-settings" data-settings aria-label="设置" title="设置">
            <svg class="icon" aria-hidden="true"><use href="#i-gear" /></svg>
          </button>
          ${stageFoes || stageItems ? `<div class="stage-art" aria-hidden="true">${stageFoes}${stageItems}</div>` : ''}
          <div class="start-head">
            ${heroStrip}
            <h1>弹幕幸存者</h1>
            <div class="start-stats">
              <span class="st-wallet">钱包 <b>${spriteSpan('coin')}${fmtNum(m.wallet)}</b></span>
              <span class="st-threat">威胁 <b>Lv.${threat}</b></span>
              <span class="st-lifetime">累计 <b>${fmtNum(m.lifetimeCoins)}</b></span>
              <button class="stat-link" data-goto="achievements">成就 <b>${achievementMaxedCount(m)}/${ACHIEVEMENTS.length}</b></button>
            </div>
            <div class="start-tabs">
              <button class="start-tab ${tab === 'play' ? 'sel' : ''}" data-tab="play">出战</button>
              <button class="start-tab ${tab === 'upgrade' ? 'sel' : ''}" data-tab="upgrade">强化</button>
              <button class="start-tab ${tab === 'docs' ? 'sel' : ''}" data-tab="docs">资料</button>
            </div>
          </div>
          <div class="start-body">
            <section class="start-pane ${tab === 'play' ? 'active' : ''}" data-pane="play">
              <div class="play-grid">
                <div>
                  <h3 class="sec-title">角色 <span class="cnt">${unlockedChars} / ${characters.length}</span></h3>
                  <div class="chars folded">${charCards(m, threat)}</div>
                  <button class="go chars-more" data-more-chars>查看全部 ${characters.length} 个 →</button>
                  <h3 class="sec-title">
                    大招 <span class="cnt">${unlockedUlts.length} / ${ultimates.length}</span>
                    <span class="spacer"></span>
                    <button class="go" data-jump="upgrade">解锁更多 →</button>
                  </h3>
                  <div class="ult-chips">${
                    unlockedUlts.length
                      ? unlockedUlts.map((def) => ultChip(def, m)).join('')
                      : /* 未解锁也把七个大招的图像铺出来，灰阶表示还没拿到 */
                        ultimates
                          .map(
                            (def) =>
                              `<span class="uchip empty">${
                                spriteSpan(ULT_ART[def.id]) || def.icon
                              }</span>`
                          )
                          .join('')
                  }</div>
                </div>
                <aside class="run-summary">
                  <h4>本局配置</h4>
                  <div class="sum-row"><span>角色</span><b class="cy" id="sum-char">${curChar.name}</b></div>
                  <div class="sum-row"><span>起手武器</span><b id="sum-weapon">${weaponName(curChar.weapon)}</b></div>
                  <div class="sum-row"><span>大招</span><b class="cy" id="sum-ult">${curUlt ? curUlt.name : '未解锁'}</b></div>
                  <div class="sum-row"><span>冷却</span><b id="sum-cd">${curUlt ? fmtTime(ultimateCooldown(cdLevel)) : '—'}</b></div>
                  <div class="sum-row"><span>威胁</span><b class="orange">Lv.${threat} · 生命/伤害 +${pct(
                    ts.hp
                  )}% · 刷怪速率 +${pct(ts.spawn)}%</b></div>
                  <button class="btn-start" id="btn-start">开始游戏</button>
                  <div class="sum-hint">
                    <span class="hint-kb"><kbd>WASD</kbd> 移动 · <kbd>空格</kbd> 冲刺 · <kbd>R</kbd> 大招</span>
                    <span class="hint-touch">左下摇杆 / 点屏移动 · 右下冲刺与大招</span>
                  </div>
                </aside>
              </div>
            </section>
            <section class="start-pane ${tab === 'upgrade' ? 'active' : ''}" data-pane="upgrade">
              ${upgradePane(m)}
              <h3 class="mup-title">大招 · 解锁与降温</h3>
              <div class="ult-grid">${ultimates.map((def) => ultCard(def, m)).join('')}</div>
            </section>
            <section class="start-pane ${tab === 'docs' ? 'active' : ''}" data-pane="docs">
              ${docsPane(threat)}
            </section>
            <section class="start-pane ${tab === 'achievements' ? 'active' : ''}" data-pane="achievements">
              ${achievementsPane(m, achCat)}
            </section>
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
        // 阅读型分页把舞台压回不透明，文字压在动态演示上也不花
        this.overlay.element.classList.toggle('start-dense', tab !== 'play');
        // 切页后内容区回到顶部：上一页滚到中间时，新分页会从半截开始显示
        this.overlay.element.querySelector<HTMLElement>('.start-body')?.scrollTo({ top: 0 });
        handlers.onTab?.(tab);
      };
      const tabOf = (v: string | undefined): StartTab =>
        v === 'upgrade' || v === 'docs' || v === 'achievements' ? v : 'play';
      this.overlay.element.querySelectorAll<HTMLButtonElement>('.start-tab').forEach((btn) => {
        btn.onclick = () => {
          switchTab(tabOf(btn.dataset.tab));
          sfx.play('click');
        };
      });
      this.overlay.element.querySelectorAll<HTMLElement>('[data-settings]').forEach((el) => {
        el.onclick = () => {
          sfx.unlock();
          sfx.play('click');
          this.openSettings();
        };
      });
      // 顶栏「成就 x/y」与出战页的「解锁更多 →」都是快捷入口
      this.overlay.element.querySelectorAll<HTMLElement>('[data-goto]').forEach((el) => {
        el.onclick = () => {
          switchTab(tabOf(el.dataset.goto));
          sfx.play('click');
        };
      });
      this.overlay.element.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach((btn) => {
        btn.onclick = () => {
          switchTab(tabOf(btn.dataset.jump));
          sfx.play('click');
        };
      });
      // 资料页左侧锚点：点击滚动到分节，滚动时高亮当前分节
      const bodyEl = this.overlay.element.querySelector<HTMLElement>('.start-body');
      const navBtns = Array.from(
        this.overlay.element.querySelectorAll<HTMLButtonElement>('.codex-nav button')
      );
      const secEls = Array.from(this.overlay.element.querySelectorAll<HTMLElement>('.cdx-sec'));
      const markSec = (id: string): void => {
        navBtns.forEach((b) => b.classList.toggle('sel', b.dataset.sec === id));
      };
      navBtns.forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.sec;
          if (!id) return;
          secEls.find((s) => s.dataset.sec === id)?.scrollIntoView({ block: 'start' });
          markSec(id);
          sfx.play('click');
        };
      });
      bodyEl?.addEventListener('scroll', () => {
        const top = bodyEl.getBoundingClientRect().top;
        let current = secEls[0]?.dataset.sec;
        for (const sec of secEls) {
          if (sec.getBoundingClientRect().top - top <= 28) current = sec.dataset.sec;
        }
        if (current) markSec(current);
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
            .forEach((b) => {
              b.classList.toggle('sel', b === btn);
              const tag = b.querySelector<HTMLElement>('.ctag');
              if (tag) tag.textContent = b === btn ? '已选' : '';
            });
          const picked = characters.find((c) => c.id === sel);
          const sumChar = document.getElementById('sum-char');
          const sumWeapon = document.getElementById('sum-weapon');
          if (picked && sumChar && sumWeapon) {
            sumChar.textContent = picked.name;
            sumWeapon.textContent = weaponName(picked.weapon);
          }
          sfx.play('click');
        };
      });
      // 手机端角色列表折叠：只切换容器类名，不重绘面板
      const moreBtn = this.overlay.element.querySelector<HTMLButtonElement>('[data-more-chars]');
      const charList = this.overlay.element.querySelector<HTMLElement>('.chars');
      if (moreBtn && charList) {
        moreBtn.onclick = () => {
          const folded = charList.classList.toggle('folded');
          moreBtn.textContent = folded ? `查看全部 ${characters.length} 个 →` : '收起未解锁 →';
          sfx.play('click');
        };
      }
      this.overlay.element.querySelectorAll<HTMLButtonElement>('.uchip[data-chip]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.chip;
          if (!id) return;
          selUlt = id;
          handlers.onUltSelect(id);
          this.overlay.element
            .querySelectorAll<HTMLButtonElement>('.uchip[data-chip]')
            .forEach((b) => b.classList.toggle('sel', b === btn));
          const def = ultimates.find((u) => u.id === id);
          const sumUlt = document.getElementById('sum-ult');
          const sumCd = document.getElementById('sum-cd');
          if (def && sumUlt && sumCd) {
            sumUlt.textContent = def.name;
            sumCd.textContent = fmtTime(ultimateCooldown(m.ultimateCdLevels[id] ?? 0));
          }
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
      const startBtn = document.getElementById('btn-start') as HTMLButtonElement | null;
      if (startBtn) {
        startBtn.onclick = () => {
          sfx.unlock();
          sfx.play('click');
          if (selUlt) handlers.onUltSelect(selUlt);
          this.overlay.hide();
          this.hud.show();
          handlers.onStart(sel);
        };
      }
    };

    render(meta);
  }
}
