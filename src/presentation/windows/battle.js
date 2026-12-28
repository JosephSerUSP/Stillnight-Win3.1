import { Window_Base } from "./base.js";
import { createToggleSwitch, createBattleUnitSlot } from "./utils.js";
import { BattleAnimator } from "./battle_animator.js";
import { getPrimaryElements, elementToAscii } from "../../core/utils.js";
import { UI } from "./builder.js";

const GAUGE_LENGTH_STANDARD = 15;
const GAUGE_LENGTH_SUMMONER = 40;

/**
 * @class Window_Battle
 */
export class Window_Battle extends Window_Base {
  constructor() {
    // Increased size to 600x480 to fit the summoner and new layout
    super('center', 'center', 600, 520, { title: "Battle – Stillnight" });

    // Store for context lookups and presentation-only visibility (never mutate domain battlers)
    this.screenData = null;
    this.battleAnimator = new BattleAnimator(this);

    // 1. Content: Terminal with Viewport and Log
    const contentStructure = {
        type: 'flex',
        props: { className: 'terminal', direction: 'column' },
        children: [
            {
                type: 'panel',
                props: { className: 'terminal-viewport', id: 'battle-viewport' }
            },
            {
                type: 'panel',
                props: { className: 'terminal-log', id: 'battle-log' }
            }
        ]
    };

    const terminal = UI.build(this.content, contentStructure);
    // Flex container children: [0] viewport, [1] log
    this.viewportEl = terminal.querySelector('#battle-viewport');
    this.logEl = terminal.querySelector('#battle-log');

    // 2. Footer: Action Buttons
    this.btnRound = this.addButton("Resolve Round", () => {
        if (this.handlers.onRound) this.handlers.onRound();
    });

    // Action Row Structure
    const actionRowStructure = {
        type: 'flex',
        props: {
            style: {
                gap: '4px',
                padding: '4px',
                justifyContent: 'flex-start',
                alignItems: 'center',
                flex: '1',
                minWidth: '0'
            }
        },
        children: [
            {
                type: 'button',
                props: {
                    className: 'win-btn',
                    label: 'Formation',
                    onClick: () => { if (this.handlers.onFormation) this.handlers.onFormation(); }
                }
            },
            {
                type: 'button',
                props: {
                    className: 'win-btn',
                    label: 'Item',
                    onClick: () => { if (this.handlers.onItem) this.handlers.onItem(); }
                }
            },
            {
                type: 'button',
                props: {
                    className: 'win-btn',
                    label: 'Orders',
                    onClick: () => { if (this.handlers.onOrder) this.handlers.onOrder(); }
                }
            }
        ]
    };

    // Toggleable Commander Orders bar above the footer
    this.ordersBarEl = document.createElement('div');
    this.ordersBarEl.id = 'commander-orders-bar';
    this.ordersBarEl.className = 'commander-orders-bar';
    this.ordersBarEl.hidden = true;
    this.footer.parentElement.insertBefore(this.ordersBarEl, this.footer);

    // Build detached and insert
    const actionRow = UI.build(null, actionRowStructure);
    this.footer.insertBefore(actionRow, this.footer.firstChild);

    this.btnFormation = actionRow.children[0];
    this.btnItem = actionRow.children[1];
    this.btnOrder = actionRow.children[2];

    // Auto Toggle
    // The helper createToggleSwitch returns a label containing a checkbox.
    const autoSwitchContainer = createToggleSwitch("Auto", false, (val) => {
        if (this.handlers.onAutoToggle) this.handlers.onAutoToggle(val);
    });
    autoSwitchContainer.style.marginLeft = "10px";
    actionRow.appendChild(autoSwitchContainer);

    this.autoCheckbox = autoSwitchContainer.checkbox;
    this.autoSwitch = autoSwitchContainer.querySelector('.toggle-switch');

    this.btnFlee = this.addButton("Flee", () => {
        if (this.handlers.onFlee) this.handlers.onFlee();
    });

    this.handlers = {};
  }

  get _hiddenBattlers() { return this.battleAnimator._hiddenBattlers; }
  get speedScale() { return this.battleAnimator.speedScale; }
  set speedScale(val) { this.battleAnimator.setSpeedScale(val); }

  setHandlers(handlers) {
      this.handlers = { ...this.handlers, ...handlers };
  }

  setSpeedScale(scale) {
      this.battleAnimator.setSpeedScale(scale);
  }

  updateAutoButton(isAuto) {
      this.autoCheckbox.checked = isAuto;
  }

  showCommanderOrders(orders, currentMp, onSelect) {
      this.ordersBarEl.innerHTML = '';
      for (const order of orders || []) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'win-btn';
          btn.dataset.orderId = order.id;
          btn.textContent = `${order.name} (${order.mpCost} MP)`;
          btn.title = order.description || '';
          btn.disabled = (currentMp ?? 0) < order.mpCost;
          btn.addEventListener('click', () => {
              if (!btn.disabled && onSelect) onSelect(order.id);
          });
          this.ordersBarEl.appendChild(btn);
      }
      this.ordersBarEl.hidden = false;
  }

  hideCommanderOrders() {
      if (!this.ordersBarEl) return;
      this.ordersBarEl.hidden = true;
      this.ordersBarEl.innerHTML = '';
  }

  onUserClose() {
      if (this.ordersBarEl && !this.ordersBarEl.hidden) {
          this.hideCommanderOrders();
          return;
      }
      this.animator.shake(this.element);
  }

  appendLog(msg, options = {}) {
    const div = document.createElement("div");
    if (msg instanceof HTMLElement || msg instanceof DocumentFragment) {
        div.appendChild(msg);
    } else {
        div.textContent = msg;
    }

    if (options.priority === 'low') {
        div.style.opacity = '0.5';
    }
    this.logEl.appendChild(div);
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  appendToLastLog(msg, options = {}) {
      if (this.logEl.lastElementChild) {
          const span = document.createElement("span");
          if (msg instanceof HTMLElement || msg instanceof DocumentFragment) {
              span.appendChild(msg);
              // Ensure space before if appending text-like element?
              // The logic below adds " " before `msg` string.
              // We should prepend a space to span if possible or assume caller handles spacing.
              // But standard `appendToLastLog` usually implies " " separator.
              // We can add a text node " " before span.
              this.logEl.lastElementChild.appendChild(document.createTextNode(" "));
              this.logEl.lastElementChild.appendChild(span);
          } else {
               span.textContent = " " + msg;
               this.logEl.lastElementChild.appendChild(span);
          }

          if (options.priority === 'low') {
              span.style.opacity = '0.5';
          }
          this.logEl.scrollTop = this.logEl.scrollHeight;
      } else {
          this.appendLog(msg, options);
      }
  }

  logEnemyEmergence(enemies, terms) {
    this.logEl.textContent = "";
    this.appendLog(terms.enemies_emerge);
    enemies.forEach((e) => {
        const primaryElements = getPrimaryElements(e.elements);
        const elementAscii = primaryElements.map(el => elementToAscii(el)).join('');
        const suffix = elementAscii ? `${e.role}, ${elementAscii}` : e.role;
        this.appendLog(` - ${e.name} (${suffix})`);
    });
  }

  refresh(screenData) {
    this.screenData = screenData;
    this.viewportEl.innerHTML = "";

    const round = screenData.round || 1;
    let headerSuffix = "";
    if (screenData.isBossBattle) headerSuffix = " [BOSS]";
    else if (screenData.isPlayerFirstStrike) headerSuffix = " [FIRST STRIKE]";
    else if (screenData.isSneakAttack) headerSuffix = " [SNEAK ATTACK]";

    UI.build(this.viewportEl, {
          type: 'label',
          props: {
              text: `== BATTLE · ROUND ${round} ==${headerSuffix}`,
              style: { display: 'block', textAlign: 'center', padding: '5px 0' }
          }
    });

    if (typeof screenData.fleeChance === 'number' && this.btnFlee) {
        const pct = Math.round(screenData.fleeChance * 100);
        this.btnFlee.textContent = `Flee (${pct}%)`;
        this.btnFlee.title = `Escape chance: ${pct}%`;
    }

    const { enemies, party, summoner } = screenData;

    const render = (b, idx, type) => {
        if (!b || (b.source && this._hiddenBattlers.has(b.source))) return;

        const isEnemy = type === 'enemy';
        const isSummoner = type === 'summoner';

        let top, left, width, textAlign;
        let battlerId = '';
        let showMp = false;
        let gaugeLength = GAUGE_LENGTH_STANDARD;
        const rowStride = 56;
        const battlerW = 256;

        // Default positioning logic (compact 3-row spacing keeps Commander visible)
        left = battlerW / 8 + (idx % 2) * battlerW;
        top = 28 + Math.floor(idx / 2) * rowStride;

        if (isEnemy) {
            battlerId = `battler-enemy-${idx}`;
        } else if (isSummoner) {
            // Summoner (3rd row) - Fixed to center
            top = 266;
            left = 0;
            width = "100%";
            textAlign = "center";
            battlerId = `battler-summoner`;
            showMp = true;
            gaugeLength = GAUGE_LENGTH_SUMMONER;
        } else {
            // Party members
            top = 148 + Math.floor(idx / 2) * rowStride;
            battlerId = `battler-party-${idx}`;
        }

        const slot = createBattleUnitSlot(b, {
            id: battlerId,
            top,
            left: isSummoner ? undefined : left,
            width,
            textAlign,
            nameElementId: battlerId + '-name',
            evolutionStatus: b.evolutionStatus,
            showMp,
            gaugeLength,
            actionPreview: b.actionPreview
        });

        this.viewportEl.appendChild(slot);
    };

    enemies.forEach((e, idx) => render(e, idx, 'enemy'));
    party.forEach((p, idx) => render(p, idx, 'party'));

    if (summoner) {
        render(summoner, 4, 'summoner');
    }
  }

  getBattlerId(index, isEnemy) {
      if (index === 'summoner') return 'battler-summoner';
      return isEnemy ? `battler-enemy-${index}` : `battler-party-${index}`;
  }

  getBattlerElement(index, isEnemy) {
      const id = this.getBattlerId(index, isEnemy);
      return this.viewportEl.querySelector(`#${id}`);
  }

  getHpElement(index, isEnemy) {
      const el = this.getBattlerElement(index, isEnemy);
      if (!el) return null;
      return el.querySelector('.battler-hp');
  }

  getMpElement(index, isEnemy) {
      const el = this.getBattlerElement(index, isEnemy);
      if (!el) return null;
      return el.querySelector('.battler-mp');
  }

  _getBattlerContext(battler) {
      if (!this.screenData) return null;
      const { enemies, party, summoner } = this.screenData;

      const enemyIndex = enemies.findIndex(e => e && e.source === battler);
      if (enemyIndex !== -1) return { index: enemyIndex, isEnemy: true };

      const partyIndex = party.findIndex(p => p && p.source === battler);
      if (partyIndex !== -1) return { index: partyIndex, isEnemy: false };

      if (summoner && summoner.source === battler) return { index: 'summoner', isEnemy: false, isSummoner: true };

      return null;
  }

  animateBattleHpGauge(battler, startHp, endHp) {
      return this.battleAnimator.animateBattleHpGauge(battler, startHp, endHp);
  }

  animateBattler(battler, animationType) {
      return this.battleAnimator.animateBattler(battler, animationType);
  }

  animateBattlerName(battler) {
      return this.battleAnimator.animateBattlerName(battler);
  }

  playAnimation(target, animationId, dataManager) {
      return this.battleAnimator.playAnimation(target, animationId, dataManager);
  }

  animateActionConsumption(battler) {
      return this.battleAnimator.animateActionConsumption(battler);
  }
}

/**
 * @class Window_Victory
 */
export class Window_Victory extends Window_Base {
  constructor() {
    super('center', 'center', 320, 240, { title: "Victory!", id: "victory-window" });

    const structure = {
        type: 'flex',
        props: {
            className: 'window-panel',
            style: { flex: '1', padding: '8px', gap: '8px' },
            direction: 'column'
        },
        children: [
            {
                type: 'label',
                props: {
                    text: 'Victory Achieved!',
                    style: { fontWeight: 'bold', textAlign: 'center' }
                }
            },
            {
                type: 'panel', // Spoils container
                props: {
                    style: { flex: '1', whiteSpace: 'pre-wrap', overflowY: 'auto', fontSize: '11px' }
                }
            }
        ]
    };

    const panel = UI.build(this.content, structure);
    this.messageEl = panel.children[0];
    this.spoilsEl = panel.children[1];

    this.btnClaim = this.addButton("Claim Rewards", () => {});
  }

  setup(spoils, onClaim) {
      this.spoilsEl.textContent = spoils;
      this.btnClaim.onclick = onClaim;
  }
}
