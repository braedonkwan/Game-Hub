import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ColoursSetupScreen from './ColoursSetupScreen';

const players = [{ username: 'Host', isConnected: true, balanceCents: 2500 }, { username: 'Guest', isConnected: true, balanceCents: 2500 }];

describe('ColoursSetupScreen', () => {
  const config = {
    type: 'colours_setup',
    betSecondsDefault: 30,
    betSecondsMin: 5,
    betSecondsMax: 120,
  };

  test('submits timing without overriding the room balance', () => {
    const onStart = vi.fn(() => true);
    render(<ColoursSetupScreen config={config} players={players} onStart={onStart} />);

    expect(screen.queryByLabelText(/^Starting cash/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Betting Time (5-120 seconds)'), {
      target: { value: '45' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start Colours' }));

    expect(onStart).toHaveBeenCalledWith({
      betSeconds: 45,
    });
  });

  test('rejects betting times outside the configured range', () => {
    render(<ColoursSetupScreen config={config} players={players} onStart={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Betting Time (5-120 seconds)'), {
      target: { value: '4' },
    });
    expect(screen.getByRole('button', { name: 'Start Colours' }).disabled).toBe(true);
  });

  test('submits a Quick Match only with an in-range bet limit', () => {
    const onStart = vi.fn(() => true);
    render(<ColoursSetupScreen config={config} players={players} onStart={onStart} />);
    fireEvent.change(screen.getByLabelText('Match mode'), { target: { value: 'quick' } });
    const betLimit = screen.getByLabelText('Bet limit (1-50)');
    expect(betLimit).toHaveValue('10');
    fireEvent.change(betLimit, { target: { value: '51' } });
    expect(screen.getByRole('button', { name: 'Start Colours' })).toBeDisabled();
    fireEvent.change(betLimit, { target: { value: '5' } });
    expect(screen.getByText('6 bets with 2 players. Everyone bets and banks 3 times.')).toBeTruthy();
    fireEvent.change(betLimit, { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start Colours' }));
    expect(onStart).toHaveBeenCalledWith({ betSeconds: 30, maxRounds: 6 });
  });

  test('an empty wallet does not count as a second player', () => {
    const roster = [players[0], { ...players[1], balanceCents: 0 }];
    render(<ColoursSetupScreen config={config} players={roster} onStart={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Start Colours' })).toBeDisabled();
    expect(screen.getByText(/Play Mines/)).toBeTruthy();
  });
});

test('one connected player cannot start and another player joining enables setup', () => {
  const onStart = vi.fn(() => true);
  const { rerender } = render(<ColoursSetupScreen config={{}} players={[players[0], {username:'Offline',isConnected:false}]} onStart={onStart} />);
  expect(screen.getByRole('button', {name:'Start Colours'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button', {name:'Start Colours'}));
  expect(onStart).not.toHaveBeenCalled();
  rerender(<ColoursSetupScreen config={{}} players={players} onStart={onStart} />);
  expect(screen.getByRole('button', {name:'Start Colours'})).toBeEnabled();
});

test('repeated rejections unlock Colours setup without clearing entered settings', () => {
  const onStart=vi.fn(()=>true);
  const config={betSecondsDefault:30};
  const {rerender}=render(<ColoursSetupScreen config={config} players={players} onStart={onStart} />);
  fireEvent.change(screen.getByLabelText('Betting Time (5-120 seconds)'),{target:{value:'45'}});
  for(let attempt=0;attempt<2;attempt++) {
    fireEvent.click(screen.getByRole('button',{name:'Start Colours'}));
    expect(screen.getByRole('button',{name:'Start Colours'})).toBeDisabled();
    rerender(<ColoursSetupScreen config={{...config,error:'At least two connected players are required.'}} players={[players[0]]} onStart={onStart} />);
    expect(screen.getByRole('button',{name:'Start Colours'})).toBeDisabled();
    rerender(<ColoursSetupScreen config={{...config,error:'At least two connected players are required.'}} players={players} onStart={onStart} />);
    expect(screen.getByRole('button',{name:'Start Colours'})).toBeEnabled();
    expect(screen.getByLabelText('Betting Time (5-120 seconds)').value).toBe('45');
  }
});
