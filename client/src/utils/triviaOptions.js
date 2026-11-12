import {
  findAnswerOptionByKey,
  getOptionLabel,
  getOptionShortcutKeys,
} from './answerOptions';

export const buildTriviaOptions = (options) =>
  (Array.isArray(options) ? options : []).map((value, index) => ({
    id: typeof value === 'object' ? value.id : value,
    title: typeof value === 'object' ? value.text : value,
    label: getOptionLabel(index),
    shortcutKeys: getOptionShortcutKeys(index),
  }));

export const findTriviaOptionByKey = findAnswerOptionByKey;
