import { Alert } from 'react-native';
import { renderRouter, screen, fireEvent, waitFor } from 'expo-router/testing-library';
import OnThisDayWidget from '@/widgets/OnThisDayWidget';
import { seedDatabase } from '../../../test/database';
import { pressHeaderButton } from '../../../test/screen';

beforeAll(seedDatabase);

it('returns to onboarding after clearing everything from settings', async () => {
  // Confirm the destructive alert as soon as it opens.
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
    buttons?.find((b) => b.style === 'destructive')?.onPress?.();
  });

  await renderRouter('./app', { initialUrl: '/' });

  await pressHeaderButton('Open settings');
  await fireEvent.press(await screen.findByLabelText('Clear all data'));

  expect(await screen.findByText('Get Started')).toBeOnTheScreen();
  expect(screen).toHavePathname('/onboarding');

  // The home screen widget forgets the concerts too: every day it knows has none.
  const updateTimeline = OnThisDayWidget.updateTimeline as jest.Mock;
  await waitFor(() => {
    const days = updateTimeline.mock.calls.at(-1)?.[0] as { props: { artistName: string } }[];
    expect(days.every((day) => day.props.artistName === '')).toBe(true);
  });
});
