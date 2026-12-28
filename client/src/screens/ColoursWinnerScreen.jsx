import React, { useMemo } from 'react';
import ColoursScoreboardTable from '../components/ColoursScoreboardTable';
import Fireworks from '../components/Fireworks';
import Screen from '../components/Screen';
import Podium from '../components/Podium';
import { buildColoursScoreRows } from '../utils/colours';
import { formatCurrency } from '../utils/currency';

const formatNames = new Intl.ListFormat('en');

const ColoursWinnerScreen = ({ payload, currentUsername }) => {
  const rows = useMemo(
    () => buildColoursScoreRows(payload?.scores, currentUsername),
    [payload?.scores, currentUsername]
  );
  const eligibleRows = rows.filter((entry) => !entry.eliminated);
  const winner = eligibleRows[0];
  const isQuickMatch = Boolean(payload?.total);
  const matchName = isQuickMatch ? 'Quick Match' : 'Colours';
  const tiedWinners = isQuickMatch && winner
    ? eligibleRows.filter((entry) => entry.balanceCents === winner.balanceCents)
    : [];
  let announcement = 'Colours game over';
  if (winner) {
    const balance = formatCurrency(winner.balanceCents);
    announcement = tiedWinners.length > 1
      ? `${formatNames.format(tiedWinners.map(({ username }) => username))} tie in ${matchName} with ${balance} each!`
      : `${winner.username} wins ${matchName} with ${balance}!`;
  }

  return (
    <>
      {winner ? <Fireworks /> : null}
      <Screen containerClassName="winner-screen">
        {winner ? <Podium rows={rows} /> : null}
        <div className="text-container">{announcement}</div>
        <div className="scoreboard winner-board">
          <div className="title">Final balances</div>
          <ColoursScoreboardTable rows={rows} />
        </div>
      </Screen>
    </>
  );
};

export default ColoursWinnerScreen;
