const CONTENT_KEYS = [
    'actors',
    'items',
    'skills',
    'passives',
    'states',
    'elements',
    'events',
    'maps',
    'quests',
    'shops',
    'graphs',
    'enemies',
    'terms',
    'startingParty',
    'endings'
];

/**
 * Immutable snapshot of static authored content scoped to a GameSession.
 */
export class ContentCatalog {
    constructor(source = {}) {
        const snapshot = {};
        for (const key of CONTENT_KEYS) {
            if (source && source[key] !== undefined) {
                snapshot[key] = source[key];
            }
        }
        this._data = Object.freeze(snapshot);
        Object.freeze(this);
    }

    get(type) {
        return this._data[type];
    }

    getSkill(id) {
        const skills = this._data.skills || {};
        return skills[id];
    }

    getItem(id) {
        const items = this._data.items;
        if (!items) return null;
        if (Array.isArray(items)) return items.find(i => i.id === id);
        return items[id];
    }

    getState(id) {
        const states = this._data.states || {};
        return states[id];
    }

    getPassive(id) {
        const passives = this._data.passives || {};
        return passives[id];
    }

    getActor(id) {
        const actors = this._data.actors;
        if (!actors) return null;
        if (Array.isArray(actors)) return actors.find(a => a.id === id);
        return actors[id];
    }
}

/**
 * Wraps a ContentLoader or plain content object in an immutable ContentCatalog.
 * @param {ContentCatalog|Object|null|undefined} source
 * @returns {ContentCatalog|null}
 */
export function createContentCatalog(source) {
    if (!source) return null;
    if (source instanceof ContentCatalog) return source;
    return new ContentCatalog(source);
}

/**
 * Pure Data Registry
 * Provides access to static game data (items, skills, enemies, etc.)
 * Retained as a backwards-compatible fallback for standalone tests.
 */
export const Registry = {
    _data: {},

    // Allow injection of data
    set(type, data) {
        this._data[type] = data;
    },

    get(type) {
        return this._data[type];
    },

    // Helpers
    getSkill(id) {
        const skills = this._data.skills || {};
        return skills[id];
    },

    getItem(id) {
        const items = this._data.items;
        if (!items) return null;
        if (Array.isArray(items)) return items.find(i => i.id === id);
        return items[id];
    },

    getState(id) {
        const states = this._data.states || {};
        return states[id];
    },

    getPassive(id) {
        const passives = this._data.passives || {};
        return passives[id];
    },

    getActor(id) {
        const actors = this._data.actors;
        if (!actors) return null;
        if (Array.isArray(actors)) return actors.find(a => a.id === id);
        return actors[id];
    }
};
