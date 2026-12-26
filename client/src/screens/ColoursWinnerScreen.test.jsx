import { render, screen } from '@testing-library/react';
import ColoursWinnerScreen from './ColoursWinnerScreen';

test('announces the sole remaining player with their balance', () => {
  render(
    <ColoursWinnerScreen
      currentUsername="Ada"
      payload={{
        scores: {
          ada: { username: 'Ada', balanceCents: 20000, eliminated: false },
          bea: { username: 'Bea', balanceCents: 0, eliminated: true },
        },
      }}
    />
  );
  expect(screen.getByText('Ada wins Colours with $200.00!')).toBeTruthy();
  expect(screen.getByText('Final balances')).toBeTruthy();
});

test('announces all players tied for the highest balance in Quick Match', () => {
  render(<ColoursWinnerScreen payload={{
    total: 10,
    scores: {
      cam: { username: 'Cam', balanceCents: 5000 },
      bea: { username: 'Bea', balanceCents: 12000 },
      ada: { username: 'Ada', balanceCents: 12000 },
    },
  }} />);
  expect(screen.getByText('Ada and Bea tie in Quick Match with $120.00 each!')).toBeTruthy();
});
