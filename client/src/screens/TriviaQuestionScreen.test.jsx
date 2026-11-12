import { vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import TriviaQuestionScreen from './TriviaQuestionScreen';

test('clicking and keyboard shortcuts submit opaque IDs rather than displayed answers', () => {
  const onAnswer = vi.fn(() => true);
  const { rerender } = render(<TriviaQuestionScreen question="Question" options={[{ id: 'opaque-1', text: 'Mercury' }, { id: 'opaque-2', text: 'Venus' }]} onAnswer={onAnswer} />);
  fireEvent.click(screen.getByText('Mercury'));
  expect(onAnswer).toHaveBeenCalledWith('opaque-1');
  rerender(<TriviaQuestionScreen question="Question" options={[{ id: 'opaque-3', text: 'Mercury' }, { id: 'opaque-4', text: 'Venus' }]} onAnswer={onAnswer} />);
  fireEvent.keyDown(window, { key: '2' });
  expect(onAnswer).toHaveBeenLastCalledWith('opaque-4');
});
