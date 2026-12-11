#!/usr/bin/env node
/**
 * Laksana POS - Semantic Version & Changelog Release Helper
 * Syncs VERSION, package.json, apps/admin-dashboard/package.json, and CHANGELOG.md.
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function runGit(cmd) {
    try {
        return execSync(`git ${cmd}`, { cwd: ROOT_DIR, stdio: ['ignore', 'pipe', 'ignore'] })
            .toString()
            .trim();
    } catch {
        return '';
    }
}

function parseSemver(ver) {
    const clean = String(ver || '').trim().replace(/^v/i, '');
    const match = clean.match(/^(\d+)\.(\d+)\.(\d+)$/);
    if (!match) return null;
    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
    };
}

function formatSemver({ major, minor, patch }) {
    return `${major}.${minor}.${patch}`;
}

function getLatestGitTag() {
    return runGit('describe --tags --abbrev=0 --match "v[0-9]*.[0-9]*.[0-9]*"');
}

function getCurrentVersion() {
    const versionFile = path.join(ROOT_DIR, 'VERSION');
    if (fs.existsSync(versionFile)) {
        const parsed = parseSemver(fs.readFileSync(versionFile, 'utf8'));
        if (parsed) return formatSemver(parsed);
    }
    const adminPkg = path.join(ROOT_DIR, 'apps', 'admin-dashboard', 'package.json');
    if (fs.existsSync(adminPkg)) {
        const raw = JSON.parse(fs.readFileSync(adminPkg, 'utf8'));
        const parsed = parseSemver(raw.version);
        if (parsed) return formatSemver(parsed);
    }
    const tagParsed = parseSemver(getLatestGitTag());
    return tagParsed ? formatSemver(tagParsed) : '1.15.0';
}

function getCommitsSinceTag(tag) {
    const range = tag ? `${tag}..HEAD` : '-n 20';
    const raw = runGit(`log ${range} --no-merges --pretty=%H%x1f%s%x1f%b%x1e`);
    if (!raw) return [];
    return raw
        .split('\x1e')
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .map((chunk) => {
            const [hash = '', subject = '', body = ''] = chunk.split('\x1f');
            return { hash: hash.slice(0, 7), subject: subject.trim(), body: body.trim() };
        })
        .filter((c) => !c.subject.startsWith('chore(release):'));
}

function detectBumpFromCommits(commits) {
    let bump = 'patch';
    for (const c of commits) {
        const text = `${c.subject}\n${c.body}`;
        if (/BREAKING CHANGE|^[a-z]+(\([^)]+\))?!:/m.test(text)) {
            return 'major';
        }
        if (/^feat(\([^)]+\))?:/i.test(c.subject)) {
            bump = 'minor';
        }
    }
    return bump;
}

function computeNextVersion(currentVersion, bumpArg, commits) {
    const exact = parseSemver(bumpArg);
    if (exact) return formatSemver(exact);

    const curr = parseSemver(currentVersion) || { major: 1, minor: 15, patch: 0 };
    const effectiveBump = bumpArg === 'auto' ? detectBumpFromCommits(commits) : bumpArg;

    if (effectiveBump === 'major') {
        return formatSemver({ major: curr.major + 1, minor: 0, patch: 0 });
    }
    if (effectiveBump === 'minor') {
        return formatSemver({ major: curr.major, minor: curr.minor + 1, patch: 0 });
    }
    return formatSemver({ major: curr.major, minor: curr.minor, patch: curr.patch + 1 });
}

function updatePackageVersion(pkgPath, nextVersion) {
    if (!fs.existsSync(pkgPath)) return;
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw);
    parsed.version = nextVersion;
    const indent = raw.includes('    "name"') ? 4 : 2;
    fs.writeFileSync(pkgPath, `${JSON.stringify(parsed, null, indent)}\n`, 'utf8');
}

function prependChangelog(nextVersion, commits) {
    const changelogPath = path.join(ROOT_DIR, 'CHANGELOG.md');
    const today = new Date().toISOString().slice(0, 10);
    const lines = commits.length
        ? commits.slice(0, 15).map((c) => `- ${c.subject} (\`${c.hash}\`)`)
        : ['- Pembaruan pemeliharaan & sinkronisasi rilis sistem Laksana POS.'];

    const section = [
        `## [${nextVersion}] - ${today}`,
        '### Ringkasan Rilis',
        ...lines,
        '',
    ].join('\n');

    if (!fs.existsSync(changelogPath)) {
        fs.writeFileSync(changelogPath, `# Changelog Laksana POS\n\n${section}`, 'utf8');
        return;
    }

    const existing = fs.readFileSync(changelogPath, 'utf8');
    if (existing.includes(`## [${nextVersion}]`)) {
        return;
    }

    const marker = existing.indexOf('\n## [');
    if (marker !== -1) {
        const updated = `${existing.slice(0, marker + 1)}${section}\n${existing.slice(marker + 1)}`;
        fs.writeFileSync(changelogPath, updated, 'utf8');
    } else {
        fs.writeFileSync(changelogPath, `${existing.trimEnd()}\n\n${section}`, 'utf8');
    }
}

function writeGithubOutput(values) {
    const outPath = process.env.GITHUB_OUTPUT;
    if (!outPath) return;
    const body = Object.entries(values)
        .map(([k, v]) => `${k}=${v}`)
        .join('\n');
    fs.appendFileSync(outPath, `${body}\n`, 'utf8');
}

function main() {
    const args = process.argv.slice(2);
    const getArg = (flag, fallback) => {
        const idx = args.indexOf(flag);
        return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
    };
    const dryRun = args.includes('--dry-run');
    const bumpArg = getArg('--bump', 'auto');

    const lastTag = getLatestGitTag();
    const currentVersion = getCurrentVersion();
    const commits = getCommitsSinceTag(lastTag);
    const nextVersion = computeNextVersion(currentVersion, bumpArg, commits);
    const nextTag = `v${nextVersion}`;

    if (!dryRun) {
        fs.writeFileSync(path.join(ROOT_DIR, 'VERSION'), `${nextVersion}\n`, 'utf8');
        updatePackageVersion(path.join(ROOT_DIR, 'package.json'), nextVersion);
        updatePackageVersion(path.join(ROOT_DIR, 'apps', 'admin-dashboard', 'package.json'), nextVersion);
        prependChangelog(nextVersion, commits);
    }

    writeGithubOutput({
        previous_version: currentVersion,
        next_version: nextVersion,
        tag: nextTag,
        commit_count: String(commits.length),
    });

    console.log(
        JSON.stringify(
            {
                previousVersion: currentVersion,
                nextVersion,
                tag: nextTag,
                lastTag: lastTag || null,
                commitCount: commits.length,
                dryRun,
            },
            null,
            2
        )
    );
}

main();
