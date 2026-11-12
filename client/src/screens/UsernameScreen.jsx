import React, { useEffect, useState } from 'react';
import Screen from '../components/Screen';
import GameArtwork from '../components/GameArtwork';
import {
  canSubmitUsername,
  getUsernameCharactersRemaining,
  getUsernameSubmitLabel,
  MAX_USERNAME_LENGTH,
  normalizeUsername,
} from '../utils/usernameForm';

const UsernameScreen = ({ onSubmit, isConnected, error }) => {
  const [username, setUsername] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  useEffect(() => {
    if (!isConnected || error) {
      setIsSubmitting(false);
    }
  }, [isConnected, error]);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (
      !canSubmitUsername({
        username,
        isConnected,
        isSubmitting,
        hasInteracted,
      })
    ) {
      return;
    }
    const trimmed = normalizeUsername(username);
    const sent = onSubmit(trimmed);
    if (sent) {
      setIsSubmitting(true);
    }
  };

  const canSubmit = canSubmitUsername({
    username,
    isConnected,
    isSubmitting,
    hasInteracted,
  });
  const charactersRemaining = getUsernameCharactersRemaining(username);

  return (
    <Screen containerClassName="welcome-container" contentClassName="welcome-layout">
      <section className="welcome-intro">
        <div className="screen-kicker"><span className="status-dot" /> YOUR PEOPLE. YOUR GAME NIGHT.</div>
        <h1>A little competition.<br /><span>A lot of good company.</span></h1>
        <p>Bring your people together. Pick a game, settle a friendly rivalry, and make it a night.</p>
        <div className="welcome-games" aria-label="Music, trivia, and colours games">
          <div><GameArtwork game="spotify" /><span>Find your rhythm</span></div>
          <div><GameArtwork game="trivia" /><span>Trust your instincts</span></div>
          <div><GameArtwork game="colours" /><span>Play your colours</span></div>
        </div>
      </section>
      <form className="vertical welcome-form fade-in" onSubmit={handleSubmit} autoComplete="off">
        <span className="form-step">YOUR SEAT IS WAITING</span>
        <h2 className="title">Enter your name</h2>
        <div className="subtitle">Pick a name and jump into the lobby.</div>
        {error ? <div className="error-text">{error}</div> : null}
        <label className="muted-label" htmlFor="username-input">
          Player name
        </label>
        <input
          id="username-input"
          type="text"
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
            setHasInteracted(true);
          }}
          onKeyDown={() => setHasInteracted(true)}
          onPaste={() => setHasInteracted(true)}
          className="long-input"
          enterKeyHint="go"
          placeholder="What should we call you?"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck="false"
          maxLength={MAX_USERNAME_LENGTH}
          aria-describedby="username-help"
        />
        <div id="username-help" className="field-help">
          Use the same name to reconnect to your seat. Max {MAX_USERNAME_LENGTH} characters.
          <span>{charactersRemaining} characters left.</span>
        </div>
        <input
          type="submit"
          value={getUsernameSubmitLabel(isConnected)}
          disabled={!canSubmit}
          className="button"
        />
      </form>
    </Screen>
  );
};

export default UsernameScreen;
