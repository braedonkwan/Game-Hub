import { render } from '@testing-library/react';
import PlayerCritter, { buildCritter } from './PlayerCritter';

test('a name always grows the same symmetrical critter', () => {
  const critter = buildCritter('Ada');
  expect(buildCritter(' ada ')).toEqual(critter);
  expect(critter.rows).toHaveLength(9);
  critter.rows.forEach(row => {
    expect(row).toHaveLength(10);
    expect([...row].reverse().join('')).toBe(row);
  });
});

test('players get varied critters and missing names still render', () => {
  const looks = Array.from({ length: 40 }, (_, i) => JSON.stringify(buildCritter('Player ' + i)));
  expect(new Set(looks).size).toBeGreaterThan(30);
  const { container } = render(<PlayerCritter />);
  expect(container.querySelector('.critter').getAttribute('aria-hidden')).toBe('true');
});
