import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import RecognitionSheet from '@/components/RecognitionSheet';
import { dbOperations } from '@/database/operations';
import { getConcertRecognitionFacts, type ConcertRecognitionFacts } from '@/database/factQueries';
import type { SetlistWithDetails } from '@/types/database';
import { isLandmarkVisit } from '@/utils/recognition';

type Loaded = { setlist: SetlistWithDetails; facts: ConcertRecognitionFacts };

// Opened from a link with nothing before it, the sheet has nowhere to go back to.
const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/**
 * The recognition sheet as a route (recognition/[id] in each tab's stack, see TabStack), so iOS
 * presents it as a native form sheet. It loads the concert and its facts by id.
 */
export default function RecognitionSheetScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const [setlist, facts] = await Promise.all([
          dbOperations.getSetlistById(id),
          getConcertRecognitionFacts(id),
        ]);
        if (cancelled) return;
        if (setlist && facts) setLoaded({ setlist, facts });
        // An unknown concert (a link) has nothing to show: an empty sheet would stay open.
        else close();
      } catch (error) {
        console.error('Failed to load recognition facts:', error);
        if (!cancelled) close();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // The sheet grows to its content once it loads (a local query, a few milliseconds).
  if (!loaded) return null;
  const { setlist, facts } = loaded;
  return (
    <RecognitionSheet
      onClose={close}
      artistName={setlist.artist?.name || t('common.unknownArtist')}
      currentCityName={setlist.city?.name}
      currentCountryName={setlist.country?.name}
      facts={facts}
      isLandmark={isLandmarkVisit(facts)}
    />
  );
}
