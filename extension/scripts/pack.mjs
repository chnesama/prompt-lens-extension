#!/usr/bin/env node
/**
 * Zero-dependency release packager for Chrome Web Store.
 * Whitelists only runtime extension files (manifest.json, _locales/, assets/, src/),
 * excludes macOS AppleDouble (._*), .DS_Store, tests/, scripts/, and package.json,
 * and writes ../dist/prompt-lens-<version>.zip.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const distDir = path.join(repoRoot, 'dist');

const manifest = JSON.parse(fs.readFileSync(path.join(extRoot, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(extRoot, 'package.json'), 'utf8'));

if (manifest.version !== pkg.version) {
  throw new Error(
    `Version mismatch: manifest.json (${manifest.version}) !== package.json (${pkg.version})`
  );
}

const INCLUDE_TOP_LEVEL = ['manifest.json', '_locales', 'assets', 'src'];
const REQUIRED_ENTRIES = [
  'manifest.json',
  'assets/icon-16.png',
  'assets/icon-32.png',
  'assets/icon-48.png',
  'assets/icon-128.png',
  'assets/bg-pattern.svg',
  'src/background/service-worker.js',
  'src/content/picker.js',
  'src/sidepanel/sidepanel.html',
  'src/options/options.html',
];

function collectFiles(absPath, relPrefix, out) {
  const base = path.basename(absPath);
  if (base.startsWith('.')) return; // Skip .DS_Store, ._* AppleDouble, etc.
  const stat = fs.statSync(absPath);
  if (stat.isDirectory()) {
    const entries = fs.readdirSync(absPath).sort();
    for (const entry of entries) {
      if (entry.startsWith('.')) continue;
      collectFiles(path.join(absPath, entry), relPrefix ? `${relPrefix}/${entry}` : entry, out);
    }
  } else if (stat.isFile()) {
    out.push({ absPath, zipPath: relPrefix });
  }
}

const files = [];
for (const name of INCLUDE_TOP_LEVEL) {
  const target = path.join(extRoot, name);
  if (!fs.existsSync(target)) {
    throw new Error(`Missing required path: ${name}`);
  }
  collectFiles(target, name, files);
}

const entrySet = new Set(files.map(f => f.zipPath));
for (const req of REQUIRED_ENTRIES) {
  if (!entrySet.has(req)) {
    throw new Error(`Missing required archive entry: ${req}`);
  }
}

// CRC32 table
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  return { dosDate, dosTime };
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const now = new Date();
  const { dosDate, dosTime } = dosDateTime(now);

  for (const { absPath, zipPath } of entries) {
    const raw = fs.readFileSync(absPath);
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = compressed.length < raw.length;
    const payload = useDeflate ? compressed : raw;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(raw);
    const nameBuf = Buffer.from(zipPath, 'utf8');

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(dosTime, 10);
    localHdr.writeUInt16LE(dosDate, 12);
    localHdr.writeUInt32LE(checksum, 14);
    localHdr.writeUInt32LE(payload.length, 18);
    localHdr.writeUInt32LE(raw.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, payload);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(dosTime, 12);
    centralHdr.writeUInt16LE(dosDate, 14);
    centralHdr.writeUInt32LE(checksum, 16);
    centralHdr.writeUInt32LE(payload.length, 20);
    centralHdr.writeUInt32LE(raw.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

fs.mkdirSync(distDir, { recursive: true });
const outName = `prompt-lens-${manifest.version}.zip`;
const outPath = path.join(distDir, outName);
const zipBuffer = buildZip(files);
fs.writeFileSync(outPath, zipBuffer);

console.log(
  `Packed ${files.length} files -> dist/${outName} (${(zipBuffer.length / 1024).toFixed(1)} KB)`
);
