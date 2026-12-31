// Mazes for Chomp. Each row shows the left half and the middle column. The right half mirrors it, so
// every start has a twin the same distance from everything.
// # wall, . pellet, o power pellet, S start, G ghost den, F bonus fruit. An open left edge is a tunnel.
export const MAZE_WIDTH = 21;
export const MAZE_HEIGHT = 17;

const LAYOUTS = [
    ['Crosswind', [
        '###########',
        '#....o#...F',
        '#.#.#.#.#.#',
        '#S..#.#.#.#',
        '#.###.#.#.#',
        '#.........#',
        '#######.###',
        '#S..###..GG',
        '#.#.#####.#',
        '#.........#',
        '###.#.#.###',
        '###o....#..',
        '###.#.###.#',
        '#...#..S#.#',
        '#.#.###.#.#',
        '#S..###....',
        '###########',
    ]],
    ['Long Way Round', [
        '###########',
        '#S..#S....#',
        '#.#.#.###.#',
        '#...#.###..',
        '#.###.#####',
        '...o..#####',
        '#####.#####',
        '#S....#..GG',
        '#.#####.#.#',
        '#.###.....#',
        '#.###.#.###',
        '#.....#...F',
        '#.#.#.#.#.#',
        '#o..#.#....',
        '#.###.###.#',
        '#....S###..',
        '###########',
    ]],
    ['Switchback', [
        '###########',
        '#..S#......',
        '#.#.#.###.#',
        '#....o....#',
        '#.###.###.#',
        '#...#.#...#',
        '###.#.#.###',
        '#....S#..GG',
        '#.#.###.#.#',
        '....###.#.F',
        '#.#####.###',
        '#.###...###',
        '#.###.#.###',
        '#.#o..#....',
        '#.#.#.#####',
        '#S..#S.....',
        '###########',
    ]],
    ['Crossfire', [
        '###########',
        '#o...S....#',
        '#.#####.#.#',
        '#..S###.#..',
        '#.#.###.###',
        '#.#.......#',
        '#.#####.#.#',
        '......#..GG',
        '###.#.###.#',
        '#....S###.F',
        '#.#.#.#####',
        '#.#o#...###',
        '#.#.###.###',
        '#S..#......',
        '#.###.###.#',
        '#.....###..',
        '###########',
    ]],
    ['Backstreets', [
        '###########',
        '#S..###....',
        '#.#.###.###',
        '#.......###',
        '###.###.###',
        '..#o..#....',
        '#.###.#.###',
        '#..S#.#..GG',
        '###.#.###.#',
        '#...#S..#..',
        '#.#####.###',
        '#o###.....#',
        '#.###.#.#.#',
        '#.....#...F',
        '#.###.#.#.#',
        '#..S....#..',
        '###########',
    ]],
];

/**
 * Tiles are numbered left to right, then top to bottom. Starts come in mirrored pairs.
 * @typedef {{ name: string, open: boolean[], pellets: number[], power: Set<number>, starts: number[], den: number[], fruit: number }} Maze
 */

/** @param {string} name @param {string[]} half @returns {Maze} */
function buildMaze(name, half) {
    const tiles = half.flatMap(row => [...row, ...[...row.slice(0, -1)].reverse()]);
    /** @param {string} mark */
    const find = mark => tiles.flatMap((tile, index) => (tile === mark ? [index] : []));
    return {
        name,
        open: tiles.map(tile => tile !== '#'),
        pellets: tiles.flatMap((tile, index) => ('#G'.includes(tile) ? [] : [index])),
        power: new Set(find('o')),
        starts: find('S').filter(tile => tile % MAZE_WIDTH < MAZE_WIDTH / 2)
            .flatMap(tile => [tile, tile + MAZE_WIDTH - 1 - 2 * (tile % MAZE_WIDTH)]),
        den: find('G'),
        fruit: find('F')[0],
    };
}

export const MAZES = Object.freeze(LAYOUTS.map(([name, half]) =>
    buildMaze(/** @type {string} */ (name), /** @type {string[]} */ (half))));
