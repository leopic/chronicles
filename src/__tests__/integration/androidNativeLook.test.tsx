import type { ReactNode } from 'react';
import { Platform, Text, type PressableProps } from 'react-native';
import { renderHook } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { RowLink } from '@/components/ui';
import { chronicleLight } from '@/utils/colors';
import { useScrollTitle } from '@/utils/scrollTitle';

// A row that keeps the props RowLink gives it.
let rowProps: PressableProps = {};
function Row(props: PressableProps) {
  rowProps = props;
  return <Text>Row</Text>;
}

async function renderRow() {
  await renderRouter({
    index: () => (
      <RowLink href="/next">
        <Row style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })} />
      </RowLink>
    ),
    next: () => null,
  });
  await screen.findByText('Row');
}

it('answers a tap on a row with the Material ripple on Android, not the dimmed look', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  try {
    await renderRow();
    expect(rowProps.android_ripple).toEqual({ color: chronicleLight.accentSoft });
    expect(rowProps.style).toEqual({ opacity: 1 });
  } finally {
    platform.restore();
  }
});

it('has no ripple on iOS', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  await renderRow();
  expect(rowProps.android_ripple).toBeUndefined();
});

const underBar =
  (height: number) =>
  ({ children }: { children: ReactNode }) => (
    <HeaderHeightContext.Provider value={height}>{children}</HeaderHeightContext.Provider>
  );

// Android's bar lies over the page, so the page starts under it; iOS insets the page itself.
it('starts a detail page under the Android bar, and at the top on iOS', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  const android = await renderHook(() => useScrollTitle('Radiohead'), { wrapper: underBar(88) });
  expect(android.result.current.contentTop).toBe(88);
  await android.unmount();
  platform.restore();

  jest.replaceProperty(Platform, 'OS', 'ios');
  const ios = await renderHook(() => useScrollTitle('Radiohead'), { wrapper: underBar(88) });
  expect(ios.result.current.contentTop).toBe(0);
  await ios.unmount();
});
