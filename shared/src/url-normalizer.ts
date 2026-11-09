const BLACKLISTED_PARAMS = new Set([
  'fbclid',
  'gclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref',
  'source',
  '_ga',
  '_gl',
  'igshid',
  'si',
]);

/**
 * Implémentation pure TypeScript de SHA-256 (FIPS 180-4) compatible navigateur et Node.js de façon synchrone.
 */
export function sha256Hex(ascii: string): string {
  const bytes = new TextEncoder().encode(ascii);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLen = bytes.length * 8;
  const totalBytes = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(totalBytes);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(totalBytes - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(totalBytes - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < totalBytes; offset += 64) {
    for (let i = 0; i < 16; i++) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export interface NormalizedUrlResult {
  canonicalUrl: string;
  canonicalKey: string;
  hostname: string;
  slug: string;
  hash: string;
  cartridgeId: string;
  repoPath: string;
}

export function isTrackingParam(paramKey: string): boolean {
  const lower = paramKey.toLowerCase();
  if (lower.startsWith('utm_')) return true;
  return BLACKLISTED_PARAMS.has(lower);
}

/**
 * Normalise une URL selon la spécification WebArcade (Section 3.1).
 */
export function normalizeUrl(rawUrl: string): NormalizedUrlResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    parsed = new URL(`https://${rawUrl.replace(/^\/+/, '')}`);
  }

  // 1. Protocole & Hôte : minuscules + suppression de "www."
  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // 2. Chemin (pathname) : décodage URI propre + suppression du slash final (sauf racine "/")
  let pathname = parsed.pathname || '/';
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    // Garde pathname tel quel si séquence URI invalide
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.replace(/\/+$/, '');
  }

  // 3. Filtrage et tri alphabétique des Query Parameters
  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    if (!isTrackingParam(key) && value !== '') {
      keptParams.push([key, value]);
    }
  });
  keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

  const queryString =
    keptParams.length > 0
      ? '?' +
        keptParams
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
          .join('&')
      : '';

  // 4. Suppression du Hash sauf routeur SPA (#!/... ou #/...)
  let spaHash = '';
  if (parsed.hash.startsWith('#!/') || parsed.hash.startsWith('#/')) {
    spaHash = parsed.hash.replace(/\/+$/, '');
  }

  const canonicalKey = `${hostname}${pathname === '/' ? '' : pathname}${queryString}${spaHash}`;
  const canonicalUrl = `https://${hostname}${pathname}${queryString}${spaHash}`;

  // 5. Construction du slug lisible (max 50 caractères) et du hash SHA-256 (8 chars)
  const rawSlugSource = `${pathname === '/' ? 'index' : pathname}${queryString}${spaHash}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // retire les accents
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const slug = (rawSlugSource || 'index').slice(0, 50).replace(/_+$/, '') || 'index';
  const hash = sha256Hex(canonicalKey).slice(0, 8);
  const cartridgeId = `${hostname}/${slug}__${hash}`;
  const repoPath = `games/${cartridgeId}.json`;

  return {
    canonicalUrl,
    canonicalKey,
    hostname,
    slug,
    hash,
    cartridgeId,
    repoPath,
  };
}
