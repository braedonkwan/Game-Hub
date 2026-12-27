import { buildTriviaOptions, findTriviaOptionByKey } from './triviaOptions';

describe('trivia option helpers', () => {
  test('anonymous server options preserve separate labels and IDs', () => {
    expect(buildTriviaOptions([{ id: 'opaque', text: 'Mercury' }])[0]).toMatchObject({ id: 'opaque', title: 'Mercury' });
  });
  test('adds labels and keyboard shortcuts', () => {
    expect(buildTriviaOptions([{ id: 'a', text: 'Mercury' }, { id: 'b', text: 'Venus' }])).toEqual([
      {
        id: 'a',
        title: 'Mercury',
        label: 'A',
        shortcutKeys: ['a', '1'],
      },
      {
        id: 'b',
        title: 'Venus',
        label: 'B',
        shortcutKeys: ['b', '2'],
      },
    ]);
  });

  test('finds options by letter or number key', () => {
    const options = buildTriviaOptions([{ id: 'a', text: 'Mercury' }, { id: 'b', text: 'Venus' }]);

    expect(findTriviaOptionByKey(options, 'A')?.title).toBe('Mercury');
    expect(findTriviaOptionByKey(options, '2')?.title).toBe('Venus');
    expect(findTriviaOptionByKey(options, 'x')).toBeNull();
  });
});
