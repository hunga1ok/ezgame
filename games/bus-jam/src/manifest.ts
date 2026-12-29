import type { GameManifest } from '@ezgame/core';

export const manifest: GameManifest = {
  id: 'bus-jam',
  name: 'Bus Jam Rescue',
  version: '1.0.0',
  description: 'Tap unblocked buses to pick up matching passengers. Clear the lot without filling all 5 parking slots!',
  category: 'puzzle',
  orientation: 'portrait',
  controls: ['tap'],
  logicalWidth: 390,
  logicalHeight: 700,
  supportsTheme: true,
  supportsSeed: true,
  accentColor: '#06b6d4',
};
