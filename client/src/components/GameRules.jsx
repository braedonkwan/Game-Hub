import React from 'react';
import { getGameRules } from '../utils/gameRules';

const GameRules = ({ gameId }) => {
  const rules = getGameRules(gameId);
  if (!rules.length) return null;
  return (
    <section className="game-rules">
      <h2>How to play</h2>
      <ol>{rules.map((rule) => <li key={rule}>{rule}</li>)}</ol>
    </section>
  );
};

export default GameRules;
