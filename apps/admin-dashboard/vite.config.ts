import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export interface ReleaseEntry {
  version: string;
  tag: string;
  date: string;
  title: string;
  desc: string;
}

interface BuildMeta {
  version: string;
  tag: string;
  commit: string;
  branch: string;
  buildId: string;
  builtAt: string;
  notes: string;
}

const REPO_ROOT = path.resolve(__dirname, '../..');

function runGit(command: string): string {
  try {
    return execSync(`git ${command}`, {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

function readSemverFromFile(filePath: string, extract?: (raw: string) => string): string {
  try {
    if (!fs.existsSync(filePath)) return '';
    const raw = fs.readFileSync(filePath, 'utf-8');
    const val = (extract ? extract(raw) : raw).trim().replace(/^v/i, '');
    return /^\d+\.\d+\.\d+$/.test(val) ? val : '';
  } catch {
    return '';
  }
}

function compareSemverDesc(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function parseChangelogReleases(): ReleaseEntry[] {
  const changelogPath = path.join(REPO_ROOT, 'CHANGELOG.md');
  if (!fs.existsSync(changelogPath)) return [];

  const content = fs.readFileSync(changelogPath, 'utf-8');
  const lines = content.split(/\r?\n/);
  const entries: ReleaseEntry[] = [];
  let current: ReleaseEntry | null = null;
  const bullets: string[] = [];

  const flush = () => {
    if (!current) return;
    if (bullets.length > 0) {
      const firstClean = bullets[0]
        .replace(/\s*\(`[a-f0-9]+`\)$/, '')
        .replace(/`/g, '');
      const headlinePart = firstClean.split(':')[0]?.trim() || firstClean;
      current.title =
        headlinePart.length <= 72
          ? headlinePart
          : `${headlinePart.slice(0, 69).replace(/\s+\S*$/, '')}...`;
      current.desc = bullets.map((b) => b.replace(/`/g, '')).join(' · ');
    }
    entries.push(current);
    current = null;
    bullets.length = 0;
  };

  for (const line of lines) {
    const headerMatch = line.match(/^##\s+\[?v?(\d+\.\d+\.\d+)\]?(?:\s+-\s+(.+))?/);
    if (headerMatch) {
      flush();
      const version = headerMatch[1];
      current = {
        version,
        tag: `v${version}`,
        date: (headerMatch[2] || '').trim() || new Date().toISOString().slice(0, 10),
        title: `Rilis v${version}`,
        desc: 'Pembaruan sistem Laksana POS.',
      };
      continue;
    }

    if (current && line.trim().startsWith('- ')) {
      bullets.push(line.trim().slice(2).trim());
    }
  }
  flush();

  return entries;
}

function getGitTagReleases(): ReleaseEntry[] {
  const raw = runGit(
    'for-each-ref --sort=-v:refname --format="%(refname:short)%x1f%(creatordate:short)%x1f%(contents:subject)" "refs/tags/v*"'
  );
  if (!raw) return [];

  const list: ReleaseEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const [tag = '', date = '', subject = ''] = line.split('\x1f');
    const cleanVer = tag.trim().replace(/^v/i, '');
    if (!/^\d+\.\d+\.\d+$/.test(cleanVer)) continue;
    list.push({
      version: cleanVer,
      tag: `v${cleanVer}`,
      date: date.trim() || new Date().toISOString().slice(0, 10),
      title: subject.trim() || `Rilis ${tag}`,
      desc: subject.trim() || `Rilis produksi ${tag}`,
    });
  }
  return list;
}

function buildReleaseFeed(meta: BuildMeta): ReleaseEntry[] {
  const map = new Map<string, ReleaseEntry>();

  for (const item of parseChangelogReleases()) {
    map.set(item.version, item);
  }

  for (const tagItem of getGitTagReleases()) {
    const existing = map.get(tagItem.version);
    if (!existing) {
      map.set(tagItem.version, tagItem);
    } else if (!existing.date && tagItem.date) {
      existing.date = tagItem.date;
    }
  }

  if (!map.has(meta.version)) {
    map.set(meta.version, {
      version: meta.version,
      tag: meta.tag,
      date: meta.builtAt.slice(0, 10),
      title: meta.notes || `Rilis ${meta.tag}`,
      desc: meta.notes || 'Pembaruan sistem Laksana POS.',
    });
  }

  return Array.from(map.values()).sort((a, b) => compareSemverDesc(a.version, b.version));
}

function getBuildMetadata(): BuildMeta {
  const envVersion = (process.env.VITE_APP_VERSION || '').trim().replace(/^v/i, '');
  const gitExactTag = runGit('describe --tags --exact-match --match "v[0-9]*.[0-9]*.[0-9]*"')
    .replace(/^v/i, '');
  const gitLatestTag = runGit('describe --tags --abbrev=0 --match "v[0-9]*.[0-9]*.[0-9]*"')
    .replace(/^v/i, '');
  const versionFile = readSemverFromFile(path.join(REPO_ROOT, 'VERSION'));
  const pkgVersion = readSemverFromFile(
    path.resolve(__dirname, 'package.json'),
    (raw) => JSON.parse(raw)?.version || ''
  );

  // Use explicit env version or exact tag at HEAD first, then repo VERSION / package.json, then latest tag
  const resolvedVersion =
    (/^\d+\.\d+\.\d+$/.test(envVersion) ? envVersion : '') ||
    (/^\d+\.\d+\.\d+$/.test(gitExactTag) ? gitExactTag : '') ||
    versionFile ||
    pkgVersion ||
    (/^\d+\.\d+\.\d+$/.test(gitLatestTag) ? gitLatestTag : '') ||
    '1.15.0';

  const gitHash = runGit('rev-parse --short HEAD') || 'local';
  const gitBranch = runGit('rev-parse --abbrev-ref HEAD') || 'main';
  const tagAnnotation = gitExactTag ? runGit(`tag -l --format="%(contents:subject)" v${gitExactTag}`) : '';
  const commitNotes = runGit('log -1 --pretty=%s');
  const notes = tagAnnotation || commitNotes || 'Pembaruan sistem Laksana POS';

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

  return {
    version: resolvedVersion,
    tag: `v${resolvedVersion}`,
    commit: gitHash,
    branch: gitBranch,
    buildId: `${stamp}-${gitHash}`,
    builtAt: now.toISOString(),
    notes,
  };
}

function laksanaVersionAndSwPlugin(meta: BuildMeta, releases: ReleaseEntry[]): Plugin {
  return {
    name: 'laksana-version-and-sw',
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(JSON.stringify(meta, null, 2));
      });
      server.middlewares.use('/releases.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(JSON.stringify(releases, null, 2));
      });
    },
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;

      // 1. Write dist/version.json & dist/releases.json
      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify(meta, null, 2),
        'utf-8'
      );
      fs.writeFileSync(
        path.join(distDir, 'releases.json'),
        JSON.stringify(releases, null, 2),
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
const releaseFeed = buildReleaseFeed(buildMeta);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), laksanaVersionAndSwPlugin(buildMeta, releaseFeed)],
  define: {
    __APP_VERSION__: JSON.stringify(buildMeta.version),
    __APP_BUILD_ID__: JSON.stringify(buildMeta.buildId),
    __APP_BUILT_AT__: JSON.stringify(buildMeta.builtAt),
    __APP_NOTES__: JSON.stringify(buildMeta.notes),
    __APP_TAG__: JSON.stringify(buildMeta.tag),
    __APP_COMMIT__: JSON.stringify(buildMeta.commit),
    __APP_BRANCH__: JSON.stringify(buildMeta.branch),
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
