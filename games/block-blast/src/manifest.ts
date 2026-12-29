import type { GameManifest } from '@ezgame/core';

export const manifest: GameManifest = {
  id: 'block-blast',
  name: 'Block Blast',
  version: '1.0.0',
  description: 'Drag colorful blocks onto the 8×8 board. Fill rows or columns to blast them for massive combos!',
  category: 'puzzle',
  orientation: 'portrait',
  controls: ['drag'],
  logicalWidth: 390,
  logicalHeight: 700,
  supportsTheme: true,
  supportsSeed: true,
  supportsSaveState: true,
  accentColor: '#a855f7',
};
