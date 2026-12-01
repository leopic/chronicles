import { Activity } from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { useNow } from '@/utils/useNow';

function Clock() {
  return <Text testID="clock">{useNow().toISOString()}</Text>;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-01T10:00:00Z'));
});
afterEach(() => jest.useRealTimers());

// A tab you leave is hidden with React Activity, which stops the minute timer. When you come
// back, the time is read again, not left at the moment you left.
it('reads the time again when a hidden screen shows again', async () => {
  const shown = (mode: 'visible' | 'hidden') => (
    <Activity mode={mode}>
      <Clock />
    </Activity>
  );
  await render(shown('visible'));
  expect(screen.getByTestId('clock')).toHaveTextContent('2026-12-01T10:00:00.000Z');

  await screen.rerender(shown('hidden'));
  jest.setSystemTime(new Date('2026-12-01T10:05:30Z'));
  await screen.rerender(shown('visible'));

  expect(screen.getByTestId('clock')).toHaveTextContent('2026-12-01T10:05:30.000Z');
});
