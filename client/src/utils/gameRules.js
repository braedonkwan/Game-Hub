import { GAME_IDS, GAME_NAMES } from '../../../shared/games.mjs';
import { PARTY_GAMES } from '../screens/party/partyGames';

const RULES = {
  spotify: ['A song plays from the leader\u2019s playlist. Pick its title from four choices.',
    'A correct answer earns 1,000 points, falling steadily to 500 at the time limit. Wrong and missed answers score nothing.',
    'Highest total takes the pot. Ties split it.'],
  trivia: ['Pick the right answer before the timer runs out. You can answer once per question.',
    'A correct answer earns 1,000 points, falling steadily to 500 at the time limit. Wrong and missed answers score nothing.',
    'Highest total takes the pot. Ties split it.'],
  colours: ['Players take turns betting on six colours against the banker, who picks the winning colour without seeing the bets.',
    'A stake on the winning colour returns 6\u00d7 in total. Every other stake goes to the banker.',
    'The banker rotates after facing the table. Last player with money wins. In Quick Match the banker changes every bet, everyone gets equal turns and the highest balance wins.'],
  mines: ['Take turns opening one square on a shared board. One square hides a mine.',
    'Hit the mine and you are out. The survivors start a fresh board in a new order.',
    'You can pass once per match. After 20 seconds a random square opens for you. Last player left wins.'],
  blackjack: ['Get closer to 21 than the other players without going over. Aces count as 1 or 11.',
    'Hit for another card or stand. Your first card stays hidden from opponents until showdown. The first seat is random, then rotates each hand.',
    'A two-card blackjack beats any other 21. Ties split the pot.',
    'If you bust or reach 21, end your turn when you like. Nobody is told until showdown. You stand automatically after 20 seconds.'],
  baccarat: ['Get closest to 9. Aces count as 1, tens and face cards as 0, and only the last digit of the sum counts.',
    'On 0\u20135, draw one card or stand. On 6\u20139, you can only stand. The first seat is random, then rotates each hand.',
    'Highest score takes the pot. Ties split it. You stand automatically after 20 seconds.'],
};

export const getGameRules = (gameId) => RULES[gameId] ?? PARTY_GAMES[gameId]?.rules ?? [];

// The room names the game being set up. Find the ID behind that name.
export const findGameId = (name) => GAME_IDS.find((id) => GAME_NAMES[id] === name);
