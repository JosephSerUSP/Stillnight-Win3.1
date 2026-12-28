import { Window_Base } from "./base.js";
import { setPortrait, createIcon } from "./utils.js";
import { Graphics, escapeHtml } from "../../core/utils.js";

const ALLOWED_INLINE_TAGS = new Set(['br', 'b', 'i', 'em', 'strong']);

function sanitizeInlineTag(tag) {
  const match = /^<\s*(\/?)\s*([a-zA-Z]+)\s*(\/?)\s*>$/.exec(tag);
  if (!match) return null;
  const name = match[2].toLowerCase();
  if (!ALLOWED_INLINE_TAGS.has(name)) return null;
  if (name === 'br') return '<br>';
  return match[1] ? `</${name}>` : `<${name}>`;
}

/**
 * @class Window_Recruit
 */
export class Window_Recruit extends Window_Base {
  constructor() {
    super('center', 'center', 480, 320, { title: "Recruit – Stillnight", id: "recruit-window" });

    this.bodyEl = this.createPanel(); // used by Scene_Map to populate content
    this.buttonsEl = this.footer; // used by Scene_Map to populate buttons
    // Scene_Map appends to buttonsEl.
  }
}

/**
 * @class Window_Event
 */
export class Window_Event extends Window_Base {
  constructor() {
    // Dynamic height is handled by 'auto'.
    super('center', 'center', 520, 'auto', { title: "Event", id: "event-window" });

    // --- Standard Event Layout Elements ---
    this.imageContainer = document.createElement("div");
    this.imageContainer.className = "event-image-container";
    this.imageContainer.style.textAlign = "center";
    this.imageContainer.style.marginBottom = "8px";
    this.imageContainer.style.backgroundColor = "#222";
    this.imageContainer.style.display = "none";

    this.imageEl = document.createElement("img");
    this.imageEl.style.maxWidth = "100%";
    this.imageEl.style.maxHeight = "208px";
    this.imageEl.style.border = "1px solid var(--text-functional)";
    this.imageEl.style.imageRendering = "pixelated";
    this.imageEl.onerror = () => {
        if (this.imageEl.src.indexOf("default.png") === -1) {
             this.imageEl.src = `assets/eventArt/default.png`;
        }
    };
    this.imageContainer.appendChild(this.imageEl);
    this.content.appendChild(this.imageContainer);

    // --- Visual Novel Layout Elements ---
    this.vnContainer = document.createElement("div");
    this.vnContainer.className = "vn-container";
    this.vnContainer.style.display = "none";
    this.vnContainer.style.flexDirection = "row";
    this.vnContainer.style.alignItems = "stretch";
    this.vnContainer.style.gap = "10px";
    this.vnContainer.style.minHeight = "200px";

    // Replaces single portraitContainer with a wrapper for multiple speakers
    this.portraitWrapper = document.createElement("div");
    this.portraitWrapper.className = "vn-portraits";
    this.portraitWrapper.style.display = "flex";
    this.portraitWrapper.style.flexDirection = "row";
    this.portraitWrapper.style.gap = "10px";
    this.portraitWrapper.style.flexShrink = "0";

    this.vnTextContainer = document.createElement("div");
    this.vnTextContainer.className = "vn-text";
    // Ensure text container takes remaining space
    this.vnTextContainer.style.flexGrow = "1";

    this.vnContainer.appendChild(this.portraitWrapper);
    this.vnContainer.appendChild(this.vnTextContainer);
    this.content.appendChild(this.vnContainer);

    // --- Standard Body (Text Area) ---
    this.standardBody = this.createPanel();
    this.standardBody.style.flexGrow = "1";
    this.standardBody.style.display = "flex";
    this.standardBody.style.flexDirection = "column";

    this.descriptionEl = document.createElement('div');
    this.descriptionEl.className = 'event-description';
    this.descriptionEl.style.marginBottom = "10px";
    this.standardBody.appendChild(this.descriptionEl);

    // Add click listener to skip typing
    this.element.addEventListener('click', (e) => {
        // Only skip if not clicking a button
        if (e.target.closest('button')) return;

        if (this._isTyping) {
            this.finishTyping();
        }
    });

    this.choicesEl = this.footer;

    // Keyboard Navigation
    this._inputListener = null;
    this._selectedIndex = 0;
    this._choiceDelayTimeout = null;
    this._pendingTypewriter = null;
    this._typewriterInterval = null;
    this._isTyping = false;
  }

  onOpenComplete() {
      if (this._pendingTypewriter) {
          this.startTypewriter(
              this._pendingTypewriter.textContent,
              this._pendingTypewriter.targetTextEl,
              this._pendingTypewriter.onComplete
          );
          this._pendingTypewriter = null;
      }
  }

  // Deprecated direct usage, kept for safety but functionality moved to updatePortraits
  setPortrait(spriteKey, emotion = 'neutral') {
      this.updatePortraits([{ id: spriteKey, emotion, active: true }]);
  }

  updatePortraits(speakers) {
      this.portraitWrapper.innerHTML = "";

      // Calculate required width
      const extraSpeakers = Math.max(0, speakers.length - 1);
      const newWidth = 520 + (extraSpeakers * 138);

      this.element.style.width = `${newWidth}px`;

      // Re-center window
      const left = (Graphics.width - newWidth) / 2;
      this.element.style.left = `${left}px`;

      speakers.forEach(speaker => {
          const container = document.createElement("div");
          container.className = "inspect-sprite";
          container.style.flexShrink = "0";
          container.style.width = "128px";
          container.style.height = "192px";

          setPortrait(container, speaker.id, speaker.emotion || 'neutral');

          if (!speaker.active) {
              container.style.filter = "brightness(0.5)";
          } else {
              container.style.filter = "none";
          }

          this.portraitWrapper.appendChild(container);
      });
  }

  show(data) {
      this.cancelTypewriter();
      this.removeInputListener();
      // Clear lingering choices immediately to prevent layout jumps/stale interactions
      this.footer.innerHTML = "";

      // Custom Title Handling with Icon
      this.titleEl.innerHTML = ""; // Clear existing
      const titleText = data.title || "Event";

      if (data.layout === 'visual_novel') {
           const icon = createIcon(103);
           icon.style.marginRight = "6px";
           icon.style.verticalAlign = "middle";
           this.titleEl.appendChild(icon);
      }

      const textSpan = document.createElement("span");
      textSpan.textContent = titleText;
      textSpan.style.verticalAlign = "middle";
      this.titleEl.appendChild(textSpan);

      const layout = data.layout || 'standard';
      this.currentData = data; // Store data for re-rendering if needed

      if (layout === 'visual_novel') {
          // Switch to VN layout
          this.imageContainer.style.display = "none";
          this.standardBody.style.display = "none";
          this.vnContainer.style.display = "flex";

          // Normalize speakers data
          let speakers = [];
          if (data.speakers) {
              speakers = data.speakers;
          } else if (data.portrait) {
              speakers = [{ id: data.portrait, emotion: data.emotion, active: true }];
          }

          if (speakers.length > 0) {
              this.updatePortraits(speakers);
              this.portraitWrapper.style.display = "flex";
          } else {
              this.portraitWrapper.style.display = "none";
              // Reset width if no portraits
              this.element.style.width = "520px";
              this.element.style.left = `${(Graphics.width - 520) / 2}px`;
          }

          // Target Element for Text
          this.targetTextEl = this.vnTextContainer;

      } else {
          // Standard Layout
          this.vnContainer.style.display = "none";
          this.standardBody.style.display = "flex";

          // Reset width for standard layout
          this.element.style.width = "520px";
          this.element.style.left = `${(Graphics.width - 520) / 2}px`;

          const imgName = data.image || "default.png";
          this.imageEl.src = `assets/eventArt/${imgName}`;
          this.imageContainer.style.display = "block";

          // Ensure standardBody is visible
          if (!this.standardBody.parentNode) {
               this.content.appendChild(this.standardBody);
          }

          this.targetTextEl = this.descriptionEl;
      }

      // Clear target
      this.targetTextEl.innerHTML = "";
      this.targetTextEl.className = layout === 'visual_novel' ? 'vn-text' : 'event-description';

      if (data.style === 'terminal') {
          this.targetTextEl.classList.add('terminal-style');
      }

      // Update choices immediately to establish layout size (fixing jitter)
      this.updateChoices(data.choices);

      // Handle Text (Typewriter or Instant)
      let textContent = "";
      let isInstant = false;

      if (Array.isArray(data.description)) {
          // Check for DOM nodes
          const hasNodes = data.description.some(l => l instanceof Node);
          if (hasNodes) {
               isInstant = true;
               data.description.forEach(line => this.appendLog(line, this.targetTextEl));
          } else {
             textContent = data.description.join('\n');
          }
      } else if (data.description instanceof Node) {
          isInstant = true;
          this.targetTextEl.appendChild(data.description);
      } else {
          textContent = data.description || "";
      }

      if (isInstant) {
          this.setChoicesVisible(true);
          this.resetSelection();
          this.attachInputListener();
          return;
      }

      // If not instant, hide choices until typing completes
      this.setChoicesVisible(false);

      // Start Typewriter Logic
      const onComplete = () => {
          // Add a small delay before showing choices to prevent accidental double-clicks
          // from skipping text directly into a choice selection.
          if (this._choiceDelayTimeout) clearTimeout(this._choiceDelayTimeout);
          this._choiceDelayTimeout = setTimeout(() => {
              this._choiceDelayTimeout = null;
              if (this.overlay?.classList.contains('active')) {
                   this.setChoicesVisible(true);
                   this.resetSelection();
                   this.attachInputListener();
              }
          }, 150);
      };

      if (this.isFullyOpen) {
          this.startTypewriter(textContent, this.targetTextEl, onComplete);
      } else {
          this._pendingTypewriter = {
              textContent,
              targetTextEl: this.targetTextEl,
              onComplete
          };
      }
      this.attachInputListener();
  }

  setChoicesVisible(visible) {
      const val = visible ? 'visible' : 'hidden';
      Array.from(this.footer.children).forEach(btn => {
          if (btn.tagName === 'BUTTON') {
               btn.style.visibility = val;
          }
      });
  }

  resetSelection() {
      this._selectedIndex = 0;
      this.updateSelection();
  }

  updateSelection() {
      const buttons = Array.from(this.footer.children).filter(el => el.tagName === 'BUTTON');
      if (buttons.length === 0) return;

      if (this._selectedIndex < 0) this._selectedIndex = buttons.length - 1;
      if (this._selectedIndex >= buttons.length) this._selectedIndex = 0;

      buttons.forEach((btn, index) => {
          if (index === this._selectedIndex) {
              btn.focus();
              btn.classList.add('selected');
          } else {
              btn.blur();
              btn.classList.remove('selected');
          }
      });
  }

  moveSelection(delta) {
      this._selectedIndex += delta;
      this.updateSelection();
  }

  triggerSelection() {
      const buttons = Array.from(this.footer.children).filter(el => el.tagName === 'BUTTON');
      if (buttons[this._selectedIndex]) {
          buttons[this._selectedIndex].click();
      }
  }

  attachInputListener() {
      if (this._inputListener) return;
      this._inputListener = (e) => {
          if (!this.overlay?.classList.contains('active') || this.overlay.classList.contains('window--dimmed')) return;
          if (this._isTyping) {
              if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  this.finishTyping();
              }
              return;
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
              e.preventDefault();
              this.moveSelection(-1);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
              e.preventDefault();
              this.moveSelection(1);
          } else if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              this.triggerSelection();
          }
      };
      document.addEventListener('keydown', this._inputListener);
  }

  removeInputListener() {
       if (this._inputListener) {
           document.removeEventListener('keydown', this._inputListener);
           this._inputListener = null;
       }
  }

  cancelTypewriter() {
      if (this._typewriterInterval) {
          clearInterval(this._typewriterInterval);
          this._typewriterInterval = null;
      }
      if (this._choiceDelayTimeout) {
          clearTimeout(this._choiceDelayTimeout);
          this._choiceDelayTimeout = null;
      }
      this._pendingTypewriter = null;
      this._isTyping = false;
      this._onComplete = null;
  }

  close() {
      this.cancelTypewriter();
      this.removeInputListener();
      super.close();
  }

  startTypewriter(text, container, onComplete) {
      if (this._isTyping) {
          this.finishTyping();
      }
      this.typewriterEffect(text, container, onComplete);
  }

  typewriterEffect(text, container, onComplete) {
      // Clear previous interval
      if (this._typewriterInterval) clearInterval(this._typewriterInterval);

      container.innerHTML = '';

      // Add cursor
      const cursor = document.createElement('span');
      cursor.className = 'blinking-cursor';
      container.appendChild(cursor);

      this._isTyping = true;
      this._fullText = text;
      this._targetContainer = container;
      this._onComplete = onComplete;

      const tokens = this.tokenize(text);
      let tokenIndex = 0;
      let charIndex = 0;

      // Delay: 20ms
      this._typewriterInterval = setInterval(() => {
          if (tokenIndex >= tokens.length) {
              this.finishTyping();
              return;
          }

          const token = tokens[tokenIndex];

          if (token.isTag) {
              cursor.insertAdjacentHTML('beforebegin', token.text);
              tokenIndex++;
          } else {
              const char = token.text[charIndex];
              cursor.insertAdjacentText('beforebegin', char);
              charIndex++;
              if (charIndex >= token.text.length) {
                  charIndex = 0;
                  tokenIndex++;
              }
          }

          container.scrollTop = container.scrollHeight;

      }, 5);
  }

  tokenize(text) {
      // Split by HTML tags and keep only benign inline tags; escape everything else
      const parts = String(text ?? '').split(/(<[^>]+>)/g);
      return parts.map(p => {
          if (!p) return null;
          if (p.startsWith('<') && p.endsWith('>')) {
              const safeTag = sanitizeInlineTag(p);
              if (safeTag) return { isTag: true, text: safeTag };
              return { isTag: false, text: p };
          }
          return { isTag: false, text: p };
      }).filter(p => p !== null && p.text !== '');
  }

  finishTyping() {
      if (this._typewriterInterval) clearInterval(this._typewriterInterval);
      this._typewriterInterval = null;
      this._isTyping = false;

      if (this._targetContainer) {
           this._targetContainer.innerHTML = this.tokenize(this._fullText)
               .map(t => t.isTag ? t.text : escapeHtml(t.text))
               .join('');

           // Re-add cursor
           const cursor = document.createElement('span');
           cursor.className = 'blinking-cursor';
           this._targetContainer.appendChild(cursor);
           this._targetContainer.scrollTop = this._targetContainer.scrollHeight;
      }

      if (this._onComplete) {
          this._onComplete();
          this._onComplete = null;
      }
  }

  appendLog(msg, container) {
      const target = container || this.descriptionEl;
      const p = document.createElement('div');
      if (msg instanceof Node) {
          p.appendChild(msg);
      } else {
          p.textContent = msg;
      }
      target.appendChild(p);
      target.scrollTop = target.scrollHeight;
  }

  updateImage(imageName) {
       this.imageEl.src = `assets/eventArt/${imageName}`;
  }

  updateChoices(choices) {
      this.footer.innerHTML = "";
      if (choices) {
          choices.forEach(ch => {
              this.addButton(ch.label, (e) => {
                  e.stopPropagation();
                  if (ch.onClick) ch.onClick(e);
              });
          });
      }
  }
}
