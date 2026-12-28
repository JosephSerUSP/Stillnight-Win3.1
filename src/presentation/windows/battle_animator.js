import { formatHpGaugeText } from "./utils.js";

const GAUGE_LENGTH_STANDARD = 15;
const GAUGE_LENGTH_SUMMONER = 40;

/**
 * Presentation-side animator for Window_Battle: handles HP gauge interpolation,
 * battler flash/shake, name scrambling, data-driven text-flow/death sequences,
 * and action-preview consumption with battleSpeed scaling.
 */
export class BattleAnimator {
    constructor(window) {
        this.window = window;
        this._hiddenBattlers = new WeakSet();
        this.speedScale = 1;
    }

    setSpeedScale(scale) {
        this.speedScale = Number.isFinite(scale) ? Math.max(0, scale) : 1;
    }

    isHidden(source) {
        return !!(source && this._hiddenBattlers.has(source));
    }

    animateBattleHpGauge(battler, startHp, endHp) {
        return new Promise((resolve) => {
            const ctx = this.window._getBattlerContext(battler);
            if (this.speedScale <= 0) {
                if (ctx) {
                    const hpEl = this.window.getHpElement(ctx.index, ctx.isEnemy);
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
                    const hpEl = this.window.getHpElement(ctx.index, ctx.isEnemy);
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

    animateBattler(battler, animationType) {
        if (this.speedScale <= 0) return;
        const ctx = this.window._getBattlerContext(battler);
        if (!ctx) return;

        const battlerElement = this.window.getBattlerElement(ctx.index, ctx.isEnemy);
        if (!battlerElement) return;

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

            const ctx = this.window._getBattlerContext(battler);
            const battlerEl = ctx ? this.window.getBattlerElement(ctx.index, ctx.isEnemy) : null;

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

    playAnimation(target, animationId, dataManager) {
        return new Promise((resolve) => {
            if (!dataManager.animations || !dataManager.animations[animationId]) {
                resolve();
                return;
            }

            const anim = dataManager.animations[animationId];
            const ctx = this.window._getBattlerContext(target);
            if (!ctx) { resolve(); return; }

            const battlerElement = this.window.getBattlerElement(ctx.index, ctx.isEnemy);
            if (!battlerElement) { resolve(); return; }

            let targetEl = battlerElement;
            let preserveBrackets = false;
            if (anim.targetPart === "hp_gauge") {
                targetEl = this.window.getHpElement(ctx.index, ctx.isEnemy);
                if (targetEl) preserveBrackets = true;
                else targetEl = battlerElement;
            }

            if (anim.type === "death_sequence") {
                const hpEl = this.window.getHpElement(ctx.index, ctx.isEnemy);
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

                const startTime = Date.now();
                const animator = () => {
                    const elapsed = Date.now() - startTime;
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

    animateActionConsumption(battler) {
        return new Promise((resolve) => {
            const ctx = this.window._getBattlerContext(battler);
            if (!ctx) { resolve(); return; }

            const battlerElement = this.window.getBattlerElement(ctx.index, ctx.isEnemy);
            if (!battlerElement) { resolve(); return; }

            const previewContainer = battlerElement.querySelector('.action-preview-container');
            const actionNameSpan = battlerElement.querySelector('.action-name-arrow');
            const targetLabel = battlerElement.querySelector('.action-preview-target');

            if (!previewContainer || !actionNameSpan) { resolve(); return; }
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

            const finalize = () => {
                previewContainer.style.visibility = 'hidden';
                resolve();
            };

            const step = () => {
                if (currentName.length > 0) {
                    currentName = currentName.slice(0, -1);
                    const displayString = currentName.padStart(originalLength, ' ');
                    actionNameSpan.textContent = `${displayString} --> `;
                    setTimeout(step, interval);
                } else if (targetLabel) {
                    targetLabel.classList.add('blink');
                    setTimeout(() => {
                        targetLabel.classList.remove('blink');
                        finalize();
                    }, Math.max(16, Math.round(200 * this.speedScale)));
                } else {
                    finalize();
                }
            };

            step();
        });
    }
}
