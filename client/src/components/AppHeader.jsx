import React from 'react';

const AppHeader = ({ isConnected, currentUsername }) => (
  <header className="app-header">
    <div className="app-brand" aria-label="Game Hub">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
      <span>game<span className="brand-word-accent">hub</span><span className="brand-period">.</span></span>
    </div>
    <div className="app-header-right">
      {currentUsername ? <span className="header-player">{currentUsername}</span> : null}
      <span className={`room-connection${isConnected ? ' room-connection--online' : ''}`}>
        <span className="status-dot" aria-hidden="true" />
        {isConnected ? 'Room connected' : 'Connecting'}
      </span>
    </div>
  </header>
);

export default AppHeader;
