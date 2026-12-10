import type ReactNative from 'react-native';
import type * as Chip from '@/utils/chip';
import { Radius } from '@/utils/radius';

// chip.ts reads the platform once, when it loads: load it fresh for each platform.
function loadChip(os: 'ios' | 'android') {
  let chip!: typeof Chip;
  jest.isolateModules(() => {
    // The fresh load gets its own React Native, so set the platform on that one.
    const { Platform: freshPlatform } = jest.requireActual<typeof ReactNative>('react-native');
    jest.replaceProperty(freshPlatform, 'OS', os);
    chip = jest.requireActual('@/utils/chip');
  });
  return chip;
}

it('draws the Material 8 dp filter chip on Android, filled with no outline when selected', () => {
  const chip = loadChip('android');
  expect(chip.CHIP_RADIUS).toBe(Radius.sm);
  expect(chip.CHIP_SELECTED).toEqual({ borderColor: 'transparent' });
});

it('keeps the pill with its outline on iOS', () => {
  const chip = loadChip('ios');
  expect(chip.CHIP_RADIUS).toBe(Radius.full);
  expect(chip.CHIP_SELECTED).toEqual({});
});
