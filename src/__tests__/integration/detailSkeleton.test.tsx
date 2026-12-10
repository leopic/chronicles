import { router } from 'expo-router';
import { render } from '@testing-library/react-native';
import { act, screen } from 'expo-router/testing-library';
import ConcertListSkeleton from '@/components/skeletons/ConcertListSkeleton';
import { dbOperations } from '@/database/operations';
import { PhotoSize } from '@/utils/photoSize';
import { Space } from '@/utils/spacing';
import { Type } from '@/utils/typography';
import { seedDatabase } from '../../../test/database';
import { launchApp } from '../../../test/screen';

// The artist and venue screens show this skeleton under their native bar while the concerts
// load. Its header takes the room the loaded header will, so nothing jumps when it arrives
// (#236).

// No photo behind the artist's header, so the loaded page shows the round one.
jest.mock('@/components/ArtistHero', () => ({
  ...jest.requireActual('@/components/ArtistHero'),
  useArtistHeroPhotoLookup: () => ({ url: null, settled: true }),
}));

beforeAll(seedDatabase);

// Held for the test only, so the screen stays on its skeleton.
let held: jest.SpyInstance | undefined;
const hold = (load: 'getSetlistsByArtist' | 'getSetlistsByVenue') => {
  held = jest.spyOn(dbOperations, load).mockReturnValue(new Promise<never>(() => {}));
};
afterEach(() => held?.mockRestore());

it('draws the artist row with the round photo when no photo is behind the header', async () => {
  hold('getSetlistsByArtist');
  await launchApp();
  await act(async () =>
    router.navigate({ pathname: '/(artists)/concerts', params: { artist: 'artist-1' } }),
  );
  expect(await screen.findByTestId('loading-skeleton-photo')).toBeOnTheScreen();
  // The loaded artistRow: a little down, the photo and the name side by side.
  expect(screen.getByTestId('loading-skeleton-header')).toHaveStyle({
    flexDirection: 'row',
    marginTop: Space.s4,
  });
});

// The venue's header is its name and visits only: no row, no photo.
it('draws the venue header as the name and visits only', async () => {
  hold('getSetlistsByVenue');
  await launchApp();
  await act(async () =>
    router.navigate({ pathname: '/(venues)/concerts', params: { venue: 'venue-2' } }),
  );
  const header = await screen.findByTestId('loading-skeleton-header');
  expect(header).not.toHaveStyle({ marginTop: Space.s4 });
  expect(header).not.toHaveStyle({ flexDirection: 'row' });
  expect(screen.queryByTestId('loading-skeleton-photo')).not.toBeOnTheScreen();
  expect(screen.getByTestId('loading-skeleton-content-top')).toBeOnTheScreen();
});

// Android's bar lies over the page: the loaded page starts with this room, so the skeleton does.
it('leaves the room the page leaves for the bar, at the loaded header sizes', async () => {
  await render(<ConcertListSkeleton underNativeBar contentTop={56} artist photo />);
  expect(screen.getByTestId('loading-skeleton-content-top')).toHaveStyle({ height: 56 });
  expect(screen.getByTestId('loading-skeleton-photo')).toHaveStyle({
    width: PhotoSize.header,
    height: PhotoSize.header,
  });
  expect(screen.getByTestId('loading-skeleton-name')).toHaveStyle({
    height: Type.title1.lineHeight,
  });
  expect(screen.getByTestId('loading-skeleton-counts')).toHaveStyle({
    height: Type.subheadline.lineHeight,
  });
});
