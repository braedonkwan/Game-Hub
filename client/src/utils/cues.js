import { GAME_STATES } from './gameState';
import { isSameUsername } from './username';

const TICKS_MS = [3000, 2000, 1000];

// Identifies one decision. Updates while the player is still deciding keep the same turn.
export const getTurnId = (gameState, gameData) =>
  (gameState === GAME_STATES.SELECT_ANSWER && gameData?.roundId) || null;

// Songs are the question in Guess the Song, so nothing should play over them.
export const isMusicRound = (gameData) => gameData?.type === 'spotify_question';

// How long after this snapshot arrived each countdown tick is due.
export const getTickDelays = (gameData) => {
  const deadline = gameData?.deadlineAt || gameData?.answerDeadlineAt || gameData?.betDeadlineAt;
  if (!deadline || !gameData.serverSentAt) return [];
  const remaining = deadline - gameData.serverSentAt;
  return TICKS_MS.map((before) => remaining - before).filter((delay) => delay >= 0);
};

const getWinners = (gameData) => {
  switch (gameData?.type) {
    case 'golf_round':
    case 'chomp_round':
    case 'party_round': return gameData.players.filter((player) => player.winner);
    case 'blackjack_round':
    case 'baccarat_round': return gameData.hands.filter((hand) => hand.winner);
    case 'mines_round': return gameData.winner ? [{ username: gameData.winner }] : [];
    case 'scoreboard': {
      const value = gameData.gameId === 'colours' ? 'balanceCents' : 'score';
      const rows = Object.values(gameData.scores).filter((row) => !row.eliminated);
      const best = Math.max(...rows.map((row) => row[value] ?? 0));
      return best > 0 ? rows.filter((row) => row[value] === best) : [];
    }
    default: return [];
  }
};

export const getResultCue = (gameState, gameData, username) => {
  if (gameState !== GAME_STATES.GAME_OVER || !gameData) return null;
  return getWinners(gameData).some((row) => isSameUsername(row.username, username)) ? 'win' : 'over';
};
