import React from 'react';

const ControlHint = ({ keyboard, touch, className = '' }) => (
  <div className={`shortcut-hint ${className}`.trim()}>
    <span className="keyboard-hint">{keyboard}</span>
    <span className="touch-hint">{touch}</span>
  </div>
);

export default ControlHint;
