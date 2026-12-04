const slot = 'stillnight_save_data';

export const runStorage = {
    read() { return localStorage.getItem(slot); },
    write(text) { localStorage.setItem(slot, text); },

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
            setTimeout(() => URL.revokeObjectURL(url), 0);
        }
    },

    chooseFile() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        return new Promise(resolve => {
            input.onchange = () => resolve(input.files[0]);
            input.oncancel = () => resolve(null);
            input.click();
        });
    }
};
