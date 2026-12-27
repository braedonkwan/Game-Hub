const OPTION_KEYS = ['A', 'B', 'C', 'D'];

export const getOptionLabel = (index) => OPTION_KEYS[index] || String(index + 1);

export const getOptionShortcutKeys = (index) =>
  [OPTION_KEYS[index]?.toLowerCase(), String(index + 1)].filter(Boolean);

export const findAnswerOptionByKey = (items, key) => {
  const normalizedKey = String(key || '').toLowerCase();
  return (
    (Array.isArray(items) ? items : []).find((item) =>
      item.shortcutKeys?.includes(normalizedKey)
    ) || null
  );
};
