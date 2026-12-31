import React from 'react';
import NextVote from '../components/NextVote';
import Screen from '../components/Screen';

const PlayAgainScreen = (props) => (
  <Screen contentClassName="vertical play-again">
    <div className="title">Play again?</div>
    <NextVote {...props} />
  </Screen>
);

export default PlayAgainScreen;
