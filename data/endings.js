/**
 * @file data/endings.js
 * @description Epilogue text for a finished run. `r` is the chronicle entry from RunSystem.finish(),
 * `past` holds the runs finished before it. Beats whose `when` passes appear in order.
 */

const names = members => members.map(m => m.name).join(', ').replace(/, ([^,]*)$/, ' and $1');
const withArticle = name => name === 'Eternal Warden' ? `the ${name}` : `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`;
const killers = cause => cause.split(' and ').map(withArticle).join(' and ');

export const endings = {
    victory: {
        title: "The Watch Changes",
        image: "warden.png",
        music: "emotional2_sadNostalgic",
        beats: [
            { text: () => "The Warden doesn't fall. It kneels, the way you kneel at the end of a very long shift, and holds the lantern out to you. Under the hood is a face. It is ordinary and tired and so relieved." },
            { when: (r, past) => past.some(p => p.outcome === 'victory'), text: () => "You have held this lantern before. You almost remember it." },
            { when: r => r.survivors.length > 0 && r.fallen.length === 0, text: () => "Everyone you brought down is still standing behind you. None of them will look at the light." },
            { when: r => r.fallen.length > 0, text: r => `You try to say who you lost. ${names(r.fallen)}. The stone keeps the sound and gives nothing back.` },
            { when: r => r.sacrificed > 0, text: () => "Whoever you sold for gold is here too, standing a little further off than the rest." },
            { when: r => r.keeper, text: r => `You send the others up. ${r.keeper.name} stays. You didn't ask it to.` },
            { when: r => !r.keeper, text: () => "There is nobody left to send up. You will keep this room alone." },
            { text: () => "Your hand closes on the handle. It's still warm. Far above, a bell in town rings once, and somebody starts down the stairs." }
        ]
    },
    defeat: {
        title: "The Lantern Goes Out",
        image: null,
        music: "emotional3_sadSad",
        beats: [
            { when: r => r.cause, text: r => `You fall on ${r.floorTitle.replace(/^Floor \d+: /, 'the floor called ')}. The last thing you see is ${killers(r.cause)}.` },
            { when: r => !r.cause, text: r => `You sit down for a moment on ${r.floorTitle.replace(/^Floor \d+: /, 'the floor called ')}. Just until your legs stop shaking.` },
            { when: r => r.cause?.includes('Eternal Warden'), text: () => "\"Not yet, then,\" the Warden says. It sounds disappointed. It turns the lantern back toward the stairs." },
            { when: r => r.survivors.length > 0, text: r => `${names(r.survivors)} ${r.survivors.length > 1 ? 'wait' : 'waits'} beside you until the cold makes ${r.survivors.length > 1 ? 'them' : 'it'} leave.` },
            { when: r => r.survivors.length === 0 && r.fallen.length > 0, text: r => `${names(r.fallen)} went first. You don't have far to follow.` },
            { text: () => "In town they leave a light on for you. After a week, somebody takes it in." }
        ]
    }
};
