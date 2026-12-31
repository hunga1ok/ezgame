import type { GameManifest } from '@ezgame/core';

export const manifest: GameManifest = {
  id: 'pixel-flow',
  name: 'Pixel Flow!',
  version: '1.0.0',
  description:
    'Launch color shooters onto the conveyor belt to blast matching pixel-art layers before your 5 holding slots jam!',
  category: 'puzzle',
  orientation: 'portrait',
  controls: ['tap'],
  logicalWidth: 390,
  logicalHeight: 700,
  supportsTheme: true,
  supportsSeed: true,
  accentColor: '#f43f5e',
};
