/**
 * The byte codecs of the `.rise` format (DESIGN §8): standard base64 and Float32 arrays as
 * base64 of their little-endian bytes, exact for every bit pattern (NaN payloads and -0
 * included, DESIGN §7.5 rule 10). Pure: no btoa/atob, so it runs in the pure layer.
 */

/** A file that is not a readable `.rise` document (bad JSON, wrong tag, newer version, bad field). */
export class RiseFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RiseFormatError';
  }
}

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const ENC = new Uint16Array(64);
const DEC = new Int16Array(128).fill(-1);
for (let i = 0; i < 64; i++) { ENC[i] = ALPHA.charCodeAt(i); DEC[ENC[i]] = i; }
/** Whether this platform stores numbers little-endian. */
export const LITTLE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const CHUNK = 3 * 4096; // bytes per String.fromCharCode batch (well under engine argument limits)
const charBuf = new Uint16Array((CHUNK / 3) * 4);

/** Standard base64 (RFC 4648, padded) of raw bytes. */
export function bytesToBase64(b: Uint8Array): string {
  const parts: string[] = [];
  const n = b.length;
  for (let off = 0; off < n; off += CHUNK) {
    const end = Math.min(n, off + CHUNK);
    let k = 0, i = off;
    for (; i + 2 < end; i += 3) {
      const v = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
      charBuf[k++] = ENC[v >>> 18]; charBuf[k++] = ENC[(v >>> 12) & 63];
      charBuf[k++] = ENC[(v >>> 6) & 63]; charBuf[k++] = ENC[v & 63];
    }
    if (i < end) { // tail (only in the last chunk, since CHUNK is a multiple of 3)
      const v = (b[i] << 16) | (i + 1 < end ? b[i + 1] << 8 : 0);
      charBuf[k++] = ENC[v >>> 18]; charBuf[k++] = ENC[(v >>> 12) & 63];
      charBuf[k++] = i + 1 < end ? ENC[(v >>> 6) & 63] : 61;
      charBuf[k++] = 61;
    }
    parts.push(String.fromCharCode.apply(null, charBuf.subarray(0, k) as unknown as number[]));
  }
  return parts.join('');
}

/** Decode standard base64 (padding optional). Throws RiseFormatError on any invalid character or length. */
export function base64ToBytes(s: string): Uint8Array {
  let len = s.length;
  while (len > 0 && s.charCodeAt(len - 1) === 61) len--;
  const pad = s.length - len;
  if (pad > 2 || len % 4 === 1 || (pad > 0 && s.length % 4 !== 0)) throw new RiseFormatError('invalid base64 length');
  const out = new Uint8Array((len * 3) >>> 2);
  let o = 0, acc = 0, bits = 0;
  for (let i = 0; i < len; i++) {
    const c = s.charCodeAt(i);
    const d = c < 128 ? DEC[c] : -1;
    if (d < 0) throw new RiseFormatError(`invalid base64 character at ${i}`);
    acc = ((acc << 6) | d) & 0xffffff;
    bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (acc >>> bits) & 255; }
  }
  return out;
}

function swap32(b: Uint8Array): void {
  for (let i = 0; i + 3 < b.length; i += 4) {
    const t0 = b[i], t1 = b[i + 1];
    b[i] = b[i + 3]; b[i + 1] = b[i + 2]; b[i + 2] = t1; b[i + 3] = t0;
  }
}

/** Base64 of a Float32Array's little-endian bytes (exact: every bit pattern survives). */
export function encodeF32(a: Float32Array): string {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  if (LITTLE) return bytesToBase64(b);
  const c = b.slice();
  swap32(c);
  return bytesToBase64(c);
}

/** Inverse of encodeF32. Throws RiseFormatError if the data is not whole Float32 values. */
export function decodeF32(s: string): Float32Array {
  const b = base64ToBytes(s);
  if (b.length % 4 !== 0) throw new RiseFormatError('Float32 data length is not a multiple of 4 bytes');
  if (!LITTLE) swap32(b);
  return new Float32Array(b.buffer, 0, b.length >>> 2);
}
