import type { GameManifest } from '@ezgame/core';

export const manifest: GameManifest = {
  id: 'bus-jam',
  name: 'Bus Jam Rescue',
  version: '1.0.0',
  description:
    'Rescue sedans (4), SUVs (8), minibuses (16), and tour coaches (32) to board matching crowds without jamming all 5 bays!',
  category: 'puzzle',
  orientation: 'portrait',
  controls: ['tap'],
  logicalWidth: 390,
  logicalHeight: 700,
  supportsTheme: true,
  supportsSeed: true,
  accentColor: '#06b6d4',
};
