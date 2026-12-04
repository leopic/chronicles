import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSyncContext } from '@/contexts/SyncContext';
import { updateConcertCountWidget } from './concertCountTimeline';
import { updateOnThisDayWidget } from './onThisDayTimeline';

/**
 * Keeps the home screen widgets current: when the app starts, after each sync, and when the data
 * is cleared (signing out empties the database, so every day then has no concert, and the count
 * is 0). It renders nothing.
 */
export default function OnThisDayWidgetSync({ signedIn }: { signedIn: boolean | null }) {
  const { t } = useTranslation();
  const { lastSyncTimestamp } = useSyncContext();
  useEffect(() => {
    void updateOnThisDayWidget(t);
    void updateConcertCountWidget(t);
  }, [lastSyncTimestamp, signedIn, t]);
  return null;
}
