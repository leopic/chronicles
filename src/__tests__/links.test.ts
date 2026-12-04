import { Linking } from 'react-native';
import { isWebUrl, openWebUrl, venuePageSlug } from '@/utils/links';

// The unit project runs without React Native; only Linking is used.
jest.mock('react-native', () => ({ Linking: { openURL: jest.fn() } }));

describe('isWebUrl', () => {
  it.each(['https://www.setlist.fm/venue/x.html', 'http://example.com', ' HTTPS://Example.com/a '])(
    'accepts %s',
    (url) => expect(isWebUrl(url)).toBe(true),
  );

  it.each([
    'tel:+491234',
    'sms:123',
    'javascript:alert(1)',
    'chronicles://demo',
    'file:///etc/passwd',
    'https://',
    '',
    null,
    undefined,
  ])('rejects %p', (url) => expect(isWebUrl(url)).toBe(false));
});

describe('openWebUrl', () => {
  beforeEach(() => {
    jest.mocked(Linking.openURL).mockReset().mockResolvedValue(undefined);
  });

  it('opens a web link', () => {
    openWebUrl('https://www.setlist.fm/venue/x.html');
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.setlist.fm/venue/x.html');
  });

  it('ignores any other scheme', () => {
    openWebUrl('tel:+491234');
    expect(Linking.openURL).not.toHaveBeenCalled();
  });
});

describe('venuePageSlug', () => {
  it.each([
    [
      'https://www.setlist.fm/venue/columbiahalle-berlin-germany-3bd6bc5c.html',
      'columbiahalle-berlin-germany',
    ],
    [
      'https://www.setlist.fm/venue/k%C3%B6ln-arena-cologne-germany-23d6b0d3.html',
      'köln-arena-cologne-germany',
    ],
    ['https://www.setlist.fm/venue/madison-square-garden.html', 'madison-square-garden'],
    [
      'https://www.setlist.fm/venue/o2-arena-london-england-6bd6ca6e.html?ref=x#top',
      'o2-arena-london-england',
    ],
    [
      ' https://www.setlist.fm/venue/astra-kulturhaus-berlin-germany-1bd6c51c.html ',
      'astra-kulturhaus-berlin-germany',
    ],
  ])('reads %s as %s', (url, slug) => expect(venuePageSlug(url)).toBe(slug));

  it.each([
    'https://www.setlist.fm/venue/',
    'https://example.com/venue/columbiahalle-berlin-germany-3bd6bc5c.html',
    'https://setlist.fm.example.com/venue/columbiahalle.html',
    'tel:+491234',
    '',
    null,
    undefined,
  ])('has no name for %p', (url) => expect(venuePageSlug(url)).toBeNull());
});
