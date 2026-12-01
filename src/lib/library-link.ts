const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd00:/i,
  /\.local$/i,
  /\.internal$/i
];

export function isPublicHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || PRIVATE_HOST_PATTERNS.some((re) => re.test(hostname))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function detectStoreName(hostname: string): string {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  if (host.includes('amazon.')) return 'Amazon';
  if (host.includes('kitapyurdu.')) return 'Kitapyurdu';
  if (host.includes('dr.com.tr')) return 'D&R';
  if (host.includes('idefix.')) return 'İdefix';
  if (host.includes('bkmkitap.')) return 'BKM Kitap';
  if (host.includes('hepsiburada.')) return 'Hepsiburada';
  if (host.includes('trendyol.')) return 'Trendyol';
  if (host.includes('n11.')) return 'N11';
  if (host.includes('pandora.')) return 'Pandora';
  if (host.includes('kidega.')) return 'Kidega';
  if (host.includes('nobelkitap.')) return 'Nobel Kitap';
  return host;
}
