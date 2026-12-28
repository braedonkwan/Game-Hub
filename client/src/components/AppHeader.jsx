import React from 'react';
import { StandingsButton } from './SessionStandings';
import { formatCurrency } from '../utils/currency';

const AppHeader = ({ isConnected, currentUsername, balanceCents, room, players, activeTurn, onEnd, muted, onToggleSound }) => (
  <header className="app-header">
    <div className="app-brand" aria-label="Game Hub">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
      <span>game<span className="brand-word-accent">hub</span></span>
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
      {currentUsername && <button type="button" className="sound-toggle" aria-label="Sound" aria-pressed={!muted}
        title={muted ? 'Turn sound on' : 'Turn sound off'} onClick={onToggleSound}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor" />
          <path d={muted ? 'M16 9.5l5 5m0-5-5 5' : 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11'} />
        </svg>
      </button>}
      {currentUsername ? <span className="header-player">{currentUsername}</span> : null}
      <span className={`room-connection${isConnected ? ' room-connection--online' : ''}`}>
        <span className="status-dot" aria-hidden="true" />
        {isConnected ? 'Room connected' : 'Connecting'}
      </span>
    </div>
  </header>
);

export default AppHeader;
