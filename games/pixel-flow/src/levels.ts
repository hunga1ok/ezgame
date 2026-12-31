import type { SeededRNG } from '@ezgame/core';

export type FlowColorId = 'red' | 'cyan' | 'yellow' | 'green' | 'purple' | 'orange';

export interface FlowColorSpec {
  id: FlowColorId;
  highlight: string;
  main: string;
  side: string;
  rim: string;
}

export const FLOW_COLORS: Record<FlowColorId, FlowColorSpec> = {
  red: { id: 'red', highlight: '#fecdd3', main: '#f43f5e', side: '#e11d48', rim: '#881337' },
  cyan: { id: 'cyan', highlight: '#a5f3fc', main: '#06b6d4', side: '#0891b2', rim: '#164e63' },
  yellow: { id: 'yellow', highlight: '#fef08a', main: '#facc15', side: '#eab308', rim: '#854d0e' },
  green: { id: 'green', highlight: '#bbf7d0', main: '#22c55e', side: '#16a34a', rim: '#14532d' },
  purple: { id: 'purple', highlight: '#e9d5ff', main: '#a855f7', side: '#9333ea', rim: '#581c87' },
  orange: { id: 'orange', highlight: '#fed7aa', main: '#f97316', side: '#ea580c', rim: '#7c2d12' },
};

const CHAR_TO_COLOR: Record<string, FlowColorId> = {
  R: 'red',
  C: 'cyan',
  Y: 'yellow',
  G: 'green',
  P: 'purple',
  O: 'orange',
};

export interface PixelArtLevelDef {
  title: string;
  rows: number;
  cols: number;
  grid: (FlowColorId | null)[][];
}

interface RawArtTemplate {
  title: string;
  art: string[];
}

// Handcrafted charming 10x10 pixel art sculptures with satisfying multi-layer color peeling!
const HANDCRAFTED_TEMPLATES: readonly RawArtTemplate[] = [
  {
    title: 'Neon Heart',
    art: [
      '..CC..CC..',
      '.CRRCCRRC.',
      'CRYYRRYYRC',
      'CRYYRRYYRC',
      'CRRRRRRRRC',
      '.CRRRRRRC.',
      '..CRYYRC..',
      '...CRRC...',
      '....CC....',
      '..........',
    ],
  },
  {
    title: 'Lucky Cat',
    art: [
      '.OO....OO.',
      '.OYO..OYO.',
      '.OYYYYYYO.',
      'OYCYYYYCYO',
      'OYYYYYYYYO',
      'OYPRYYRPYO',
      'OYYYYYYYYO',
      '.OYCCCCYO.',
      '..OYYYYO..',
      '...OOOO...',
    ],
  },
  {
    title: 'Space Rocket',
    art: [
      '....RR....',
      '...RYYR...',
      '..RYYYYR..',
      '..RCGGCR..',
      '..RCCCCR..',
      '.ORCCCCRO.',
      'OORCCCCROO',
      'OO.RYYR.OO',
      '...OYYO...',
      '....OO....',
    ],
  },
  {
    title: 'Royal Crown',
    art: [
      'Y...YY...Y',
      'YY.YPPY.YY',
      'YYYPRRPYYY',
      'YYPPRRPPYY',
      'YCCPPPPCCY',
      'YCCRRRRCCY',
      'YYYYYYYYYY',
      'OOOOOOOOOO',
      '.OGGGGGGO.',
      '..OOOOOO..',
    ],
  },
  {
    title: 'Gem Butterfly',
    art: [
      '.PP....PP.',
      'PCCP..PCCP',
      'PCYCPPCYCP',
      'PCCPGGPCCP',
      '.PPGGGGPP.',
      '.OOGGGGOO.',
      'OYYOGGOYYO',
      'OYYO..OYYO',
      '.OO....OO.',
      '..........',
    ],
  },
  {
    title: 'Magic Potion',
    art: [
      '...OOOO...',
      '...OYYO...',
      '...CCCC...',
      '..CCCCCC..',
      '.CCPPPPCC.',
      'CCPRRRRPCC',
      'CCPRYYRPCC',
      'CCPRRRRPCC',
      '.CCPPPPCC.',
      '..CCCCCC..',
    ],
  },
];

function parseTemplate(tpl: RawArtTemplate): PixelArtLevelDef {
  const rows = tpl.art.length;
  const cols = tpl.art[0]!.length;
  const grid: (FlowColorId | null)[][] = [];
  for (let r = 0; r < rows; r++) {
    const rowStr = tpl.art[r]!;
    const rowArr: (FlowColorId | null)[] = [];
    for (let c = 0; c < cols; c++) {
      const ch = rowStr[c] ?? '.';
      rowArr.push(CHAR_TO_COLOR[ch] ?? null);
    }
    grid.push(rowArr);
  }
  return { title: tpl.title, rows, cols, grid };
}

/**
 * Generates endless symmetric pixel-art sculptures for Level 7+ using seeded layered rings
 * so outer shells naturally wrap inner cores.
 */
function generateProceduralArt(level: number, rng: SeededRNG): PixelArtLevelDef {
  const size = 10;
  const palette: FlowColorId[] = ['red', 'cyan', 'yellow', 'green', 'purple', 'orange'];
  const picked = rng.shuffle(palette).slice(0, Math.min(6, 4 + Math.floor((level - 6) / 2)));
  const grid: (FlowColorId | null)[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => null),
  );

  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const half = Math.ceil(size / 2);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < half; c++) {
      const dist = Math.hypot(r - cy, c - cx);
      if (dist > 4.6) continue;
      if (dist > 3.9 && rng.next() < 0.35) continue;

      let layerIdx: number;
      if (dist < 1.7) layerIdx = 0;
      else if (dist < 2.9) layerIdx = 1;
      else if (dist < 3.9) layerIdx = 2;
      else layerIdx = 3;

      const color = picked[layerIdx % picked.length]!;
      grid[r]![c] = color;
      grid[r]![size - 1 - c] = color;
    }
  }

  return {
    title: `Pixel Mosaic #${level}`,
    rows: size,
    cols: size,
    grid,
  };
}

export function getPixelArtLevel(level: number, rng: SeededRNG): PixelArtLevelDef {
  const idx = Math.max(0, Math.floor(level) - 1);
  if (idx < HANDCRAFTED_TEMPLATES.length) {
    return parseTemplate(HANDCRAFTED_TEMPLATES[idx]!);
  }
  return generateProceduralArt(level, rng);
}
