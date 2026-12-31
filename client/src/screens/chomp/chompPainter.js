import { GHOST_STYLES, HEADINGS, POWER_SECONDS, STILL, hasPellet, tilePosition } from '../../../../shared/chomp.mjs';
import { MAZE_HEIGHT, MAZE_WIDTH } from '../../../../shared/chompMazes.mjs';

// One per seat. Red stays with the ghosts.
export const SEAT_COLOURS = ['#ffd23f', '#3fd4ff', '#46e98c', '#ff8fd6', '#ff9a3d', '#b48cff', '#ffffff', '#c79a6b'];
const WALL_COLOURS = ['#3a7bff', '#b04dff', '#13c4a3', '#ff5fa8', '#ff8a3c'];
const INK = '#0a0624';
const POPUP_SECONDS = 1.1;
const NAME_TILE_SIZE = 26;
// Power flickers this long before it runs out.
const FADING_MS = 1500;
// A ghost shows up at its den, and a player at their start, this long before they return.
const RETURN_MS = 1500;

const POPUP_COLOURS = { fruit: '#ff8a8a', ghost: '#7ce0ff', steal: '#ffd23f', caught: '#ff6b7f' };

/** Walls are one tile thick, so a line through their centres makes a neon tube. */
const drawWalls = (pen, maze, size, colour) => {
  const wall = (x, y) => x >= 0 && x < MAZE_WIDTH && y >= 0 && y < MAZE_HEIGHT && !maze.open[y * MAZE_WIDTH + x];
  const lines = new Path2D(), blocks = new Path2D();
  for (let y = 0; y < MAZE_HEIGHT; y++) {
    for (let x = 0; x < MAZE_WIDTH; x++) {
      if (!wall(x, y)) continue;
      const cx = (x + 0.5) * size, cy = (y + 0.5) * size;
      lines.moveTo(cx, cy);
      lines.lineTo(cx + 0.01, cy);
      if (wall(x + 1, y)) { lines.moveTo(cx, cy); lines.lineTo(cx + size, cy); }
      if (wall(x, y + 1)) { lines.moveTo(cx, cy); lines.lineTo(cx, cy + size); }
      if (wall(x + 1, y) && wall(x, y + 1) && wall(x + 1, y + 1)) blocks.rect(cx, cy, size, size);
    }
  }
  pen.lineCap = pen.lineJoin = 'round';
  for (const [style, width, glow] of [[colour, 0.6, size * 0.35], ['#1a1050', 0.4, 0]]) {
    pen.strokeStyle = pen.fillStyle = style;
    pen.lineWidth = size * width;
    pen.shadowColor = colour;
    pen.shadowBlur = glow;
    pen.stroke(lines);
    pen.fill(blocks);
  }
  pen.shadowBlur = 0;
};

const drawChomper = (pen, radius, colour, { dir, bite }) => {
  const open = 0.08 + bite * 0.62;
  pen.save();
  // Facing left is a mirror image, so the eye stays on top.
  if (dir === 3) pen.scale(-1, 1);
  else if (dir !== STILL) pen.rotate(Math.atan2(HEADINGS[dir][1], HEADINGS[dir][0]));
  pen.beginPath();
  pen.arc(0, 0, radius, open, Math.PI * 2 - open);
  pen.lineTo(-radius * 0.18, 0);
  pen.closePath();
  pen.fillStyle = colour;
  pen.fill();
  pen.lineWidth = Math.max(1.5, radius * 0.16);
  pen.strokeStyle = INK;
  pen.stroke();
  pen.beginPath();
  pen.arc(radius * 0.12, -radius * 0.52, radius * 0.15, 0, Math.PI * 2);
  pen.fillStyle = INK;
  pen.fill();
  pen.restore();
};

const GHOST_COLOURS = { leader: '#f5123f', nearest: '#ff3b5c', ambush: '#ff3b5c', wander: '#ff8f9c' };

/** The leader's ghost has horns, the ambusher narrows its eyes and the wanderer looks lost. */
const drawGhost = (pen, radius, { dir, scared, fading, wave, style }) => {
  const foot = radius * 0.95;
  if (style === 'leader') {
    for (const side of [-1, 1]) {
      pen.beginPath();
      pen.moveTo(side * radius * 0.25, -radius * 0.95);
      pen.lineTo(side * radius * 0.95, -radius * 1.55);
      pen.lineTo(side * radius * 0.9, -radius * 0.5);
      pen.closePath();
      pen.fillStyle = '#ffd23f';
      pen.fill();
      pen.lineWidth = Math.max(1, radius * 0.1);
      pen.strokeStyle = INK;
      pen.stroke();
    }
  }
  pen.beginPath();
  pen.arc(0, -radius * 0.1, radius, Math.PI, 0);
  pen.lineTo(radius, foot);
  for (let i = 1; i <= 6; i++) pen.lineTo(radius - (i * radius) / 3, foot - ((i + wave) % 2 ? radius * 0.32 : 0));
  pen.closePath();
  pen.fillStyle = fading ? '#dfe7ff' : scared ? '#2f55ff' : GHOST_COLOURS[style];
  pen.fill();
  pen.lineWidth = Math.max(1.5, radius * 0.14);
  pen.strokeStyle = fading ? '#2f55ff' : scared ? '#c9d6ff' : INK;
  pen.stroke();
  const eye = style === 'wander' ? 0.36 : 0.29;
  const [lookX, lookY] = HEADINGS[dir] ?? [0, 0];
  for (const side of [-1, 1]) {
    pen.beginPath();
    pen.arc(side * radius * 0.4, -radius * 0.2, radius * (scared ? 0.14 : eye), 0, Math.PI * 2);
    pen.fillStyle = fading ? '#2f55ff' : '#ffffff';
    pen.fill();
    if (scared) continue;
    pen.beginPath();
    pen.arc(side * radius * 0.4 + lookX * radius * 0.13, -radius * 0.2 + lookY * radius * 0.13, radius * 0.15, 0, Math.PI * 2);
    pen.fillStyle = INK;
    pen.fill();
    if (style !== 'ambush' && style !== 'leader') continue;
    // A heavy brow, lower on the inside.
    pen.beginPath();
    pen.moveTo(side * radius * 0.08, -radius * 0.24);
    pen.lineTo(side * radius * 0.76, -radius * 0.56);
    pen.lineWidth = radius * 0.2;
    pen.strokeStyle = INK;
    pen.stroke();
  }
  if (!scared) return;
  pen.beginPath();
  for (let i = 0; i <= 4; i++) pen.lineTo((i - 2) * radius * 0.28, radius * (i % 2 ? 0.28 : 0.44));
  pen.stroke();
};

const drawCherries = (pen, size) => {
  pen.lineWidth = size * 0.09;
  pen.strokeStyle = '#46e98c';
  pen.beginPath();
  pen.moveTo(-size * 0.24, size * 0.18);
  pen.quadraticCurveTo(-size * 0.1, -size * 0.3, size * 0.28, -size * 0.42);
  pen.quadraticCurveTo(size * 0.12, -size * 0.1, size * 0.22, size * 0.2);
  pen.stroke();
  for (const [x, y] of [[-0.24, 0.24], [0.22, 0.28]]) {
    pen.beginPath();
    pen.arc(x * size, y * size, size * 0.23, 0, Math.PI * 2);
    pen.fillStyle = '#ff3355';
    pen.fill();
    pen.beginPath();
    pen.arc((x - 0.07) * size, (y - 0.07) * size, size * 0.06, 0, Math.PI * 2);
    pen.fillStyle = '#ffffff';
    pen.fill();
  }
};

const drawCrown = (pen, size) => {
  pen.beginPath();
  for (const [x, y] of [[-0.3, 0], [-0.34, -0.3], [-0.14, -0.14], [0, -0.38], [0.14, -0.14], [0.34, -0.3], [0.3, 0]]) pen.lineTo(x * size, y * size);
  pen.closePath();
  pen.fillStyle = '#ffd23f';
  pen.fill();
  pen.lineWidth = Math.max(1, size * 0.06);
  pen.strokeStyle = INK;
  pen.stroke();
};

/** A ring that closes in on the spot where somebody is about to return. */
const drawReturn = (pen, size, colour, out) => {
  pen.beginPath();
  pen.arc(0, 0, size * (0.4 + 0.6 * (out / RETURN_MS)), 0, Math.PI * 2);
  pen.lineWidth = size * 0.1;
  pen.strokeStyle = colour;
  pen.stroke();
};

/** Draws the maze on a canvas. Sizes come from the element, so CSS decides the layout. */
export const createPainter = (canvas, { mazeIndex, maze, names, selfIndex, reducedMotion }) => {
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('This browser cannot draw on a canvas.');
  const walls = document.createElement('canvas');
  let size = 0, ratio = 0, clock = 0, popups = [];

  const fit = () => {
    const nextRatio = Math.min(window.devicePixelRatio || 1, 2);
    const next = canvas.clientWidth / MAZE_WIDTH;
    if (!next || (next === size && nextRatio === ratio)) return;
    size = next;
    ratio = nextRatio;
    for (const layer of [canvas, walls]) {
      layer.width = Math.round(size * MAZE_WIDTH * ratio);
      layer.height = Math.round(size * MAZE_HEIGHT * ratio);
    }
    const wallPen = walls.getContext('2d');
    wallPen.scale(ratio, ratio);
    drawWalls(wallPen, maze, size, WALL_COLOURS[mazeIndex % WALL_COLOURS.length]);
  };

  /** Draws at a tile, and again on the other side while something is in the tunnel. */
  const at = ({ x, y }, draw) => {
    for (const shift of [0, MAZE_WIDTH, -MAZE_WIDTH]) {
      if (x + shift < -1 || x + shift > MAZE_WIDTH) continue;
      pen.save();
      pen.translate((x + shift + 0.5) * size, (y + 0.5) * size);
      draw();
      pen.restore();
    }
  };
  const label = (text, y, colour, scale = 0.62) => {
    pen.font = `800 ${Math.max(11, size * scale)}px Rubik Variable, sans-serif`;
    pen.textAlign = 'center';
    pen.lineWidth = Math.max(3, size * 0.14);
    pen.strokeStyle = INK;
    pen.strokeText(text, 0, y);
    pen.fillStyle = colour;
    pen.fillText(text, 0, y);
  };

  /** Whether something about to run out shows its warning look right now. */
  const isFading = (left) => left > 0 && left < FADING_MS && (reducedMotion || Math.floor(left / 200) % 2 === 0);

  const drawPellets = ({ pellets, fruit, frenzy }) => {
    const pulse = reducedMotion ? 1 : 0.85 + Math.sin(clock * 6) * 0.15;
    maze.pellets.forEach((tile, index) => {
      if (!hasPellet(pellets, index)) return;
      const [x, y] = tilePosition(tile);
      const power = maze.power.has(tile);
      pen.beginPath();
      pen.arc((x + 0.5) * size, (y + 0.5) * size, size * (power ? 0.34 * pulse : frenzy ? 0.17 : 0.11), 0, Math.PI * 2);
      pen.fillStyle = power ? '#fff4dc' : frenzy ? '#ffd23f' : '#ffd9b0';
      pen.fill();
    });
    if (!fruit) return;
    const [x, y] = tilePosition(maze.fruit);
    at({ x, y: y - (reducedMotion ? 0 : Math.abs(Math.sin(clock * 4)) * 0.15) }, () => drawCherries(pen, size));
  };

  const drawPlayer = (player, index, { leader, introducing }) => {
    if (player.away) return;
    if (player.out) {
      if (player.out < RETURN_MS) at(player, () => drawReturn(pen, size, SEAT_COLOURS[index], player.out));
      return;
    }
    const isSelf = index === selfIndex;
    const moving = player.dir !== STILL;
    at(player, () => {
      const radius = size * (player.power > 0 ? 0.54 : 0.45);
      if (player.power > 0) {
        // The ring runs down with the power.
        pen.beginPath();
        pen.arc(0, 0, radius + size * 0.16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, player.power / (POWER_SECONDS * 1000)));
        pen.lineWidth = size * 0.13;
        pen.strokeStyle = isFading(player.power) ? '#ff6b7f' : '#fff4dc';
        pen.stroke();
      }
      pen.globalAlpha = player.safe > 0 && !introducing ? 0.5 : 1;
      if (isSelf) {
        pen.beginPath();
        pen.arc(0, 0, radius + Math.max(2, size * 0.08), 0, Math.PI * 2);
        pen.fillStyle = '#ffffff';
        pen.fill();
      }
      drawChomper(pen, radius, SEAT_COLOURS[index], { dir: player.dir, bite: moving ? Math.abs(Math.sin(clock * 13 + index)) : 0.5 });
      pen.globalAlpha = 1;
      pen.translate(0, -radius - size * 0.12);
      if (leader) drawCrown(pen, size);
      if (isSelf && introducing) label('YOU', -size * (leader ? 0.45 : 0.1), '#ffffff', 0.8);
      else if (!isSelf && size >= NAME_TILE_SIZE) label(names[index].slice(0, 10), -size * (leader ? 0.45 : 0.05), SEAT_COLOURS[index], 0.4);
    });
  };

  return {
    /** Shows points where they were won or lost. */
    pop(event) {
      const colour = POPUP_COLOURS[event.kind];
      if (!colour || !event.points) return;
      popups.push({ x: event.x, y: event.y, age: 0, colour, text: (event.kind === 'caught' ? '−' : '+') + event.points });
    },
    draw(scene, seconds, { introducing = false } = {}) {
      fit();
      if (!size) return;
      clock += seconds;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(walls, 0, 0);
      pen.scale(ratio, ratio);
      drawPellets(scene);

      const best = Math.max(...scene.players.map((player) => player.score));
      const leaders = scene.players.filter((player) => player.score === best);
      const order = scene.players.map((_, index) => index).filter((index) => index !== selfIndex);
      // Your own chomper stays on top of a crowd.
      if (selfIndex >= 0) order.push(selfIndex);
      const drawPlayers = () => order.forEach((index) => drawPlayer(scene.players[index], index,
        { introducing, leader: best > 0 && leaders.length === 1 && scene.players[index].score === best }));
      const power = scene.players[selfIndex]?.power ?? 0;
      const drawGhosts = () => scene.ghosts.forEach((ghost, index) => {
        if (ghost.out > RETURN_MS) return;
        at(ghost, () => {
          if (ghost.out) {
            drawReturn(pen, size, GHOST_COLOURS.nearest, ghost.out);
            pen.globalAlpha = 0.35;
          }
          drawGhost(pen, size * 0.44, { dir: ghost.dir, style: GHOST_STYLES[index], scared: power > 0,
            fading: isFading(power), wave: Math.floor(clock * 6 + index) % 2 });
        });
      });
      drawPlayers();
      drawGhosts();

      popups = popups.filter((popup) => (popup.age += seconds) < POPUP_SECONDS);
      for (const { x, y, age, text, colour } of popups) {
        pen.save();
        pen.globalAlpha = Math.min(1, (POPUP_SECONDS - age) * 3);
        // Keep the text inside the maze.
        pen.translate((Math.min(MAZE_WIDTH - 2, Math.max(1, x)) + 0.5) * size, (Math.max(1, y - (reducedMotion ? 0.4 : age * 1.4)) + 0.5) * size);
        label(text, 0, colour, 0.85);
        pen.restore();
      }
    },
  };
};
