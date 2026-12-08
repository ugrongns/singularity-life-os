import dns from 'dns';
import net from 'net';

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::\]?$/,
  /^\[?::1\]?$/,
  /^\[?::ffff:/i,
  /^\[?fe[89ab][0-9a-f]:/i,
  /^\[?f[cd][0-9a-f]{2}:/i,
  /\.local$/i,
  /\.internal$/i
];

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && parts[2] === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && parts[2] === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // Multicast & Reserved (224.0.0.0/4+)
  return false;
}

/**
 * Verilen IPv4 veya IPv6 adresinin loopback, özel ağ, link-local, CGNAT veya
 * IPv4-mapped IPv6 (örn. ::ffff:127.0.0.1, ::ffff:7f00:1) aralığında olup olmadığını denetler.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const ipVersion = net.isIP(cleaned);

  if (ipVersion === 4) {
    return isPrivateIpv4(cleaned);
  }

  if (ipVersion === 6) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (/^0{0,4}(:0{0,4}){6}:0{0,4}[01]$/.test(cleaned)) return true;

    // IPv4-mapped IPv6 (noktalı: ::ffff:127.0.0.1)
    const mappedDot = cleaned.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mappedDot) {
      return isPrivateIpv4(mappedDot[1]);
    }

    // IPv4-mapped IPv6 (hex: ::ffff:7f00:1 veya ::ffff:a9fe:a9fe)
    const mappedHex = cleaned.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPrivateIpv4(ipv4);
    }

    // Unique local (fc00::/7), Link-local (fe80::/10), Multicast (ff00::/8)
    if (/^f[cd][0-9a-f]{2}:/.test(cleaned)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(cleaned)) return true;
    if (/^ff[0-9a-f]{2}:/.test(cleaned)) return true;
    if (cleaned.startsWith('::ffff:')) return true;

    return false;
  }

  // Geçersiz IP string'i güvenli tarafta reddet
  return true;
}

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
    const bareHost = hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(bareHost) !== 0 && isPrivateOrReservedIp(bareHost)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  return dns.promises.lookup(hostname, { all: true });
};

/**
 * URL'yi hem statik hostname kurallarıyla hem de DNS çözümlemesiyle (gerçek IPv4/IPv6 adresleri) doğrular.
 */
export async function assertSafePublicUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup
): Promise<URL | null> {
  const parsed = isPublicHttpUrl(rawUrl);
  if (!parsed) return null;

  const bareHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost) !== 0) {
    return isPrivateOrReservedIp(bareHost) ? null : parsed;
  }

  try {
    const records = await lookupFn(bareHost);
    if (!Array.isArray(records) || records.length === 0) {
      return null;
    }
    for (const rec of records) {
      if (!rec?.address || isPrivateOrReservedIp(rec.address)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * SSRF korumalı HTTP GET yardımcısı:
 * - Bağlanmadan önce DNS + IP doğrulaması yapar.
 * - `redirect: 'manual'` kullanarak her 30x yönlendirme hedefini (Location) bağlanmadan önce yeniden doğrular.
 */
export async function safePublicFetch(
  rawUrl: string,
  options?: {
    headers?: HeadersInit;
    timeoutMs?: number;
    maxRedirects?: number;
    lookupFn?: DnsLookupFn;
  }
): Promise<{ response: Response; finalUrl: string } | null> {
  const maxRedirects = options?.maxRedirects ?? 5;
  const timeoutMs = options?.timeoutMs ?? 8000;
  const lookupFn = options?.lookupFn ?? defaultDnsLookup;

  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl, lookupFn);
    if (!safeUrl) {
      return null;
    }

    const response = await fetch(safeUrl.toString(), {
      method: 'GET',
      headers: options?.headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        return null;
      }
      try {
        currentUrl = new URL(location, safeUrl.toString()).toString();
      } catch {
        return null;
      }
      continue;
    }

    return { response, finalUrl: safeUrl.toString() };
  }

  // Maksimum yönlendirme sınırı aşıldı
  return null;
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
