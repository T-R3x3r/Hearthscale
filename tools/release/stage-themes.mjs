import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const resources = fileURLToPath(new URL('../../apps/desktop/resources/themes/', import.meta.url));
const pins = JSON.parse(readFileSync(new URL('./themes.json', import.meta.url), 'utf8'));
const cache = join(tmpdir(), 'hearthscale-theme-archives');
const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32/tar.exe') : 'tar';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

mkdirSync(cache, { recursive: true });
mkdirSync(resources, { recursive: true });
for (const name of readdirSync(resources)) {
  if (name.startsWith('.stage-')) rmSync(join(resources, name), { recursive: true, force: true });
}
for (const { folder, url, sha256 } of pins) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(folder) || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('Invalid bundled theme pin');
  }
  if (new URL(url).protocol !== 'https:') throw new Error(`${folder}: release URL must use HTTPS`);
  const archive = join(cache, `${sha256}.tar.gz`);
  if (!existsSync(archive)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (digest(bytes) !== sha256)
      throw new Error(`${folder}: archive SHA-256 does not match the pin`);
    writeFileSync(archive, bytes);
  }
  if (digest(readFileSync(archive)) !== sha256) {
    throw new Error(`${folder}: cached archive is corrupt; remove ${archive} and rerun`);
  }
  const names = execFileSync(tar, ['-tzf', archive], { encoding: 'utf8' }).trim().split(/\r?\n/);
  if (
    names.some(
      (name) => !name.startsWith(`${folder}/`) || name.includes('..') || name.includes('\\'),
    )
  ) {
    throw new Error(`${folder}: archive contains a path outside its theme folder`);
  }
  const stage = mkdtempSync(join(resources, '.stage-'));
  try {
    execFileSync(tar, ['-xzf', archive, '-C', stage]);
    const source = join(stage, folder);
    const manifest = JSON.parse(readFileSync(join(source, 'manifest.json'), 'utf8'));
    if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
      throw new Error(`${folder}: manifest must name the theme`);
    }
    const target = join(resources, folder);
    if (existsSync(target)) renameSync(target, join(stage, `${folder}.old`));
    renameSync(source, target);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  console.log(`theme: ${folder} (${sha256.slice(0, 12)})`);
}
