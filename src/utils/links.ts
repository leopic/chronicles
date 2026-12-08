import { Linking } from 'react-native';

// Venue URLs come from setlist.fm, not from us. Only web links open: a stored
// `tel:`, `sms:` or app-scheme link would otherwise leave the app unasked.
export function isWebUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^https?:\/\/[^\s/]+/i.test(url.trim());
}

export function openWebUrl(url: string | null | undefined): void {
  if (!isWebUrl(url)) return;
  Linking.openURL(url.trim()).catch((error: unknown) => {
    console.warn('Could not open link:', error);
  });
}

// The readable name in a setlist.fm venue link, for display:
// ".../venue/k%C3%B6ln-arena-cologne-germany-23d6b0d3.html" → "köln-arena-cologne-germany".
// setlist.fm escapes letters outside ASCII, and ends the page with the venue's id.
export function venuePageSlug(url: string | null | undefined): string | null {
  // Only setlist.fm's own pages: the screen labels the link "setlist.fm".
  if (!isWebUrl(url) || !/^https?:\/\/(www\.)?setlist\.fm\//i.test(url.trim())) return null;
  const page = url.trim().split(/[?#]/)[0].split('/').pop() ?? '';
  const slug = page.replace(/\.html$/i, '').replace(/-[0-9a-f]{8}$/i, '');
  if (!slug) return null;
  // A stray "%" that isn't an escape makes decoding throw: show the name as stored.
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}
