import { rng } from "./rng.js";

export { findPath } from "./pathfinding.js";
export { rng };

/**
 * Generates a random number between 0 (inclusive) and 1 (exclusive).
 * Replaces Math.random() for deterministic behavior.
 * @param {import("./rng.js").RNG} [rngInstance=rng] - Optional session RNG instance.
 * @returns {number}
 */
export function random(rngInstance = rng) {
    return (rngInstance || rng).random();
}

/**
 * Generates a random integer within a given range (inclusive).
 * @param {number} min - The minimum value.
 * @param {number} max - The maximum value.
 * @param {import("./rng.js").RNG} [rngInstance=rng] - Optional session RNG instance.
 * @returns {number} The random integer.
 */
export function randInt(min, max, rngInstance = rng) {
  return (rngInstance || rng).nextInt(min, max);
}

/**
 * Deep clones an item object.
 * @param {Object} item - The item to clone.
 * @returns {Object} The cloned item.
 */
export function cloneItem(item) {
    if (!item) return null;
    return JSON.parse(JSON.stringify(item));
}

/**
 * Probabilistically rounds a floating point number.
 * For example, 1.25 becomes 1 (75% chance) or 2 (25% chance).
 * @param {number} value - The value to round.
 * @param {import("./rng.js").RNG} [rngInstance=rng] - Optional session RNG instance.
 * @returns {number} The rounded integer.
 */
export function probabilisticRound(value, rngInstance = rng) {
    const floor = Math.floor(value);
    const fraction = value - floor;
    return (rngInstance || rng).random() < fraction ? floor + 1 : floor;
}

/**
 * Shuffles an array in place using the Fisher-Yates shuffle algorithm.
 * @param {Array} arr - The array to shuffle.
 * @param {import("./rng.js").RNG} [rngInstance=rng] - Optional session RNG instance.
 * @returns {Array} The shuffled array.
 */
export function shuffleArray(arr, rngInstance = rng) {
  const r = rngInstance || rng;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(r.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Determines the primary element(s) from an array of elements.
 * The primary element is the one that appears most frequently.
 * If there's a tie, all tied elements are returned.
 * @param {string[]} elements - The array of elements (e.g., ["Fire", "Water"]).
 * @returns {string[]} An array of the primary element(s).
 */
export function getPrimaryElements(elements) {
  if (!elements || elements.length === 0) {
    return [];
  }

  const counts = elements.reduce((acc, element) => {
    acc[element] = (acc[element] || 0) + 1;
    return acc;
  }, {});

  const maxCount = Math.max(...Object.values(counts));

  return Object.keys(counts).filter((element) => counts[element] === maxCount);
}

/**
 * Converts an element name to its ASCII abbreviation representation.
 * @param {string} element - The element name (e.g., "Red").
 * @returns {string} The ASCII representation of the element (e.g., "(R)").
 */
export function elementToAscii(element) {
  switch (element) {
    case "Red": return "(R)";
    case "Green": return "(G)";
    case "Blue": return "(B)";
    case "White": return "(W)";
    case "Black": return "(K)";
    default: return "";
  }
}

/**
 * Converts an element name to its corresponding icon ID.
 * @param {string} element - The element name.
 * @returns {number} The icon ID of the element.
 */
export function elementToIconId(element) {
  switch (element) {
    case "Red": return 1;
    case "Green": return 2;
    case "Blue": return 3;
    case "White": return 4;
    case "Black": return 5;
    case "l_Red": return 11;
    case "l_Green": return 12;
    case "l_Blue": return 13;
    case "l_White": return 14;
    case "l_Black": return 15;
    default: return 0;
  }
}

/**
 * Gets the background position style for a specific icon ID.
 * Assumes a 10-column icon sheet with 12x12 icons.
 * @param {number} iconId - The icon ID (1-based).
 * @returns {string} The CSS background-position string.
 */
export function getIconStyle(iconId) {
  if (iconId <= 0) return '0px 0px';
  const iconIndex = iconId - 1;
  const x = (iconIndex % 10) * 12;
  const y = Math.floor(iconIndex / 10) * 12;
  return `-${x}px -${y}px`;
}

/**
 * Picks an element from an array based on weight.
 * @param {Array} options - Array of objects with a 'weight' property.
 * @param {import("./rng.js").RNG} [rngInstance=rng] - Optional session RNG instance.
 * @returns {Object|null} The selected object.
 */
export function pickWeighted(options, rngInstance = rng) {
  if (!options || options.length === 0) return null;
  const totalWeight = options.reduce((sum, opt) => sum + (opt.weight ?? 1), 0);
  let r = (rngInstance || rng).random() * totalWeight;
  for (const opt of options) {
    const w = opt.weight ?? 1;
    if (w <= 0) continue;
    r -= w;
    if (r < 0) return opt;
  }
  return options[options.length - 1];
}

/**
 * Escapes HTML special characters so untrusted or dynamic text can be inserted safely.
 * @param {*} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Validates an asset key (e.g., portrait spriteKey) for safe interpolation in CSS url(...).
 * @param {*} key
 * @returns {string}
 */
export function sanitizeAssetKey(key) {
  const str = String(key ?? "");
  return /^[A-Za-z0-9_-]+$/.test(str) ? str : "";
}

/**
 * @namespace Graphics
 * @description A utility class for accessing global screen/container dimensions.
 */
export const Graphics = {
  /**
   * The container element where the game is rendered.
   * @type {HTMLElement}
   * @private
   */
  _container: null,

  /**
   * Initializes the Graphics container by selecting the ".right-side" element.
   * @method _initialize
   * @private
   */
  _initialize() {
    if (!this._container && typeof document !== 'undefined') {
      this._container = document.getElementById("game-container");
    }
  },

  /**
   * Gets the width of the game container.
   * @type {number}
   */
  get width() {
    this._initialize();
    return this._container ? this._container.clientWidth : 0;
  },

  /**
   * Gets the height of the game container.
   * @type {number}
   */
  get height() {
    this._initialize();
    return this._container ? this._container.clientHeight : 0;
  },
};

const SAFE_MATH_FUNCS = {
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    max: Math.max,
    min: Math.min,
    abs: Math.abs
};

const BLOCKED_PROPS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Safely evaluates a simple arithmetic formula string without `eval`/`new Function`.
 * Supports numbers, `+ - * / %`, unary `+ -`, parentheses, `a.*` / `b.*` lookups,
 * and `Math.floor|ceil|round|max|min|abs`.
 * @param {string} formula - The formula (e.g. "6 + 1.2 * a.level").
 * @param {Object} a - The source/attacker context.
 * @param {Object} [b={}] - The target/defender context.
 * @returns {number} The result (or 0 on invalid formulas).
 */
export function evaluateFormula(formula, a, b = {}) {
    if (typeof formula === 'number') return Number.isFinite(formula) ? formula : 0;
    if (typeof formula !== 'string') return 0;

    try {
        const src = formula.trim();
        if (!src) return 0;

        // Tokenize
        const tokens = [];
        let i = 0;
        while (i < src.length) {
            const ch = src[i];
            if (/\s/.test(ch)) {
                i++;
                continue;
            }
            if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < src.length && /[0-9]/.test(src[i + 1]))) {
                let numStr = "";
                while (i < src.length && /[0-9.]/.test(src[i])) numStr += src[i++];
                const num = Number(numStr);
                if (!Number.isFinite(num)) throw new Error(`Invalid number '${numStr}'`);
                tokens.push({ type: 'num', value: num });
                continue;
            }
            if (/[A-Za-z_]/.test(ch)) {
                let id = "";
                while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) id += src[i++];
                tokens.push({ type: 'id', value: id });
                continue;
            }
            if ("+-*/%().,".includes(ch)) {
                tokens.push({ type: 'op', value: ch });
                i++;
                continue;
            }
            throw new Error(`Unexpected character '${ch}'`);
        }

        let pos = 0;
        const peek = () => tokens[pos] || null;
        const consume = () => tokens[pos++];

        const parseExpr = () => {
            let left = parseTerm();
            while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
                const op = consume().value;
                const right = parseTerm();
                left = op === '+' ? left + right : left - right;
            }
            return left;
        };

        const parseTerm = () => {
            let left = parseUnary();
            while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
                const op = consume().value;
                const right = parseUnary();
                if (op === '*') left *= right;
                else if (op === '/') left = right === 0 ? 0 : left / right;
                else left = right === 0 ? 0 : left % right;
            }
            return left;
        };

        const parseUnary = () => {
            if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
                const op = consume().value;
                const val = parseUnary();
                return op === '-' ? -val : val;
            }
            return parsePrimary();
        };

        const parsePrimary = () => {
            const tok = peek();
            if (!tok) throw new Error("Unexpected end of formula");

            if (tok.type === 'num') {
                consume();
                return tok.value;
            }

            if (tok.type === 'op' && tok.value === '(') {
                consume();
                const val = parseExpr();
                const close = consume();
                if (!close || close.type !== 'op' || close.value !== ')') {
                    throw new Error("Expected closing ')'");
                }
                return val;
            }

            if (tok.type === 'id') {
                consume();
                if (tok.value === 'Math') {
                    const dot = consume();
                    const fnTok = consume();
                    const open = consume();
                    if (dot?.value !== '.' || fnTok?.type !== 'id' || open?.value !== '(') {
                        throw new Error("Invalid Math call");
                    }
                    const fn = Object.prototype.hasOwnProperty.call(SAFE_MATH_FUNCS, fnTok.value)
                        ? SAFE_MATH_FUNCS[fnTok.value]
                        : null;
                    if (!fn) throw new Error(`Disallowed Math function '${fnTok.value}'`);
                    const args = [];
                    if (peek()?.value !== ')') {
                        args.push(parseExpr());
                        while (peek()?.value === ',') {
                            consume();
                            args.push(parseExpr());
                        }
                    }
                    const close = consume();
                    if (close?.value !== ')') throw new Error("Expected closing ')'");
                    return fn(...args);
                }

                if (tok.value !== 'a' && tok.value !== 'b') {
                    throw new Error(`Disallowed identifier '${tok.value}'`);
                }
                let curr = tok.value === 'a' ? (a || {}) : (b || {});
                while (peek()?.type === 'op' && peek().value === '.') {
                    consume();
                    const propTok = consume();
                    if (!propTok || propTok.type !== 'id' || BLOCKED_PROPS.has(propTok.value)) {
                        throw new Error(`Invalid property access '${propTok?.value}'`);
                    }
                    curr = curr != null && Object.prototype.hasOwnProperty.call(curr, propTok.value)
                        ? curr[propTok.value]
                        : (curr != null ? curr[propTok.value] : undefined);
                    if (typeof curr === 'function') throw new Error("Function property access disallowed");
                }
                const num = Number(curr);
                return Number.isFinite(num) ? num : 0;
            }

            throw new Error(`Unexpected token '${tok.value}'`);
        };

        const result = parseExpr();
        if (pos !== tokens.length) {
            throw new Error(`Unexpected trailing token '${tokens[pos].value}'`);
        }
        return Number.isFinite(result) ? result : 0;
    } catch (e) {
        console.error("Formula error:", formula, e);
        return 0;
    }
}
