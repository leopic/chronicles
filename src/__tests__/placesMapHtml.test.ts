import { buildPlacesMapHtml } from '@/components/placesMapHtml';
import type { MapPin } from '@/components/mapPins';

// The Android map's WebView page. Place names come from setlist.fm and must stay text.
// Plain values: this test runs without React Native, so it can't read the palette.
const pillColors = {
  surface: '#ffffff',
  border: '#dde6f4',
  textPrimary: '#08101e',
  accent: '#0070c0',
  textOnAccent: '#ffffff',
};
const start = { latitude: 0, longitude: 0, latitudeDelta: 30, longitudeDelta: 30 };

const hostile: MapPin = {
  key: 'x',
  label: `</script><img src=x onerror="alert(1)">Bob's "Town"`,
  accessibilityLabel: `</script><img src=x onerror="alert(1)">, 2 concerts`,
  latitude: 52.5,
  longitude: 13.4,
  count: 2,
};

function pillOf(html: string): string {
  const match = html.match(/html:("(?:[^"\\]|\\.)*")/);
  if (!match) throw new Error('no pill in the page');
  return JSON.parse(match[1]);
}

it('keeps place names as text in the page and the pill', () => {
  const html = buildPlacesMapHtml([hostile], start, pillColors);
  // Only the two real script tags close; the name cannot end the inline script.
  expect(html.match(/<\/script>/g)).toHaveLength(2);
  expect(html).not.toContain('<img');
  expect(pillOf(html)).toBe(
    '<span class="pill" title="&lt;/script&gt;&lt;img src=x onerror=&quot;alert(1)&quot;&gt;, 2 concerts">' +
      '&lt;/script&gt;&lt;img src=x onerror=&quot;alert(1)&quot;&gt;Bob&#39;s &quot;Town&quot;' +
      '<span class="badge">2</span></span>',
  );
});

it('has no badge on a pill without a count', () => {
  const pill = pillOf(
    buildPlacesMapHtml([{ ...hostile, label: 'Berlin', count: undefined }], start, pillColors),
  );
  expect(pill).not.toContain('badge');
  expect(pill).toContain('>Berlin</span>');
});

it('loads Leaflet only with the pinned integrity hashes', () => {
  const html = buildPlacesMapHtml([], start, pillColors);
  expect(html).toContain(
    'leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="',
  );
  expect(html).toContain(
    'leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="',
  );
});

it('writes only numbers for the coordinates and the count', () => {
  const odd = {
    ...hostile,
    latitude: '1]);alert(1);//' as unknown as number,
    count: '2</span>' as unknown as number,
  };
  const html = buildPlacesMapHtml([odd], start, pillColors);
  expect(html).toContain('L.marker([NaN,13.4]');
  expect(html).toContain('zIndexOffset:NaN');
  expect(pillOf(html)).toContain('<span class="badge">NaN</span>');
});

it('starts on a continent around the busiest place, or on all of the region with fit', () => {
  const region = { latitude: 52, longitude: 12, latitudeDelta: 2, longitudeDelta: 4 };
  expect(buildPlacesMapHtml([], region, pillColors)).toContain('.setView([52,12],4);');
  expect(buildPlacesMapHtml([], region, pillColors, true)).toContain(
    '.fitBounds([[51,10],[53,14]]);',
  );
});

// A city's map card: a picture of the map, its tap goes to the card.
it('takes no touches and has no zoom buttons when still', () => {
  const still = buildPlacesMapHtml([hostile], start, pillColors, true, true);
  expect(still).toContain('zoomControl:false,dragging:false,touchZoom:false,doubleClickZoom:false');
  const moving = buildPlacesMapHtml([hostile], start, pillColors, true);
  expect(moving).toContain("L.map('map',{zoomControl:true})");
  expect(moving).not.toContain('dragging:false');
});
