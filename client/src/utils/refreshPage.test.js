import { vi } from 'vitest';
import { refreshOutdatedPage } from './refreshPage';

beforeEach(() => window.sessionStorage.clear());

test('an outdated page reloads once a minute at most', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000000);
  const reload = vi.fn();
  expect(refreshOutdatedPage(reload)).toBe(true);
  expect(refreshOutdatedPage(reload)).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
  now.mockReturnValue(1000000 + 60000);
  expect(refreshOutdatedPage(reload)).toBe(true);
});

test('a page without storage never reloads', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  const reload = vi.fn();
  expect(refreshOutdatedPage(reload)).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});
