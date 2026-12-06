import VenueSearch, { THROTTLED, type FoundPlace } from '../../modules/venue-search';
import { dbOperations, type VenuePoint, type VenueToLocate } from '@/database/operations';
import { forEachPaced } from '@/utils/forEachPaced';

// Apple throttles bursts of map searches. Two at a time, one starting at most every 1.5 s (40 a
// minute), keeps a sync's searches under it.
const MAX_IN_FLIGHT = 2;
const MIN_SEARCH_GAP_MS = 1500;
// Search this far around the city's point; trust a match only this close to it.
const SEARCH_RADIUS_M = 30_000;
const MAX_DISTANCE_KM = 40;

// Failed searches in a row (offline, say) after which a run stops until the next sync.
const MAX_FAILURES_IN_A_ROW = 3;

let running: Promise<void> | null = null;
// A sync ended during a run: its venues may be new, so the run makes one more pass.
let passAgain = false;

/**
 * Finds where Apple Maps puts each venue not searched yet, and stores it (or that there is no
 * good match, so the venue keeps its city's point). Runs in the background after a sync: nothing
 * waits for it. A call while it runs joins that run, which then makes one more pass for the
 * venues that call brought. When Apple throttles, or searches keep failing, it stops and leaves
 * the rest for the next sync. Does nothing where the search module is missing (Android).
 */
export function locateVenues(): Promise<void> {
  if (running) {
    passAgain = true;
    return running;
  }
  const run = locateAll().finally(() => {
    if (running === run) running = null;
  });
  running = run;
  return run;
}

async function locateAll(): Promise<void> {
  const search = VenueSearch;
  if (!search) return;
  try {
    let stopped = false;
    do {
      passAgain = false;
      stopped = await locatePass(search);
    } while (passAgain && !stopped);
  } catch {
    // Best effort: the venues keep their city's point.
  }
  // Right after the last check of passAgain, with no await between: a call from now on starts a
  // fresh run instead of joining one that won't look again.
  running = null;
}

// One pass over the venues not searched yet. True when it stopped early.
async function locatePass(search: NonNullable<typeof VenueSearch>): Promise<boolean> {
  const venues = await dbOperations.getVenuesToLocate();
  let throttled = false;
  let failuresInARow = 0;
  const stopped = () => throttled || failuresInARow >= MAX_FAILURES_IN_A_ROW;
  await forEachPaced(
    venues,
    MAX_IN_FLIGHT,
    MIN_SEARCH_GAP_MS,
    async (venue) => {
      let place: FoundPlace | null;
      try {
        place = await search.searchPlace(
          `${venue.name}, ${venue.cityName}`,
          venue.cityLat,
          venue.cityLong,
          SEARCH_RADIUS_M,
        );
      } catch (error) {
        if ((error as { code?: unknown })?.code === THROTTLED) throttled = true;
        failuresInARow++;
        // Throttled, offline or a server error: nothing is known, so nothing is stored and the
        // next sync searches this venue again.
        return;
      }
      failuresInARow = 0;
      await dbOperations.storeVenuePoint(venue.id, trustedPoint(venue, place));
    },
    stopped,
  );
  return stopped();
}

/**
 * Apple's top result, kept only when it looks like the venue: it shares a word with the venue's
 * name that isn't generic (or has the same name), it isn't just the city, and it lies within MAX_DISTANCE_KM of the city's point. Apple
 * sometimes answers with a street ("Rockwell" → "S Rockhill Ln"), a car park or the city itself.
 */
export function trustedPoint(venue: VenueToLocate, place: FoundPlace | null): VenuePoint {
  if (!place) return { status: 'none' };
  const placeWords = words(place.name);
  const sameAsCity = place.name.trim() === '' || sameWords(placeWords, words(venue.cityName));
  const placeWordSet = new Set(placeWords);
  const venueWords = words(venue.name);
  // A name made only of generic words ("Live Music Hall") must match in full.
  const sharesWord =
    sameWords(venueWords, placeWords) ||
    venueWords.some((w) => !GENERIC_WORDS.has(w) && placeWordSet.has(w));
  const km = distanceKm(venue.cityLat, venue.cityLong, place.latitude, place.longitude);
  if (sameAsCity || !sharesWord || km > MAX_DISTANCE_KM) return { status: 'none' };
  return { status: 'found', lat: place.latitude, long: place.longitude, matchedName: place.name };
}

// Words many venue names share: a match on one of these alone says nothing ("O2 Arena" and
// "Uber Arena"), so they don't count.
const GENERIC_WORDS = new Set([
  'arena',
  'hall',
  'halle',
  'club',
  'bar',
  'cafe',
  'live',
  'music',
  'stage',
  'room',
  'house',
  'park',
  'center',
  'centre',
  'centro',
  'stadium',
  'stadion',
  'estadio',
  'theatre',
  'theater',
  'teatro',
  'auditorio',
  'auditorium',
  'sala',
  'saal',
  'festival',
  'open',
  'air',
  'and',
  'des',
  'der',
  'die',
  'das',
  'del',
  'los',
  'las',
]);

// Lower-case words without accents, so "Stadion" and "Blücherplatz" compare as plain letters.
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && w !== 'the');
}

function sameWords(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((w, i) => w === b[i]);
}

// Great-circle distance between two points, in km.
function distanceKm(lat1: number, long1: number, lat2: number, long2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLong = rad(long2 - long1);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLong / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
