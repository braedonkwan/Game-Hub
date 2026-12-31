import {
  GHOST_SPEED, STILL, across, advance, playerSpeed, steer,
} from '../../../../shared/chomp.mjs';

// Without news for this long, hold still rather than run on blindly.
const MAX_GUESS_SECONDS = 0.35;
// A correction this large is a respawn, not lag, so it is not smoothed.
const SNAP_TILES = 1.8;
const SETTLE_RATE = 14;

/**
 * Keeps the maze moving between server updates. Each update replaces the prediction, and the small
 * difference from what was on screen fades out instead of jumping.
 */
export const createMotion = (maze, selfIndex, firstView) => {
  let view, players = [], ghosts = [], silence = 0;
  // The turn this player last asked for. The server may not have heard about it yet.
  let wanted = STILL;

  const shown = (actor) => ({ x: actor.x + actor.offsetX, y: actor.y + actor.offsetY });
  const smooth = (actor, from) => {
    actor.offsetX = across(actor.x, from.x);
    actor.offsetY = from.y - actor.y;
    if (Math.hypot(actor.offsetX, actor.offsetY) > SNAP_TILES) actor.offsetX = actor.offsetY = 0;
  };
  const follow = (previous, next, isSelf) => {
    const actor = { ...next, offsetX: 0, offsetY: 0 };
    if (isSelf && wanted !== STILL) steer(maze, actor, wanted);
    if (previous && !previous.out && !next.out) smooth(actor, shown(previous));
    return actor;
  };

  const sync = (next, fresh = false) => {
    const self = next.players[selfIndex];
    // A new round or a respawn starts from what the server knows.
    if (self && (fresh || (self.out && !players[selfIndex]?.out))) wanted = self.want;
    players = next.players.map((player, i) => follow(players[i], player, i === selfIndex));
    ghosts = next.ghosts.map((ghost, i) => follow(ghosts[i], ghost, false));
    view = next;
    silence = 0;
  };
  sync(firstView, true);

  const move = (actor, speed, seconds) => {
    if (!actor.out && !actor.away) advance(maze, actor, speed * seconds);
    const keep = Math.exp(-SETTLE_RATE * seconds);
    actor.offsetX *= keep;
    actor.offsetY *= keep;
  };

  return {
    sync,
    /** Returns false when that turn is already asked for. */
    steer(heading) {
      if (wanted === heading) return false;
      wanted = heading;
      const self = players[selfIndex];
      if (self && !self.out) {
        const from = shown(self);
        steer(maze, self, heading);
        smooth(self, from);
      }
      return true;
    },
    step(seconds) {
      silence += seconds;
      if (silence > MAX_GUESS_SECONDS) return;
      for (const player of players) {
        move(player, playerSpeed(player.power > 0), seconds);
        player.power = Math.max(0, player.power - seconds * 1000);
      }
      for (const ghost of ghosts) move(ghost, GHOST_SPEED, seconds);
    },
    /** Everything to draw, where it should appear right now. */
    scene: () => ({
      players: players.map((player) => ({ ...player, ...shown(player) })),
      ghosts: ghosts.map((ghost) => ({ ...ghost, ...shown(ghost) })),
      pellets: view.pellets, fruit: view.fruit, frenzy: view.frenzy,
    }),
    view: () => view,
  };
};

/** The sound this player should hear for a frame, if any. */
export const pickCue = (before, frame, selfIndex) => {
  if (selfIndex < 0) return null;
  const mine = frame.events.filter((event) => event.player === selfIndex);
  if (mine.some((event) => event.kind === 'caught') || frame.events.some((event) => event.rival === selfIndex)) return 'caught';
  if (mine.some((event) => event.kind !== 'power')) return 'snatch';
  if (mine.length) return 'power';
  if (frame.frenzy && !before.frenzy) return 'frenzy';
  return frame.players[selfIndex].score > before.players[selfIndex].score ? 'munch' : null;
};
