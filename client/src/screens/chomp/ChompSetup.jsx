import React, { useState } from 'react';
import BuyIn, { useBuyIn } from '../../components/BuyIn';
import GameArtwork from '../../components/GameArtwork';
import Screen from '../../components/Screen';
import { getGameRules } from '../../utils/gameRules';
import { DEFAULT_CHOMP_ROUNDS, MAX_CHOMP_ROUNDS } from '../../../../shared/chomp.mjs';
import { GAME_NAMES, MAX_TABLE_PLAYERS, MIN_TABLE_PLAYERS } from '../../../../shared/games.mjs';
import './Chomp.css';

export function ChompSetup({ data, players, survival, actions }) {
  const bet = useBuyIn(players, survival);
  const [rounds, setRounds] = useState(DEFAULT_CHOMP_ROUNDS);
  const seated = bet.count >= MIN_TABLE_PLAYERS && bet.count <= MAX_TABLE_PLAYERS;
  return <Screen contentClassName="vertical fade-in chomp-setup">
    <GameArtwork game="chomp" />
    <h1 className="title">{GAME_NAMES.chomp}</h1>
    <ol>{getGameRules('chomp').map((rule) => <li key={rule}>{rule}</li>)}</ol>
    <label className="chomp-rounds">Rounds
      <select value={rounds} onChange={(event) => setRounds(Number(event.target.value))}>
        {Array.from({ length: MAX_CHOMP_ROUNDS }, (_, i) => <option key={i}>{i + 1}</option>)}
      </select>
    </label>
    <BuyIn bet={bet} />
    {data.error && <div role="alert">{data.error}</div>}
    {!seated && <div role="status">This game needs {MIN_TABLE_PLAYERS}–{MAX_TABLE_PLAYERS} players.</div>}
    <button className="button" disabled={!bet.valid || !seated}
      onClick={() => actions.startGame({ buyInCents: bet.cents, maxRounds: rounds })}>Start game</button>
    <button className="button button-small" onClick={actions.newGame}>Back to games</button>
  </Screen>;
}
