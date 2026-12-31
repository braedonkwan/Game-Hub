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
  mini_golf: ['Everyone aims at the same time, then every ball rolls together. Other players are ghosts, so balls never collide.',
    'Drag sideways on the course to aim. The dotted line shows how the ball will bounce, but not how slopes will bend it. Set your power and putt within 25 seconds. Running out of time costs a stroke.',
    'Every hole forks. White arrows mark the safe way, which is open and takes par. Pink double arrows mark a shortcut that can save a stroke or cost one.',
    'Windmills and sliding blocks stand still while you aim and start moving when the balls do. A raised gate starts to close the moment you putt, so only a quick ball gets under it.',
    'A wormhole sends the ball out of its far end at the same speed, the way the arrows point. Ice barely slows a ball down.',
    'Water or a ball over the rail costs the stroke and puts you back where you hit from. A hole you miss after six putts counts as seven.',
    'Fewest total strokes takes the pot. Ties split it.'],
  chomp: ['Everyone shares one maze. Eat pellets for 10 points each. They grow back, so keep moving.',
    'Steer with the arrow keys or WASD, or swipe on a phone. A turn you press early waits for the next opening.',
    'Ghosts send you back to a start and cost you 100 points. The one with horns always hunts the player in the lead, who wears a crown.',
    'A big pellet is worth 50 and powers you up for 6 seconds. Chomp ghosts for 200, then 300, 400 and 500 in a row, or chomp a rival without power to steal up to 200 of their points.',
    'Cherries appear twice a round for 10 seconds and are worth 300.',
    'Rounds last 60 seconds, each in a different maze. Small pellets are worth double for the last 10. Highest total takes the pot. Ties split it.'],
  baccarat: ['Get closest to 9. Aces count as 1, tens and face cards as 0, and only the last digit of the sum counts.',
    'On 0\u20135, draw one card or stand. On 6\u20139, you can only stand. The first seat is random, then rotates each hand.',
    'Highest score takes the pot. Ties split it. You stand automatically after 20 seconds.'],
};

export const getGameRules = (gameId) => RULES[gameId] ?? PARTY_GAMES[gameId]?.rules ?? [];

// The room names the game being set up. Find the ID behind that name.
export const findGameId = (name) => GAME_IDS.find((id) => GAME_NAMES[id] === name);
