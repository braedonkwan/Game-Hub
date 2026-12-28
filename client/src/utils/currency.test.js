import { formatCurrency, isPartialCurrency, parseCurrencyCents } from './currency';

test('parses and formats exact currency values', () => {
  expect(parseCurrencyCents('12.34')).toBe(1234);
  expect(parseCurrencyCents('12.3')).toBe(1230);
  expect(parseCurrencyCents('12.345')).toBeNull();
  expect(isPartialCurrency('100.2')).toBe(true);
  expect(isPartialCurrency('-1')).toBe(false);
  expect(formatCurrency(1234)).toBe('$12.34');
  expect(formatCurrency(123456)).toBe('$1,234.56');
  expect(formatCurrency(-50, { signed: true })).toBe('-$0.50');
  expect(formatCurrency(50, { signed: true })).toBe('+$0.50');
});
