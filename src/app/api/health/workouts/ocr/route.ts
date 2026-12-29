import { NextResponse } from 'next/server';
import { getErrorMessage } from '@/lib/error-utils';
import { parseWorkoutImage } from '@/lib/workout-ocr';
import { getAuthUser } from '@/lib/auth';
import {
  MAX_WORKOUT_OCR_IMAGES,
  validateBase64VisionImage,
  validateUploadedVisionFile,
} from '@/lib/image-upload-validation';

export async function POST(req: Request) {
  try {
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim. Lütfen giriş yapın.' }, { status: 401 });
    }

    const contentType = req.headers.get('content-type') || '';
    const base64Images: string[] = [];
    const mimeTypes: string[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const files = formData.getAll('files') as File[];
      const base64Inputs = formData.getAll('base64Images') as string[];

      if (files.length > 0) {
        if (files.length > MAX_WORKOUT_OCR_IMAGES) {
          return NextResponse.json(
            { success: false, error: `Tek seferde en fazla ${MAX_WORKOUT_OCR_IMAGES} ekran görüntüsü yükleyebilirsiniz.` },
            { status: 400 }
          );
        }
        for (const file of files) {
          if (!(file instanceof File)) continue;
          const check = validateUploadedVisionFile(file);
          if (!check.valid) {
            return NextResponse.json({ success: false, error: check.error }, { status: check.status });
          }
          const buffer = Buffer.from(await file.arrayBuffer());
          base64Images.push(buffer.toString('base64'));
          mimeTypes.push(check.mimeType);
        }
      } else if (base64Inputs.length > 0) {
        if (base64Inputs.length > MAX_WORKOUT_OCR_IMAGES) {
          return NextResponse.json(
            { success: false, error: `Tek seferde en fazla ${MAX_WORKOUT_OCR_IMAGES} ekran görüntüsü yükleyebilirsiniz.` },
            { status: 400 }
          );
        }
        for (const rawImg of base64Inputs) {
          const check = validateBase64VisionImage(rawImg);
          if (!check.valid) {
            return NextResponse.json({ success: false, error: check.error }, { status: check.status });
          }
          base64Images.push(check.cleanBase64);
          mimeTypes.push(check.mimeType);
        }
      }
    } else if (contentType.includes('application/json')) {
      const body = await req.json();
      const rawImages = Array.isArray(body.base64Images) ? body.base64Images : [];
      const rawMimes = Array.isArray(body.mimeTypes) ? body.mimeTypes : [];
      if (rawImages.length > MAX_WORKOUT_OCR_IMAGES) {
        return NextResponse.json(
          { success: false, error: `Tek seferde en fazla ${MAX_WORKOUT_OCR_IMAGES} ekran görüntüsü yükleyebilirsiniz.` },
          { status: 400 }
        );
      }
      for (let i = 0; i < rawImages.length; i++) {
        const check = validateBase64VisionImage(rawImages[i], rawMimes[i]);
        if (!check.valid) {
          return NextResponse.json({ success: false, error: check.error }, { status: check.status });
        }
        base64Images.push(check.cleanBase64);
        mimeTypes.push(check.mimeType);
      }
    }

    if (base64Images.length === 0) {
      return NextResponse.json({ success: false, error: 'Lütfen en az bir ekran görüntüsü yükleyin.' }, { status: 400 });
    }

    // AI Vision ile antrenman ekran görüntüsünü tara
    const parsedDraft = await parseWorkoutImage(base64Images, mimeTypes);

    // Kural: Doğrudan DB'ye kaydetme (No auto-commit).
    // Kullanıcının modalda inceleyip tek tıkla onaylaması için taslak döndür.
    return NextResponse.json({
      success: true,
      data: parsedDraft
    });
  } catch (error: unknown) {
    console.error('Workout OCR Route Error:', error);
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}
