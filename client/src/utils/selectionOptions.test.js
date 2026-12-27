import { buildSelectionOptions, findSelectionOptionByKey } from './selectionOptions';

const tracks = [
  { id: 'opaque-a', name: 'Song A', artists: 'Artist A' },
  { id: 'opaque-b', name: 'Song B', artists: 'Artist B' },
];

test('Spotify preserves the shuffled server order, labels and option IDs across reconnects', () => {
  const options = buildSelectionOptions({ options: tracks });
  expect(options.map(option => option.key)).toEqual(['opaque-a', 'opaque-b']);
  expect(options[0]).toMatchObject({ title: 'Song A', description: 'Artist A', label: 'A', shortcutKeys: ['a', '1'] });
  expect(findSelectionOptionByKey(options, 'A').selection).toBe(tracks[0]);
  expect(findSelectionOptionByKey(options, '2').selection).toBe(tracks[1]);
  expect(findSelectionOptionByKey(options, 'x')).toBeNull();
  expect(buildSelectionOptions({ options: structuredClone(tracks) })).toEqual(options);
});

test('free-form track fields cannot become answer choices', () => {
  expect(buildSelectionOptions({ first: tracks[0], second: tracks[1] })).toEqual([]);
});
