import { Window_Base } from "./base.js";
import { createToggleSwitch, createBattleUnitSlot, formatHpGaugeText } from "./utils.js";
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
    super('center', 'center', 600, 480, { title: "Battle – Stillnight" });

    // Store for context lookups and presentation-only visibility (never mutate domain battlers)
    this.screenData = null;
    this._hiddenBattlers = new WeakSet();
    this.speedScale = 1;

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
                justifyContent: 'center',
                alignItems: 'center',
                width: '100%'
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

  setHandlers(handlers) {
      this.handlers = { ...this.handlers, ...handlers };
  }

  setSpeedScale(scale) {
      this.speedScale = Number.isFinite(scale) ? Math.max(0, scale) : 1;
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
        this.appendLog(` - ${e.name} (${e.role}, ${elementAscii})`);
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
        let battlerH = 48;
        let battlerW = 256;

        // Default positioning logic
        left = battlerW / 8 + (idx % 2) * battlerW;
        top = battlerH + Math.floor(idx / 2) * battlerH;

        if (isEnemy) {
            battlerId = `battler-enemy-${idx}`;
        } else if (isSummoner) {
            // Summoner (3rd row) - Fixed to center
            top = battlerH * 7;
            left = 0;
            width = "100%";
            textAlign = "center";
            battlerId = `battler-summoner`; 
            showMp = true;
            gaugeLength = GAUGE_LENGTH_SUMMONER;
        } else {
            // Party members
            top += battlerH * 2;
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

  /**
   * Animates the HP gauge of a battler.
   */
  animateBattleHpGauge(battler, startHp, endHp) {
    return new Promise((resolve) => {
      const ctx = this._getBattlerContext(battler);
      if (this.speedScale <= 0) {
          if (ctx) {
              const hpEl = this.getHpElement(ctx.index, ctx.isEnemy);
              if (hpEl) {
                  const gaugeLength = ctx.isSummoner ? GAUGE_LENGTH_SUMMONER : GAUGE_LENGTH_STANDARD;
                  hpEl.textContent = formatHpGaugeText(endHp, battler.maxHp, gaugeLength);
              }
          }
          resolve();
          return;
      }

      const duration = Math.max(16, Math.round(500 * this.speedScale));
      const interval = Math.max(10, Math.round(30 * this.speedScale));
      let elapsed = 0;

      const interpolator = () => {
        elapsed += interval;
        const progress = Math.min(elapsed / duration, 1);
        const currentHp = Math.round(startHp + (endHp - startHp) * progress);

        if (ctx) {
            const hpEl = this.getHpElement(ctx.index, ctx.isEnemy);
            if (hpEl) {
                const gaugeLength = ctx.isSummoner ? GAUGE_LENGTH_SUMMONER : GAUGE_LENGTH_STANDARD;
                hpEl.textContent = formatHpGaugeText(currentHp, battler.maxHp, gaugeLength);
            }
        }

        if (progress < 1) {
          setTimeout(interpolator, interval);
        } else {
          resolve();
        }
      };

      interpolator();
    });
  }

  /**
   * Applies a visual animation class to a battler's DOM element.
   */
  animateBattler(battler, animationType) {
    if (this.speedScale <= 0) return;
    const ctx = this._getBattlerContext(battler);
    if (!ctx) return;

    const battlerElement = this.getBattlerElement(ctx.index, ctx.isEnemy);

    if (battlerElement) {
      let animationClass = '';
      let duration = 0;

      switch (animationType) {
        case 'flash':
          animationClass = 'blink';
          duration = 200;
          break;
        case 'shake':
          animationClass = 'shake';
          duration = 500;
          break;
        default:
          return;
      }

      battlerElement.classList.add(animationClass);
      setTimeout(() => {
        battlerElement.classList.remove(animationClass);
      }, duration);
    }
  }

  /**
   * Animates the battler's name (e.g. text scramble effect).
   */
  animateBattlerName(battler) {
    return new Promise((resolve) => {
      if (this.speedScale <= 0) {
          resolve();
          return;
      }
      const originalName = battler.name;
      let frame = 0;
      const maxFrames = 15;
      const interval = Math.max(10, Math.round(50 * this.speedScale));

      const ctx = this._getBattlerContext(battler);
      const battlerEl = ctx ? this.getBattlerElement(ctx.index, ctx.isEnemy) : null;

      let targetEl = null;
      if (battlerEl) {
          const nameContainer = battlerEl.querySelector('.battler-name-label');
          if (nameContainer) {
              const spans = nameContainer.querySelectorAll('span');
              targetEl = Array.from(spans).find(s => s.textContent === originalName);
          }
      }

      if (!targetEl) {
          resolve();
          return;
      }

      const animator = () => {
        if (frame >= maxFrames) {
          targetEl.textContent = originalName;
          resolve();
          return;
        }

        let newName = "";
        for (let i = 0; i < originalName.length; i++) {
          const char = originalName[i];
          if (i === frame % originalName.length) {
            newName += char === char.toUpperCase() ? char.toLowerCase() : char.toUpperCase();
          } else {
            newName += char;
          }
        }

        targetEl.textContent = newName;

        frame++;
        setTimeout(animator, interval);
      };

      animator();
    });
  }

  /**
   * Plays a data-driven animation on a target.
   */
  playAnimation(target, animationId, dataManager) {
       return new Promise((resolve) => {
           if (!dataManager.animations || !dataManager.animations[animationId]) {
               resolve();
               return;
           }

           const anim = dataManager.animations[animationId];
           const ctx = this._getBattlerContext(target);
           if (!ctx) { resolve(); return; }

           const battlerElement = this.getBattlerElement(ctx.index, ctx.isEnemy);
           if (!battlerElement) { resolve(); return; }

           let targetEl = battlerElement;
           let preserveBrackets = false;
           if (anim.targetPart === "hp_gauge") {
                targetEl = this.getHpElement(ctx.index, ctx.isEnemy);
                if (targetEl) preserveBrackets = true;
                else targetEl = battlerElement; // fallback
           }

           if (anim.type === "death_sequence") {
               const hpEl = this.getHpElement(ctx.index, ctx.isEnemy);
               if (this.speedScale <= 0) {
                   if (hpEl) hpEl.textContent = `[]`;
                   if (battlerElement) {
                       this._hiddenBattlers.add(target);
                       battlerElement.style.visibility = 'hidden';
                   }
                   resolve();
                   return;
               }
               const delay = (ms) => new Promise((res) => setTimeout(res, Math.max(1, Math.round(ms * this.speedScale))));

               const collapse = async () => {
                   if (hpEl) {
                       for (let i = 15; i >= 0; i--) {
                           hpEl.textContent = `[${" ".repeat(i)}]`;
                           await delay(30);
                       }
                   }
                   if (battlerElement) {
                       this.animateBattler(target, 'flash');
                       await delay(200);
                       this._hiddenBattlers.add(target);
                       battlerElement.style.visibility = 'hidden';
                   }
                   resolve();
               };
               collapse();
               return;
           }

           if (anim.type === "text_flow" || anim.type === "text_flow_liquid") {
               if (this.speedScale <= 0) {
                   resolve();
                   return;
               }
               const originalText = targetEl.textContent;
               const duration = Math.max(20, Math.round((anim.duration || 1000) * this.speedScale));
               const interval = Math.max(10, Math.round((anim.interval || 50) * this.speedScale));
               const sequence = anim.sequence || "*";
               const color = anim.color || "";

               if (color) targetEl.style.color = color;

               let animationContainer = targetEl;
               let contentLen = originalText.length;

               if (preserveBrackets && originalText.startsWith("[") && originalText.includes("]")) {
                   const closeIdx = originalText.indexOf("]");
                   const innerContent = originalText.substring(1, closeIdx);
                   const suffix = originalText.substring(closeIdx);
                   contentLen = innerContent.length;

                   const measureSpan = document.createElement("span");
                   measureSpan.style.visibility = "hidden";
                   measureSpan.style.position = "absolute";
                   measureSpan.style.whiteSpace = "pre";
                   measureSpan.textContent = innerContent;
                   targetEl.appendChild(measureSpan);
                   const width = measureSpan.getBoundingClientRect().width;
                   targetEl.removeChild(measureSpan);

                   targetEl.innerHTML = "";
                   targetEl.appendChild(document.createTextNode("["));
                   animationContainer = document.createElement("span");
                   animationContainer.style.display = "inline-block";
                   animationContainer.style.width = `${width}px`;
                   animationContainer.style.whiteSpace = "pre";
                   animationContainer.style.overflow = "hidden";
                   animationContainer.style.verticalAlign = "bottom";
                   animationContainer.style.textAlign = "center";
                   targetEl.appendChild(animationContainer);
                   targetEl.appendChild(document.createTextNode(suffix));
               }

               let startTime = Date.now();

               const animator = () => {
                   const now = Date.now();
                   const elapsed = now - startTime;
                   if (elapsed >= duration) {
                       targetEl.textContent = originalText;
                       targetEl.style.color = "";
                       resolve();
                       return;
                   }

                   let frameContent = "";

                   if (anim.type === "text_flow_liquid") {
                       for (let i = 0; i < contentLen; i++) {
                           const timeFactor = elapsed / 100;
                           const wave = Math.sin(i * 0.5 + timeFactor);
                           const index = Math.floor(i + timeFactor * 2 + wave * 2) % sequence.length;
                           const safeIndex = (index + sequence.length * 100) % sequence.length;
                           frameContent += sequence[safeIndex];
                       }
                   } else {
                       const offset = Math.floor(elapsed / interval);
                       let s = "";
                       while (s.length < contentLen + sequence.length) s += sequence;
                       const startIdx = (sequence.length - (offset % sequence.length)) % sequence.length;
                       frameContent = s.substring(startIdx, startIdx + contentLen);
                   }

                   animationContainer.textContent = frameContent;

                   setTimeout(animator, interval);
               };
               animator();

           } else {
               resolve();
           }
       });
  }

  /**
   * Animates the consumption of the action preview text.
   */
  animateActionConsumption(battler) {
    return new Promise((resolve) => {
      const ctx = this._getBattlerContext(battler);
      if (!ctx) {
        resolve();
        return;
      }

      const battlerElement = this.getBattlerElement(ctx.index, ctx.isEnemy);
      if (!battlerElement) {
        resolve();
        return;
      }

      const previewContainer = battlerElement.querySelector('.action-preview-container');
      const actionNameSpan = battlerElement.querySelector('.action-name-arrow');
      const targetLabel = battlerElement.querySelector('.action-preview-target');

      if (!previewContainer || !actionNameSpan) {
        resolve();
        return;
      }

      if (this.speedScale <= 0) {
        previewContainer.style.visibility = 'hidden';
        resolve();
        return;
      }

      const originalName = actionNameSpan.dataset.actionName || "";
      if (!originalName) {
        previewContainer.style.visibility = 'hidden';
        resolve();
        return;
      }

      let currentName = originalName;
      const interval = Math.max(10, Math.round(50 * this.speedScale));
      const originalLength = originalName.length;

      const step = () => {
        if (currentName.length > 0) {
          // Remove from END (slice(0, -1))
          // Pad START with spaces to simulate moving right into arrow
          currentName = currentName.slice(0, -1);

          // E.g. "Firaga" -> " Firag" -> "  Fira"
          const displayString = currentName.padStart(originalLength, ' ');
          actionNameSpan.textContent = `${displayString} --> `;

          setTimeout(step, interval);
        } else {
          if (targetLabel) {
             targetLabel.classList.add('blink');
             setTimeout(() => {
                 targetLabel.classList.remove('blink');
                 finalize();
             }, Math.max(16, Math.round(200 * this.speedScale)));
          } else {
             finalize();
          }
        }
      };

      const finalize = () => {
          previewContainer.style.visibility = 'hidden';
          resolve();
      };

      step();
    });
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
