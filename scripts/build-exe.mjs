import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const { inject } = require('postject');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const DIST_DIR = path.join(ROOT, 'dist');
const outArgIdx = process.argv.indexOf('--out');
const OUTPUT_EXE =
  outArgIdx !== -1 && process.argv[outArgIdx + 1]
    ? path.resolve(process.argv[outArgIdx + 1])
    : path.join(ROOT, 'TewaKotoba.exe');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
};

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

function cleanStaleHashedAssets() {
  const assetsDir = path.join(DIST_DIR, 'assets');
  if (!fs.existsSync(assetsDir)) return;
  for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
    if (entry.isFile() && /\.(js|css|wasm)$/.test(entry.name)) {
      try {
        fs.unlinkSync(path.join(assetsDir, entry.name));
      } catch {
        // Ignore transient OneDrive file handle locks
      }
    }
  }
}

async function copyFileWithRetry(src, dest, maxAttempts = 8, delayMs = 1000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      fs.copyFileSync(src, dest);
      return;
    } catch (err) {
      const code = err && typeof err === 'object' ? err.code : '';
      if ((code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') && attempt < maxAttempts) {
        console.log(`[build-exe] File busy (${code}), retrying copy (${attempt}/${maxAttempts})...`);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    }
  }
}

function collectFiles(dir, baseDir = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      results.push({ full, route: `/${rel}` });
    }
  }
  return results;
}

/**
 * Removes the Windows PE Authenticode signature entry from a copied node.exe
 * so resource injection does not leave an invalid certificate table behind.
 */
function stripAuthenticodeSignature(exePath) {
  const raw = fs.readFileSync(exePath);
  const buf = Buffer.from(raw);
  if (buf.readUInt16LE(0) !== 0x5a4d) {
    throw new Error('Target executable is not a valid PE binary (missing MZ header).');
  }

  const peOffset = buf.readUInt32LE(0x3c);
  if (buf.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0') {
    throw new Error('Target executable is missing PE signature.');
  }

  const optOffset = peOffset + 24;
  const magic = buf.readUInt16LE(optOffset);
  const dataDirOffset = magic === 0x20b ? optOffset + 112 : optOffset + 96;
  const secDirOffset = dataDirOffset + 4 * 8; // IMAGE_DIRECTORY_ENTRY_SECURITY = 4

  const certOffset = buf.readUInt32LE(secDirOffset);
  const certSize = buf.readUInt32LE(secDirOffset + 4);

  if (certOffset > 0 && certSize > 0) {
    buf.writeUInt32LE(0, secDirOffset);
    buf.writeUInt32LE(0, secDirOffset + 4);
    buf.writeUInt32LE(0, optOffset + 64); // Clear PE checksum

    const finalBuf =
      certOffset + certSize === buf.length ? buf.subarray(0, certOffset) : buf;
    fs.writeFileSync(exePath, finalBuf);
    console.log(`[build-exe] Stripped Authenticode signature (${certSize} bytes).`);
  }
}

async function main() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tewakotoba-sea-'));
  try {
    console.log('[build-exe] 1/5 Building frontend (TypeScript + Vite)...');
    cleanStaleHashedAssets();
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules/typescript/bin/tsc'), '--noEmit'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build'], {
      cwd: ROOT,
      stdio: 'inherit',
    });

    console.log('[build-exe] 2/5 Bundling standalone server with esbuild...');
    const bundledServer = path.join(workDir, 'server.cjs');
    await esbuild.build({
      entryPoints: [path.join(ROOT, 'server/seaEntry.ts')],
      outfile: bundledServer,
      bundle: true,
      platform: 'node',
      target: 'node24',
      format: 'cjs',
      minify: true,
      sourcemap: false,
      logLevel: 'info',
    });

    console.log('[build-exe] 3/5 Collecting embedded frontend assets & generating SEA blob...');
    const distFiles = collectFiles(DIST_DIR);
    const manifest = distFiles.map(({ full, route }) => ({
      route,
      contentType: getContentType(full),
    }));
    const manifestPath = path.join(workDir, 'asset-manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

    const assetsMap = {
      'manifest.json': manifestPath,
    };
    for (const { full, route } of distFiles) {
      assetsMap[route] = full;
    }

    const blobPath = path.join(workDir, 'sea-prep.blob');
    const seaConfigPath = path.join(workDir, 'sea-config.json');
    const seaConfig = {
      main: bundledServer,
      output: blobPath,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: true,
      assets: assetsMap,
    };
    fs.writeFileSync(seaConfigPath, JSON.stringify(seaConfig, null, 2), 'utf8');

    execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], {
      cwd: workDir,
      stdio: 'inherit',
    });

    console.log('[build-exe] 4/5 Preparing Windows executable & injecting SEA blob...');
    const stagedExe = path.join(workDir, 'TewaKotoba.exe');
    fs.copyFileSync(process.execPath, stagedExe);
    stripAuthenticodeSignature(stagedExe);

    const blobBuffer = fs.readFileSync(blobPath);
    await inject(stagedExe, 'NODE_SEA_BLOB', blobBuffer, {
      sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
      overwrite: true,
    });

    console.log(`[build-exe] 5/5 Writing unified executable to ${OUTPUT_EXE}...`);
    fs.mkdirSync(path.dirname(OUTPUT_EXE), { recursive: true });
    try {
      await copyFileWithRetry(stagedExe, OUTPUT_EXE, 5, 800);
    } catch (err) {
      const code = err && typeof err === 'object' ? err.code : '';
      if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') {
        throw new Error(
          'TewaKotoba.exe が起動中のため上書きできません。起動中の TewaKotoba.exe を閉じてから再度 npm run build:exe を実行してください。'
        );
      }
      throw err;
    }

    // Remove legacy duplicate executables if present, and remove release/ only if empty
    const legacyDir = path.join(ROOT, 'release');
    for (const stale of [
      path.join(ROOT, 'TewaKotoba-LocalAI.exe'),
      path.join(legacyDir, 'TewaKotoba.exe'),
      path.join(legacyDir, 'TewaKotoba-LocalAI.exe'),
    ]) {
      if (stale !== OUTPUT_EXE && fs.existsSync(stale)) {
        try {
          fs.unlinkSync(stale);
        } catch {
          // ignore
        }
      }
    }
    if (fs.existsSync(legacyDir)) {
      try {
        if (fs.readdirSync(legacyDir).length === 0) fs.rmdirSync(legacyDir);
      } catch {
        // ignore
      }
    }

    const sizeMb = (fs.statSync(OUTPUT_EXE).size / (1024 * 1024)).toFixed(1);
    console.log(`[build-exe] SUCCESS! Created unified standalone executable:`);
    console.log(`            ${OUTPUT_EXE} (${sizeMb} MB, ${distFiles.length} embedded assets)`);
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}

main().catch((err) => {
  console.error('[build-exe] Failed:', err);
  process.exit(1);
});
