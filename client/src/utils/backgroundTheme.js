export const getGameBackgroundTheme = (gameData) => {
  const type = String(gameData?.type || '').toLowerCase();
  const gameId = String(gameData?.gameId || '').toLowerCase();

  if (type.startsWith('golf_')) return 'golf';
  if (type.startsWith('chomp_')) return 'chomp';
  if (type.startsWith('party_')) return 'party';
  if (type.startsWith('baccarat_')) return 'baccarat';
  if (type.startsWith('blackjack_')) return 'blackjack';
  if (type.startsWith('mines_')) return 'mines';
  if (gameId === 'colours' || type.startsWith('colours_')) return 'colours';
  if (gameId === 'trivia' || type.startsWith('trivia_')) return 'trivia';
  if (
    gameId === 'spotify' ||
    type === 'playlist_list' ||
    type === 'spotify_question'
  ) {
    return 'music';
  }
  return 'hub';
};
