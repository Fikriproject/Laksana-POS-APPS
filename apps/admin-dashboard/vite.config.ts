import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

interface BuildMeta {
  version: string;
  buildId: string;
  builtAt: string;
  notes: string;
}

function getBuildMetadata(): BuildMeta {
  let pkgVersion = '1.14.0';
  try {
    const pkgRaw = fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8');
    const pkg = JSON.parse(pkgRaw);
    if (pkg?.version && pkg.version !== '0.0.0') {
      pkgVersion = pkg.version;
    }
  } catch {
    // Fallback version
  }

  let gitHash = 'local';
  let notes = '';

  try {
    gitHash = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim() || 'local';
  } catch {
    // Fallback if git is unavailable
  }

  try {
    notes = execSync('git log -1 --pretty=%s', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    // Ignore git log error
  }

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

  return {
    version: pkgVersion,
    buildId: `${stamp}-${gitHash}`,
    builtAt: now.toISOString(),
    notes: notes || 'Pembaruan sistem Laksana POS',
  };
}

function laksanaVersionAndSwPlugin(meta: BuildMeta): Plugin {
  return {
    name: 'laksana-version-and-sw',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(JSON.stringify(meta, null, 2));
      });
    },
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;

      // 1. Write dist/version.json (checked silently by connected tablets/PCs)
      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify(meta, null, 2),
        'utf-8'
      );

      // 2. Collect built assets so the Service Worker precaches the exact version bundle atomically
      const assetsDir = path.join(distDir, 'assets');
      let builtAssets: string[] = [];
      if (fs.existsSync(assetsDir)) {
        builtAssets = fs
          .readdirSync(assetsDir)
          .filter((f) => /\.(js|css|woff2?|svg|png)$/i.test(f))
          .map((f) => `/assets/${f}`);
      }

      // 3. Stamp dist/sw.js with unique CACHE_NAME & built asset list
      const swPath = path.join(distDir, 'sw.js');
      if (fs.existsSync(swPath)) {
        let swContent = fs.readFileSync(swPath, 'utf-8');
        swContent = swContent
          .replace(/__CACHE_NAME__/g, `laksana-pos-${meta.buildId}`)
          .replace(
            /\/\*__BUILD_ASSETS_START__\*\/\[\]\/\*__BUILD_ASSETS_END__\*\//g,
            JSON.stringify(builtAssets)
          );
        fs.writeFileSync(swPath, swContent, 'utf-8');
      }
    },
  };
}

const buildMeta = getBuildMetadata();

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), laksanaVersionAndSwPlugin(buildMeta)],
  define: {
    __APP_VERSION__: JSON.stringify(buildMeta.version),
    __APP_BUILD_ID__: JSON.stringify(buildMeta.buildId),
    __APP_BUILT_AT__: JSON.stringify(buildMeta.builtAt),
    __APP_NOTES__: JSON.stringify(buildMeta.notes),
  },
  build: {
    sourcemap: false, // Mencegah source code terbongkar di browser saat produksi
  },
  server: {
    host: true, // Expose to network
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/uploads': 'http://127.0.0.1:8000',
      '/storage': 'http://127.0.0.1:8000',
    },
  },
});
