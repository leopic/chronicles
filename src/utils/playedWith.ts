/** A song where one artist joined another on stage: the setlist's artist and the guest. */
export interface GuestLink {
  hostMbid: string;
  hostName: string | null;
  guestMbid: string;
  guestName: string | null;
}

export interface CircleArtist {
  mbid: string;
  name: string;
  /** How many guest spots apart: 1 for someone who played with the artist themselves. */
  steps: number;
}

/** How far out the circle reaches: guests, their guests, and theirs. */
export const CIRCLE_STEPS = 3;

/**
 * The artists `artistMbid` shared a stage with through guest spots, on either side of the
 * song, and the artists those played with in turn, up to CIRCLE_STEPS apart. Closest first,
 * then by name. An artist whose name isn't stored can't be shown, so it's left out.
 */
export function playedWithCircle(artistMbid: string, links: GuestLink[]): CircleArtist[] {
  const partners = new Map<string, Set<string>>();
  const names = new Map<string, string>();
  const addPartner = (mbid: string, partner: string) => {
    const known = partners.get(mbid);
    if (known) known.add(partner);
    else partners.set(mbid, new Set([partner]));
  };
  for (const link of links) {
    addPartner(link.hostMbid, link.guestMbid);
    addPartner(link.guestMbid, link.hostMbid);
    if (link.hostName) names.set(link.hostMbid, link.hostName);
    if (link.guestName) names.set(link.guestMbid, link.guestName);
  }

  const steps = new Map<string, number>();
  // `path` holds the circle's artists walked through to get to `mbid`, so the walk never
  // goes round in a loop, and its length is how many steps out it is. The artist the circle
  // is drawn around is its centre, not one of its members: passing back through them (two
  // artists who were each other's guest) adds no step and doesn't go on the path.
  const walk = (mbid: string, path: string[]) => {
    if (path.length === CIRCLE_STEPS) return;
    for (const partner of partners.get(mbid) ?? []) {
      if (path.includes(partner)) continue;
      if (partner === artistMbid) {
        walk(partner, path);
        continue;
      }
      const known = steps.get(partner);
      if (known === undefined || path.length + 1 < known) steps.set(partner, path.length + 1);
      walk(partner, [...path, partner]);
    }
  };
  walk(artistMbid, []);

  return [...steps]
    .flatMap(([mbid, away]) => {
      const name = names.get(mbid);
      return name ? [{ mbid, name, steps: away }] : [];
    })
    .sort((a, b) => a.steps - b.steps || a.name.localeCompare(b.name));
}
