import { COURSES, MISSED_HOLE_STROKES } from '../../../../shared/golfCourses.mjs';

/** Names a finished hole the way golfers do. */
export const describeHole = (strokes, par) => {
  if (strokes >= MISSED_HOLE_STROKES) return 'Missed';
  if (strokes === 1) return 'Hole in one!';
  const over = strokes - par;
  if (over < -1) return 'Eagle!';
  return { '-1': 'Birdie!', 0: 'Par', 1: 'Bogey' }[over] ?? '+' + over;
};

export const describePlayer = (player, { phase, course }, showScore) => {
  if (showScore) return '';
  if (player.finished) return describeHole(player.card.at(-1), COURSES[course].par);
  if (phase === 'roll') return 'Rolling';
  return player.locked ? 'Ready' : 'Aiming';
};

/** Fewest strokes first. Everyone else keeps their seat order. */
export const rankPlayers = (players) => [...players].sort((a, b) => a.total - b.total);
