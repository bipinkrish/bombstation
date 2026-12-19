import type { Asset } from './types';

/** The asset being dragged from the browser; dragover can't read dataTransfer, so it's kept here. */
let current: Asset | null = null;

export const assetDrag = {
  start(asset: Asset) {
    current = asset;
  },
  end() {
    current = null;
  },
  get current() {
    return current;
  },
};
