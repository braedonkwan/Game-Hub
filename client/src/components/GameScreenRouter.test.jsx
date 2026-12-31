import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import GameScreenRouter from './GameScreenRouter';
import { GAME_STATES } from '../utils/gameState';

const actions = {
  sendUsername: vi.fn(() => true),
  startGame: vi.fn(() => true),
  voteGame: vi.fn(() => true),
  voteNext: vi.fn(() => true),
  setReady: vi.fn(() => true),
  sendGuess: vi.fn(() => true),
  sendTriviaAnswer: vi.fn(() => true),
  sendColoursBet: vi.fn(() => true),
  sendColoursChoice: vi.fn(() => true),
  sendReady: vi.fn(() => true),
  newGame: vi.fn(() => true),
};

const baseProps = {
  gameData: null,
  isConnected: true,
  players: [],
  screenData: {
    listData: [],
    playlistError: null,
    playlistSetupConfig: null,
    usernameError: null,
    scoreboardPayload: null,
    scoreboardData: null,
  },
  actions,
};

describe('GameScreenRouter', () => {
  test('routes to the username screen', () => {
    render(<GameScreenRouter {...baseProps} gameState={GAME_STATES.SET_USERNAME} />);

    expect(screen.getByText('Enter your name')).toBeTruthy();
  });

  test('shows why a lobby action was rejected', () => {
    render(
      <GameScreenRouter
        {...baseProps}
        gameState={GAME_STATES.LOBBY}
        room={{ mode: 'earn', running: false }}
        actionRejection={{ type: 'protocol_error', message: 'Everyone must confirm a starting balance.' }}
      />
    );

    expect(screen.getByRole('alert').textContent).toBe('Everyone must confirm a starting balance.');
  });

  test('routes game selection with available games', () => {
    render(
      <GameScreenRouter
        {...baseProps}
        gameState={GAME_STATES.SELECT_GAME}
        screenData={{
          ...baseProps.screenData,
          listData: [{ id: 'trivia', name: 'Trivia', description: 'Questions' }],
        }}
      />
    );

    expect(screen.getByRole('heading', { name: 'Vote for a game' })).toBeTruthy();
    expect(screen.getByText('Trivia')).toBeTruthy();
  });

  test('guests ready up during setup and the leader can reopen saved settings', () => {
    const ada = { id: 1, username: 'Ada', isConnected: true, isLeader: true, ready: false };
    const bea = { id: 2, username: 'Bea', isConnected: true, ready: false };
    const room = { mode: 'earn', running: true, setupName: 'Mini Golf' };
    const { unmount } = render(<GameScreenRouter {...baseProps} room={room} players={[ada, bea]}
      gameState={GAME_STATES.READY} currentUsername="Bea" />);
    expect(screen.getByText('Next up: Mini Golf')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ready' }));
    expect(actions.setReady).toHaveBeenLastCalledWith(true);
    unmount();

    const setup = { ...baseProps, room, gameState: GAME_STATES.SETUP, currentUsername: 'Ada', gameData: { type: 'golf_setup' } };
    const { rerender } = render(<GameScreenRouter {...setup} players={[ada, bea]} />);
    fireEvent.change(screen.getByLabelText('Holes'), { target: { value: '7' } });
    rerender(<GameScreenRouter {...setup} players={[{ ...ada, ready: true }, bea]} />);
    expect(screen.getByText('Waiting for Bea')).toBeTruthy();
    expect(document.querySelector('.setup-stage').hidden).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Change settings' }));
    expect(actions.setReady).toHaveBeenLastCalledWith(false);
    rerender(<GameScreenRouter {...setup} players={[ada, bea]} />);
    expect(screen.getByLabelText('Holes').value).toBe('7');
  });

  test('routes scoreboard payloads', () => {
    render(
      <GameScreenRouter
        {...baseProps}
        gameState={GAME_STATES.SCOREBOARD}
        screenData={{
          ...baseProps.screenData,
          scoreboardPayload: {
            roundId: 'second-round',
            round: 2,
            total: 5,
            roundResult: { answer: 'Mercury' },
          },
          scoreboardData: {
            1: {
              username: 'Ada',
              score: 1200,
              delta: 100,
              streak: 2,
              roundOutcome: { answered: true, answerTimeMs: 650, correct: true },
            },
          },
        }}
      />
    );

    expect(screen.getByText('Scoreboard')).toBeTruthy();
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.getByText('Mercury')).toBeTruthy();
    expect(screen.getByText('Correct')).toBeTruthy();
    expect(screen.getByText('0.7s')).toBeTruthy();
    expect(screen.getByText('Fastest')).toBeTruthy();
    expect(screen.getByText('2 streak')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ready' }));
    expect(actions.sendReady).toHaveBeenLastCalledWith('second-round');
  });

  test('routes Colours betting payloads', () => {
    const coloursRound = {
      type: 'colours_round',
      round: 1,
      banker: { username: 'Ada', balanceCents: 10000 },
      colours: ['red', 'orange', 'yellow', 'green', 'blue', 'purple'],
      role: 'bettor',
      canBet: true,
      balanceCents: 10000,
      submittedCount: 0,
      eligibleCount: 1,
    };
    render(
      <GameScreenRouter
        {...baseProps}
        gameState={GAME_STATES.SELECT_ANSWER}
        gameData={coloursRound}
      />
    );
    expect(screen.getByText('Colours')).toBeTruthy();
    expect(screen.getByLabelText('Red bet')).toBeTruthy();
  });

  test('shows locked-answer progress as other players submit', () => {
    const props = {
      ...baseProps,
      gameState: GAME_STATES.WAITING,
      currentUsername: 'Ada',
      gameData: {
        type: 'round_waiting', roundId: 'round', round: 2, total: 5,
        lockedAnswer: { answer: 'Mercury' }, roundStartedAt: 1000,
        answerDeadlineAt: 31000, serverSentAt: 21000,
      },
    };
    const ada = { id: 1, username: 'Ada', isConnected: true, state: GAME_STATES.WAITING, status: 'Submitted' };
    const bea = { id: 2, username: 'Bea', isConnected: true, state: GAME_STATES.SELECT_ANSWER, status: 'Answering' };
    const cam = { id: 3, username: 'Cam', isConnected: false, state: GAME_STATES.SELECT_ANSWER, status: 'Reconnecting' };
    const spectator = { ...ada, id: 4, username: 'Dee', status: 'Spectating', spectating: true };
    const { rerender } = render(<GameScreenRouter {...props} players={[ada, bea, cam, spectator]} />);
    expect(screen.getByText('Spectating')).toBeTruthy();

    expect(screen.getByText('Mercury')).toBeTruthy();
    expect(screen.getByRole('timer').textContent).toBe('10s left');
    expect(screen.getByRole('progressbar', { name: '1 of 2 locked in' }).value).toBe(1);
    expect(screen.getByText('Reconnecting')).toBeTruthy();
    expect(screen.queryByText('Room link')).toBeNull();

    rerender(<GameScreenRouter {...props} players={[ada, { ...bea, state: GAME_STATES.WAITING, status: 'Submitted' }, cam]} />);
    expect(screen.getByRole('progressbar', { name: '2 of 2 locked in' }).value).toBe(2);
  });
});
