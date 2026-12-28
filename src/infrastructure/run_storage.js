const slot = 'stillnight_save_data';

export const runStorage = {
    read() {
        try {
            return localStorage.getItem(slot);
        } catch (error) {
            console.error("Failed to read save slot:", error);
            return null;
        }
    },
    write(text) {
        localStorage.setItem(slot, text);
    },

    download(text) {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `stillnight_save_${Date.now()}.json`;
        document.body.appendChild(link);
        try {
            link.click();
        } finally {
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    },

    chooseFile() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        return new Promise(resolve => {
            let settled = false;
            const finish = (file) => {
                if (settled) return;
                settled = true;
                window.removeEventListener('focus', onFocus);
                resolve(file);
            };
            const onFocus = () => {
                setTimeout(() => finish(input.files?.[0] || null), 300);
            };
            input.onchange = () => finish(input.files?.[0] || null);
            input.oncancel = () => finish(null);
            window.addEventListener('focus', onFocus, { once: true });
            input.click();
        });
    }
};
