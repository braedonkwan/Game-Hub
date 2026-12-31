import React, { useState } from 'react';
import BuyIn, { useBuyIn } from '../../components/BuyIn';
import GameArtwork from '../../components/GameArtwork';
import Screen from '../../components/Screen';
import { getGameRules } from '../../utils/gameRules';
import { GAME_NAMES, MAX_TABLE_PLAYERS, MIN_TABLE_PLAYERS } from '../../../../shared/games.mjs';
import { DEFAULT_HOLES, MAX_HOLES } from '../../../../shared/golfCourses.mjs';
import './Golf.css';

export function GolfSetup({ data, players, survival, actions }) {
  const bet = useBuyIn(players, survival);
  const [holes, setHoles] = useState(DEFAULT_HOLES);
  const seated = bet.count >= MIN_TABLE_PLAYERS && bet.count <= MAX_TABLE_PLAYERS;
  return <Screen contentClassName="vertical fade-in golf-setup">
    <GameArtwork game="mini_golf" />
    <h1 className="title">{GAME_NAMES.mini_golf}</h1>
    <ol>{getGameRules('mini_golf').map(rule => <li key={rule}>{rule}</li>)}</ol>
    <label className="golf-holes">Holes
      <select value={holes} onChange={e => setHoles(Number(e.target.value))}>
        {Array.from({ length: MAX_HOLES }, (_, i) => <option key={i}>{i + 1}</option>)}
      </select>
    </label>
    <BuyIn bet={bet} golf />
    {data.error && <div role="alert">{data.error}</div>}
    {!seated && <div role="status">This game needs {MIN_TABLE_PLAYERS}–{MAX_TABLE_PLAYERS} players.</div>}
    <button className="button" disabled={!bet.valid || !seated}
      onClick={() => actions.startGame({ buyInCents: bet.cents, maxRounds: holes })}>Start game</button>
    <button className="button button-small" onClick={actions.newGame}>Back to games</button>
  </Screen>;
}
