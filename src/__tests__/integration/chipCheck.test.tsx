import { Platform } from 'react-native';
import { render, screen, within } from '@testing-library/react-native';
import PlaceSortPills from '@/components/venues/PlaceSortPills';
import type { SortOption } from '@/utils/sort';

const options: { value: SortOption; label: string }[] = [
  { value: 'recent', label: 'Most Recent' },
  { value: 'alphabetical', label: 'By Name' },
];

const renderPills = () =>
  render(<PlaceSortPills options={options} selected="recent" onSelect={() => {}} />);
const checkIn = (label: string) =>
  within(screen.getByLabelText(label)).queryByTestId('chip-check', {
    includeHiddenElements: true,
  });

// Material 3 marks the selected filter chip with a check; iOS marks it with its fill only.
it('puts a check in the selected chip on Android', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  await renderPills();

  expect(checkIn('Most Recent')).not.toBeNull();
  expect(checkIn('By Name')).toBeNull();
});

it('has no check on iOS', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  await renderPills();

  expect(checkIn('Most Recent')).toBeNull();
});
