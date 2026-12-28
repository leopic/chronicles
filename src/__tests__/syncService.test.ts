// jest.mock() is hoisted above all imports, so factory functions must use
// inline jest.fn() — outer const variables are in the temporal dead zone
// when the factory runs. Access mock refs through the imported modules instead.

jest.mock('@/services/setlistApi', () => ({
  SetlistApiService: jest.fn().mockImplementation(() => ({
    getUserAttendedConcerts: jest.fn(),
  })),
}));

jest.mock('@/services/dataProcessor', () => ({
  DataProcessor: jest.fn().mockImplementation(() => ({
    importSetlistsFromResponse: jest.fn(),
  })),
}));

jest.mock('@/database/operations', () => ({
  dbOperations: {
    getMetadata: jest.fn(),
    upsertMetadata: jest.fn(),
    updateLastFetchedAt: jest.fn(),
    getArtistsWithoutImages: jest.fn().mockResolvedValue([]),
    getSetlistCount: jest.fn(),
  },
}));

jest.mock('@/services/artistImageService', () => ({
  fetchAndStoreArtistImages: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/services/venuePointService', () => ({
  locateVenues: jest.fn(),
}));

jest.mock('@/database/database', () => ({
  databaseManager: { getDatabase: jest.fn() },
}));

import { syncConcertData, getStoredUsername, setStoredUsername } from '@/services/syncService';
import { SetlistApiService } from '@/services/setlistApi';
import { DataProcessor } from '@/services/dataProcessor';
import { dbOperations } from '@/database/operations';
import { locateVenues } from '@/services/venuePointService';

// syncService creates singletons at module load time via `new SetlistApiService()` and
// `new DataProcessor()`. The factory returns a plain object literal, so the mock methods live
// on results[0].value (the returned object), not instances[0] (the `this` context).
const apiInstance = (SetlistApiService as jest.MockedClass<typeof SetlistApiService>).mock
  .results[0].value as jest.Mocked<InstanceType<typeof SetlistApiService>>;
const processorInstance = (DataProcessor as jest.MockedClass<typeof DataProcessor>).mock.results[0]
  .value as jest.Mocked<InstanceType<typeof DataProcessor>>;
const mockDbOps = dbOperations as jest.Mocked<typeof dbOperations>;

beforeEach(() => {
  jest.clearAllMocks();
  mockDbOps.updateLastFetchedAt.mockResolvedValue(undefined);
  mockDbOps.getSetlistCount.mockResolvedValue(0);
});

describe('syncConcertData', () => {
  it('returns success with new concert count when sync completes', async () => {
    apiInstance.getUserAttendedConcerts.mockResolvedValue({
      setlist: [{ id: 'a' }, { id: 'b' }],
      total: 2,
      itemsPerPage: 20,
      page: 1,
    } as never);
    processorInstance.importSetlistsFromResponse.mockResolvedValue(2);

    const result = await syncConcertData('leopic');

    expect(result.success).toBe(true);
    expect(result.newConcerts).toBe(2);
  });

  it('returns success with zero new concerts when already caught up', async () => {
    mockDbOps.getSetlistCount.mockResolvedValue(1);
    apiInstance.getUserAttendedConcerts.mockResolvedValue({
      setlist: [{ id: 'a' }],
      total: 1,
      itemsPerPage: 20,
      page: 1,
    } as never);
    processorInstance.importSetlistsFromResponse.mockResolvedValue(0);

    const result = await syncConcertData('leopic');

    expect(result.success).toBe(true);
    expect(result.newConcerts).toBe(0);
  });

  // #428: setlist.fm lists concerts newest first, so an old concert added later sits on a page
  // further back, behind pages with nothing new on them.
  describe('a concert added in the past', () => {
    const page = (n: number) => ({
      setlist: [{ id: `p${n}` }],
      total: 41,
      itemsPerPage: 20,
      page: n,
    });

    it('keeps reading pages while the app has fewer concerts than setlist.fm', async () => {
      mockDbOps.getSetlistCount.mockResolvedValue(40);
      apiInstance.getUserAttendedConcerts.mockImplementation(
        async (_user, n) => page(n as number) as never,
      );
      // Pages 1 and 2 hold only known concerts; the 2018 one is on page 3.
      processorInstance.importSetlistsFromResponse
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(1);

      const result = await syncConcertData('leopic');

      expect(result.newConcerts).toBe(1);
      expect(apiInstance.getUserAttendedConcerts).toHaveBeenCalledTimes(3);
      expect(apiInstance.getUserAttendedConcerts).toHaveBeenLastCalledWith('leopic', 3);
    });

    it('still stops at the first page with nothing new once the counts match', async () => {
      mockDbOps.getSetlistCount.mockResolvedValue(41);
      apiInstance.getUserAttendedConcerts.mockImplementation(
        async (_user, n) => page(n as number) as never,
      );
      processorInstance.importSetlistsFromResponse.mockResolvedValue(0);

      await syncConcertData('leopic');

      expect(apiInstance.getUserAttendedConcerts).toHaveBeenCalledTimes(1);
    });

    // A concert the app can't store keeps it one short of setlist.fm for good.
    describe('when one concert never stores', () => {
      const pages = (total: number) => (_user: unknown, n: unknown) =>
        Promise.resolve({ ...page(n as number), total } as never);

      it('reads every page once, then remembers the total', async () => {
        mockDbOps.getSetlistCount.mockResolvedValue(40);
        mockDbOps.getMetadata.mockResolvedValue(null);
        apiInstance.getUserAttendedConcerts.mockImplementation(pages(41));
        processorInstance.importSetlistsFromResponse.mockResolvedValue(0);

        await syncConcertData('leopic');

        expect(apiInstance.getUserAttendedConcerts).toHaveBeenCalledTimes(3);
        expect(mockDbOps.upsertMetadata).toHaveBeenCalledWith('fullScanTotal', '41');
      });

      it('stops early again while the total stays the same', async () => {
        mockDbOps.getSetlistCount.mockResolvedValue(40);
        mockDbOps.getMetadata.mockImplementation(async (key) =>
          key === 'fullScanTotal' ? '41' : null,
        );
        apiInstance.getUserAttendedConcerts.mockImplementation(pages(41));
        processorInstance.importSetlistsFromResponse.mockResolvedValue(0);

        await syncConcertData('leopic');

        expect(apiInstance.getUserAttendedConcerts).toHaveBeenCalledTimes(1);
      });

      it('saves nothing when a sync is caught up', async () => {
        mockDbOps.getSetlistCount.mockResolvedValue(41);
        mockDbOps.getMetadata.mockResolvedValue(null);
        apiInstance.getUserAttendedConcerts.mockImplementation(pages(41));
        processorInstance.importSetlistsFromResponse.mockResolvedValue(0);

        await syncConcertData('leopic');

        expect(mockDbOps.upsertMetadata).not.toHaveBeenCalledWith(
          'fullScanTotal',
          expect.anything(),
        );
      });

      it('forgets the short total once the app is caught up again', async () => {
        // The broken concert stores after all (an app fix): page 3 brings it in.
        mockDbOps.getSetlistCount.mockResolvedValue(40);
        mockDbOps.getMetadata.mockImplementation(async (key) =>
          key === 'fullScanTotal' ? '41' : null,
        );
        apiInstance.getUserAttendedConcerts.mockImplementation(pages(41));
        processorInstance.importSetlistsFromResponse.mockResolvedValue(0).mockResolvedValueOnce(1);

        await syncConcertData('leopic');

        expect(mockDbOps.upsertMetadata).toHaveBeenCalledWith('fullScanTotal', '');
      });

      it('reads every page again once a concert is added', async () => {
        mockDbOps.getSetlistCount.mockResolvedValue(40);
        mockDbOps.getMetadata.mockImplementation(async (key) =>
          key === 'fullScanTotal' ? '41' : null,
        );
        apiInstance.getUserAttendedConcerts.mockImplementation(pages(42));
        processorInstance.importSetlistsFromResponse
          .mockResolvedValueOnce(0)
          .mockResolvedValueOnce(0)
          .mockResolvedValueOnce(1);

        const result = await syncConcertData('leopic');

        expect(result.newConcerts).toBe(1);
        expect(apiInstance.getUserAttendedConcerts).toHaveBeenCalledTimes(3);
      });
    });

    it('stops reading once the new concerts make up the difference', async () => {
      mockDbOps.getSetlistCount.mockResolvedValue(39);
      apiInstance.getUserAttendedConcerts.mockImplementation(
        async (_user, n) => page(n as number) as never,
      );
      // Two new ones on page 1, then a page of known concerts: nothing left to find.
      processorInstance.importSetlistsFromResponse
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(0);

      const result = await syncConcertData('leopic');

      expect(result.newConcerts).toBe(2);
      expect(apiInstance.getUserAttendedConcerts).toHaveBeenCalledTimes(2);
    });
  });

  it('returns failure with "User not found" when the API throws that error', async () => {
    apiInstance.getUserAttendedConcerts.mockRejectedValue(new Error('User not found'));

    const result = await syncConcertData('unknown-user');

    expect(result.success).toBe(false);
    expect(result.error).toBe('User not found');
  });

  it('returns failure when no username is provided or stored', async () => {
    mockDbOps.getMetadata.mockResolvedValue(null);

    const result = await syncConcertData();

    expect(result.success).toBe(false);
    expect(result.error).toBe('No username configured');
    expect(apiInstance.getUserAttendedConcerts).not.toHaveBeenCalled();
  });

  it('uses stored username when no override is given', async () => {
    mockDbOps.getMetadata.mockResolvedValue('storeduser');
    apiInstance.getUserAttendedConcerts.mockResolvedValue({
      setlist: [],
      total: 0,
      itemsPerPage: 20,
      page: 1,
    } as never);

    await syncConcertData();

    expect(apiInstance.getUserAttendedConcerts).toHaveBeenCalledWith('storeduser', 1);
  });

  it('calls onProgress callback during sync', async () => {
    apiInstance.getUserAttendedConcerts.mockResolvedValue({
      setlist: [{ id: 'a' }],
      total: 1,
      itemsPerPage: 20,
      page: 1,
    } as never);
    processorInstance.importSetlistsFromResponse.mockResolvedValue(1);

    const onProgress = jest.fn();
    await syncConcertData('leopic', onProgress);

    expect(onProgress).toHaveBeenCalled();
  });
});

describe('venue points', () => {
  const page = { setlist: [{ id: 'a' }], total: 1, itemsPerPage: 20, page: 1 } as never;

  it('starts the venue search after a sync and does not wait for it', async () => {
    apiInstance.getUserAttendedConcerts.mockResolvedValue(page);
    processorInstance.importSetlistsFromResponse.mockResolvedValue(1);
    // A search that never ends: the sync must still finish.
    (locateVenues as jest.Mock).mockReturnValue(new Promise(() => {}));

    const result = await syncConcertData('leopic');

    expect(result.success).toBe(true);
    expect(locateVenues).toHaveBeenCalledTimes(1);
  });

  it('does not start it when the sync fails', async () => {
    apiInstance.getUserAttendedConcerts.mockRejectedValue(new Error('User not found'));

    await syncConcertData('leopic');

    expect(locateVenues).not.toHaveBeenCalled();
  });
});

describe('getStoredUsername', () => {
  it('returns the stored username', async () => {
    mockDbOps.getMetadata.mockResolvedValue('leopic');

    const result = await getStoredUsername();

    expect(result).toBe('leopic');
    expect(mockDbOps.getMetadata).toHaveBeenCalledWith('username');
  });

  it('returns null when no username is stored', async () => {
    mockDbOps.getMetadata.mockResolvedValue(null);

    const result = await getStoredUsername();

    expect(result).toBeNull();
  });
});

describe('setStoredUsername', () => {
  it('writes username to the metadata table', async () => {
    mockDbOps.upsertMetadata.mockResolvedValue(undefined);

    await setStoredUsername('leopic');

    expect(mockDbOps.upsertMetadata).toHaveBeenCalledWith('username', 'leopic');
  });
});
