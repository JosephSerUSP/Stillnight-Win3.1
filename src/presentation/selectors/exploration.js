import { canSeeEvent, trapPerception } from "../../engine/rules/exploration.js";

export function selectMapGrid(state, party, reveal = null) {
    const floor = state.floors[state.floorIndex];
    const { MAX_W: width, MAX_H: height } = state.config;
    const events = new Map();
    for (const event of floor.events) {
        const index = event.y * width + event.x;
        if (!events.has(index)) events.set(index, event); // Interaction uses the first event on a tile.
    }
    const perception = trapPerception(party);
    const seeWalls = party.members.some(member => member.getPassiveValue('SEE_WALLS') > 0);
    const cells = [];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const player = x === state.playerX && y === state.playerY;
            const event = events.get(y * width + x);
            const chasing = event?.behavior === 'chase' && !event.isSneakAttack && !event.hidden;
            const visited = reveal?.floor === floor
                ? reveal.visited[y][x] || Math.floor(Math.hypot(x - reveal.x, y - reveal.y)) <= reveal.radius
                : floor.visited[y][x];
            if (!visited && !player && !chasing) {
                cells.push({ x, y, symbol: '?', cssClass: 'tile-fog' });
                continue;
            }

            const visible = event && canSeeEvent(event, perception);
            const classes = [];
            let symbol = ' ';
            if (visible) {
                symbol = chasing ? 'E' : event.symbol;
                if (event.cssClass) classes.push(event.cssClass);
            }
            if (floor.tiles[y][x] === '#' && symbol === ' ') {
                classes.push('tile-wall');
                const actions = event?.scripts?.onInteract ?? event?.actions;
                if (seeWalls && actions?.some(a => a.type === 'BREAKABLE_WALL')) classes.push('tile-breakable-wall');
            }
            if (player) {
                classes.push('tile-player');
                if (!visible) symbol = '☺';
            }
            cells.push({ x, y, symbol, cssClass: classes.join(' ') });
        }
    }
    return cells;
}

export function selectRunInfo({ exploration, party }) {
    const floor = exploration.floors[exploration.floorIndex];
    const commander = party.summoner;
    const stepCost = party.stepMpCost(floor.safe === true);
    return [
        floor.title,
        exploration.runActive ? 'Run active' : 'Run ended',
        `${exploration.floors.filter(f => f.discovered).length} of ${exploration.floors.length} floor cards discovered`,
        commander ? `Commander MP ${commander.mp}/${commander.maxMp} · ${stepCost} MP per step here` : 'No Commander in the party'
    ];
}
