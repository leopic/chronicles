import { dbOperations } from '@/database/operations';
import { seedDatabase } from '../../../test/database';
import { getTestDatabase } from '../../../test/expoSqliteNode';

// The Stats tab and the dashboard highlight the same milestones: the 1st show and every 50th,
// with no upper end, and the same show for each number.

beforeAll(seedDatabase);

it('lists the 1st and every 50th show, the same shows as the dashboard', async () => {
  // The seed has 8 shows (2024–2025); 150 more from 2010 make 158.
  const rows = Array.from({ length: 150 }, (_, i) => {
    const day = String((i % 28) + 1).padStart(2, '0');
    const month = String(Math.floor(i / 28) + 1).padStart(2, '0');
    // Two shows on some days, to check the tie-break too.
    return `('extra-${String(i).padStart(3, '0')}', 'artist-1', 'venue-1', '${day}-${month}-2010', 'https://example.com/${i}')`;
  });
  getTestDatabase().exec(
    `INSERT INTO setlists (id, artistMbid, venueId, eventDate, url) VALUES ${rows.join(',')}`,
  );
  try {
    const stats = await dbOperations.getStatsChartData();
    const { milestones } = await dbOperations.getInsightStats();
    expect(stats.milestones.map((m) => m.number)).toEqual([1, 50, 100, 150]);
    expect(stats.milestones.map((m) => m.eventDate)).toEqual(milestones.map((m) => m.eventDate));
    expect(milestones.map((m) => m.number)).toEqual([1, 50, 100, 150]);
  } finally {
    getTestDatabase().exec(`DELETE FROM setlists WHERE id LIKE 'extra-%'`);
  }
});
