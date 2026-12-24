import { createContext, useContext } from 'react';
import { useRouter, type Href } from 'expo-router';

/** The dashboard's setlist screen, for a row that opens it through a Link (RowLink). */
export const concertHref = (setlistId: string): Href => ({
  pathname: '/(home)/concert/[id]',
  params: { id: setlistId },
});

/**
 * Set by the dashboard's wide layout: a concert then opens in its detail panel, next to the year
 * grid, instead of on its own screen (#406).
 */
export const OpenConcertInPanel = createContext<((setlistId: string) => void) | null>(null);

export function useOpenConcert() {
  const router = useRouter();
  const openInPanel = useContext(OpenConcertInPanel);
  return (setlistId: string) =>
    openInPanel ? openInPanel(setlistId) : router.push(concertHref(setlistId));
}
