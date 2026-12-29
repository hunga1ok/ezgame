import type { GameManifest } from '@ezgame/core';

export const manifest: GameManifest = {
  id: 'stack-tower',
  name: 'Stack Tower',
  version: '1.0.0',
  description: 'Tap at the exact moment to stack blocks higher. Chain perfect drops to widen your tower!',
  category: 'reflex',
  orientation: 'portrait',
  controls: ['tap'],
  logicalWidth: 390,
  logicalHeight: 700,
  supportsTheme: true,
  supportsSeed: true,
  accentColor: '#22d3ee',
};
