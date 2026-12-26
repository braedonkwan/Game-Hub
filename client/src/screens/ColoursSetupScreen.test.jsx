import { vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ColoursSetupScreen from './ColoursSetupScreen';

const players = [{ username: 'Host', isConnected: true }, { username: 'Guest', isConnected: true }];

describe('ColoursSetupScreen', () => {
  const config = {
    type: 'colours_setup',
    startingCashDefault: '100.00',
    startingCashMin: '1.00',
    startingCashMax: '10000.00',
    betSecondsDefault: 30,
    betSecondsMin: 5,
    betSecondsMax: 120,
  };

  test('submits a valid two-decimal starting balance', () => {
    const onStart = vi.fn(() => true);
    render(<ColoursSetupScreen config={config} players={players} onStart={onStart} />);

    const input = screen.getByLabelText(
      /^Starting cash per player/
    );
    fireEvent.change(input, { target: { value: '250.55' } });
    fireEvent.change(screen.getByLabelText('Betting Time (5-120 seconds)'), {
      target: { value: '45' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start Colours' }));

    expect(onStart).toHaveBeenCalledWith({
      startingCash: '250.55',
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
    fireEvent.change(betLimit, { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start Colours' }));
    expect(onStart).toHaveBeenCalledWith({ startingCash: '100.00', betSeconds: 30, maxRounds: 6 });
  });

  test('rejects values outside the configured range', () => {
    render(<ColoursSetupScreen config={config} players={players} onStart={vi.fn()} />);
    const input = screen.getByLabelText(
      /^Starting cash per player/
    );
    fireEvent.change(input, { target: { value: '0.99' } });
    expect(screen.getByRole('button', { name: 'Start Colours' }).disabled).toBe(true);
  });

  test('uses the server minimum in large rooms', () => {
    const players = Array.from({ length: 22 }, (_, index) => ({
      username: `Player ${index + 1}`,
      isConnected: true,
    }));
    render(
      <ColoursSetupScreen config={config} players={players} onStart={vi.fn()} />
    );
    const input = screen.getByLabelText(
      /^Starting cash per player/
    );
    fireEvent.change(input, { target: { value: '1.00' } });
    expect(screen.getByRole('button', { name: 'Start Colours' }).disabled).toBe(false);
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
  const config={startingCashDefault:'100.00',betSecondsDefault:30};
  const {rerender}=render(<ColoursSetupScreen config={config} players={players} onStart={onStart} />);
  fireEvent.change(screen.getByLabelText(/^Starting cash per player/),{target:{value:'25.55'}});
  fireEvent.change(screen.getByLabelText('Betting Time (5-120 seconds)'),{target:{value:'45'}});
  for(let attempt=0;attempt<2;attempt++) {
    fireEvent.click(screen.getByRole('button',{name:'Start Colours'}));
    expect(screen.getByRole('button',{name:'Start Colours'})).toBeDisabled();
    rerender(<ColoursSetupScreen config={{...config,error:'At least two connected players are required.'}} players={[players[0]]} onStart={onStart} />);
    expect(screen.getByRole('button',{name:'Start Colours'})).toBeDisabled();
    rerender(<ColoursSetupScreen config={{...config,error:'At least two connected players are required.'}} players={players} onStart={onStart} />);
    expect(screen.getByRole('button',{name:'Start Colours'})).toBeEnabled();
    expect(screen.getByLabelText(/^Starting cash per player/).value).toBe('25.55');
    expect(screen.getByLabelText('Betting Time (5-120 seconds)').value).toBe('45');
  }
});
