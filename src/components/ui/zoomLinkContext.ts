import { createContext } from 'react';

/** True inside a Link that opens a screen: only there can a photo zoom into it (ZoomSource). */
export const ZoomLinkContext = createContext(false);
