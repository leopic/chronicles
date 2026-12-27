import { requireOptionalNativeModule } from 'expo';

/** A fold that runs top to bottom through the window: its left edge and width, in points. */
export interface Fold {
  x: number;
  width: number;
}

interface FoldRegionModule {
  verticalFold(): Promise<Fold | null>;
}

// iOS only: null on Android and on the web, which have no fold to split at.
export default requireOptionalNativeModule<FoldRegionModule>('FoldRegion');
