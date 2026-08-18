// Tests for exif.ts — the on-device metadata strip.
//
// The promise "no coordinates are stored" includes the inside of uploaded
// photos. A regression here is silent: the upload still works, the image still
// renders, and every camera photo quietly carries its GPS fix again.
//
// Run: cd web && npx tsx src/exif.test.mjs
import test from 'node:test';
import assert from 'node:assert';
import { stripJpegMeta } from './exif.ts';

const seg = (marker, body) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
const jpeg = (...segs) => new Uint8Array([0xff, 0xd8, ...segs.flat(), 0xff, 0xda, 0x00, 0x04, 1, 2, 9, 9, 0xff, 0xd9]).buffer;
const bytes = (buf) => [...new Uint8Array(buf)];
const hasMarker = (buf, m) => {
  const b = new Uint8Array(buf);
  for (let i = 2; i + 1 < b.length; i++) if (b[i] === 0xff && b[i + 1] === m) return true;
  return false;
};

test('EXIF (APP1), IPTC (APP13) and comments are removed', () => {
  const exif = seg(0xe1, [...'Exif\0\0MM GPS here'].map(c => c.charCodeAt(0)));
  const iptc = seg(0xed, [1, 2, 3]);
  const com = seg(0xfe, [...'shot on my phone'].map(c => c.charCodeAt(0)));
  const out = stripJpegMeta(jpeg(exif, iptc, com));
  assert.ok(!hasMarker(out, 0xe1));
  assert.ok(!hasMarker(out, 0xed));
  assert.ok(!hasMarker(out, 0xfe));
});

test('JFIF, ICC profile and image data survive', () => {
  const jfif = seg(0xe0, [...'JFIF\0'].map(c => c.charCodeAt(0)));
  const icc = seg(0xe2, [...'ICC_PROFILE'].map(c => c.charCodeAt(0)));
  const exif = seg(0xe1, [9, 9, 9]);
  const out = stripJpegMeta(jpeg(jfif, exif, icc));
  assert.ok(hasMarker(out, 0xe0));
  assert.ok(hasMarker(out, 0xe2));
  assert.ok(!hasMarker(out, 0xe1));
  // scan data + EOI intact at the end
  assert.deepEqual(bytes(out).slice(-4), [9, 9, 0xff, 0xd9]);
});

test('non-JPEG passes through untouched (PDF, PNG, garbage)', () => {
  for (const b of [[0x25, 0x50, 0x44, 0x46], [0x89, 0x50, 0x4e, 0x47], [1, 2, 3]]) {
    const buf = new Uint8Array(b).buffer;
    assert.deepEqual(bytes(stripJpegMeta(buf)), b);
  }
});

test('a truncated or lying JPEG is kept verbatim from the bad byte on', () => {
  // declared segment length runs past EOF: nothing may be invented or dropped
  const b = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2]);
  assert.deepEqual(bytes(stripJpegMeta(b.buffer)), [...b]);
});
