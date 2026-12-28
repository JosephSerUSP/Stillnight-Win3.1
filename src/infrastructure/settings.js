const STORAGE_KEY = "stillnight_config";

const VALID_BATTLE_SPEEDS = ['normal', 'fast', 'instant'];

const DEFAULTS = Object.freeze({
    autoBattle: false,
    battleSpeed: 'normal',
    windowAnimations: true,
    masterVolume: 0.5,
    sfxVolume: 0.5,
    musicVolume: 0.5,
    muted: false,
    theme: 'original'
});

function clampVolume(rawValue, fallback) {
    const num = Number.parseFloat(rawValue);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(1, Math.max(0, num));
}

function getDefaultStorage() {
    try {
        return globalThis.localStorage;
    } catch (_error) {
        return null;
    }
}

function normalize(raw = {}) {
    const settings = { ...DEFAULTS };
    settings.autoBattle = !!raw.autoBattle;
    settings.battleSpeed = VALID_BATTLE_SPEEDS.includes(raw.battleSpeed) ? raw.battleSpeed : DEFAULTS.battleSpeed;
    settings.windowAnimations = raw.windowAnimations !== undefined ? !!raw.windowAnimations : DEFAULTS.windowAnimations;
    settings.muted = !!raw.muted;
    settings.theme = typeof raw.theme === 'string' && raw.theme ? raw.theme : DEFAULTS.theme;

    if (typeof raw.audioEnabled === 'boolean') {
        settings.masterVolume = raw.audioEnabled ? 0.5 : 0.0;
    } else if (raw.masterVolume !== undefined) {
        settings.masterVolume = clampVolume(raw.masterVolume, DEFAULTS.masterVolume);
    }

    if (typeof raw.sfxEnabled === 'boolean') {
        settings.sfxVolume = raw.sfxEnabled ? 0.5 : 0.0;
    } else if (raw.sfxVolume !== undefined) {
        settings.sfxVolume = clampVolume(raw.sfxVolume, DEFAULTS.sfxVolume);
    }

    if (typeof raw.musicEnabled === 'boolean') {
        settings.musicVolume = raw.musicEnabled ? 0.5 : 0.0;
    } else if (raw.musicVolume !== undefined) {
        settings.musicVolume = clampVolume(raw.musicVolume, DEFAULTS.musicVolume);
    }

    return settings;
}

export class LocalStorageSettingsRepository {
    constructor(storage = getDefaultStorage(), key = STORAGE_KEY) {
        this.storage = storage;
        this.key = key;
    }

    load() {
        const data = this.storage?.getItem(this.key);
        return data ? JSON.parse(data) : null;
    }

    save(settings) {
        this.storage?.setItem(this.key, JSON.stringify(settings));
    }
}

export class SettingsStore {
    constructor(repository = new LocalStorageSettingsRepository()) {
        this.repository = repository;
        this.state = { ...DEFAULTS };
    }

    load() {
        try {
            const persisted = this.repository.load();
            if (persisted) this.state = normalize(persisted);
        } catch (error) {
            console.error("Failed to load config", error);
        }
        return this.state;
    }

    save() {
        try {
            this.repository.save(this.snapshot());
        } catch (error) {
            console.error("Failed to save config", error);
        }
    }

    snapshot() {
        return { ...this.state };
    }

    get(key) {
        return this.state[key];
    }

    set(key, value, { persist = true } = {}) {
        this.state[key] = value;
        if (persist) this.save();
        return value;
    }
}

export const settingsStore = new SettingsStore();
