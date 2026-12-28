import { NextResponse } from 'next/server';
import { db, initDatabase } from '@/db';
import { bookCovers } from '@/db/schema';
import { and, eq, or } from 'drizzle-orm';
import { getAuthUser } from '@/lib/auth';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await initDatabase();
    const user = await getAuthUser();
    if (!user || !user.id) {
      return NextResponse.json({ success: false, error: 'Yetkisiz erişim.' }, { status: 401 });
    }

    const { id } = await context.params;
    const cleanId = decodeURIComponent(id || '').trim();
    if (!cleanId) {
      return new NextResponse(null, { status: 404 });
    }

    const familyId = user.family_id || `fam-${user.id}`;
    const visibilityCondition = familyId
      ? or(
          eq(bookCovers.user_id, user.id),
          and(eq(bookCovers.family_id, familyId), eq(bookCovers.is_family_shared, 1))
        )
      : eq(bookCovers.user_id, user.id);

    const row = (
      await db
        .select({
          id: bookCovers.id,
          mime_type: bookCovers.mime_type,
          image_base64: bookCovers.image_base64,
          updated_at: bookCovers.updated_at
        })
        .from(bookCovers)
        .where(and(eq(bookCovers.id, cleanId), visibilityCondition))
        .limit(1)
    )[0];

    if (!row || !row.image_base64) {
      return new NextResponse(null, { status: 404 });
    }

    const etag = `"${row.id}-${row.updated_at}"`;
    const ifNoneMatch = req.headers.get('if-none-match');
    if (ifNoneMatch && ifNoneMatch === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'private, max-age=31536000, immutable'
        }
      });
    }

    const buffer = Buffer.from(row.image_base64, 'base64');
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': row.mime_type || 'image/jpeg',
        'Content-Length': String(buffer.byteLength),
        'X-Content-Type-Options': 'nosniff',
        ETag: etag,
        'Cache-Control': 'private, max-age=31536000, immutable'
      }
    });
  } catch (error) {
    console.error('Get Book Cover Error:', error);
    return new NextResponse(null, { status: 500 });
  }
}
