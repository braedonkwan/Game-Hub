import {
  findAnswerOptionByKey,
  getOptionLabel,
  getOptionShortcutKeys,
} from './answerOptions';

// The server shuffles once per round. Keep its order and IDs on every device.
export const buildSelectionOptions = selections =>
  (Array.isArray(selections?.options) ? selections.options : []).map((selection, index) => ({
    key: selection.id,
    label: getOptionLabel(index),
    shortcutKeys: getOptionShortcutKeys(index),
    title: selection.name,
    description: selection.artists,
    selection,
  }));

export const findSelectionOptionByKey = findAnswerOptionByKey;
