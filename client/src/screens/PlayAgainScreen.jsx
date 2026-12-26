import React from 'react';
import Screen from '../components/Screen';
import useSingleSendAction from '../hooks/useSingleSendAction';

export const PlayAgainActions = ({ onPlayAgain, onSetupGame, onNewGame }) => {
  const { isLocked, run } = useSingleSendAction();

  const actions = [
    { label: 'Play Again', onClick: onPlayAgain },
    { label: 'Setup Game', onClick: onSetupGame },
    { label: 'New Game', onClick: onNewGame },
  ];

  const handleAction = (action) => () => {
    run(action);
  };

  return (
    <div className="action-grid">
      {actions.map((action) => (
        <input
          key={action.label}
          type="button"
          value={action.label}
          onClick={handleAction(action.onClick)}
          disabled={isLocked}
          className="button action-button"
        />
      ))}
    </div>
  );
};

const PlayAgainScreen = (props) => (
  <Screen contentClassName="vertical play-again">
    <div className="title">Play again?</div>
    <div className="subtitle">Pick what happens next for the room.</div>
    <PlayAgainActions {...props} />
  </Screen>
);

export default PlayAgainScreen;
