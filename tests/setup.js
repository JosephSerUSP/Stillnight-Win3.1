// Mock Browser Environment
global.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
};

global.window = {
    location: { search: '' },
    AudioContext: class {
        createGain() {
            return {
                gain: {
                    value: 0,
                    setTargetAtTime: () => {}
                },
                connect: () => {},
                disconnect: () => {}
            };
        }
        createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, disconnect: () => {}, type: '', frequency: { value: 0 }, onended: null }; }
        createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {}, disconnect: () => {}, playbackRate: { value: 1 }, onended: null }; }
        decodeAudioData() { return Promise.resolve({}); }
        get state() { return 'running'; }
        resume() { return Promise.resolve(); }
        get currentTime() { return 0; }
    },
    webkitAudioContext: class {},
};

global.document = {
    getElementById: () => null,
};
