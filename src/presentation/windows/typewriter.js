import { escapeHtml } from "../../core/utils.js";

const ALLOWED_INLINE_TAGS = new Set(['br', 'b', 'i', 'em', 'strong']);

export function sanitizeInlineTag(tag) {
    const match = /^<\s*(\/?)\s*([a-zA-Z]+)\s*(\/?)\s*>$/.exec(tag);
    if (!match) return null;
    const name = match[2].toLowerCase();
    if (!ALLOWED_INLINE_TAGS.has(name)) return null;
    if (name === 'br') return '<br>';
    return match[1] ? `</${name}>` : `<${name}>`;
}

/**
 * Splits text by HTML tags and preserves only benign inline tags; escapes everything else.
 */
export function tokenizeInlineHtml(text) {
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

/**
 * Handles progressive typewriter text rendering, blinking cursor, skipping, and cancellation
 * for Window_Event.
 */
export class TypewriterRenderer {
    constructor() {
        this._interval = null;
        this._choiceDelayTimeout = null;
        this._pending = null;
        this.isTyping = false;
        this._fullText = '';
        this._targetContainer = null;
        this._onComplete = null;
    }

    queue(textContent, targetTextEl, onComplete) {
        this._pending = { textContent, targetTextEl, onComplete };
    }

    flushPending() {
        if (!this._pending) return;
        const { textContent, targetTextEl, onComplete } = this._pending;
        this._pending = null;
        this.start(textContent, targetTextEl, onComplete);
    }

    scheduleChoiceReveal(callback, delayMs = 150) {
        if (this._choiceDelayTimeout) clearTimeout(this._choiceDelayTimeout);
        this._choiceDelayTimeout = setTimeout(() => {
            this._choiceDelayTimeout = null;
            if (callback) callback();
        }, delayMs);
    }

    start(text, container, onComplete) {
        if (this.isTyping) {
            this.finish();
        }
        this.render(text, container, onComplete);
    }

    render(text, container, onComplete) {
        if (this._interval) clearInterval(this._interval);
        container.innerHTML = '';

        const cursor = document.createElement('span');
        cursor.className = 'blinking-cursor';
        container.appendChild(cursor);

        this.isTyping = true;
        this._fullText = text;
        this._targetContainer = container;
        this._onComplete = onComplete;

        const tokens = tokenizeInlineHtml(text);
        let tokenIndex = 0;
        let charIndex = 0;

        this._interval = setInterval(() => {
            if (tokenIndex >= tokens.length) {
                this.finish();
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

    finish() {
        if (this._interval) clearInterval(this._interval);
        this._interval = null;
        this.isTyping = false;

        if (this._targetContainer) {
            this._targetContainer.innerHTML = tokenizeInlineHtml(this._fullText)
                .map(t => t.isTag ? t.text : escapeHtml(t.text))
                .join('');

            const cursor = document.createElement('span');
            cursor.className = 'blinking-cursor';
            this._targetContainer.appendChild(cursor);
            this._targetContainer.scrollTop = this._targetContainer.scrollHeight;
        }

        if (this._onComplete) {
            const cb = this._onComplete;
            this._onComplete = null;
            cb();
        }
    }

    cancel() {
        if (this._interval) {
            clearInterval(this._interval);
            this._interval = null;
        }
        if (this._choiceDelayTimeout) {
            clearTimeout(this._choiceDelayTimeout);
            this._choiceDelayTimeout = null;
        }
        this._pending = null;
        this.isTyping = false;
        this._onComplete = null;
    }
}
