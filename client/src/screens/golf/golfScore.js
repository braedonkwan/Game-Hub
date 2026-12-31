import { COURSES, MISSED_HOLE_STROKES } from '../../../../shared/golfCourses.mjs';

/** Names a finished hole the way golfers do. */
export const describeHole = (strokes, par) => {
  if (strokes >= MISSED_HOLE_STROKES) return 'Missed';
  if (strokes === 1) return 'Hole in one!';
  const over = strokes - par;
  if (over < -1) return 'Eagle!';
  return { '-1': 'Birdie!', 0: 'Par', 1: 'Bogey' }[over] ?? '+' + over;
};

/** Strokes against par over the holes a player has finished, or null before the first. */
export const describeTotal = ({ card, total }, pars) => {
  if (!card.length) return null;
  const over = total - pars.slice(0, card.length).reduce((sum, par) => sum + par, 0);
  return over > 0 ? '+' + over : over < 0 ? '−' + -over : 'E';
};

export const describePlayer = (player, { phase, course }) => {
  if (player.finished) return describeHole(player.card.at(-1), COURSES[course].par);
  if (phase === 'roll') return 'Rolling';
  return player.locked ? 'Ready' : player.putts ? 'Aiming putt ' + (player.putts + 1) : 'Aiming';
};

/** Fewest strokes first. Everyone else keeps their seat order. */
export const rankPlayers = (players) => [...players].sort((a, b) => a.total - b.total);
