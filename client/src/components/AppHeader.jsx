import React from 'react';
import { StandingsButton } from './SessionStandings';
import { formatCurrency } from '../utils/currency';

const AppHeader = ({ isConnected, currentUsername, balanceCents, room, players, activeTurn, onEnd }) => (
  <header className="app-header">
    <div className="app-brand" aria-label="Game Hub">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
      <span>game<span className="brand-word-accent">hub</span><span className="brand-period">.</span></span>
    </div>
    <div className="app-header-right">
      {room?.running && currentUsername ? (
        <StandingsButton room={room} players={players} username={currentUsername}
          activeTurn={activeTurn} balanceCents={balanceCents} />
      ) : Number.isFinite(balanceCents) &&
        <strong className="header-wallet" aria-label="Your balance">{formatCurrency(balanceCents)}</strong>}
      {onEnd && <button type="button" className="end-session" onClick={() => {
        if (window.confirm('End this session for everyone? Unfinished match buy-ins will be returned.')) onEnd();
      }}>End session</button>}
      {currentUsername ? <span className="header-player">{currentUsername}</span> : null}
      <span className={`room-connection${isConnected ? ' room-connection--online' : ''}`}>
        <span className="status-dot" aria-hidden="true" />
        {isConnected ? 'Room connected' : 'Connecting'}
      </span>
    </div>
  </header>
);

export default AppHeader;
