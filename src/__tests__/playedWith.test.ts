import { CIRCLE_STEPS, playedWithCircle, type GuestLink } from '@/utils/playedWith';

const NAMES: Record<string, string> = {
  a: 'Radiohead',
  b: 'The Strokes',
  c: 'Arctic Monkeys',
  d: 'Daft Punk',
  e: 'Kraftwerk',
  f: 'Air',
};

// One song where `guest` joined `host` on stage.
const link = (host: string, guest: string): GuestLink => ({
  hostMbid: host,
  hostName: NAMES[host] ?? null,
  guestMbid: guest,
  guestName: NAMES[guest] ?? null,
});

const circle = (artist: string, links: GuestLink[]) =>
  playedWithCircle(artist, links).map(({ mbid, steps }) => [mbid, steps]);

it('lists the guests an artist had and the artists they guested for', () => {
  expect(circle('a', [link('a', 'b'), link('c', 'a')])).toEqual([
    ['c', 1],
    ['b', 1],
  ]);
});

it('lists two artists who were each other’s guest once', () => {
  const links = [link('a', 'b'), link('b', 'a')];
  expect(circle('a', links)).toEqual([['b', 1]]);
  expect(circle('b', links)).toEqual([['a', 1]]);
});

it('reaches past mutual guests to the artists they played with', () => {
  const links = [link('a', 'b'), link('b', 'a'), link('b', 'c'), link('c', 'b')];
  expect(circle('a', links)).toEqual([
    ['b', 1],
    ['c', 2],
  ]);
});

it('walks a ring of guest spots round to the start and stops', () => {
  const links = [link('a', 'b'), link('b', 'c'), link('c', 'a')];
  expect(circle('a', links)).toEqual([
    ['c', 1],
    ['b', 1],
  ]);
  expect(circle('b', [...links, link('c', 'd')])).toEqual([
    ['c', 1],
    ['a', 1],
    ['d', 2],
  ]);
});

it('stops a ring that doesn’t pass through the artist', () => {
  const links = [link('a', 'b'), link('b', 'c'), link('c', 'd'), link('d', 'b')];
  expect(circle('a', links)).toEqual([
    ['b', 1],
    ['c', 2],
    ['d', 2],
  ]);
});

it('keeps the fewest steps when an artist is reached more than one way', () => {
  const links = [link('a', 'b'), link('b', 'c'), link('a', 'c')];
  expect(circle('a', links)).toEqual([
    ['c', 1],
    ['b', 1],
  ]);
});

it(`reaches ${CIRCLE_STEPS} steps out, no further`, () => {
  const links = [link('a', 'b'), link('b', 'c'), link('c', 'd'), link('d', 'e')];
  expect(circle('a', links)).toEqual([
    ['b', 1],
    ['c', 2],
    ['d', 3],
  ]);
});

it('handles many artists who all guested for each other', () => {
  const artists = Object.keys(NAMES);
  const links = artists.flatMap((host) =>
    artists.filter((guest) => guest !== host).map((guest) => link(host, guest)),
  );
  expect(circle('a', links)).toEqual([
    ['f', 1],
    ['c', 1],
    ['d', 1],
    ['e', 1],
    ['b', 1],
  ]);
});

it('leaves out a guest whose name isn’t stored, but walks on through them', () => {
  expect(circle('a', [link('a', 'unknown'), link('unknown', 'b')])).toEqual([['b', 2]]);
});

it('is empty for an artist without guest spots', () => {
  expect(circle('a', [link('b', 'c')])).toEqual([]);
  expect(circle('a', [])).toEqual([]);
});
