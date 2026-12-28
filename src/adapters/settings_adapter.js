import { settingsStore } from "../infrastructure/settings.js";

const BATTLE_SPEED_SCALES = Object.freeze({
    normal: 1,
    fast: 0.4,
    instant: 0
});

/**
 * Presentation-facing settings contract.
 * Mutable state and persistence are owned by infrastructure, not this adapter.
 */
export const SettingsAdapter = {
    load() { return settingsStore.load(); },
    get(key) { return settingsStore.get(key); },

    get masterVolume() { return settingsStore.get('masterVolume'); },
    get sfxVolume() { return settingsStore.get('sfxVolume'); },
    get musicVolume() { return settingsStore.get('musicVolume'); },
    get muted() { return !!settingsStore.get('muted'); },
    get windowAnimations() {
        if (typeof window !== 'undefined' && window.location && window.location.search.includes("test=true")) {
            return false;
        }
        return settingsStore.get('windowAnimations');
    },
    get autoBattle() { return settingsStore.get('autoBattle'); },
    get battleSpeed() {
        const speed = settingsStore.get('battleSpeed');
        return Object.prototype.hasOwnProperty.call(BATTLE_SPEED_SCALES, speed) ? speed : 'normal';
    },
    get battleSpeedScale() { return BATTLE_SPEED_SCALES[this.battleSpeed]; },
    get theme() { return settingsStore.get('theme') || 'original'; },

    setMasterVolume(val) { return settingsStore.set('masterVolume', val); },
    setSfxVolume(val) { return settingsStore.set('sfxVolume', val); },
    setMusicVolume(val) { return settingsStore.set('musicVolume', val); },
    setMuted(val) { return settingsStore.set('muted', !!val); },
    toggleMute() { return settingsStore.set('muted', !settingsStore.get('muted')); },
    setTheme(val) { return settingsStore.set('theme', val); },
    setWindowAnimations(val) { return settingsStore.set('windowAnimations', !!val); },
    setBattleSpeed(val) {
        const speed = Object.prototype.hasOwnProperty.call(BATTLE_SPEED_SCALES, val) ? val : 'normal';
        return settingsStore.set('battleSpeed', speed);
    },

    toggleAutoBattle() {
        return settingsStore.set('autoBattle', !settingsStore.get('autoBattle'));
    },

    setAutoBattle(val) {
        return settingsStore.set('autoBattle', !!val);
    },

    save() {
        settingsStore.save();
    }
};
