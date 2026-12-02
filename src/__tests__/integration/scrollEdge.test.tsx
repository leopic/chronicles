import { renderHook } from '@testing-library/react-native';
import { useLargeTitleOptions } from '@/utils/largeTitle';
import { useScrollTitle } from '@/utils/scrollTitle';

// Left on automatic, iOS 26 drew the hard edge (a frosted panel with a line) under some bars and
// the soft fade under others. Every native bar that content scrolls under asks for soft.
describe('scroll edge under the native bar', () => {
  it('fades softly under a large title', async () => {
    const { result } = await renderHook(() => useLargeTitleOptions('Countries'));
    expect(result.current.scrollEdgeEffects).toEqual({ top: 'soft' });
  });

  it('fades softly under a detail screen bar', async () => {
    const { result } = await renderHook(() => useScrollTitle('Setlist'));
    expect(result.current.options.scrollEdgeEffects).toEqual({ top: 'soft' });
  });
});
