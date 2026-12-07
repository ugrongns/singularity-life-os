/**
 * İstemci tarafı ortak görsel sıkıştırma yardımcıları (Canvas + URL.createObjectURL).
 * Bellek sızıntısını önlemek için object URL ve canvas referanslarını işlem sonunda temizler.
 */

export interface CompressImageOptions {
  /** Maksimum genişlik veya yükseklik (piksel). Varsayılan: 1600 */
  maxDimension?: number;
  /** JPEG sıkıştırma kalitesi (0..1). Varsayılan: 0.82 */
  quality?: number;
}

export interface CompressImageFileOptions extends CompressImageOptions {
  /** Bu bayt eşiğinin altındaki dosyalar sıkıştırılmadan döndürülür. Varsayılan: 800 KB */
  skipIfSmallerThanBytes?: number;
  /** Sadece sıkıştırılmış çıktı orijinal dosyadan küçükse değiştir. Varsayılan: true */
  onlyIfSmaller?: boolean;
  /** Çıktı dosya adı (verilmezse orijinal uzantı .jpg ile değiştirilir). */
  outputFileName?: string;
}

function fitDimensions(width: number, height: number, maxDimension: number): { width: number; height: number } {
  if (width <= maxDimension && height <= maxDimension) {
    return { width, height };
  }
  if (width > height) {
    return {
      width: maxDimension,
      height: Math.round((height * maxDimension) / width),
    };
  }
  return {
    width: Math.round((width * maxDimension) / height),
    height: maxDimension,
  };
}

/**
 * Görsel dosyasını JPEG Data URL (base64) olarak sıkıştırır.
 */
export function compressImageToDataUrl(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  const { maxDimension = 1600, quality = 0.82 } = options;

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const { width, height } = fitDimensions(img.width, img.height, maxDimension);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          canvas.width = 0;
          canvas.height = 0;
          reject(new Error('Görsel sıkıştırma bağlamı oluşturulamadı.'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);

        canvas.width = 0;
        canvas.height = 0;
        img.src = '';
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };

    img.src = objectUrl;
  });
}

/**
 * Görsel dosyasını gerekirse sıkıştırıp yeni bir File nesnesi döndürür.
 * PDF/görsel dışı dosyalar ve hata durumlarında orijinal dosyayı güvenle korur.
 */
export async function compressImageIfNeeded(
  file: File,
  options: CompressImageFileOptions = {}
): Promise<File> {
  const {
    maxDimension = 1920,
    quality = 0.82,
    skipIfSmallerThanBytes = 800 * 1024,
    onlyIfSmaller = true,
    outputFileName,
  } = options;

  // PDF ve görsel olmayan dosyaları sıkıştırma
  if (
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf') ||
    (file.type && !file.type.startsWith('image/'))
  ) {
    return file;
  }

  if (skipIfSmallerThanBytes > 0 && file.size <= skipIfSmallerThanBytes) {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const { width, height } = fitDimensions(img.width, img.height, maxDimension);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        canvas.width = 0;
        canvas.height = 0;
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          canvas.width = 0;
          canvas.height = 0;
          img.src = '';

          if (blob && (!onlyIfSmaller || blob.size < file.size)) {
            const targetName = outputFileName || file.name.replace(/\.[^.]+$/, '.jpg');
            resolve(
              new File([blob], targetName, {
                type: 'image/jpeg',
                lastModified: Date.now(),
              })
            );
          } else {
            resolve(file);
          }
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}
