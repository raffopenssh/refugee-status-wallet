// Strip metadata from a JPEG on the device, before upload.
//
// A phone camera writes the GPS position and the exact capture time into every
// photo (EXIF). This app promises to store no coordinates anywhere — a promise
// that would be a half-truth if a movement history rode along *inside* the
// document blobs, readable by every share-code holder and by anyone who ever
// decrypts the file. So the segments that can carry it are removed here, in the
// browser, before the bytes leave the device.
//
// Lossless and dumb on purpose: whole segments are dropped, pixels untouched,
// no re-encoding (which could fail on odd files and would need canvas/HEIC
// support). Dropped: APP1 (EXIF + XMP), APP13 (IPTC/Photoshop), COM (comments).
// Kept: APP0 (JFIF), APP2 (ICC colour profile — dropping it shifts colours),
// and everything structural. Anything that is not a JPEG passes through
// unchanged — including PDFs, whose metadata cannot be safely edited here.
export function stripJpegMeta(buf: ArrayBuffer): ArrayBuffer {
  const b = new Uint8Array(buf);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return buf;   // not a JPEG
  const out: Uint8Array[] = [b.slice(0, 2)];                        // SOI
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) { out.push(b.slice(i)); break; }             // unparseable: keep rest verbatim
    const marker = b[i + 1];
    if (marker === 0xda) { out.push(b.slice(i)); break; }           // SOS: entropy-coded data to EOF
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) { out.push(b.slice(i)); break; }
    if (marker !== 0xe1 && marker !== 0xed && marker !== 0xfe) out.push(b.slice(i, i + 2 + len));
    i += 2 + len;
  }
  const total = out.reduce((s, x) => s + x.length, 0);
  const res = new Uint8Array(total);
  let o = 0;
  for (const x of out) { res.set(x, o); o += x.length; }
  return res.buffer;
}
