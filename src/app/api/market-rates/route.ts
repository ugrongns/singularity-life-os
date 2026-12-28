import { NextResponse } from 'next/server';
import { fetchLiveExchangeRates } from '@/lib/market-data';
import { getErrorMessage } from '@/lib/error-utils';
import { getAuthUser } from '@/lib/auth';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url, 'http://localhost');
    const refresh = searchParams.get('refresh') === 'true';

    // Önbelleği zorla delme (?refresh=true) yalnızca oturum açmış kullanıcılara izinlidir
    if (refresh) {
      const user = await getAuthUser();
      if (!user) {
        return NextResponse.json(
          { success: false, error: 'Canlı kur yenilemek için oturum açmanız gerekiyor.' },
          { status: 401 }
        );
      }
    }

    const rates = await fetchLiveExchangeRates(refresh);

    return NextResponse.json({
      success: true,
      data: rates,
      message: 'Canlı piyasa ve döviz kurları başarıyla alındı.'
    });
  } catch (error: unknown) {
    console.error('Market Rates API Error:', error);
    return NextResponse.json({
      success: false,
      error: getErrorMessage(error, 'Piyasa kurları alınırken hata oluştu.')
    }, { status: 500 });
  }
}
