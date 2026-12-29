export const ALLOWED_VISION_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export const ALLOWED_VISION_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.heic',
  '.heif',
]);

export const MAX_VISION_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_WORKOUT_OCR_IMAGES = 4;

export function stripDataUriPrefix(raw: string): string {
  return String(raw || '').replace(/^data:[^;]+;base64,/i, '').trim();
}

export function extractDataUriMimeType(raw: string): string | null {
  const match = String(raw || '').match(/^data:([^;]+);base64,/i);
  return match ? match[1].toLowerCase().trim() : null;
}

export function estimateBase64Bytes(cleanBase64: string): number {
  const trimmed = cleanBase64.replace(/\s+/g, '');
  const padding = trimmed.endsWith('==') ? 2 : trimmed.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((trimmed.length * 3) / 4) - padding);
}

export function normalizeVisionMimeType(rawMime?: unknown): string {
  const normalized = typeof rawMime === 'string' ? rawMime.toLowerCase().trim() : '';
  if (!normalized) return 'image/jpeg';
  return normalized === 'image/jpg' ? 'image/jpeg' : normalized;
}

export function validateBase64VisionImage(
  rawBase64: unknown,
  declaredMimeType?: unknown,
  maxBytes = MAX_VISION_IMAGE_BYTES
): { valid: true; cleanBase64: string; mimeType: string } | { valid: false; error: string; status: number } {
  if (typeof rawBase64 !== 'string' || !rawBase64.trim()) {
    return { valid: false, error: 'Geçerli bir görsel verisi sağlanmalıdır.', status: 400 };
  }

  const dataUriMime = extractDataUriMimeType(rawBase64);
  const effectiveMime = normalizeVisionMimeType(dataUriMime || declaredMimeType);
  if (!ALLOWED_VISION_IMAGE_MIME_TYPES.has(effectiveMime)) {
    return {
      valid: false,
      error: 'Desteklenmeyen görsel formatı. Yalnızca JPEG, PNG, WebP veya HEIC görselleri yükleyebilirsiniz.',
      status: 400,
    };
  }

  const cleanBase64 = stripDataUriPrefix(rawBase64);
  if (!cleanBase64) {
    return { valid: false, error: 'Görsel içeriği boş.', status: 400 };
  }

  const estimatedBytes = estimateBase64Bytes(cleanBase64);
  if (estimatedBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `Görsel boyutu en fazla ${maxMb} MB olabilir.`,
      status: 413,
    };
  }

  return { valid: true, cleanBase64, mimeType: effectiveMime };
}

export function validateUploadedVisionFile(
  file: File,
  maxBytes = MAX_VISION_IMAGE_BYTES
): { valid: true; mimeType: string } | { valid: false; error: string; status: number } {
  if (file.size <= 0) {
    return { valid: false, error: 'Boş dosya yüklenemez.', status: 400 };
  }
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `Görsel boyutu en fazla ${maxMb} MB olabilir.`,
      status: 413,
    };
  }

  const mimeType = normalizeVisionMimeType(file.type);
  if (!ALLOWED_VISION_IMAGE_MIME_TYPES.has(mimeType)) {
    return {
      valid: false,
      error: 'Desteklenmeyen dosya türü. Yalnızca JPEG, PNG, WebP veya HEIC görselleri yükleyebilirsiniz.',
      status: 400,
    };
  }

  const fileName = (file.name || '').toLowerCase().trim();
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = fileName.slice(dotIdx);
    if (!ALLOWED_VISION_IMAGE_EXTENSIONS.has(ext)) {
      return {
        valid: false,
        error: 'Geçersiz dosya uzantısı. Yalnızca görsel dosyaları (.jpg, .png, .webp, .heic) kabul edilir.',
        status: 400,
      };
    }
  }

  return { valid: true, mimeType };
}
