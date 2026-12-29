#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const gamesDir = path.join(rootDir, 'games');
const outDistDir = path.join(rootDir, 'dist');
const portalPublicDir = path.join(rootDir, 'apps/portal/public');

const BUNDLE_BUDGET_KB = 100;

function dirSizeStats(dir) {
  let rawBytes = 0;
  let gzipBytes = 0;
  const walk = (cur) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const buf = fs.readFileSync(full);
        rawBytes += buf.length;
        gzipBytes += zlib.gzipSync(buf, { level: 9 }).length;
      }
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return {
    rawKb: Number((rawBytes / 1024).toFixed(2)),
    gzipKb: Number((gzipBytes / 1024).toFixed(2)),
  };
}

function copyDir(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

async function main() {
  const entries = fs
    .readdirSync(gamesDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_'));

  const catalog = [];
  fs.mkdirSync(path.join(outDistDir, 'games'), { recursive: true });
  fs.mkdirSync(path.join(portalPublicDir, 'games'), { recursive: true });

  for (const entry of entries) {
    const gameDir = path.join(gamesDir, entry.name);
    const distManifestPath = path.join(gameDir, 'dist', 'manifest.js');
    const distWebPath = path.join(gameDir, 'dist-web');

    if (!fs.existsSync(distManifestPath) || !fs.existsSync(distWebPath)) {
      console.warn(`Skipping ${entry.name}: run "pnpm build" first.`);
      continue;
    }

    const mod = await import(pathToFileURL(distManifestPath).href);
    const manifest = mod.manifest;
    const stats = dirSizeStats(distWebPath);

    copyDir(distWebPath, path.join(outDistDir, 'games', manifest.id));
    copyDir(distWebPath, path.join(portalPublicDir, 'games', manifest.id));

    const budgetStatus = stats.gzipKb <= BUNDLE_BUDGET_KB ? 'OK' : 'WARN';
    console.log(
      `[catalog] ${manifest.id} v${manifest.version} — ${stats.rawKb} KB raw / ${stats.gzipKb} KB gzip (${budgetStatus} <= ${BUNDLE_BUDGET_KB} KB)`,
    );

    catalog.push({
      ...manifest,
      entryUrl: `./games/${manifest.id}/index.html`,
      bundle: stats,
    });
  }

  const registry = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    games: catalog,
  };

  const json = JSON.stringify(registry, null, 2) + '\n';
  fs.writeFileSync(path.join(outDistDir, 'registry.json'), json, 'utf8');
  fs.writeFileSync(path.join(portalPublicDir, 'registry.json'), json, 'utf8');
  console.log(`[catalog] Wrote registry.json with ${catalog.length} game(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
