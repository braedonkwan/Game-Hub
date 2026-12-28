import React, { useEffect, useState } from 'react';
import Screen from '../components/Screen';
import GamePoster from '../components/GamePoster';
import {
  canSubmitUsername,
  getUsernameCharactersRemaining,
  getUsernameSubmitLabel,
  MAX_USERNAME_LENGTH,
  normalizeUsername,
} from '../utils/usernameForm';

const FAN = ['blackjack', 'spotify', 'mines', 'trivia', 'crash'];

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
        <div className="poster-fan" aria-hidden="true">
          {FAN.map((game, i) => (
            <div key={game} style={{ '--spot': i - (FAN.length - 1) / 2, '--order': i }}>
              <GamePoster game={game} />
            </div>
          ))}
        </div>
        <h1>Game night<br /><span>starts here.</span></h1>
      </section>
      <form className="vertical welcome-form fade-in" onSubmit={handleSubmit} autoComplete="off">
        <h2 className="title">Enter your name</h2>
        <div className="subtitle">Pick a name and jump into the lobby.</div>
        {error ? <div className="error-text" role="alert">{error}</div> : null}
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
