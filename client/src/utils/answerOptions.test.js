import {
  findAnswerOptionByKey,
  getOptionLabel,
  getOptionShortcutKeys,
} from './answerOptions';

describe('answer option helpers', () => {
  test('labels options beyond the shortcut range with numbers', () => {
    expect(getOptionLabel(0)).toBe('A');
    expect(getOptionLabel(3)).toBe('D');
    expect(getOptionLabel(4)).toBe('5');
  });

  test('builds shortcut keys for supported answer positions', () => {
    expect(getOptionShortcutKeys(0)).toEqual(['a', '1']);
    expect(getOptionShortcutKeys(3)).toEqual(['d', '4']);
    expect(getOptionShortcutKeys(4)).toEqual(['5']);
  });

  test('finds an answer option by normalized keyboard key', () => {
    const items = [
      { title: 'Mercury', shortcutKeys: ['a', '1'] },
      { title: 'Venus', shortcutKeys: ['b', '2'] },
    ];

    expect(findAnswerOptionByKey(items, 'A')?.title).toBe('Mercury');
    expect(findAnswerOptionByKey(items, '2')?.title).toBe('Venus');
    expect(findAnswerOptionByKey(items, 'x')).toBeNull();
  });
});
