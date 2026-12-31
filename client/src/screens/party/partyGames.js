import { GAME_NAMES } from '../../../../shared/games.mjs';

// Titles, modes and rules shown on the setup screen.
export const PARTY_GAMES = {
  memory_royale: {
    title: GAME_NAMES.memory_royale,
    modes: { numbers: 'Numbers only', alphanumeric: 'Alphanumeric' },
    rules: ['Memorize a fresh sequence starting at three characters. Each round adds one character.',
      'Once it disappears, type it within 12 seconds. Uppercase and lowercase both work.',
      'Miss or run out of time and you are out. Last player wins. If everyone left misses together, the most characters in the right place wins. Survivors tie after 20 rounds.'],
  },
  colour_rush: {
    title: GAME_NAMES.colour_rush,
    modes: { flip: 'Rule Flip', ink: 'Always the ink colour', word: 'Always the written word' },
    rules: ['Each prompt tells you to pick the ink colour or the written word. If BLUE appears in red, the ink is red and the word is blue.',
      'In Rule Flip the rule can change on every prompt, so read the cue first. The other modes keep one rule all game.',
      'Make one pick within five seconds. Faster correct picks earn up to 1,000 points. A wrong pick loses 250. Running out of time scores zero.',
      'Highest total wins the pot. Ties split it.'],
  },
  liars_dice: {
    title: GAME_NAMES.liars_dice,
    rules: ['Seats are drawn at random. Start with up to five private dice. Fewer dice make a quicker game for a full table. Bid how many dice across the table show a face. Ones count as ones.',
      'Raise the quantity or keep it and raise the face. Challenge if you think there are fewer matches.',
      'A false bid costs the bidder one die. Otherwise the challenger loses one. Last player with dice wins.',
      'After 20 seconds you challenge automatically or open with one 1.'],
  },
  crash: {
    title: GAME_NAMES.crash,
    rules: ['Everyone shares one random crash time between 2 and 15 seconds after launch. The percentage shows how many flights would have crashed by now.',
      'Cash out once. The last exit received by the server before the crash wins the pot. Exits stay private until the crash.',
      'Exits in the same tenth of a second tie and split the pot. If nobody cashes out, buy-ins are refunded.'],
  },
  rps_royale: {
    title: GAME_NAMES.rps_royale,
    rules: ['Choose secretly within 12 seconds. A timeout picks a random throw.',
      'Rock beats scissors, scissors beat paper, paper beats rock. When all three appear, each throw scores the players it beats minus the players who beat it, and the lowest is out.',
      'Level throws play again. Last player wins. Survivors split the pot after 20 rounds.'],
  },
  in_between: {
    title: GAME_NAMES.in_between,
    rules: ['Bet 1–3 points that the third card lands strictly between the two shown. Ace is low and king is high.',
      'Inside wins your bet. Outside loses it. Matching either end loses double. Pass for zero. A timeout passes after 12 seconds.',
      'Highest total after the final round wins the pot. Ties split it. Points never change your buy-in.'],
  },
};

export const THROWS = { rock: '✊ Rock', paper: '✋ Paper', scissors: '✌️ Scissors' };
export const STAKES = { pass: 'Pass', bet1: '1 pt', bet2: '2 pts', bet3: '3 pts' };
