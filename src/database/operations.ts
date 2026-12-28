// Database CRUD operations for all entities
import { databaseManager } from '@/database/database';
import { DEMO_DATA_SQL } from '@/demo/demoData';
import type {
  DBArtist,
  DBCity,
  DBCountry,
  DBVenue,
  DBTour,
  DBSetlist,
  DBSet,
  DBSong,
  SetlistWithDetails,
  SetWithSongs,
} from '@/types/database';

export interface CityMapPin {
  id: string;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  concertCount: number;
}

export interface ArtistCityMapPin {
  id: string;
  city: string;
  latitude: number;
  longitude: number;
  // The years of the artist's concerts there, e.g. "2026,2024" (in no order); null when none
  // of them has a date.
  years: string | null;
  concertCount: number;
}

export interface CountryMapPin {
  code: string;
  country: string;
  latitude: number;
  longitude: number;
  concertCount: number;
}

// Row types for SQL query results
// A venue not yet searched on Apple Maps, with its city's point to search near.
export interface VenueToLocate {
  id: string;
  name: string;
  cityName: string;
  cityLat: number;
  cityLong: number;
}

export type VenuePoint =
  { status: 'found'; lat: number; long: number; matchedName: string } | { status: 'none' };

interface SetlistJoinRow {
  id: string;
  versionId?: string;
  artistMbid?: string;
  venueId?: string;
  tourName?: string;
  eventDate?: string;
  lastUpdated?: string;
  lastFmEventId?: number;
  info?: string;
  url?: string;
  artistTmid?: number;
  artistName?: string;
  artistSortName?: string;
  artistDisambiguation?: string;
  artistUrl?: string;
  venueName?: string;
  venueUrl?: string;
  cityId?: string;
  cityName?: string;
  cityState?: string;
  cityStateCode?: string;
  cityCountryCode?: string;
  cityCoordsLat?: number;
  cityCoordsLong?: number;
  coordsLat?: number;
  coordsLong?: number;
  countryCode?: string;
  countryName?: string;
}

interface SetSongJoinRow {
  setId: number;
  setlistId: string;
  setName?: string;
  encore?: number;
  setSongOrder: number;
  songId?: number;
  songName?: string;
  tape?: boolean;
  songInfo?: string;
  withArtistMbid?: string;
  coverArtistMbid?: string;
  songSongOrder?: number;
  songSetId?: number;
  withArtistName?: string;
  coverArtistName?: string;
}

interface CountRow {
  count: number;
}

interface DashboardCountsRow {
  concerts: number;
  artists: number;
  venues: number;
  countries: number;
}

interface TopArtistRow {
  mbid: string;
  name: string;
  count: number;
}

interface TopVenueRow {
  id: string;
  name: string;
  cityName: string;
  count: number;
}

export interface YearEndConcert {
  setlistId: string;
  artistName: string;
  eventDate: string;
  artistMbid: string | null;
  artistImageUrl: string | null;
  venueId: string | null;
}

interface ConcertDateRow {
  setlistId: string;
  artistName: string;
  eventDate: string;
  artistMbid?: string;
  artistImageUrl?: string;
  venueId?: string;
}

/** How long an artist with no photo waits before the next Deezer search for one: 30 days. */
export const PHOTO_SEARCH_RETRY_MS = 30 * 24 * 60 * 60 * 1000;

// The SQL for a setlist's date ('DD-MM-YYYY') as a julian day.
const EVENT_JULIAN_DAY = `julianday(
  substr(sl.eventDate, 7, 4) || '-' || substr(sl.eventDate, 4, 2) || '-' || substr(sl.eventDate, 1, 2)
)`;

// The SQL for a setlist's date ('DD-MM-YYYY') as 'YYYY-MM-DD', which sorts by date. `alias` is
// the setlists table's alias in the query.
const SORTABLE_DATE = (alias: string) =>
  `(substr(${alias}.eventDate, 7, 4) || '-' || substr(${alias}.eventDate, 4, 2) || '-' || substr(${alias}.eventDate, 1, 2))`;

// The SQL for the julian day of "this day" (month ?1, day ?2) in the year `yearSql`. Feb 29
// becomes Feb 28 in a year that has none: SQLite alone would roll it over to Mar 1.
const anniversaryJulianDay = (yearSql: string) => `MIN(
  julianday(printf('%04d-%s-%s', ${yearSql}, ?1, ?2)),
  julianday(printf('%04d-%s-01', ${yearSql}, ?1), '+1 month', '-1 day')
)`;

interface OnThisDayRow {
  setlistId: string;
  artistName: string;
  eventDate: string;
  venueName: string;
  dayDiff: number;
  anniversaryYear?: number;
  artistMbid?: string;
  artistImageUrl?: string;
  venueId?: string;
  cityName?: string | null;
  tourName?: string | null;
}

interface YearCountRow {
  year: string;
  count: number;
}

interface ArtistStatsRow {
  mbid: string;
  name?: string;
  sortName?: string;
  disambiguation?: string;
  url?: string;
  imageUrl?: string;
  concertCount: number;
  venueNames?: string;
}

interface EventDateRow {
  eventDate?: string;
}

interface VenueStatsRow {
  id: string;
  name?: string;
  url?: string;
  cityId?: string;
  cityName?: string;
  state?: string;
  stateCode?: string;
  countryCode?: string;
  countryName?: string;
  coordsLat?: number;
  coordsLong?: number;
  concertCount: number;
  lastConcertDate?: string;
  artistNames?: string;
}

interface GeoRow {
  countryName: string;
  cityName: string;
}

interface ContinentStatsRow {
  cityCount: number;
  venueCount: number;
  lastConcertDate?: string;
}

interface CountryStatsRow {
  name: string;
  cityCount: number;
  venueCount: number;
  lastConcertDate?: string;
  cityNames?: string;
}

interface CityStatsRow {
  name: string;
  countryCode: string;
  countryName: string;
  venueCount: number;
  lastConcertDate?: string;
  venueNames?: string;
}

interface CountryNameRow {
  countryName: string;
}

export class DatabaseOperations {
  private get db() {
    return databaseManager.getDatabase();
  }

  // Country operations
  async insertCountry(country: DBCountry): Promise<void> {
    await this.db.runAsync('INSERT OR REPLACE INTO countries (code, name) VALUES (?, ?)', [
      country.code,
      country.name || null,
    ]);
  }

  // City operations
  async insertCity(city: DBCity): Promise<void> {
    await this.db.runAsync(
      `INSERT OR REPLACE INTO cities 
       (id, name, state, stateCode, countryCode, coordsLat, coordsLong) 
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        city.id,
        city.name || null,
        city.state || null,
        city.stateCode || null,
        city.countryCode || null,
        city.coordsLat || null,
        city.coordsLong || null,
      ],
    );
  }

  // Artist operations
  // An upsert, not INSERT OR REPLACE: REPLACE deletes the row, so every new concert cleared its
  // artist's photo, color and search stamp, and the photo was searched again (#392). The photo
  // columns are set for a new artist only; an existing one keeps its own. A field the sync leaves
  // out (a cover credit with only mbid and name, say) keeps the stored value (#394).
  async insertArtist(artist: DBArtist): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO artists
       (mbid, tmid, name, sortName, disambiguation, url, imageUrl)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(mbid) DO UPDATE SET
         tmid = COALESCE(excluded.tmid, tmid),
         name = COALESCE(excluded.name, name),
         sortName = COALESCE(excluded.sortName, sortName),
         disambiguation = COALESCE(excluded.disambiguation, disambiguation),
         url = COALESCE(excluded.url, url)`,
      [
        artist.mbid,
        artist.tmid || null,
        artist.name || null,
        artist.sortName || null,
        artist.disambiguation || null,
        artist.url || null,
        artist.imageUrl || null,
      ],
    );
  }

  async updateArtistImageUrl(mbid: string, imageUrl: string): Promise<void> {
    // A new photo needs its color found again.
    await this.db.runAsync(
      `UPDATE artists SET imageUrl = ?, imageColor = NULL, imageSearchedAt = ? WHERE mbid = ?`,
      [imageUrl, Date.now(), mbid],
    );
  }

  /** Forgets the artist's photo, so the next lookup searches for it again. */
  async clearArtistImageUrl(mbid: string): Promise<void> {
    await this.db.runAsync(`UPDATE artists SET imageUrl = NULL, imageColor = NULL WHERE mbid = ?`, [
      mbid,
    ]);
  }

  async getArtistImageColor(mbid: string): Promise<string | null> {
    const row = await this.db.getFirstAsync<{ imageColor: string | null }>(
      `SELECT imageColor FROM artists WHERE mbid = ?`,
      [mbid],
    );
    return row?.imageColor ?? null;
  }

  /** Stores the color of `imageUrl`; skipped if the artist's photo changed meanwhile. */
  async updateArtistImageColor(mbid: string, imageUrl: string, imageColor: string): Promise<void> {
    await this.db.runAsync(`UPDATE artists SET imageColor = ? WHERE mbid = ? AND imageUrl = ?`, [
      imageColor,
      mbid,
      imageUrl,
    ]);
  }

  async getArtistMbidsWithoutImages(): Promise<string[]> {
    const rows = await this.db.getAllAsync<{ mbid: string }>(
      `SELECT mbid FROM artists WHERE mbid != '' AND imageUrl IS NULL`,
    );
    return rows.map((r) => r.mbid);
  }

  /**
   * The song the user saw the artist play most often, leaving out covers and tapes: Deezer finds
   * the artist by it when their name doesn't (#381). Null for an artist with no song of their own.
   */
  async getArtistSignatureSong(mbid: string): Promise<string | null> {
    const row = await this.db.getFirstAsync<{ name: string }>(
      `SELECT MIN(trim(so.name)) AS name FROM songs so
       JOIN sets s ON s.id = so.setId
       JOIN setlists sl ON sl.id = s.setlistId
       WHERE sl.artistMbid = ? AND so.coverArtistMbid IS NULL AND (so.tape IS NULL OR so.tape = 0)
         AND trim(coalesce(so.name, '')) != ''
       GROUP BY lower(trim(so.name))
       ORDER BY COUNT(*) DESC, lower(trim(so.name))
       LIMIT 1`,
      [mbid],
    );
    return row?.name ?? null;
  }

  /** How many artists have a photo, have none ('' = searched, nothing found), or wait for a search. */
  async getArtistPhotoCounts(): Promise<{ withPhoto: number; noPhoto: number; notLooked: number }> {
    const row = await this.db.getFirstAsync<{
      withPhoto: number;
      noPhoto: number;
      notLooked: number;
    }>(
      `SELECT
         COALESCE(SUM(imageUrl IS NOT NULL AND imageUrl != ''), 0) AS withPhoto,
         COALESCE(SUM(imageUrl = ''), 0) AS noPhoto,
         COALESCE(SUM(imageUrl IS NULL), 0) AS notLooked
       FROM artists WHERE mbid != '' AND name IS NOT NULL AND name != ''`,
    );
    return row ?? { withPhoto: 0, noPhoto: 0, notLooked: 0 };
  }

  /**
   * Returns artists whose image was never looked up (or the lookup failed), and artists with no
   * photo whose last search is older than PHOTO_SEARCH_RETRY_MS: Deezer may have one by now, but
   * searching them on every start only spends the quota (#390).
   */
  async getArtistsWithoutImages(now = Date.now()): Promise<{ mbid: string; name: string }[]> {
    const rows = await this.db.getAllAsync<{ mbid: string; name: string }>(
      `SELECT mbid, name FROM artists WHERE mbid != '' AND (imageUrl IS NULL OR
         (imageUrl = '' AND (imageSearchedAt IS NULL OR imageSearchedAt <= ? OR
           -- A stamp in the future (the clock was ahead) would wait until the clock catches up.
           imageSearchedAt > ?)))`,
      [now - PHOTO_SEARCH_RETRY_MS, now],
    );
    return rows.filter((r) => r.name);
  }

  // Venue operations
  async insertVenue(venue: DBVenue): Promise<void> {
    await this.db.runAsync(
      'INSERT OR REPLACE INTO venues (id, name, cityId, url) VALUES (?, ?, ?, ?)',
      [venue.id, venue.name || null, venue.cityId || null, venue.url || null],
    );
  }

  // Venues never searched on Apple Maps whose city has a point to search near.
  async getVenuesToLocate(): Promise<VenueToLocate[]> {
    return this.db.getAllAsync<VenueToLocate>(
      `SELECT v.id, v.name, c.name AS cityName, c.coordsLat AS cityLat, c.coordsLong AS cityLong
       FROM venues v
       JOIN cities c ON c.id = v.cityId
       LEFT JOIN venue_points p ON p.venueId = v.id
       WHERE p.venueId IS NULL
         AND v.name IS NOT NULL AND v.name != ''
         AND c.coordsLat IS NOT NULL AND c.coordsLong IS NOT NULL
       -- Random order: a few venues whose search always fails can't block the rest every sync.
       ORDER BY RANDOM()`,
    );
  }

  async storeVenuePoint(venueId: string, point: VenuePoint): Promise<void> {
    const found = point.status === 'found' ? point : null;
    await this.db.runAsync(
      // Only for a venue still there: "Clear all data" during a search run removes it.
      `INSERT OR REPLACE INTO venue_points (venueId, status, lat, long, matchedName, checkedAt)
       SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM venues WHERE id = ?)`,
      [
        venueId,
        point.status,
        found?.lat ?? null,
        found?.long ?? null,
        found?.matchedName ?? null,
        new Date().toISOString(),
        venueId,
      ],
    );
  }

  async getVenuePoint(venueId: string): Promise<VenuePoint | null> {
    const row = await this.db.getFirstAsync<{
      status: 'found' | 'none';
      lat: number | null;
      long: number | null;
      matchedName: string | null;
    }>(`SELECT status, lat, long, matchedName FROM venue_points WHERE venueId = ?`, [venueId]);
    if (!row) return null;
    if (row.status === 'found' && row.lat !== null && row.long !== null) {
      return { status: 'found', lat: row.lat, long: row.long, matchedName: row.matchedName ?? '' };
    }
    return { status: 'none' };
  }

  // Tour operations
  async insertTour(tour: DBTour): Promise<void> {
    await this.db.runAsync('INSERT OR REPLACE INTO tours (name) VALUES (?)', [tour.name]);
  }

  // Setlist operations
  async insertSetlist(setlist: DBSetlist): Promise<void> {
    await this.db.runAsync(
      `INSERT OR REPLACE INTO setlists 
       (id, versionId, artistMbid, venueId, tourName, eventDate, lastUpdated, lastFmEventId, info, url) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        setlist.id,
        setlist.versionId || null,
        setlist.artistMbid || null,
        setlist.venueId || null,
        setlist.tourName || null,
        setlist.eventDate || null,
        setlist.lastUpdated || null,
        setlist.lastFmEventId || null,
        setlist.info || null,
        setlist.url || null,
      ],
    );
  }

  // Set operations
  async insertSet(set: DBSet): Promise<void> {
    await this.db.runAsync(
      'INSERT OR REPLACE INTO sets (setlistId, name, encore, songOrder) VALUES (?, ?, ?, ?)',
      [set.setlistId, set.name || null, set.encore || null, set.songOrder],
    );
  }

  // Song operations
  async insertSong(song: DBSong): Promise<void> {
    await this.db.runAsync(
      `INSERT OR REPLACE INTO songs 
       (setId, name, tape, info, withArtistMbid, coverArtistMbid, songOrder) 
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        song.setId,
        song.name || null,
        song.tape || null,
        song.info || null,
        song.withArtistMbid || null,
        song.coverArtistMbid || null,
        song.songOrder,
      ],
    );
  }

  // Metadata operations
  async upsertMetadata(key: string, value: string): Promise<void> {
    await this.db.runAsync('INSERT OR REPLACE INTO metadata (key, value) VALUES (?, ?)', [
      key,
      value,
    ]);
  }

  async getMetadata(key: string): Promise<string | null> {
    const result = (await this.db.getFirstAsync('SELECT value FROM metadata WHERE key = ?', [
      key,
    ])) as { value: string } | null;
    return result?.value ?? null;
  }

  async getLastFetchedAt(): Promise<Date | null> {
    const value = await this.getMetadata('lastFetchedAt');
    return value ? new Date(value) : null;
  }

  async updateLastFetchedAt(date: Date = new Date()): Promise<void> {
    await this.upsertMetadata('lastFetchedAt', date.toISOString());
  }

  // Query operations
  async getAllSetlists(): Promise<SetlistWithDetails[]> {
    const result = (await this.db.getAllAsync(`
      SELECT
        sl.*,
        a.mbid as artistMbid,
        a.tmid as artistTmid,
        a.name as artistName,
        a.sortName as artistSortName,
        a.disambiguation as artistDisambiguation,
        a.url as artistUrl,
        v.id as venueId,
        v.name as venueName,
        v.url as venueUrl,
        c.id as cityId,
        c.name as cityName,
        c.state as cityState,
        c.stateCode as cityStateCode,
        c.countryCode as cityCountryCode,
        c.coordsLat as cityCoordsLat,
        c.coordsLong as cityCoordsLong,
        co.code as countryCode,
        co.name as countryName,
        t.name as tourName
      FROM setlists sl
      LEFT JOIN artists a ON sl.artistMbid = a.mbid
      LEFT JOIN venues v ON sl.venueId = v.id
      LEFT JOIN cities c ON v.cityId = c.id
      LEFT JOIN countries co ON c.countryCode = co.code
      LEFT JOIN tours t ON sl.tourName = t.name
      ORDER BY sl.eventDate DESC
    `)) as SetlistJoinRow[];

    return result.map(
      (row) =>
        ({
          id: row.id,
          versionId: row.versionId,
          artistMbid: row.artistMbid,
          venueId: row.venueId,
          tourName: row.tourName,
          eventDate: row.eventDate,
          lastUpdated: row.lastUpdated,
          lastFmEventId: row.lastFmEventId,
          info: row.info,
          url: row.url,
          artist: row.artistMbid
            ? {
                mbid: row.artistMbid,
                tmid: row.artistTmid,
                name: row.artistName,
                sortName: row.artistSortName,
                disambiguation: row.artistDisambiguation,
                url: row.artistUrl,
              }
            : undefined,
          venue: row.venueId
            ? {
                id: row.venueId,
                name: row.venueName,
                cityId: row.cityId,
                url: row.venueUrl,
              }
            : undefined,
          city: row.cityId
            ? {
                id: row.cityId,
                name: row.cityName,
                state: row.cityState,
                stateCode: row.cityStateCode,
                countryCode: row.cityCountryCode,
                coordsLat: row.cityCoordsLat,
                coordsLong: row.cityCoordsLong,
              }
            : undefined,
          country: row.countryCode
            ? {
                code: row.countryCode,
                name: row.countryName,
              }
            : undefined,
          tour: row.tourName
            ? {
                name: row.tourName,
              }
            : undefined,
        }) as SetlistWithDetails,
    );
  }

  async getSetlistById(id: string): Promise<SetlistWithDetails | null> {
    const result = (await this.db.getFirstAsync(
      `
      SELECT
        sl.*,
        a.mbid as artistMbid,
        a.name as artistName,
        a.sortName as artistSortName,
        a.disambiguation as artistDisambiguation,
        a.url as artistUrl,
        v.id as venueId,
        v.name as venueName,
        v.url as venueUrl,
        c.id as cityId,
        c.name as cityName,
        c.state as cityState,
        c.stateCode as cityStateCode,
        c.countryCode as cityCountryCode,
        co.code as countryCode,
        co.name as countryName,
        t.name as tourName
      FROM setlists sl
      LEFT JOIN artists a ON sl.artistMbid = a.mbid
      LEFT JOIN venues v ON sl.venueId = v.id
      LEFT JOIN cities c ON v.cityId = c.id
      LEFT JOIN countries co ON c.countryCode = co.code
      LEFT JOIN tours t ON sl.tourName = t.name
      WHERE sl.id = ?
    `,
      [id],
    )) as SetlistJoinRow | null;

    if (!result) return null;

    // Get sets and songs for this setlist
    const sets = await this.getSetsForSetlist(id);

    // Transform the flat result into the proper structure
    return {
      id: result.id,
      versionId: result.versionId,
      artistMbid: result.artistMbid,
      venueId: result.venueId,
      tourName: result.tourName,
      eventDate: result.eventDate,
      lastUpdated: result.lastUpdated,
      lastFmEventId: result.lastFmEventId,
      info: result.info,
      url: result.url,
      artist: result.artistMbid
        ? {
            mbid: result.artistMbid,
            name: result.artistName,
            sortName: result.artistSortName,
            disambiguation: result.artistDisambiguation,
            url: result.artistUrl,
          }
        : undefined,
      venue: result.venueId
        ? {
            id: result.venueId,
            name: result.venueName,
            cityId: result.cityId,
            url: result.venueUrl,
          }
        : undefined,
      city: result.cityId
        ? {
            id: result.cityId,
            name: result.cityName,
            state: result.cityState,
            stateCode: result.cityStateCode,
            countryCode: result.cityCountryCode,
            coordsLat: result.coordsLat,
            coordsLong: result.coordsLong,
          }
        : undefined,
      country: result.countryCode
        ? {
            code: result.countryCode,
            name: result.countryName,
          }
        : undefined,
      tour: result.tourName
        ? {
            name: result.tourName,
          }
        : undefined,
      sets: sets,
    } as SetlistWithDetails;
  }

  async getSetsForSetlist(setlistId: string, includeSongs = true): Promise<SetWithSongs[]> {
    if (!includeSongs) {
      return (await this.db.getAllAsync('SELECT * FROM sets WHERE setlistId = ? ORDER BY id', [
        setlistId,
      ])) as SetWithSongs[];
    }

    const rows = (await this.db.getAllAsync(
      `
      SELECT
        st.id       AS setId,
        st.setlistId,
        st.name     AS setName,
        st.encore,
        st.songOrder AS setSongOrder,
        s.id        AS songId,
        s.name      AS songName,
        s.tape,
        s.info      AS songInfo,
        s.withArtistMbid,
        s.coverArtistMbid,
        s.songOrder AS songSongOrder,
        s.setId     AS songSetId,
        wa.name     AS withArtistName,
        ca.name     AS coverArtistName
      FROM sets st
      LEFT JOIN songs s ON s.setId = st.id
      LEFT JOIN artists wa ON s.withArtistMbid = wa.mbid
      LEFT JOIN artists ca ON s.coverArtistMbid = ca.mbid
      WHERE st.setlistId = ?
      ORDER BY st.id, s.songOrder
    `,
      [setlistId],
    )) as SetSongJoinRow[];

    const setsMap = new Map<number, SetWithSongs>();

    for (const row of rows) {
      if (!setsMap.has(row.setId)) {
        setsMap.set(row.setId, {
          id: row.setId,
          setlistId: row.setlistId,
          name: row.setName,
          encore: row.encore,
          songOrder: row.setSongOrder,
          songs: [],
        });
      }

      if (row.songId != null) {
        const currentSet = setsMap.get(row.setId);
        currentSet?.songs?.push({
          id: row.songId,
          setId: row.songSetId ?? 0,
          name: row.songName,
          tape: row.tape,
          info: row.songInfo,
          withArtistMbid: row.withArtistMbid,
          coverArtistMbid: row.coverArtistMbid,
          withArtist: row.withArtistMbid
            ? { mbid: row.withArtistMbid, name: row.withArtistName }
            : undefined,
          coverArtist: row.coverArtistMbid
            ? { mbid: row.coverArtistMbid, name: row.coverArtistName }
            : undefined,
          songOrder: row.songSongOrder ?? 0,
        });
      }
    }

    return Array.from(setsMap.values());
  }

  // For each song of this concert: at how many of my concerts by the same artist I heard it,
  // up to and including this one (later shows don't count: it reads as "the Nth time").
  // A song stored without a position has no key to show a count under, so it is left out
  // (as 0 it would take the place of the set's first song).
  async getSongPlayCounts(
    setlistId: string,
  ): Promise<{ setId: number; songOrder: number; plays: number }[]> {
    return this.db.getAllAsync(
      `
      SELECT s.setId, s.songOrder, COUNT(DISTINCT sl2.id) AS plays
      FROM songs s
      JOIN sets st ON st.id = s.setId
      JOIN setlists sl ON sl.id = st.setlistId
      -- Only shows up to and including this one, so the count reads as "the Nth time" that night.
      -- eventDate is dd-MM-yyyy, so compare it rebuilt as yyyy-MM-dd; two shows on the same day
      -- (a festival double set) go by id. The show itself always counts, also with no date.
      JOIN setlists sl2 ON sl2.artistMbid = sl.artistMbid
        AND (sl2.id = sl.id
          OR ${SORTABLE_DATE('sl2')} < ${SORTABLE_DATE('sl')}
          OR (${SORTABLE_DATE('sl2')} = ${SORTABLE_DATE('sl')} AND sl2.id <= sl.id))
      JOIN sets st2 ON st2.setlistId = sl2.id
      JOIN songs s2 ON s2.setId = st2.id AND s2.name = s.name
      WHERE sl.id = ? AND s.songOrder IS NOT NULL
      GROUP BY s.id
    `,
      [setlistId],
    );
  }

  // How many concerts the app holds, to compare with setlist.fm's total during a sync.
  async getSetlistCount(): Promise<number> {
    const row = await this.db.getFirstAsync<CountRow>('SELECT COUNT(*) as count FROM setlists');
    return row?.count ?? 0;
  }

  // Get statistics
  async getDatabaseCounts(): Promise<{
    totalSetlists: number;
    totalArtists: number;
    totalVenues: number;
    totalSongs: number;
  }> {
    const [setlists, artists, venues, songs] = await Promise.all([
      this.db.getFirstAsync('SELECT COUNT(*) as count FROM setlists'),
      this.db.getFirstAsync('SELECT COUNT(*) as count FROM artists'),
      this.db.getFirstAsync('SELECT COUNT(*) as count FROM venues'),
      this.db.getFirstAsync('SELECT COUNT(*) as count FROM songs'),
    ]);

    return {
      totalSetlists: (setlists as CountRow | null)?.count || 0,
      totalArtists: (artists as CountRow | null)?.count || 0,
      totalVenues: (venues as CountRow | null)?.count || 0,
      totalSongs: (songs as CountRow | null)?.count || 0,
    };
  }

  async getDashboardStats(): Promise<{
    totalConcerts: number;
    totalArtists: number;
    totalVenues: number;
    totalCountries: number;
    topArtist: { mbid: string; name: string; count: number } | null;
    topVenue: { id: string; name: string; cityName: string; count: number } | null;
    firstConcert: {
      setlistId: string;
      artistName: string;
      eventDate: string;
      artistMbid: string | null;
      artistImageUrl: string | null;
      venueId: string | null;
    } | null;
    lastConcert: {
      setlistId: string;
      artistName: string;
      eventDate: string;
      artistMbid: string | null;
      artistImageUrl: string | null;
      venueId: string | null;
    } | null;
    concertsByYear: { year: string; count: number }[];
  }> {
    const [counts, topArtist, topVenue, firstConcert, lastConcert, byYear] = await Promise.all([
      this.db.getFirstAsync(`
        SELECT
          (SELECT COUNT(*) FROM setlists) as concerts,
          (SELECT COUNT(DISTINCT artistMbid) FROM setlists) as artists,
          (SELECT COUNT(DISTINCT venueId) FROM setlists) as venues,
          (SELECT COUNT(DISTINCT co.code) FROM setlists sl
           INNER JOIN venues v ON sl.venueId = v.id
           INNER JOIN cities c ON v.cityId = c.id
           INNER JOIN countries co ON c.countryCode = co.code) as countries
      `) as Promise<DashboardCountsRow | null>,
      this.db.getFirstAsync(`
        SELECT a.mbid, a.name, COUNT(*) as count
        FROM setlists sl
        INNER JOIN artists a ON sl.artistMbid = a.mbid
        GROUP BY sl.artistMbid
        ORDER BY count DESC
        LIMIT 1
      `) as Promise<TopArtistRow | null>,
      this.db.getFirstAsync(`
        SELECT v.id, v.name, c.name as cityName, COUNT(*) as count
        FROM setlists sl
        INNER JOIN venues v ON sl.venueId = v.id
        LEFT JOIN cities c ON v.cityId = c.id
        GROUP BY sl.venueId
        ORDER BY count DESC
        LIMIT 1
      `) as Promise<TopVenueRow | null>,
      this.db.getFirstAsync(`
        SELECT sl.id as setlistId, a.name as artistName, sl.eventDate,
               a.mbid as artistMbid, a.imageUrl as artistImageUrl, sl.venueId as venueId
        FROM setlists sl
        LEFT JOIN artists a ON sl.artistMbid = a.mbid
        ORDER BY substr(sl.eventDate, 7, 4) || substr(sl.eventDate, 4, 2) || substr(sl.eventDate, 1, 2) ASC
        LIMIT 1
      `) as Promise<ConcertDateRow | null>,
      this.db.getFirstAsync(`
        SELECT sl.id as setlistId, a.name as artistName, sl.eventDate,
               a.mbid as artistMbid, a.imageUrl as artistImageUrl, sl.venueId as venueId
        FROM setlists sl
        LEFT JOIN artists a ON sl.artistMbid = a.mbid
        ORDER BY substr(sl.eventDate, 7, 4) || substr(sl.eventDate, 4, 2) || substr(sl.eventDate, 1, 2) DESC
        LIMIT 1
      `) as Promise<ConcertDateRow | null>,
      this.db.getAllAsync(`
        SELECT substr(eventDate, 7, 4) as year, COUNT(*) as count
        FROM setlists
        GROUP BY year
        ORDER BY year ASC
      `) as Promise<YearCountRow[]>,
    ]);

    return {
      totalConcerts: counts?.concerts || 0,
      totalArtists: counts?.artists || 0,
      totalVenues: counts?.venues || 0,
      totalCountries: counts?.countries || 0,
      topArtist: topArtist?.name
        ? { mbid: topArtist.mbid, name: topArtist.name, count: topArtist.count }
        : null,
      topVenue: topVenue?.name
        ? {
            id: topVenue.id,
            name: topVenue.name,
            cityName: topVenue.cityName,
            count: topVenue.count,
          }
        : null,
      firstConcert: firstConcert?.eventDate
        ? {
            setlistId: firstConcert.setlistId,
            artistName: firstConcert.artistName,
            eventDate: firstConcert.eventDate,
            artistMbid: firstConcert.artistMbid ?? null,
            artistImageUrl: firstConcert.artistImageUrl ?? null,
            venueId: firstConcert.venueId ?? null,
          }
        : null,
      lastConcert: lastConcert?.eventDate
        ? {
            setlistId: lastConcert.setlistId,
            artistName: lastConcert.artistName,
            eventDate: lastConcert.eventDate,
            artistMbid: lastConcert.artistMbid ?? null,
            artistImageUrl: lastConcert.artistImageUrl ?? null,
            venueId: lastConcert.venueId ?? null,
          }
        : null,
      concertsByYear: byYear.map((row) => ({ year: row.year, count: row.count })),
    };
  }

  // The first and the last show of each year, keyed by year. A year with one show has the same
  // show at both ends. Ties on one day go by setlist id, so the pick is stable.
  async getYearEndConcerts(): Promise<
    Record<string, { first: YearEndConcert; last: YearEndConcert }>
  > {
    const ISO = `substr(sl.eventDate, 7, 4) || substr(sl.eventDate, 4, 2) || substr(sl.eventDate, 1, 2)`;
    const rows = (await this.db.getAllAsync(`
      WITH ranked AS (
        SELECT sl.id AS setlistId, a.name AS artistName, sl.eventDate,
               a.mbid AS artistMbid, a.imageUrl AS artistImageUrl, sl.venueId AS venueId,
               substr(sl.eventDate, 7, 4) AS year,
               ROW_NUMBER() OVER (PARTITION BY substr(sl.eventDate, 7, 4) ORDER BY ${ISO} ASC, sl.id ASC) AS fromStart,
               ROW_NUMBER() OVER (PARTITION BY substr(sl.eventDate, 7, 4) ORDER BY ${ISO} DESC, sl.id DESC) AS fromEnd
        FROM setlists sl
        LEFT JOIN artists a ON sl.artistMbid = a.mbid
      )
      SELECT * FROM ranked WHERE fromStart = 1 OR fromEnd = 1
    `)) as Array<YearEndConcert & { year: string; fromStart: number; fromEnd: number }>;
    const byYear: Record<string, { first: YearEndConcert; last: YearEndConcert }> = {};
    for (const { year, fromStart, fromEnd, ...row } of rows) {
      const concert: YearEndConcert = {
        setlistId: row.setlistId,
        artistName: row.artistName,
        eventDate: row.eventDate,
        artistMbid: row.artistMbid ?? null,
        artistImageUrl: row.artistImageUrl ?? null,
        venueId: row.venueId ?? null,
      };
      const ends = (byYear[year] ??= { first: concert, last: concert });
      if (fromStart === 1) ends.first = concert;
      if (fromEnd === 1) ends.last = concert;
    }
    return byYear;
  }

  // Per-year summary: shows, unique countries, unique cities, peak month
  async getYearSummaries(): Promise<
    {
      year: string;
      shows: number;
      countries: number;
      cities: number;
      peakMonth: number;
      peakMonthCount: number;
    }[]
  > {
    const rows = (await this.db.getAllAsync(`
      SELECT
        substr(sl.eventDate, 7, 4)  AS year,
        COUNT(*)                    AS shows,
        COUNT(DISTINCT co.code)     AS countries,
        COUNT(DISTINCT c.id)        AS cities
      FROM setlists sl
      INNER JOIN venues v  ON sl.venueId  = v.id
      INNER JOIN cities c  ON v.cityId    = c.id
      INNER JOIN countries co ON c.countryCode = co.code
      GROUP BY year
      ORDER BY year DESC
    `)) as { year: string; shows: number; countries: number; cities: number }[];

    const monthly = (await this.db.getAllAsync(`
      SELECT
        substr(eventDate, 7, 4)              AS year,
        CAST(substr(eventDate, 4, 2) AS INTEGER) AS month,
        COUNT(*)                             AS cnt
      FROM setlists
      GROUP BY year, month
    `)) as { year: string; month: number; cnt: number }[];

    // Find peak month per year
    const peakByYear: Record<string, { month: number; cnt: number }> = {};
    for (const row of monthly) {
      const cur = peakByYear[row.year];
      if (!cur || row.cnt > cur.cnt) peakByYear[row.year] = { month: row.month, cnt: row.cnt };
    }

    return rows.map((r) => ({
      year: r.year,
      shows: r.shows,
      countries: r.countries,
      cities: r.cities,
      peakMonth: peakByYear[r.year]?.month ?? 0,
      peakMonthCount: peakByYear[r.year]?.cnt ?? 0,
    }));
  }

  async getConcertsByYearMonth(): Promise<{ year: string; month: number; count: number }[]> {
    const rows = await this.db.getAllAsync(`
      SELECT
        substr(eventDate, 7, 4)              AS year,
        CAST(substr(eventDate, 4, 2) AS INTEGER) AS month,
        COUNT(*)                             AS count
      FROM setlists
      GROUP BY year, month
      ORDER BY year ASC, month ASC
    `);
    return rows as { year: string; month: number; count: number }[];
  }

  // Find a past concert that happened around this date in a previous year: the first of
  // getOnThisDayConcerts. `on` is today by default; the home screen widget asks for the days ahead.
  async getOnThisDayConcert(on: Date = new Date()) {
    const matches = await this.getOnThisDayConcerts(on);
    return matches.length > 0 ? matches[0] : null;
  }

  // Every past concert around this date in a previous year, most recent first.
  async getOnThisDayConcerts(on: Date = new Date()): Promise<
    {
      setlistId: string;
      artistName: string;
      eventDate: string;
      venueName: string;
      yearsAgo: number;
      // On today's date (after Feb 29 → Feb 28), not just near it: "On this day", not "Around
      // this date".
      exactDay: boolean;
      artistMbid: string | null;
      artistImageUrl: string | null;
      venueId: string | null;
      // Only the widget reads these (the Dashboard's year-scoped query has none).
      cityName?: string | null;
      tourName?: string | null;
    }[]
  > {
    const now = on;
    const currentYear = now.getFullYear();
    // DD-MM format for the current date
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');

    // Find concerts within ±7 days of today's month/day in any previous year.
    // We compute the day difference using SQLite date functions:
    // 1. Build a comparable date from the eventDate (DD-MM-YYYY) as YYYY-MM-DD
    // 2. Build a reference date with today's month/day in the concert's year, the year before
    //    and the year after, so the window wraps over New Year (Dec 28 finds a Jan 2 concert)
    // 3. Compute the absolute day difference; at most one of the three is within the window
    // 4. Keep anniversaries before this year, most recent concert first
    const ANNIVERSARY_YEAR = 'CAST(substr(sl.eventDate, 7, 4) AS INTEGER) + offsets.yearOffset';
    const rows = (await this.db.getAllAsync(
      `
      SELECT setlistId, artistName, eventDate, venueName, dayDiff, anniversaryYear, artistMbid, artistImageUrl, venueId, cityName, tourName FROM (
        SELECT
          sl.id as setlistId,
          a.name as artistName,
          sl.eventDate,
          v.name as venueName,
          a.mbid as artistMbid,
          sl.venueId as venueId,
          a.imageUrl as artistImageUrl,
          c.name as cityName,
          sl.tourName,
          ${ANNIVERSARY_YEAR} as anniversaryYear,
          ${EVENT_JULIAN_DAY} as eventDay,
          ABS(${EVENT_JULIAN_DAY} - ${anniversaryJulianDay(ANNIVERSARY_YEAR)}) as dayDiff
        FROM setlists sl
        CROSS JOIN (SELECT -1 AS yearOffset UNION ALL SELECT 0 UNION ALL SELECT 1) offsets
        LEFT JOIN artists a ON sl.artistMbid = a.mbid
        LEFT JOIN venues v ON sl.venueId = v.id
        LEFT JOIN cities c ON v.cityId = c.id
      )
      WHERE dayDiff <= 7 AND anniversaryYear < ?3
      ORDER BY eventDay DESC, setlistId
      `,
      [mm, dd, currentYear],
    )) as OnThisDayRow[];

    return rows
      .filter((row) => row.eventDate)
      .map((result) => ({
        setlistId: result.setlistId,
        artistName: result.artistName,
        eventDate: result.eventDate,
        venueName: result.venueName,
        // Counted from the anniversary, not the concert: a Jan 2 concert seen on Dec 28 is
        // nearly a year further back than its year says.
        yearsAgo: currentYear - (result.anniversaryYear ?? currentYear),
        exactDay: result.dayDiff === 0,
        artistMbid: result.artistMbid ?? null,
        artistImageUrl: result.artistImageUrl ?? null,
        venueId: result.venueId ?? null,
        cityName: result.cityName ?? null,
        tourName: result.tourName ?? null,
      }));
  }

  // Same as getOnThisDayConcert but scoped to a specific year (for tablet panel OTD).
  async getOnThisDayConcertForYear(year: string): Promise<{
    setlistId: string;
    artistName: string;
    eventDate: string;
    venueName: string;
    yearsAgo: number;
    exactDay: boolean;
    artistMbid: string | null;
    artistImageUrl: string | null;
    venueId: string | null;
  } | null> {
    const now = new Date();
    const currentYear = now.getFullYear();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');

    const result = (await this.db.getFirstAsync(
      `
      SELECT setlistId, artistName, eventDate, venueName, dayDiff, artistMbid, artistImageUrl, venueId FROM (
        SELECT
          sl.id as setlistId,
          a.name as artistName,
          sl.eventDate,
          v.name as venueName,
          a.mbid as artistMbid,
          sl.venueId as venueId,
          a.imageUrl as artistImageUrl,
          ABS(${EVENT_JULIAN_DAY} - ${anniversaryJulianDay('CAST(substr(sl.eventDate, 7, 4) AS INTEGER)')}) as dayDiff
        FROM setlists sl
        LEFT JOIN artists a ON sl.artistMbid = a.mbid
        LEFT JOIN venues v ON sl.venueId = v.id
        WHERE substr(sl.eventDate, 7, 4) = ?3
      )
      WHERE dayDiff <= 7
      ORDER BY dayDiff ASC
      LIMIT 1
      `,
      [mm, dd, year],
    )) as OnThisDayRow | null;

    if (!result?.eventDate) return null;

    const eventYear = parseInt(result.eventDate.substring(6, 10), 10);
    return {
      setlistId: result.setlistId,
      artistName: result.artistName,
      eventDate: result.eventDate,
      venueName: result.venueName,
      yearsAgo: currentYear - eventYear,
      exactDay: result.dayDiff === 0,
      artistMbid: result.artistMbid ?? null,
      artistImageUrl: result.artistImageUrl ?? null,
      venueId: result.venueId ?? null,
    };
  }

  // Get all artists with their concert counts and stats
  async getArtistsWithStats(): Promise<
    {
      mbid: string;
      name: string;
      sortName?: string;
      disambiguation?: string;
      url?: string;
      imageUrl?: string;
      concertCount: number;
      lastConcertDate?: string;
      venues: string[];
    }[]
  > {
    // First get basic artist stats
    const result = (await this.db.getAllAsync(`
      SELECT
        a.mbid,
        a.name,
        a.sortName,
        a.disambiguation,
        a.url,
        a.imageUrl,
        COUNT(DISTINCT sl.eventDate || '|' || sl.venueId) as concertCount,
        GROUP_CONCAT(DISTINCT v.name) as venueNames
      FROM artists a
      INNER JOIN setlists sl ON a.mbid = sl.artistMbid
      LEFT JOIN venues v ON sl.venueId = v.id
      GROUP BY a.mbid, a.name, a.sortName, a.disambiguation, a.url, a.imageUrl
      HAVING COUNT(DISTINCT sl.eventDate || '|' || sl.venueId) > 0
      ORDER BY a.name COLLATE NOCASE
    `)) as ArtistStatsRow[];

    // Then get the last concert date for each artist separately
    const artistsWithLastDates = await Promise.all(
      result.map(async (artist) => {
        const lastConcertResult = (await this.db.getFirstAsync(
          "SELECT eventDate FROM setlists WHERE artistMbid = ? ORDER BY substr(eventDate, 7, 4) || '-' || substr(eventDate, 4, 2) || '-' || substr(eventDate, 1, 2) DESC LIMIT 1",
          [artist.mbid],
        )) as EventDateRow | null;

        return {
          ...artist,
          lastConcertDate: lastConcertResult?.eventDate ?? undefined,
        };
      }),
    );

    return artistsWithLastDates.map((row) => ({
      mbid: row.mbid,
      name: row.name || 'Unknown Artist',
      sortName: row.sortName,
      disambiguation: row.disambiguation,
      url: row.url,
      imageUrl: row.imageUrl || undefined,
      concertCount: row.concertCount || 0,
      lastConcertDate: row.lastConcertDate,
      venues: row.venueNames ? row.venueNames.split(',') : [],
    }));
  }

  // One map pin per city: setlist.fm gives coordinates per city, not per venue, so every venue
  // in a city shares its point. Grouped by the city row, not its name: Portland, Oregon and
  // Portland, Maine are two pins. A city without coordinates has no pin.
  async getCityMapPins(): Promise<CityMapPin[]> {
    return this.db.getAllAsync<CityMapPin>(`
      SELECT
        c.id AS id,
        c.name AS city,
        co.name AS country,
        c.coordsLat AS latitude,
        c.coordsLong AS longitude,
        COUNT(DISTINCT sl.id) AS concertCount
      FROM setlists sl
      INNER JOIN venues v ON sl.venueId = v.id
      INNER JOIN cities c ON v.cityId = c.id
      INNER JOIN countries co ON c.countryCode = co.code
      WHERE c.name IS NOT NULL AND co.name IS NOT NULL
        AND c.coordsLat IS NOT NULL AND c.coordsLong IS NOT NULL
      GROUP BY c.id
      ORDER BY concertCount DESC, c.name
    `);
  }

  // One map pin per city where the artist played, with the years of those concerts. Grouped by
  // the city row, as on the cities map; a city without coordinates has no pin. eventDate is
  // dd-MM-yyyy, so the year is its last four characters.
  async getArtistCityMapPins(artistMbid: string): Promise<ArtistCityMapPin[]> {
    return this.db.getAllAsync<ArtistCityMapPin>(
      `
      SELECT
        c.id AS id,
        c.name AS city,
        c.coordsLat AS latitude,
        c.coordsLong AS longitude,
        GROUP_CONCAT(DISTINCT substr(sl.eventDate, 7, 4)) AS years,
        COUNT(DISTINCT sl.id) AS concertCount
      FROM setlists sl
      INNER JOIN venues v ON sl.venueId = v.id
      INNER JOIN cities c ON v.cityId = c.id
      WHERE sl.artistMbid = ? AND c.name IS NOT NULL
        AND c.coordsLat IS NOT NULL AND c.coordsLong IS NOT NULL
      GROUP BY c.id
      ORDER BY concertCount DESC, c.name
    `,
      [artistMbid],
    );
  }

  // One map pin per country, on the point of its busiest city (setlist.fm has no country
  // coordinates). The count is every concert in the country, also those in a city without
  // coordinates; a country with no city to stand on has no pin.
  async getCountryMapPins(): Promise<CountryMapPin[]> {
    return this.db.getAllAsync<CountryMapPin>(`
      WITH per_city AS (
        SELECT
          co.code AS code,
          co.name AS country,
          c.id AS cityId,
          c.name AS city,
          c.coordsLat AS latitude,
          c.coordsLong AS longitude,
          COUNT(DISTINCT sl.id) AS concerts
        FROM setlists sl
        INNER JOIN venues v ON sl.venueId = v.id
        INNER JOIN cities c ON v.cityId = c.id
        INNER JOIN countries co ON c.countryCode = co.code
        WHERE co.name IS NOT NULL AND c.name IS NOT NULL
        GROUP BY co.code, c.id
      ),
      totals AS (
        SELECT code, SUM(concerts) AS concertCount FROM per_city GROUP BY code
      ),
      anchors AS (
        SELECT
          code,
          country,
          latitude,
          longitude,
          ROW_NUMBER() OVER (
            PARTITION BY code ORDER BY concerts DESC, city, cityId
          ) AS rank
        FROM per_city
        WHERE latitude IS NOT NULL AND longitude IS NOT NULL
      )
      SELECT a.code, a.country, a.latitude, a.longitude, t.concertCount
      FROM anchors a
      INNER JOIN totals t ON t.code = a.code
      WHERE a.rank = 1
      ORDER BY t.concertCount DESC, a.country
    `);
  }

  // Get all venues with their concert counts and stats
  async getVenuesWithStats(): Promise<
    {
      id: string;
      name: string;
      url?: string;
      cityId?: string;
      cityName?: string;
      state?: string;
      stateCode?: string;
      countryCode?: string;
      countryName?: string;
      coordsLat?: number;
      coordsLong?: number;
      concertCount: number;
      lastConcertDate?: string;
      artists: string[];
    }[]
  > {
    const result = (await this.db.getAllAsync(`
      SELECT
        v.id,
        v.name,
        v.url,
        c.id as cityId,
        c.name as cityName,
        c.state,
        c.stateCode,
        c.countryCode,
        co.name as countryName,
        c.coordsLat,
        c.coordsLong,
        COUNT(DISTINCT sl.eventDate) as concertCount,
        (SELECT sl2.eventDate FROM setlists sl2 WHERE sl2.venueId = v.id ORDER BY substr(sl2.eventDate, 7, 4) || '-' || substr(sl2.eventDate, 4, 2) || '-' || substr(sl2.eventDate, 1, 2) DESC LIMIT 1) as lastConcertDate,
        GROUP_CONCAT(DISTINCT a.name) as artistNames
      FROM venues v
      INNER JOIN setlists sl ON v.id = sl.venueId
      LEFT JOIN cities c ON v.cityId = c.id
      LEFT JOIN countries co ON c.countryCode = co.code
      LEFT JOIN artists a ON sl.artistMbid = a.mbid
      GROUP BY v.id, v.name, v.url, c.id, c.name, c.state, c.stateCode, c.countryCode, co.name, c.coordsLat, c.coordsLong
      HAVING COUNT(DISTINCT sl.eventDate) > 0
      ORDER BY v.name COLLATE NOCASE
    `)) as VenueStatsRow[];

    return result.map((row) => ({
      id: row.id,
      name: row.name || 'Unknown Venue',
      url: row.url,
      cityId: row.cityId,
      cityName: row.cityName,
      state: row.state,
      stateCode: row.stateCode,
      countryCode: row.countryCode,
      countryName: row.countryName,
      coordsLat: row.coordsLat,
      coordsLong: row.coordsLong,
      concertCount: row.concertCount || 0,
      lastConcertDate: row.lastConcertDate,
      artists: row.artistNames ? row.artistNames.split(',') : [],
    }));
  }

  // Get setlists by specific artist
  async getSetlistsByArtist(artistMbid: string): Promise<SetlistWithDetails[]> {
    const result = (await this.db.getAllAsync(
      `
      SELECT 
        sl.*,
        a.mbid as artistMbid,
        a.name as artistName,
        a.sortName as artistSortName,
        a.disambiguation as artistDisambiguation,
        a.url as artistUrl,
        v.id as venueId,
        v.name as venueName,
        v.url as venueUrl,
        c.id as cityId,
        c.name as cityName,
        c.state as cityState,
        c.stateCode as cityStateCode,
        c.countryCode as cityCountryCode,
        co.code as countryCode,
        co.name as countryName,
        t.name as tourName
      FROM setlists sl
      LEFT JOIN artists a ON sl.artistMbid = a.mbid
      LEFT JOIN venues v ON sl.venueId = v.id
      LEFT JOIN cities c ON v.cityId = c.id
      LEFT JOIN countries co ON c.countryCode = co.code
      LEFT JOIN tours t ON sl.tourName = t.name
      WHERE sl.artistMbid = ?
    `,
      [artistMbid],
    )) as SetlistJoinRow[];

    return result.map(
      (row) =>
        ({
          id: row.id,
          versionId: row.versionId,
          artistMbid: row.artistMbid,
          venueId: row.venueId,
          tourName: row.tourName,
          eventDate: row.eventDate,
          lastUpdated: row.lastUpdated,
          lastFmEventId: row.lastFmEventId,
          info: row.info,
          url: row.url,
          artist: row.artistMbid
            ? {
                mbid: row.artistMbid,
                name: row.artistName,
                sortName: row.artistSortName,
                disambiguation: row.artistDisambiguation,
                url: row.artistUrl,
              }
            : undefined,
          venue: row.venueId
            ? {
                id: row.venueId,
                name: row.venueName,
                cityId: row.cityId,
                url: row.venueUrl,
              }
            : undefined,
          city: row.cityId
            ? {
                id: row.cityId,
                name: row.cityName,
                state: row.cityState,
                stateCode: row.cityStateCode,
                countryCode: row.cityCountryCode,
                coordsLat: row.coordsLat,
                coordsLong: row.coordsLong,
              }
            : undefined,
          country: row.countryCode
            ? {
                code: row.countryCode,
                name: row.countryName,
              }
            : undefined,
          tour: row.tourName
            ? {
                name: row.tourName,
              }
            : undefined,
        }) as SetlistWithDetails,
    );
  }

  // Get setlists by specific venue
  async getSetlistsByVenue(venueId: string): Promise<SetlistWithDetails[]> {
    const result = (await this.db.getAllAsync(
      `
      SELECT 
        sl.*,
        a.mbid as artistMbid,
        a.name as artistName,
        a.sortName as artistSortName,
        a.disambiguation as artistDisambiguation,
        a.url as artistUrl,
        v.id as venueId,
        v.name as venueName,
        v.url as venueUrl,
        c.id as cityId,
        c.name as cityName,
        c.state as cityState,
        c.stateCode as cityStateCode,
        c.countryCode as cityCountryCode,
        co.code as countryCode,
        co.name as countryName,
        t.name as tourName
      FROM setlists sl
      LEFT JOIN artists a ON sl.artistMbid = a.mbid
      LEFT JOIN venues v ON sl.venueId = v.id
      LEFT JOIN cities c ON v.cityId = c.id
      LEFT JOIN countries co ON c.countryCode = co.code
      LEFT JOIN tours t ON sl.tourName = t.name
      WHERE sl.venueId = ?
    `,
      [venueId],
    )) as SetlistJoinRow[];

    return result.map(
      (row) =>
        ({
          id: row.id,
          versionId: row.versionId,
          artistMbid: row.artistMbid,
          venueId: row.venueId,
          tourName: row.tourName,
          eventDate: row.eventDate,
          lastUpdated: row.lastUpdated,
          lastFmEventId: row.lastFmEventId,
          info: row.info,
          url: row.url,
          artist: row.artistMbid
            ? {
                mbid: row.artistMbid,
                name: row.artistName,
                sortName: row.artistSortName,
                disambiguation: row.artistDisambiguation,
                url: row.artistUrl,
              }
            : undefined,
          venue: row.venueId
            ? {
                id: row.venueId,
                name: row.venueName,
                cityId: row.cityId,
                url: row.venueUrl,
              }
            : undefined,
          city: row.cityId
            ? {
                id: row.cityId,
                name: row.cityName,
                state: row.cityState,
                stateCode: row.cityStateCode,
                countryCode: row.cityCountryCode,
                coordsLat: row.coordsLat,
                coordsLong: row.coordsLong,
              }
            : undefined,
          country: row.countryCode
            ? {
                code: row.countryCode,
                name: row.countryName,
              }
            : undefined,
          tour: row.tourName
            ? {
                name: row.tourName,
              }
            : undefined,
        }) as SetlistWithDetails,
    );
  }

  async getSetlistsByYear(
    year: string,
    limit = 5,
  ): Promise<
    Array<{
      setlistId: string;
      artistName: string;
      artistMbid: string | null;
      artistImageUrl: string | null;
      eventDate: string;
      venueName: string | null;
    }>
  > {
    const ISO = `substr(eventDate,7,4)||'-'||substr(eventDate,4,2)||'-'||substr(eventDate,1,2)`;
    const rows = (await this.db.getAllAsync(
      `SELECT sl.id AS setlistId, a.name AS artistName, a.mbid AS artistMbid,
              a.imageUrl AS artistImageUrl, sl.eventDate, v.name AS venueName
       FROM setlists sl
       LEFT JOIN artists a ON sl.artistMbid = a.mbid
       LEFT JOIN venues v ON sl.venueId = v.id
       WHERE substr(sl.eventDate, 7, 4) = ?
       ORDER BY ${ISO} DESC
       LIMIT ?`,
      [year, limit],
    )) as Array<{
      setlistId: string;
      artistName?: string;
      artistMbid?: string;
      artistImageUrl?: string;
      eventDate?: string;
      venueName?: string;
    }>;
    return rows.map((r) => ({
      setlistId: r.setlistId,
      artistName: r.artistName ?? 'Unknown Artist',
      artistMbid: r.artistMbid ?? null,
      artistImageUrl: r.artistImageUrl ?? null,
      eventDate: r.eventDate ?? '',
      venueName: r.venueName ?? null,
    }));
  }

  async getArtistByMbid(mbid: string): Promise<DBArtist | null> {
    const result = await this.db.getFirstAsync('SELECT * FROM artists WHERE mbid = ?', [mbid]);
    return result as DBArtist | null;
  }

  async getVenueById(id: string): Promise<DBVenue | null> {
    const result = await this.db.getFirstAsync('SELECT * FROM venues WHERE id = ?', [id]);
    return result as DBVenue | null;
  }

  // Get geographical statistics for venues
  async getGeographicBreakdown(): Promise<{
    totalContinents: number;
    totalCountries: number;
    totalCities: number;
    continents: string[];
    countries: string[];
    cities: string[];
  }> {
    const result = (await this.db.getAllAsync(`
      SELECT DISTINCT
        co.name as countryName,
        c.name as cityName
      FROM setlists sl
      INNER JOIN venues v ON sl.venueId = v.id
      INNER JOIN cities c ON v.cityId = c.id
      INNER JOIN countries co ON c.countryCode = co.code
      WHERE co.name IS NOT NULL AND c.name IS NOT NULL
      ORDER BY co.name, c.name
    `)) as GeoRow[];

    const countries = [...new Set(result.map((row) => row.countryName))];
    const cities = [...new Set(result.map((row) => row.cityName))];

    // Map countries to continents
    const continents = [...new Set(countries.map((country) => this.getContinent(country)))];

    return {
      totalContinents: continents.length,
      totalCountries: countries.length,
      totalCities: cities.length,
      continents,
      countries,
      cities,
    };
  }

  // Get continents with detailed statistics
  async getContinentsWithStats(): Promise<
    {
      name: string;
      countryCount: number;
      cityCount: number;
      venueCount: number;
      lastConcertDate?: string;
      countries: string[];
    }[]
  > {
    // First get all countries and map them to continents
    const countryResult = (await this.db.getAllAsync(`
      SELECT DISTINCT co.name as countryName
      FROM setlists sl
      INNER JOIN venues v ON sl.venueId = v.id
      INNER JOIN cities c ON v.cityId = c.id
      INNER JOIN countries co ON c.countryCode = co.code
      WHERE co.name IS NOT NULL
    `)) as CountryNameRow[];

    const countries = countryResult.map((row) => row.countryName);
    const continentMap = new Map<string, string[]>();

    // Group countries by continent
    countries.forEach((country) => {
      const continent = this.getContinent(country);
      if (!continentMap.has(continent)) {
        continentMap.set(continent, []);
      }
      const countries = continentMap.get(continent);
      if (countries) {
        countries.push(country);
      }
    });

    // Get detailed stats for each continent
    const continentsWithStats = await Promise.all(
      Array.from(continentMap.entries()).map(async ([continentName, continentCountries]) => {
        const placeholders = continentCountries.map(() => '?').join(', ');

        const statsResult = (await this.db.getAllAsync(
          `
          SELECT
            COUNT(DISTINCT c.name) as cityCount,
            COUNT(DISTINCT v.id) as venueCount,
            MAX(sl.eventDate) as lastConcertDate
          FROM setlists sl
          INNER JOIN venues v ON sl.venueId = v.id
          INNER JOIN cities c ON v.cityId = c.id
          INNER JOIN countries co ON c.countryCode = co.code
          WHERE co.name IN (${placeholders})
        `,
          continentCountries,
        )) as ContinentStatsRow[];

        const stats = statsResult[0] || {};

        return {
          name: continentName,
          countryCount: continentCountries.length,
          cityCount: stats.cityCount || 0,
          venueCount: stats.venueCount || 0,
          lastConcertDate: stats.lastConcertDate,
          countries: continentCountries,
        };
      }),
    );

    return continentsWithStats.sort((a, b) => a.name.localeCompare(b.name));
  }

  // Get countries with detailed statistics
  async getCountriesWithStats(): Promise<
    {
      name: string;
      cityCount: number;
      venueCount: number;
      lastConcertDate?: string;
      cities: string[];
    }[]
  > {
    const result = (await this.db.getAllAsync(`
      SELECT
        co.name,
        COUNT(DISTINCT c.name) as cityCount,
        COUNT(DISTINCT v.id) as venueCount,
        MAX(sl.eventDate) as lastConcertDate,
        GROUP_CONCAT(DISTINCT c.name) as cityNames
      FROM setlists sl
      INNER JOIN venues v ON sl.venueId = v.id
      INNER JOIN cities c ON v.cityId = c.id
      INNER JOIN countries co ON c.countryCode = co.code
      WHERE co.name IS NOT NULL AND c.name IS NOT NULL
      GROUP BY co.name
      ORDER BY co.name
    `)) as CountryStatsRow[];

    return result.map((row) => ({
      name: row.name,
      cityCount: row.cityCount || 0,
      venueCount: row.venueCount || 0,
      lastConcertDate: row.lastConcertDate,
      cities: row.cityNames ? row.cityNames.split(',') : [],
    }));
  }

  // Get cities with detailed statistics
  async getCitiesWithStats(): Promise<
    {
      name: string;
      countryCode: string;
      countryName: string;
      venueCount: number;
      lastConcertDate?: string;
      venues: string[];
    }[]
  > {
    const result = (await this.db.getAllAsync(`
      SELECT
        c.name,
        c.countryCode,
        co.name as countryName,
        COUNT(DISTINCT v.id) as venueCount,
        MAX(sl.eventDate) as lastConcertDate,
        GROUP_CONCAT(DISTINCT v.name) as venueNames
      FROM setlists sl
      INNER JOIN venues v ON sl.venueId = v.id
      INNER JOIN cities c ON v.cityId = c.id
      INNER JOIN countries co ON c.countryCode = co.code
      WHERE c.name IS NOT NULL AND co.name IS NOT NULL
      GROUP BY c.name, c.countryCode, co.name
      ORDER BY c.name
    `)) as CityStatsRow[];

    return result.map((row) => ({
      name: row.name,
      countryCode: row.countryCode,
      countryName: row.countryName,
      venueCount: row.venueCount || 0,
      lastConcertDate: row.lastConcertDate,
      venues: row.venueNames ? row.venueNames.split(',') : [],
    }));
  }

  // Helper function to map countries to continents
  getContinent(country: string): string {
    const continentMap: { [key: string]: string } = {
      // North America
      'United States': 'North America',
      Canada: 'North America',
      Mexico: 'North America',

      // Europe
      Germany: 'Europe',
      'United Kingdom': 'Europe',
      France: 'Europe',
      Italy: 'Europe',
      Spain: 'Europe',
      Netherlands: 'Europe',
      Belgium: 'Europe',
      Switzerland: 'Europe',
      Austria: 'Europe',
      Sweden: 'Europe',
      Norway: 'Europe',
      Denmark: 'Europe',
      Finland: 'Europe',
      Poland: 'Europe',
      'Czech Republic': 'Europe',
      Czechia: 'Europe',
      Hungary: 'Europe',
      Portugal: 'Europe',
      Ireland: 'Europe',
      Greece: 'Europe',
      Croatia: 'Europe',
      Slovenia: 'Europe',
      Slovakia: 'Europe',
      Romania: 'Europe',
      Bulgaria: 'Europe',

      // South America
      Brazil: 'South America',
      Argentina: 'South America',
      Chile: 'South America',
      Colombia: 'South America',
      Peru: 'South America',
      Uruguay: 'South America',
      Venezuela: 'South America',
      Ecuador: 'South America',

      // Central America
      'Costa Rica': 'Central America',
      Panama: 'Central America',
      Nicaragua: 'Central America',
      Honduras: 'Central America',
      'El Salvador': 'Central America',
      Guatemala: 'Central America',

      // Asia
      Japan: 'Asia',
      'South Korea': 'Asia',
      China: 'Asia',
      India: 'Asia',
      Thailand: 'Asia',
      Singapore: 'Asia',
      Malaysia: 'Asia',
      Indonesia: 'Asia',
      Philippines: 'Asia',

      // Oceania
      Australia: 'Oceania',
      'New Zealand': 'Oceania',

      // Africa
      'South Africa': 'Africa',
      Egypt: 'Africa',
      Morocco: 'Africa',
      Nigeria: 'Africa',
    };

    return continentMap[country] || 'Other';
  }

  async clearAllArtistImages(): Promise<void> {
    await this.db.runAsync(`UPDATE artists SET imageUrl = NULL, imageColor = NULL`);
  }

  // ── Concert insights (for the Concerts tab) ──────────────────────────────

  // ── Artist insights (for the Artists tab) ────────────────────────────────

  // ── Places insights (for the Venues tab) ─────────────────────────────────

  async getPlacesInsights(): Promise<{
    countryTimeline: {
      first: { countryName: string; firstVisit: string } | null;
      latest: { countryName: string; firstVisit: string } | null;
      total: number;
    };
    venueRelationships: Array<{
      venueName: string;
      cityName: string;
      firstVisit: string;
      lastVisit: string;
      spanDays: number;
      visits: number;
    }>;
    cityMonthCombos: Array<{ cityName: string; month: number; concertDays: number }>;
  }> {
    const ISO = `substr(eventDate,7,4)||'-'||substr(eventDate,4,2)||'-'||substr(eventDate,1,2)`;
    const [countryRaw, venueRaw, cityMonthRaw] = await Promise.all([
      this.db.getAllAsync(`
        SELECT co.name AS countryName, MIN(${ISO}) AS firstVisit
        FROM setlists sl JOIN venues v ON sl.venueId=v.id JOIN cities c ON v.cityId=c.id JOIN countries co ON c.countryCode=co.code
        GROUP BY co.code ORDER BY firstVisit ASC
      `),
      this.db.getAllAsync(`
        SELECT v.name AS venueName, c.name AS cityName,
               MIN(${ISO}) AS firstVisit, MAX(${ISO}) AS lastVisit,
               COUNT(*) AS visits,
               CAST(julianday(MAX(${ISO}))-julianday(MIN(${ISO})) AS INTEGER) AS spanDays
        FROM setlists sl JOIN venues v ON sl.venueId=v.id JOIN cities c ON v.cityId=c.id
        GROUP BY v.id HAVING visits >= 2 ORDER BY spanDays DESC LIMIT 3
      `),
      this.db.getAllAsync(`
        SELECT c.name AS cityName, CAST(substr(sl.eventDate,4,2) AS INTEGER) AS month,
               COUNT(DISTINCT ${ISO}) AS concertDays
        FROM setlists sl JOIN venues v ON sl.venueId=v.id JOIN cities c ON v.cityId=c.id
        GROUP BY c.id, month ORDER BY concertDays DESC LIMIT 3
      `),
    ]);
    const rows = countryRaw as Array<{ countryName: string; firstVisit: string }>;
    return {
      countryTimeline: {
        first: rows[0] ?? null,
        latest: rows.length > 1 ? rows[rows.length - 1] : null,
        total: rows.length,
      },
      venueRelationships: venueRaw as Array<{
        venueName: string;
        cityName: string;
        firstVisit: string;
        lastVisit: string;
        spanDays: number;
        visits: number;
      }>,
      cityMonthCombos: cityMonthRaw as Array<{
        cityName: string;
        month: number;
        concertDays: number;
      }>,
    };
  }

  // ── Insight stats ────────────────────────────────────────────────────────
  // All queries use substr(eventDate,7,4)||'-'||substr(eventDate,4,2)||'-'||substr(eventDate,1,2)
  // to convert the stored DD-MM-YYYY format into YYYY-MM-DD for sorting and julianday().

  async getInsightStats(): Promise<{
    milestones: Array<{
      number: number;
      setlistId: string;
      artistName: string;
      eventDate: string;
      venueName: string;
      cityName: string;
      artistMbid: string | null;
      venueId: string | null;
    }>;
    repeatDepth: {
      totalArtists: number;
      oneOff: number;
      repeat: number;
      seen2: number;
      seen3: number;
      seen4: number;
      seen5plus: number;
    };
    dryStreaks: Array<{
      gap: number;
      fromDate: string;
      toDate: string;
      fromArtist: string;
      toArtist: string;
    }>;
    artistReunions: {
      fastest: Array<{ artistName: string; gap: number; fromDate: string; toDate: string }>;
      slowest: Array<{ artistName: string; gap: number; fromDate: string; toDate: string }>;
    };
    activeStreaks: Array<{ startDate: string; endDate: string; length: number }>;
    busiestDays: Array<{ eventDate: string; concertCount: number; artistNames: string }>;
    weekdayDistribution: Array<{ weekday: string; dow: number; concertDays: number }>;
    countryTimeline: {
      first: { countryName: string; firstVisit: string } | null;
      latest: { countryName: string; firstVisit: string } | null;
      total: number;
    };
    venueRelationships: Array<{
      venueName: string;
      cityName: string;
      firstVisit: string;
      lastVisit: string;
      spanDays: number;
      visits: number;
    }>;
    busiest7Days: { windowStart: string; days: number } | null;
    cityMonthCombos: Array<{ cityName: string; month: number; concertDays: number }>;
    artistCityReach: Array<{ artistName: string; cityCount: number; showCount: number }>;
  }> {
    const ISO = `substr(eventDate,7,4)||'-'||substr(eventDate,4,2)||'-'||substr(eventDate,1,2)`;

    const [
      milestonesRaw,
      repeatRaw,
      dryRaw,
      reunionFastRaw,
      reunionSlowRaw,
      activeRaw,
      busiestDayRaw,
      weekdayRaw,
      countryRaw,
      venueRaw,
      busiest7Raw,
      cityMonthRaw,
      cityReachRaw,
    ] = await Promise.all([
      // Milestones: 1st, 50th, 100th, 200th concert day
      this.db.getAllAsync(`
        WITH ranked AS (
          SELECT sl.id AS setlistId, a.name AS artistName, sl.eventDate,
                 v.name AS venueName, c.name AS cityName,
                 sl.artistMbid AS artistMbid, sl.venueId AS venueId,
                 ROW_NUMBER() OVER (ORDER BY ${ISO}, sl.id) AS rn
          FROM setlists sl
          LEFT JOIN artists a ON sl.artistMbid = a.mbid
          LEFT JOIN venues v ON sl.venueId = v.id
          LEFT JOIN cities c ON v.cityId = c.id
        )
        SELECT * FROM ranked WHERE rn = 1 OR rn % 50 = 0 ORDER BY rn
      `),

      // Repeat depth
      this.db.getFirstAsync(`
        SELECT COUNT(*) AS totalArtists,
               COUNT(CASE WHEN cnt = 1 THEN 1 END) AS oneOff,
               COUNT(CASE WHEN cnt >= 2 THEN 1 END) AS repeat,
               COUNT(CASE WHEN cnt = 2 THEN 1 END) AS seen2,
               COUNT(CASE WHEN cnt = 3 THEN 1 END) AS seen3,
               COUNT(CASE WHEN cnt = 4 THEN 1 END) AS seen4,
               COUNT(CASE WHEN cnt >= 5 THEN 1 END) AS seen5plus
        FROM (SELECT artistMbid, COUNT(*) AS cnt FROM setlists GROUP BY artistMbid)
      `),

      // Dry streaks: top-3 longest gaps between consecutive concert days
      this.db.getAllAsync(`
        WITH ordered AS (
          SELECT DISTINCT ${ISO} AS iso FROM setlists ORDER BY iso
        ),
        gaps AS (
          SELECT iso AS fromDate,
                 LEAD(iso) OVER (ORDER BY iso) AS toDate,
                 CAST(julianday(LEAD(iso) OVER (ORDER BY iso)) - julianday(iso) AS INTEGER) AS gap
          FROM ordered
        )
        SELECT g.fromDate, g.toDate, g.gap,
               (SELECT a.name FROM setlists sl JOIN artists a ON sl.artistMbid=a.mbid
                WHERE ${ISO}=g.fromDate LIMIT 1) AS fromArtist,
               (SELECT a.name FROM setlists sl JOIN artists a ON sl.artistMbid=a.mbid
                WHERE ${ISO}=g.toDate LIMIT 1) AS toArtist
        FROM gaps g WHERE g.toDate IS NOT NULL ORDER BY g.gap DESC LIMIT 3
      `),

      // Artist reunion gaps — fastest
      this.db.getAllAsync(`
        WITH per_artist AS (
          SELECT a.name AS artistName, ${ISO} AS iso
          FROM setlists sl JOIN artists a ON sl.artistMbid=a.mbid
        ),
        with_prev AS (
          SELECT artistName, iso,
                 LAG(iso) OVER (PARTITION BY artistName ORDER BY iso) AS prevIso
          FROM per_artist
        ),
        gaps AS (
          SELECT artistName, prevIso AS fromDate, iso AS toDate,
                 CAST(julianday(iso)-julianday(prevIso) AS INTEGER) AS gap
          FROM with_prev WHERE prevIso IS NOT NULL
        )
        SELECT artistName, fromDate, toDate, gap FROM gaps ORDER BY gap ASC, artistName ASC LIMIT 3
      `),

      // Artist reunion gaps — slowest
      this.db.getAllAsync(`
        WITH per_artist AS (
          SELECT a.name AS artistName, ${ISO} AS iso
          FROM setlists sl JOIN artists a ON sl.artistMbid=a.mbid
        ),
        with_prev AS (
          SELECT artistName, iso,
                 LAG(iso) OVER (PARTITION BY artistName ORDER BY iso) AS prevIso
          FROM per_artist
        ),
        gaps AS (
          SELECT artistName, prevIso AS fromDate, iso AS toDate,
                 CAST(julianday(iso)-julianday(prevIso) AS INTEGER) AS gap
          FROM with_prev WHERE prevIso IS NOT NULL
        )
        SELECT artistName, fromDate, toDate, gap FROM gaps ORDER BY gap DESC LIMIT 3
      `),

      // Active streaks: consecutive calendar days with at least one concert
      this.db.getAllAsync(`
        WITH dated AS (
          SELECT DISTINCT ${ISO} AS iso FROM setlists ORDER BY iso
        ),
        grouped AS (
          SELECT iso,
                 CAST(julianday(iso) AS INTEGER) - ROW_NUMBER() OVER (ORDER BY iso) AS grp
          FROM dated
        ),
        streaks AS (
          SELECT MIN(iso) AS startDate, MAX(iso) AS endDate, COUNT(*) AS length
          FROM grouped GROUP BY grp HAVING length >= 2
        )
        SELECT startDate, endDate, length FROM streaks ORDER BY length DESC LIMIT 3
      `),

      // Busiest single concert day (most distinct artists/setlists on one date)
      this.db.getAllAsync(`
        SELECT sl.eventDate, COUNT(*) AS concertCount,
               GROUP_CONCAT(a.name, ', ') AS artistNames
        FROM setlists sl JOIN artists a ON sl.artistMbid=a.mbid
        GROUP BY sl.eventDate ORDER BY concertCount DESC LIMIT 3
      `),

      // Weekday distribution
      this.db.getAllAsync(`
        WITH iso AS (SELECT DISTINCT ${ISO} AS d FROM setlists)
        SELECT
          CAST(strftime('%w', d) AS INTEGER) AS dow,
          CASE CAST(strftime('%w', d) AS INTEGER)
            WHEN 0 THEN 'Sunday' WHEN 1 THEN 'Monday' WHEN 2 THEN 'Tuesday'
            WHEN 3 THEN 'Wednesday' WHEN 4 THEN 'Thursday' WHEN 5 THEN 'Friday'
            WHEN 6 THEN 'Saturday'
          END AS weekday,
          COUNT(*) AS concertDays
        FROM iso GROUP BY dow ORDER BY dow
      `),

      // Country timeline: first-ever + latest new country unlocked
      this.db.getAllAsync(`
        SELECT co.name AS countryName,
               MIN(${ISO}) AS firstVisit
        FROM setlists sl
        JOIN venues v ON sl.venueId=v.id
        JOIN cities c ON v.cityId=c.id
        JOIN countries co ON c.countryCode=co.code
        GROUP BY co.code ORDER BY firstVisit ASC
      `),

      // Longest venue relationships (venues visited on 2+ separate dates)
      this.db.getAllAsync(`
        SELECT v.name AS venueName, c.name AS cityName,
               MIN(${ISO}) AS firstVisit, MAX(${ISO}) AS lastVisit,
               COUNT(*) AS visits,
               CAST(julianday(MAX(${ISO}))-julianday(MIN(${ISO})) AS INTEGER) AS spanDays
        FROM setlists sl
        JOIN venues v ON sl.venueId=v.id
        JOIN cities c ON v.cityId=c.id
        GROUP BY v.id HAVING visits >= 2
        ORDER BY spanDays DESC LIMIT 3
      `),

      // Busiest 7-day window
      this.db.getFirstAsync(`
        WITH dates AS (
          SELECT DISTINCT ${ISO} AS iso FROM setlists
        )
        SELECT d1.iso AS windowStart, COUNT(d2.iso) AS days
        FROM dates d1 JOIN dates d2
          ON d2.iso >= d1.iso AND julianday(d2.iso) < julianday(d1.iso)+7
        GROUP BY d1.iso ORDER BY days DESC LIMIT 1
      `),

      // Favorite city-month combos
      this.db.getAllAsync(`
        SELECT c.name AS cityName,
               CAST(substr(sl.eventDate,4,2) AS INTEGER) AS month,
               COUNT(DISTINCT ${ISO}) AS concertDays
        FROM setlists sl
        JOIN venues v ON sl.venueId=v.id
        JOIN cities c ON v.cityId=c.id
        GROUP BY c.id, month ORDER BY concertDays DESC LIMIT 3
      `),

      // Artist city reach (most distinct cities per artist)
      this.db.getAllAsync(`
        SELECT a.name AS artistName,
               COUNT(DISTINCT v.cityId) AS cityCount,
               COUNT(*) AS showCount
        FROM setlists sl
        JOIN artists a ON sl.artistMbid=a.mbid
        JOIN venues v ON sl.venueId=v.id
        GROUP BY sl.artistMbid ORDER BY cityCount DESC LIMIT 3
      `),
    ]);

    const milestonesTyped = (
      milestonesRaw as Array<{
        setlistId: string;
        artistName: string;
        eventDate: string;
        venueName: string;
        cityName: string;
        artistMbid: string | null;
        venueId: string | null;
        rn: number;
      }>
    ).map((r) => ({
      number: r.rn,
      setlistId: r.setlistId,
      artistName: r.artistName,
      eventDate: r.eventDate,
      venueName: r.venueName ?? '',
      cityName: r.cityName ?? '',
      artistMbid: r.artistMbid ?? null,
      venueId: r.venueId ?? null,
    }));

    const rd = repeatRaw as {
      totalArtists: number;
      oneOff: number;
      repeat: number;
      seen2: number;
      seen3: number;
      seen4: number;
      seen5plus: number;
    } | null;

    const countryRows = countryRaw as Array<{ countryName: string; firstVisit: string }>;

    const b7 = busiest7Raw as { windowStart: string; days: number } | null;

    return {
      milestones: milestonesTyped,
      repeatDepth: rd ?? {
        totalArtists: 0,
        oneOff: 0,
        repeat: 0,
        seen2: 0,
        seen3: 0,
        seen4: 0,
        seen5plus: 0,
      },
      dryStreaks: dryRaw as Array<{
        gap: number;
        fromDate: string;
        toDate: string;
        fromArtist: string;
        toArtist: string;
      }>,
      artistReunions: {
        fastest: reunionFastRaw as Array<{
          artistName: string;
          gap: number;
          fromDate: string;
          toDate: string;
        }>,
        slowest: reunionSlowRaw as Array<{
          artistName: string;
          gap: number;
          fromDate: string;
          toDate: string;
        }>,
      },
      activeStreaks: activeRaw as Array<{ startDate: string; endDate: string; length: number }>,
      busiestDays: busiestDayRaw as Array<{
        eventDate: string;
        concertCount: number;
        artistNames: string;
      }>,
      weekdayDistribution: weekdayRaw as Array<{
        weekday: string;
        dow: number;
        concertDays: number;
      }>,
      countryTimeline: {
        first: countryRows[0] ?? null,
        latest: countryRows.length > 1 ? countryRows[countryRows.length - 1] : null,
        total: countryRows.length,
      },
      venueRelationships: venueRaw as Array<{
        venueName: string;
        cityName: string;
        firstVisit: string;
        lastVisit: string;
        spanDays: number;
        visits: number;
      }>,
      busiest7Days: b7,
      cityMonthCombos: cityMonthRaw as Array<{
        cityName: string;
        month: number;
        concertDays: number;
      }>,
      artistCityReach: cityReachRaw as Array<{
        artistName: string;
        cityCount: number;
        showCount: number;
      }>,
    };
  }

  // ── Stats tab chart data ─────────────────────────────────────────────────
  async getStatsChartData(): Promise<{
    weekdays: Array<{ weekday: number; concertDays: number }>;
    weekdaysByYear: Array<{ year: number; weekday: number; concertDays: number }>;
    milestones: Array<{
      number: number;
      artistName: string;
      eventDate: string;
      venueName: string;
      cityName: string;
    }>;
    topArtistsPerYear: Array<{ artistName: string; year: string; shows: number }>;
    topCountry: { name: string; pct: number } | null;
    topCity: string | null;
  }> {
    const ISO = `substr(eventDate,7,4)||'-'||substr(eventDate,4,2)||'-'||substr(eventDate,1,2)`;

    const total =
      ((await this.db.getFirstAsync('SELECT COUNT(*) AS n FROM setlists')) as { n: number } | null)
        ?.n ?? 0;

    const [weekdayRaw, weekdayByYearRaw, milestonesRaw, topArtistsRaw, topCountryRaw, topCityRaw] =
      await Promise.all([
        // Weekday distribution (0=Sun … 6=Sat)
        this.db.getAllAsync(`
        SELECT
          CAST(strftime('%w', ${ISO}) AS INTEGER) AS weekday,
          COUNT(DISTINCT ${ISO}) AS concertDays
        FROM setlists
        GROUP BY weekday
        ORDER BY weekday
      `),

        // Weekday distribution per year, grouped into eras on the stats screen
        this.db.getAllAsync(`
        SELECT
          CAST(substr(eventDate, 7, 4) AS INTEGER) AS year,
          CAST(strftime('%w', ${ISO}) AS INTEGER) AS weekday,
          COUNT(DISTINCT ${ISO}) AS concertDays
        FROM setlists
        -- A malformed eventDate would otherwise anchor the eras at year 0
        WHERE strftime('%w', ${ISO}) IS NOT NULL
        GROUP BY year, weekday
        ORDER BY year, weekday
      `),

        // The 1st show and every 50th, counted like the dashboard's milestones (getInsightStats):
        // every show, ties on one day by setlist id, so both screens name the same shows.
        this.db.getAllAsync(`
        WITH ordered AS (
          SELECT
            sl.id, sl.eventDate,
            a.name AS artistName,
            v.name AS venueName,
            c.name AS cityName,
            ROW_NUMBER() OVER (ORDER BY ${ISO}, sl.id) AS rn
          FROM setlists sl
          LEFT JOIN artists a ON sl.artistMbid = a.mbid
          LEFT JOIN venues  v ON sl.venueId    = v.id
          LEFT JOIN cities  c ON v.cityId      = c.id
        )
        SELECT rn AS number, artistName, eventDate, venueName, cityName
        FROM ordered
        WHERE rn = 1 OR rn % 50 = 0
        ORDER BY rn
      `),

        // Per-year show counts for each of the top-5 artists
        this.db.getAllAsync(`
        WITH top5 AS (
          SELECT artistMbid
          FROM setlists
          GROUP BY artistMbid
          ORDER BY COUNT(*) DESC
          LIMIT 5
        )
        SELECT
          a.name AS artistName,
          substr(sl.eventDate, 7, 4) AS year,
          COUNT(*) AS shows
        FROM setlists sl
        JOIN artists a ON sl.artistMbid = a.mbid
        WHERE sl.artistMbid IN (SELECT artistMbid FROM top5)
        GROUP BY a.name, year
        ORDER BY a.name, year ASC
      `),

        // Top country by show count + percentage
        this.db.getFirstAsync(`
        SELECT co.name AS countryName, COUNT(*) AS showCount
        FROM setlists sl
        JOIN venues v ON sl.venueId = v.id
        JOIN cities c ON v.cityId = c.id
        JOIN countries co ON c.countryCode = co.code
        GROUP BY co.code
        ORDER BY showCount DESC
        LIMIT 1
      `),

        // Most visited city
        this.db.getFirstAsync(`
        SELECT c.name AS cityName, COUNT(DISTINCT ${ISO}) AS concertDays
        FROM setlists sl
        JOIN venues v ON sl.venueId = v.id
        JOIN cities c ON v.cityId = c.id
        GROUP BY c.id
        ORDER BY concertDays DESC
        LIMIT 1
      `),
      ]);

    const tc = topCountryRaw as { countryName: string; showCount: number } | null;
    const tCity = topCityRaw as { cityName: string } | null;

    return {
      weekdays: weekdayRaw as Array<{ weekday: number; concertDays: number }>,
      weekdaysByYear: weekdayByYearRaw as Array<{
        year: number;
        weekday: number;
        concertDays: number;
      }>,
      milestones: milestonesRaw as Array<{
        number: number;
        artistName: string;
        eventDate: string;
        venueName: string;
        cityName: string;
      }>,
      topArtistsPerYear: topArtistsRaw as Array<{
        artistName: string;
        year: string;
        shows: number;
      }>,
      topCountry: tc
        ? { name: tc.countryName, pct: total > 0 ? Math.round((tc.showCount / total) * 100) : 0 }
        : null,
      topCity: tCity?.cityName ?? null,
    };
  }

  // Clear all data for testing (use with caution!)
  async clearAllData(): Promise<void> {
    try {
      await this.db.execAsync(`
        DELETE FROM songs;
        DELETE FROM sets;
        DELETE FROM setlists;
        DELETE FROM venue_points;
        DELETE FROM venues;
        DELETE FROM artists;
      `);
    } catch (error) {
      console.error('Error clearing data:', error);
      throw error;
    }
  }

  // Replaces all concert data with the demo concerts and a demo username, all or nothing.
  // The old data goes first: a sync that failed half-way leaves sets whose ids clash with
  // the demo's fixed ones, and their songs would show under the demo concerts.
  async loadDemoData(): Promise<void> {
    await this.db.execAsync('BEGIN');
    try {
      await this.clearAllData();
      await this.db.execAsync(DEMO_DATA_SQL);
      await this.db.execAsync('COMMIT');
    } catch (error) {
      console.error('Error loading demo data:', error);
      // A failed rollback must not hide the error above.
      await this.db.execAsync('ROLLBACK').catch(() => {});
      throw error;
    }
  }
}

export const dbOperations = new DatabaseOperations();
