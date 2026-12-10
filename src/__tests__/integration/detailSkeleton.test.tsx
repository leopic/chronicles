import { router } from 'expo-router';
import { act, render, screen } from 'expo-router/testing-library';
import ConcertListSkeleton from '@/components/skeletons/ConcertListSkeleton';
import { dbOperations } from '@/database/operations';
import { PhotoSize } from '@/utils/photoSize';
import { seedDatabase } from '../../../test/database';
import { launchApp } from '../../../test/screen';

// The artist and venue screens show this skeleton under their native bar while the concerts
// load. Its header takes the room the loaded header will, so nothing jumps when it arrives
// (#236).

beforeAll(seedDatabase);

// Held for the test only, so the screen stays on its skeleton.
const hold = (load: 'getSetlistsByArtist' | 'getSetlistsByVenue') =>
  jest.spyOn(dbOperations, load).mockReturnValue(new Promise<never>(() => {}));

it('draws the round photo next to the name on an artist with no photo behind the header', async () => {
  const held = hold('getSetlistsByArtist');
  await launchApp();
  await act(async () =>
    router.navigate({ pathname: '/(artists)/concerts', params: { artist: 'artist-1' } }),
  );
  expect(await screen.findByTestId('loading-skeleton-photo')).toBeOnTheScreen();
  held.mockRestore();
});

// The venue's header is its name and visits only.
it('draws no photo on a venue', async () => {
  const held = hold('getSetlistsByVenue');
  await launchApp();
  await act(async () =>
    router.navigate({ pathname: '/(venues)/concerts', params: { venue: 'venue-2' } }),
  );
  expect(await screen.findByTestId('loading-skeleton-scroll')).toBeOnTheScreen();
  expect(screen.queryByTestId('loading-skeleton-photo')).not.toBeOnTheScreen();
  held.mockRestore();
});

// Android's bar lies over the page: the loaded page starts with this room, so the skeleton does.
it('leaves the room the page leaves for the bar, and sizes the photo like the real one', async () => {
  await render(<ConcertListSkeleton underNativeBar contentTop={56} photo />);
  expect(screen.getByTestId('loading-skeleton-content-top')).toHaveStyle({ height: 56 });
  expect(screen.getByTestId('loading-skeleton-photo').children[0]).toHaveStyle({
    width: PhotoSize.header,
    height: PhotoSize.header,
  });
});
