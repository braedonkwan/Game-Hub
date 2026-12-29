import React, { useState } from 'react';
import Screen from '../../components/Screen';
import BuyIn, { useBuyIn } from '../../components/BuyIn';
import GameArtwork from '../../components/GameArtwork';
import { DEFAULT_GAP_ROUNDS, MAX_DICE_EACH, MAX_GAP_ROUNDS } from '../../../../shared/protocol.mjs';
import { MAX_TABLE_PLAYERS, MIN_TABLE_PLAYERS } from '../../../../shared/games.mjs';
import { PARTY_GAMES } from './partyGames';
import './Party.css';

export function PartySetup({ data, players, survival, actions }) {
  const bet = useBuyIn(players, survival);
  const game = PARTY_GAMES[data.gameId];
  const seated = bet.count >= MIN_TABLE_PLAYERS && bet.count <= MAX_TABLE_PLAYERS;
  const adjustable = ['in_between', 'colour_rush'].includes(data.gameId);
  const dice = data.gameId === 'liars_dice';
  const [diceEach, setDiceEach] = useState(MAX_DICE_EACH);
  const [partyMode, setPartyMode] = useState(Object.keys(game.modes ?? {})[0]);
  const [maxRounds, setMaxRounds] = useState(DEFAULT_GAP_ROUNDS);
  return <Screen contentClassName={'vertical fade-in party party-setup ' + data.gameId}>
    <GameArtwork game={data.gameId} />
    <h1 className="title">{game.title}</h1>
    <ol>{game.rules.map(rule => <li key={rule}>{rule}</li>)}</ol>
    {game.modes && <label className="party-rounds party-mode">Mode
      <select value={partyMode} onChange={e => setPartyMode(e.target.value)}>
        {Object.entries(game.modes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>}
    {adjustable && <label className="party-rounds">Rounds per pot
      <select value={maxRounds} onChange={e => setMaxRounds(Number(e.target.value))}>
        {Array.from({ length: MAX_GAP_ROUNDS }, (_, i) => <option key={i}>{i + 1}</option>)}
      </select>
    </label>}
    {dice && <label className="party-rounds">Dice each
      <select value={diceEach} onChange={e => setDiceEach(Number(e.target.value))}>
        {Array.from({ length: MAX_DICE_EACH }, (_, i) => <option key={i}>{i + 1}</option>)}
      </select>
    </label>}
    <BuyIn bet={bet} />
    {data.error && <div role="alert">{data.error}</div>}
    {!seated && <div role="status">This game needs {MIN_TABLE_PLAYERS}–{MAX_TABLE_PLAYERS} players.</div>}
    <button className="button" disabled={!bet.valid || !seated}
      onClick={() => actions.startGame({ buyInCents: bet.cents, ...(game.modes ? { partyMode } : {}), ...(adjustable ? { maxRounds } : {}), ...(dice ? { diceEach } : {}) })}>Start game</button>
    <button className="button button-small" onClick={actions.newGame}>Back to games</button>
  </Screen>;
}
