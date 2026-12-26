import { vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import ColoursRoundScreen from './ColoursRoundScreen';

const payload = {
  type: 'colours_round',
  round: 2,
  banker: { username: 'Ada', balanceCents: 10000 },
  bettor: { username: 'Bea', balanceCents: 10000 },
  colours: ['red', 'orange', 'yellow', 'green', 'blue', 'purple'],
  role: 'bettor',
  canBet: true,
  balanceCents: 10000,
  roundStartedAt: Date.now(),
  betDeadlineAt: Date.now() + 30000,
  serverSentAt: Date.now(),
  submittedCount: 0,
  eligibleCount: 1,
};

describe('ColoursRoundScreen', () => {
  test('same-phase updates re-anchor the timer without clearing entered bets', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    try {
      const data = { ...payload, roundId: 'same-round', phase: 'betting', roundStartedAt: 1000, serverSentAt: 1000, betDeadlineAt: 31000 };
      const { rerender } = render(<ColoursRoundScreen data={data} onBet={vi.fn()} />);
      fireEvent.change(screen.getByLabelText('Red bet'), { target: { value: '1.00' } });
      act(() => vi.advanceTimersByTime(10000));
      expect(screen.getByText('20s')).toBeTruthy();
      rerender(<ColoursRoundScreen data={{ ...data, serverSentAt: 11000, error: 'Please try again' }} onBet={vi.fn()} />);
      expect(screen.getByText('20s')).toBeTruthy();
      expect(screen.getByLabelText('Red bet').value).toBe('1.00');
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByText('19s')).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });
  test('requires a positive bet or an explicit pass', () => {
    const onBet = vi.fn(() => true);
    render(<ColoursRoundScreen data={payload} onBet={onBet} />);

    expect(screen.getByLabelText('Red bet').value).toBe('');
    expect(screen.getByLabelText('Purple bet').value).toBe('');

    expect(screen.getByRole('button', { name: 'Submit bet' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Pass ($0)' }));

    expect(onBet).toHaveBeenCalledWith({
      red: '0.00',
      orange: '0.00',
      yellow: '0.00',
      green: '0.00',
      blue: '0.00',
      purple: '0.00',
    });
  });

  test('collects six bets and submits their decimal strings', () => {
    const onBet = vi.fn(() => true);
    render(<ColoursRoundScreen data={payload} onBet={onBet} />);

    fireEvent.change(screen.getByLabelText('Red bet'), { target: { value: '5.25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit bet' }));

    expect(onBet).toHaveBeenCalledWith({
      red: '5.25',
      orange: '0.00',
      yellow: '0.00',
      green: '0.00',
      blue: '0.00',
      purple: '0.00',
    });
  });

  test('prevents an uncovered stake and accepts it when spread enough', () => {
    const data = { ...payload, banker: { ...payload.banker, balanceCents: 1000 } };
    render(<ColoursRoundScreen data={data} onBet={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Red bet'), { target: { value: '3.00' } });
    expect(screen.getByRole('button', { name: 'Submit bet' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Orange bet'), { target: { value: '1.50' } });
    fireEvent.change(screen.getByLabelText('Yellow bet'), { target: { value: '1.50' } });
    fireEvent.change(screen.getByLabelText('Green bet'), { target: { value: '2.00' } });
    expect(screen.getByRole('button', { name: 'Submit bet' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Max Red bet' }));
    expect(screen.getByLabelText('Red bet')).toHaveValue('3.00');
  });

  test('prevents a single-colour bet one cent above its cap', () => {
    render(<ColoursRoundScreen data={payload} onBet={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Blue bet'), { target: { value: '20.01' } });
    expect(screen.getByRole('button', { name: 'Submit bet' }).disabled).toBe(true);
  });

  test('sets a colour to the largest bet allowed by its cap and remaining total', () => {
    render(
      <ColoursRoundScreen
        data={{ ...payload, balanceCents: 2334 }}
        onBet={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Max Red bet' }));
    expect(screen.getByLabelText('Red bet').value).toBe('20.00');

    fireEvent.click(screen.getByRole('button', { name: 'Max Blue bet' }));
    expect(screen.getByLabelText('Blue bet').value).toBe('3.34');
    expect(screen.getByText('$23.34', { selector: '.bet-total strong' })).toBeTruthy();
  });

  test('adds quick stakes and clamps the increment to the amount still available', () => {
    const onBet = vi.fn(() => true);
    render(<ColoursRoundScreen data={{ ...payload, banker: { ...payload.banker, balanceCents: 750 }, balanceCents: 175 }} onBet={onBet} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add $1.00 to Red bet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add $0.50 to Red bet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add $0.25 to Blue bet' }));
    expect(screen.getByRole('button', { name: 'Add $1.00 to Green bet' })).toBeDisabled();
    expect(screen.getByText('If Red +$7.25')).toBeTruthy();
    expect(screen.getByText('If Blue -$0.25')).toBeTruthy();
    expect(screen.getByText('If Green -$1.75')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Submit bet' }));
    expect(onBet).toHaveBeenCalledWith(expect.objectContaining({ red: '1.50', blue: '0.25' }));
  });

  test('splits the requested amount across selected colours and clears the whole draft', () => {
    render(<ColoursRoundScreen data={payload} onBet={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Red bet'), { target: { value: '4.00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Split evenly' }));
    const panel = within(screen.getByRole('group', { name: 'Choose colours to split a new bet' }));
    expect(panel.getByLabelText('Total to split ($)')).toHaveValue('4.00');
    fireEvent.click(panel.getByRole('button', { name: 'Red' }));
    for (const colour of ['Orange', 'Blue', 'Purple']) fireEvent.click(panel.getByRole('button', { name: colour }));
    fireEvent.change(panel.getByLabelText('Total to split ($)'), { target: { value: '5.00' } });
    fireEvent.click(panel.getByRole('button', { name: 'Apply split' }));
    expect(screen.getByLabelText('Red bet')).toHaveValue('');
    expect(screen.getByLabelText('Orange bet')).toHaveValue('1.67');
    expect(screen.getByLabelText('Blue bet')).toHaveValue('1.67');
    expect(screen.getByLabelText('Purple bet')).toHaveValue('1.66');
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByLabelText('Orange bet')).toHaveValue('');
    expect(screen.getByLabelText('Blue bet')).toHaveValue('');
    expect(screen.getByLabelText('Purple bet')).toHaveValue('');
  });

  test('labels an equal six-colour spread as break-even', () => {
    render(<ColoursRoundScreen data={payload} onBet={vi.fn()} />);
    for (const colour of ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple']) {
      fireEvent.change(screen.getByLabelText(`${colour} bet`), { target: { value: '1.00' } });
    }
    expect(screen.getByText('Breaks even on every colour')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit bet' })).toBeEnabled();
  });

  test('treats blank bet fields as zero', () => {
    const onBet = vi.fn(() => true);
    render(<ColoursRoundScreen data={payload} onBet={onBet} />);

    fireEvent.change(screen.getByLabelText('Red bet'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Blue bet'), { target: { value: '2.00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit bet' }));

    expect(onBet).toHaveBeenCalledWith(expect.objectContaining({
      red: '0.00',
      blue: '2.00',
    }));
  });

  test('renders a read-only banker view', () => {
    render(
      <ColoursRoundScreen
        data={{ ...payload, canBet: false, role: 'banker' }}
        onBet={vi.fn()}
      />
    );
    expect(screen.getByText(/You are the banker/)).toBeTruthy();
    expect(screen.queryByLabelText('Red bet')).toBeNull();
  });

  test('shows whose clockwise betting turn is active', () => {
    render(
      <ColoursRoundScreen
        data={{ ...payload, canBet: false, role: 'waiting_for_turn' }}
        onBet={vi.fn()}
      />
    );
    expect(screen.getByText('Bea is betting now')).toBeTruthy();
    expect(screen.getByText('Waiting for your turn against the banker.')).toBeTruthy();
  });

  test('shows the banker’s next move and public balances to spectators', () => {
    render(<ColoursRoundScreen data={{
      ...payload, phase: 'banker_choice', submittedCount: 1,
      canBet: false, role: 'spectator', balanceCents: null,
      players: [{ ...payload.banker, isBanker: true }, { ...payload.bettor, balanceCents: 7500 }],
    }} />);
    expect(screen.getByRole('heading', { name: 'Ada is choosing a colour' })).toBeTruthy();
    expect(screen.getByText('Choose colour').getAttribute('aria-current')).toBe('step');
    expect(screen.getByText('Bet locked')).toBeTruthy();
    expect(screen.getByText('$75.00')).toBeTruthy();
    expect(screen.queryByLabelText('Red bet')).toBeNull();
  });

  test('lets the banker choose the winning colour after bets lock', () => {
    const onChooseColour = vi.fn(() => true);
    render(
      <ColoursRoundScreen
        data={{
          ...payload,
          phase: 'banker_choice',
          canBet: false,
          canChooseColour: true,
          role: 'banker_choosing',
        }}
        onBet={vi.fn()}
        onChooseColour={onChooseColour}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Purple' }));
    expect(onChooseColour).toHaveBeenCalledWith('purple');
    expect(screen.getByText('Colour selected')).toBeTruthy();
  });
});

test('chip amounts, undo and clear apply to the current turn only', () => {
  const { rerender } = render(<ColoursRoundScreen data={payload} onBet={vi.fn()} />);
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  click('$5');
  click('Add $5.00 to Purple bet');
  expect(screen.getByText('Net result -$5.00 to +$25.00')).toBeTruthy();
  click('$0.25');
  click('Add $0.25 to Orange bet');
  click('Clear all');
  click('Undo');
  expect(screen.getByLabelText('Purple bet')).toHaveValue('5.00');
  expect(screen.getByLabelText('Orange bet')).toHaveValue('0.25');
  click('Undo');
  expect(screen.getByLabelText('Orange bet')).toHaveValue('');
  rerender(<ColoursRoundScreen data={{ ...payload, round: 3 }} onBet={vi.fn()} />);
  expect(screen.getByLabelText('Purple bet')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('a split can be previewed and cancelled without submitting the old draft', () => {
  render(<ColoursRoundScreen data={payload} onBet={vi.fn()} />);
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  click('Add $1.00 to Red bet');
  click('Split evenly');
  click('Yellow');
  expect(screen.getByText('Red $0.50')).toBeTruthy();
  expect(screen.getByText('Yellow $0.50')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Submit bet' })).toBeNull();
  click('Cancel split');
  expect(screen.getByLabelText('Red bet')).toHaveValue('1.00');
  expect(screen.getByLabelText('Yellow bet')).toHaveValue('');
});
