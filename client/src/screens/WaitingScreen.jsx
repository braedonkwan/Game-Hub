import React, { useState } from 'react';
import PlayerList from '../components/PlayerList';
import Screen from '../components/Screen';
import GameRules from '../components/GameRules';
import useInviteUrl from '../hooks/useInviteUrl';
import { copyRoomUrl } from '../utils/shareRoom';

const WaitingScreen = ({
  message,
  note,
  action,
  players,
  currentUsername = '',
  gameId,
  roomUrl,
  copyRoomUrlFn = copyRoomUrl,
}) => {
  const [copyStatus, setCopyStatus] = useState('');
  const { url: inviteUrl } = useInviteUrl(roomUrl);

  const handleCopyRoomUrl = async () => {
    const copied = await copyRoomUrlFn(inviteUrl);
    setCopyStatus(copied ? 'Copied' : 'Copy unavailable');
  };

  return (
    <Screen>
      <div className="text-container slide-up">{message}</div>
      {note ? <div className="subtitle">{note}</div> : null}
      {action}
      <GameRules gameId={gameId} />
      {inviteUrl ? (
        <div className="room-share">
          <div>
            <span>Room link</span>
            <code>{inviteUrl}</code>
          </div>
          <button type="button" className="button button-small" onClick={handleCopyRoomUrl}>
            Copy
          </button>
          {copyStatus ? <span className="room-share-status">{copyStatus}</span> : null}
        </div>
      ) : null}
      <PlayerList
        players={players}
        currentUsername={currentUsername}
        className="player-panel"
      />
    </Screen>
  );
};

export default WaitingScreen;
