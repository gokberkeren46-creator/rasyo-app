#!/usr/bin/env node
/**
 * Akçera Release & Asset Verification Gate
 * Runs locally (`npm run verify:release`) and in Android/iOS CI before any build starts.
 * Fails fast on version mismatches, stale "Rasyo" brand leaks, missing/corrupt PNG assets,
 * or TypeScript / ESLint errors.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const args = new Set(process.argv.slice(2));
const skipChecks = args.has('--skip-checks');

const errors = [];
const passes = [];

function ok(msg) {
  passes.push(msg);
  console.log(`[PASS] ${msg}`);
}

function fail(msg) {
  errors.push(msg);
  console.error(`[FAIL] ${msg}`);
}

function readPngDimensions(relPath) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    return { error: `Eksik dosya: ${relPath}` };
  }
  const buf = fs.readFileSync(fullPath);
  if (buf.length < 24) {
    return { error: `Bozuk/çok küçük PNG: ${relPath} (${buf.length} B)` };
  }
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) {
    if (buf[i] !== sig[i]) {
      return { error: `Geçersiz PNG imzası: ${relPath}` };
    }
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height, bytes: buf.length };
}

// 1. Version consistency check
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const appVersionTs = fs.readFileSync(path.join(ROOT, 'src/constants/appVersion.ts'), 'utf8');
const serverJs = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

const appJsonVersion = appJson.expo && appJson.expo.version;
const pkgVersion = pkgJson.version;
const appVersionMatch = appVersionTs.match(/APP_VERSION\s*=\s*'v\.?([^']+)'/);
const appVersionClean = appVersionMatch ? appVersionMatch[1] : null;
const appVersionSemver =
  appVersionClean && /^\d+\.\d+$/.test(appVersionClean)
    ? `${appVersionClean}.0`
    : appVersionClean;
const serverVersionMatch = serverJs.match(/version:\s*'([^']+)'/);
const serverVersion = serverVersionMatch ? serverVersionMatch[1] : null;

if (
  appJsonVersion &&
  appJsonVersion === pkgVersion &&
  appJsonVersion === appVersionSemver &&
  appJsonVersion === serverVersion
) {
  ok(`Sürüm tutarlılığı doğrulandı: v.${appVersionClean} (semver ${appJsonVersion})`);
} else {
  fail(
    `Sürüm uyuşmazlığı! app.json=${appJsonVersion}, package.json=${pkgVersion}, appVersion.ts=${appVersionClean}, server.js=${serverVersion}`
  );
}

// 2. App display name & brand leak check
if (appJson.expo && appJson.expo.name === 'Hesap & Kitap') {
  ok('app.json expo.name === "Hesap & Kitap"');
} else {
  fail(`app.json expo.name hatalı: "${appJson.expo && appJson.expo.name}"`);
}

const brandFiles = [
  'App.tsx',
  'app.json',
  'public/index.html',
  'public/manifest.json',
  'src/components/WelcomeAuthScreen.tsx',
  'src/components/SuperAppLayout.tsx',
  'src/components/PinLockScreen.tsx',
];

for (const rel of brandFiles) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  if (/\bRasyo\b|\bAkçera\b/.test(text)) {
    fail(`Eski marka kalıntısı (Rasyo/Akçera) tespit edildi: ${rel}`);
  } else {
    ok(`Marka temizliği doğrulandı: ${rel}`);
  }
}

// 3. Required PNG logo & icon asset integrity
const requiredAssets = [
  { file: 'assets/logo-light.png', width: 1114, height: 596 },
  { file: 'assets/logo-dark.png', width: 1114, height: 596 },
  { file: 'assets/icon.png', width: 1024, height: 1024 },
  { file: 'assets/splash-icon.png', width: 1024, height: 1024 },
  { file: 'assets/android-icon-foreground.png', width: 1024, height: 1024 },
  { file: 'assets/android-icon-monochrome.png', width: 1024, height: 1024 },
  { file: 'assets/favicon.png', width: 128, height: 128 },
  { file: 'public/icon-512.png', width: 512, height: 512 },
  { file: 'public/icon-192.png', width: 192, height: 192 },
  { file: 'public/apple-touch-icon.png', width: 180, height: 180 },
];

for (const spec of requiredAssets) {
  const res = readPngDimensions(spec.file);
  if (res.error) {
    fail(res.error);
  } else if (res.width !== spec.width || res.height !== spec.height) {
    fail(
      `Görsel boyutu beklenenden farklı (${spec.file}): ${res.width}x${res.height} (beklenen: ${spec.width}x${spec.height})`
    );
  } else {
    ok(`PNG doğrulandı: ${spec.file} (${res.width}x${res.height}, ${res.bytes} B)`);
  }
}

// 4. .gcloudignore safety check (must never exclude dist/assets)
const gcloudIgnore = fs.readFileSync(path.join(ROOT, '.gcloudignore'), 'utf8');
if (/^assets\/$/m.test(gcloudIgnore)) {
  fail('.gcloudignore içinde köksüz "assets/" satırı var — dist/assets/ dışlanabilir!');
} else {
  ok('.gcloudignore dist/assets/ koruması doğrulandı');
}

// 5. TypeScript & ESLint verification
if (!skipChecks) {
  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  try {
    execSync(`${npxBin} tsc --noEmit`, { stdio: 'inherit', cwd: ROOT });
    ok('TypeScript (tsc --noEmit) 0 hata');
  } catch {
    fail('TypeScript (tsc --noEmit) hata verdi');
  }

  try {
    execSync(`${npxBin} eslint .`, { stdio: 'inherit', cwd: ROOT });
    ok('ESLint (eslint .) 0 hata');
  } catch {
    fail('ESLint (eslint .) hata verdi');
  }
}

console.log(`\nÖzet: ${passes.length} başarılı, ${errors.length} hata.`);
if (errors.length > 0) {
  process.exit(1);
}
