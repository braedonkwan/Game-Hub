import {
  findAnswerOptionByKey,
  getOptionLabel,
  getOptionShortcutKeys,
} from './answerOptions';

export const buildTriviaOptions = (options) =>
  (Array.isArray(options) ? options : []).map((value, index) => ({
    id: value.id,
    title: value.text,
    label: getOptionLabel(index),
    shortcutKeys: getOptionShortcutKeys(index),
  }));

export const findTriviaOptionByKey = findAnswerOptionByKey;
