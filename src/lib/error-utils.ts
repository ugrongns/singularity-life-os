/**
 * Bilinmeyen (unknown) hata nesnelerinden güvenli şekilde mesaj ve Postgres/Node hata kodu çıkarır.
 * `catch (err: unknown)` bloklarında tip güvenliğini koruyarak tekrar eden kontrolü tekilleştirir.
 */
export function getErrorMessage(err: unknown, fallback = 'Beklenmeyen bir hata oluştu.'): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'string' && err.trim().length > 0) {
    return err;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim().length > 0) {
      return msg;
    }
  }
  return fallback;
}

export function getErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as { code?: unknown; cause?: { code?: unknown } };
  if (typeof record.code === 'string') return record.code;
  if (record.cause && typeof record.cause.code === 'string') return record.cause.code;
  return undefined;
}
