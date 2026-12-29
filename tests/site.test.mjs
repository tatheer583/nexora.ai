import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PUBLIC = path.join(ROOT, 'public');

// A fresh clone has no generated site. Pages builds first, in which case
// inspect that exact output and never repair a partial build during a test.
if (!fs.existsSync(DIST)) {
  const { build } = await import('vite');
  await build({ root: ROOT });
  await import('../scripts/postbuild.mjs');
}

const FORBIDDEN_PATTERNS = [
  /sk-[a-zA-Z0-9]{20,}/,
  /ghp_[a-zA-Z0-9]{20,}/,
  /github_pat_[a-zA-Z0-9_]{20,}/,
  /AIzaSy[a-zA-Z0-9_-]{20,}/,
  /nexora-downloads\.waqar-ahmed/i,
  /TabX[\\/]CRM/i,
  /\.sqlite3/i,
];

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

test('dist build output contains all required public files and assets', () => {
  const required = [
    'index.html',
    '404.html',
    'favicon.svg',
    'releases.json',
    'community-manifest.json',
    'update-manifest.json',
    'install.ps1',
    'install.sh',
    'robots.txt',
    'sitemap.xml',
    '.nojekyll',
    path.join('screenshots', 'desktop-onboarding.png'),
    path.join('screenshots', 'desktop-workspace-chat.png'),
    path.join('screenshots', 'desktop-models-hub.png'),
    path.join('screenshots', 'desktop-colab-mcp.png'),
    path.join('screenshots', 'desktop-workflow.png'),
    path.join('screenshots', 'desktop-security-updates.png'),
  ];
  for (const rel of required) {
    const full = path.join(DIST, rel);
    assert.ok(fs.existsSync(full), `Missing built file: ${rel}`);
    if (rel !== '.nojekyll') {
      assert.ok(fs.statSync(full).size > 0, `Built file is empty: ${rel}`);
    }
  }
});

test('index.html, 404.html, robots.txt, and sitemap.xml use /nexora.ai/ subpath assets and SEO metadata', () => {
  const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  assert.match(indexHtml, /\/nexora\.ai\/assets\//, 'Vite assets must resolve under /nexora.ai/assets/');
  assert.match(indexHtml, /\/nexora\.ai\/favicon\.svg/, 'Favicon must resolve under /nexora.ai/');
  assert.match(indexHtml, /<meta property="og:title"/, 'Open Graph title tag missing');
  assert.match(indexHtml, /<link rel="canonical" href="https:\/\/tatheer583\.github\.io\/nexora\.ai\/"/, 'Canonical URL missing');
  assert.match(indexHtml, /<meta property="og:url" content="https:\/\/tatheer583\.github\.io\/nexora\.ai\/"/, 'OG URL missing');
  assert.match(indexHtml, /<meta property="og:image" content="https:\/\/tatheer583\.github\.io\/nexora\.ai\/screenshots\/desktop-workspace-chat\.png"/, 'OG image URL missing');
  assert.match(indexHtml, /<meta name="twitter:image" content="https:\/\/tatheer583\.github\.io\/nexora\.ai\/screenshots\/desktop-workspace-chat\.png"/, 'Twitter image URL missing');
  assert.match(indexHtml, /Nexora AI/, 'Title/brand missing');
  assert.doesNotMatch(indexHtml, /\/nexora-downloads\//, 'Stale /nexora-downloads/ path must not appear in dist/index.html');

  const notFoundHtml = fs.readFileSync(path.join(DIST, '404.html'), 'utf8');
  assert.match(notFoundHtml, /404/, '404 marker missing');
  assert.match(notFoundHtml, /\/nexora\.ai\//, '404 page must link back to /nexora.ai/');
  assert.match(notFoundHtml, /\/nexora\.ai\/favicon\.svg/, '404 favicon must use /nexora.ai/');
  assert.match(notFoundHtml, /https:\/\/github\.com\/tatheer583\/nexora\.ai\/releases/, '404 page must link to canonical GitHub releases');
  assert.doesNotMatch(notFoundHtml, /\/nexora-downloads\//, 'Stale /nexora-downloads/ path must not appear in dist/404.html');

  const robotsTxt = fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
  assert.match(robotsTxt, /https:\/\/tatheer583\.github\.io\/nexora\.ai\/sitemap\.xml/, 'robots.txt must point to /nexora.ai/sitemap.xml');
  const sitemapXml = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  assert.match(sitemapXml, /https:\/\/tatheer583\.github\.io\/nexora\.ai\//, 'sitemap.xml must use /nexora.ai/');
  assert.doesNotMatch(sitemapXml, /nexora-downloads/, 'sitemap.xml must not reference old /nexora-downloads/ path');
});

test('releases.json schema, checksums, and platform honesty rules pass', () => {
  const releases = JSON.parse(fs.readFileSync(path.join(DIST, 'releases.json'), 'utf8'));
  assert.equal(releases.product, 'Nexora AI');
  assert.equal(releases.company, 'Nexora Digital Labs');
  assert.match(releases.tag, /^v\d+\.\d+\.\d+/);
  assert.match(releases.releaseDate, /^\d{4}-\d{2}-\d{2}$/);

  const winX64 = releases.desktop['windows-x64'];
  assert.equal(winX64.available, true);
  assert.equal(releases.releasesUrl, 'https://github.com/tatheer583/nexora.ai/releases');
  assert.equal(releases.releaseTagUrl, 'https://github.com/tatheer583/nexora.ai/releases/tag/v1.0.2-preview.10');
  assert.equal(releases.communityManifestUrl, 'https://tatheer583.github.io/nexora.ai/community-manifest.json');
  assert.equal(winX64.downloadUrl, releases.releasesUrl + '/download/' + releases.tag + '/' + winX64.fileName);
  assert.equal(winX64.fileName, 'NexoraAIDesktop-Setup-1.0.2-preview.10-x64.exe');
  assert.equal(winX64.signed, false);
  assert.equal(winX64.sha256, '760C70074D0D2DDD6B8B918C7CD342F88586AE1D53BB8DA26A6D2835F22E8014');
  assert.equal(winX64.sizeBytes, 155912704);
  assert.match(winX64.sha256, /^[A-F0-9]{64}$/);
  assert.ok(winX64.sizeBytes > 10_000_000, 'Desktop installer size should reflect real binary size');
  assert.match(releases.desktop.linux.downloadUrl, /^https:\/\/github\.com\/tatheer583\/nexora\.ai\/releases\/download\/v1\.0\.1-preview\.9\//);
  assert.match(releases.desktop.linux.secondaryPackage.downloadUrl, /^https:\/\/github\.com\/tatheer583\/nexora\.ai\/releases\/download\/v1\.0\.1-preview\.9\//);
  assert.match(releases.cli.windowsZip.downloadUrl, /^https:\/\/github\.com\/tatheer583\/nexora\.ai\/releases\/download\/v1\.0\.1-preview\.9\//);
  assert.match(releases.cli.unixTarball.downloadUrl, /^https:\/\/github\.com\/tatheer583\/nexora\.ai\/releases\/download\/v1\.0\.1-preview\.9\//);
  assert.equal(releases.cli.installScripts.powershell, 'irm https://tatheer583.github.io/nexora.ai/install.ps1 | iex');
  assert.equal(releases.cli.installScripts.bash, 'curl -fsSL https://tatheer583.github.io/nexora.ai/install.sh | bash');

  // Unavailable desktop builds must honestly have available: false and downloadUrl: null
  for (const key of ['windows-arm64', 'macos', 'linux']) {
    const item = releases.desktop[key];
    if (!item.available) {
      assert.equal(item.downloadUrl, null, `${key} unavailable build must not carry a fake download URL`);
      assert.equal(item.sha256, null, `${key} unavailable build must not carry a fake SHA-256`);
    }
  }

  // CLI manifest must never falsely claim npm is published unless true
  assert.equal(releases.cli.npmPublished, false);
  assert.match(releases.cli.windowsZip.sha256, /^[A-F0-9]{64}$/);
  assert.match(releases.cli.unixTarball.sha256, /^[A-F0-9]{64}$/);

  // Install scripts must match releases.json version, canonical repo URL, & SHA-256 exactly
  const ps1 = fs.readFileSync(path.join(DIST, 'install.ps1'), 'utf8');
  const sh = fs.readFileSync(path.join(DIST, 'install.sh'), 'utf8');
  assert.ok(ps1.includes(`$Version = '${releases.cli.version}'`), 'install.ps1 version mismatch');
  assert.ok(ps1.includes(releases.cli.windowsZip.downloadUrl), 'install.ps1 canonical URL mismatch');
  assert.ok(ps1.includes(releases.cli.windowsZip.sha256), 'install.ps1 SHA-256 mismatch');
  assert.ok(sh.includes(`VERSION="${releases.cli.version}"`), 'install.sh version mismatch');
  assert.ok(sh.includes(releases.cli.unixTarball.downloadUrl), 'install.sh canonical URL mismatch');
  assert.ok(sh.includes(releases.cli.unixTarball.sha256), 'install.sh SHA-256 mismatch');
  assert.doesNotMatch(sh, /\r\n/, 'install.sh must remain LF-only');

  // Community manual manifest must match releases.json & enforce trusted HTTPS GitHub Releases origin
  const community = JSON.parse(fs.readFileSync(path.join(DIST, 'community-manifest.json'), 'utf8'));
  const windows = JSON.parse(fs.readFileSync(path.join(DIST, 'community-windows-manifest.json'), 'utf8'));
  assert.equal(releases.windowsManifestUrl, 'https://tatheer583.github.io/nexora.ai/community-windows-manifest.json');
  assert.equal(windows.latestVersion, releases.latestVersion);
  assert.equal(windows.tag, releases.tag);
  assert.deepEqual(Object.keys(windows.platforms), ['windows-x64']);
  const asset = windows.platforms['windows-x64'];
  for (const key of ['fileName', 'sha256', 'signed', 'sizeBytes']) assert.equal(asset[key], winX64[key]);
  const trustedAlias = url => url.replace('/nexora.ai/', '/nexora-downloads/');
  assert.equal(asset.downloadUrl, trustedAlias(winX64.downloadUrl));
  assert.equal(windows.checksumsUrl, trustedAlias(releases.checksumsUrl));
  assert.equal(windows.releaseNotesUrl, trustedAlias(releases.releaseTagUrl));
  assert.equal(community.latestVersion, releases.cli.version);
  assert.equal(community.tag, 'v1.0.1-preview.9');
  assert.equal(community.checksumsUrl, trustedAlias(releases.linuxCliChecksumsUrl));
  assert.equal(community.platforms['cli-windows-zip'].sha256, releases.cli.windowsZip.sha256);
  assert.equal(community.platforms['cli-unix-tarball'].sha256, releases.cli.unixTarball.sha256);
  if (releases.desktop.linux?.available) {
    assert.equal(community.platforms['linux-x64-deb'].sha256, releases.desktop.linux.sha256);
    assert.match(community.platforms['linux-x64-deb'].downloadUrl, /^https:\/\/github\.com\/tatheer583\/nexora-downloads\/releases\/download\//);
    if (releases.desktop.linux.secondaryPackage) {
      assert.equal(community.platforms['linux-x64-tarball'].sha256, releases.desktop.linux.secondaryPackage.sha256);
      assert.match(community.platforms['linux-x64-tarball'].downloadUrl, /^https:\/\/github\.com\/tatheer583\/nexora-downloads\/releases\/download\//);
    }
  }
  for (const key of ['windows-x64', 'linux-x64-deb', 'linux-x64-tarball', 'cli-windows-zip', 'cli-unix-tarball']) {
    assert.match(
      community.platforms[key].downloadUrl,
      /^https:\/\/github\.com\/tatheer583\/nexora-downloads\/releases\/download\//,
      `community-manifest ${key} must use trusted HTTPS GitHub Releases origin`,
    );
  }
  assert.equal(releases.ffmpegNotice.sourceArchive, 'ffmpeg-source-electron-v45.8.2-chromium-9db86ce5.tar.gz');
  assert.equal(releases.ffmpegNotice.sourceArchiveUrl, releases.releasesUrl + '/download/' + releases.tag + '/' + releases.ffmpegNotice.sourceArchive);
  assert.doesNotMatch(JSON.stringify(releases), /win32-x64\.zip/i, 'Inventory-only Windows portable ZIP must not be published');
  assert.doesNotMatch(JSON.stringify(releases), /nexora-downloads/i, 'releases.json must use canonical nexora.ai URLs');
  assert.doesNotMatch(JSON.stringify(community), /win32-x64\.zip/i, 'Inventory-only Windows portable ZIP must not be in community manifest');

  // Legacy auto-update feed must stay frozen on preview.8 so live automatic updates remain disabled across manual previews
  const legacyRaw = fs.readFileSync(path.join(DIST, 'update-manifest.json'));
  const legacySha = crypto.createHash('sha256').update(legacyRaw).digest('hex');
  assert.equal(legacySha, '21d263ee1c8cd5059c0bac112c2dc6dba02bed45c2e4edd4d414479b07767dbc');
  const upd = JSON.parse(legacyRaw.toString('utf8'));
  assert.equal(upd.tag, 'v1.0.0-preview.8');
  for (const key of ['windows-x64', 'cli-windows-zip', 'cli-unix-tarball']) {
    assert.match(
      upd.platforms[key].downloadUrl,
      /^https:\/\/github\.com\/tatheer583\/nexora-downloads\/releases\/download\//,
      `update-manifest ${key} must use trusted HTTPS GitHub Releases origin`,
    );
  }
});

test('install instructions point to the released filenames and a real manual manifest', () => {
  const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
  const data = JSON.parse(read('public/releases.json'));
  const files = [data.desktop['windows-x64'], data.desktop.linux, data.desktop.linux.secondaryPackage,
    data.cli.windowsZip, data.cli.unixTarball];
  const docs = ['README.md', 'docs/WINDOWS_SMARTSCREEN.md', 'docs/LINUX_INSTALL.md',
    'docs/CHECKSUM_VERIFICATION.md', 'docs/cli-command-reference.md'].map(read);
  for (const doc of docs) {
    assert.doesNotMatch(doc, /NexoraAIDesktop-\S*<version>|github\.com\/tatheer583\/nexora-downloads\//);
  }
  for (const entry of files) assert.ok(docs[3].includes(entry.fileName), entry.fileName);
  assert.ok(docs[0].includes(files[0].fileName) && docs[1].includes(files[0].fileName));
  for (const entry of files.slice(1, 3)) assert.ok(docs[0].includes(entry.fileName) && docs[2].includes(entry.fileName));
  for (const doc of [docs[0], docs[2], docs[4]]) assert.ok(doc.includes('--manifest ./public/community-manifest.json'));
  for (const name of ['releases.json', 'community-manifest.json', 'community-windows-manifest.json', 'update-manifest.json']) {
    assert.equal(read('public/' + name), read('dist/' + name));
  }
});

test('both CLI installers pin released hashes and launch from a separate install directory', () => {
  const { cli } = JSON.parse(fs.readFileSync(path.join(DIST, 'releases.json'), 'utf8'));
  const shell = fs.readFileSync(path.join(DIST, 'install.sh'), 'utf8');
  const ps = fs.readFileSync(path.join(DIST, 'install.ps1'), 'utf8');
  for (const [script, bundle] of [[shell, cli.unixTarball], [ps, cli.windowsZip]]) {
    assert.ok(script.includes(bundle.downloadUrl));
    assert.ok(script.includes(bundle.sha256));
    assert.ok(script.includes('22.14'));
  }
  assert.ok(shell.includes('ln -sf "${INSTALL_DIR}/nexora.mjs" "${BIN_DIR}/nexora"'));
  assert.ok(shell.includes('cd -- "$INSTALL_DIR" && pwd -P'));
  assert.ok(ps.includes("Join-Path $InstallDir 'nexora.cmd'"));
  assert.ok(ps.indexOf('SHA-256 mismatch') < ps.indexOf('Expand-Archive'));
  assert.ok(ps.indexOf('failed to start') < ps.indexOf('SetEnvironmentVariable'));
});

test('no private data, secrets, or sensitive references exist in public/ or dist/', () => {
  const files = [...walkFiles(PUBLIC), ...walkFiles(DIST)];
  for (const file of files) {
    if (/\.(jpg|jpeg|png|webp|ico|woff2?)$/i.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const pattern of FORBIDDEN_PATTERNS) {
      assert.doesNotMatch(text, pattern, `Forbidden pattern ${pattern} matched in ${path.relative(ROOT, file)}`);
    }
  }
});

test('platform hints keep phones, unsupported CPUs and unknown visitors off the Windows installer', async () => {
  const { detectVisitorPlatform } = await import('../src/platform.ts');
  for (const [userAgent, platform, maxTouchPoints, expected] of [
    ['Windows NT 10.0; Win64; x64', 'Win32', 0, 'windows-x64'],
    ['Windows NT 10.0; ARM64', 'Win32', 0, 'windows-arm64'],
    ['Linux x86_64', 'Linux x86_64', 0, 'linux'],
    ['Linux; Android 14', 'Linux armv8', 5, 'mobile'],
    ['iPhone; CPU iPhone OS 17 like Mac OS X', 'iPhone', 5, 'mobile'],
    ['Macintosh; Intel Mac OS X', 'MacIntel', 5, 'mobile'],
    ['Macintosh; Intel Mac OS X', 'MacIntel', 0, 'macos'],
    ['CrOS x86_64', 'Linux x86_64', 0, 'other'],
    ['Linux aarch64', 'Linux aarch64', 0, 'other'],
    ['Windows NT 10.0', 'Win32', 0, 'other'],
    ['', '', 0, 'other'],
  ]) {
    assert.equal(detectVisitorPlatform({ userAgent, platform, maxTouchPoints }), expected, userAgent);
  }
});
