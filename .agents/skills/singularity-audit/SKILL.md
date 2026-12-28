---
name: singularity-audit
description: >-
  Singularity Life OS için 13 modül × 8 başlık tabanlı, periyodik, kanıta dayalı ve
  sonsuz döngüye girmeyen denetim rehberi. Kullanıcı "!denetle", "!denetle sıradaki",
  "!denetle <modül>", "!denetle güvenlik", "!denetle görsel", "!denetle aylık" veya
  "!denetle hepsi" dediğinde ya da sade Türkçeyle sistemi/güvenliği/görünümü/performansı
  kontrol etmek istediğinde bu skill kullanılır.
---

# Singularity Periyodik Denetim Sistemi (`!denetle`)

Bu rehber, Singularity Life OS üzerindeki tüm modüllerin **tekrarlanabilir, ölçülebilir, sonsuz rötuş döngüsüne girmeyen** ve her oturumda aynı mühendislik standardıyla yürütülen periyodik denetim sözleşmesidir.

---

## 1. Altın Kural: Her Zaman Güncel Kod Tabanını ve Sicili Oku

Denetim ezbere liste üzerinden yapılmaz. Her `!denetle` çalıştırışında kapsam diskten ve sicilden doğrulanır:
- **Denetim Sicili:** Kök dizindeki `AUDIT_LOG.md` (en son ne zaman, hangi commit'te denetlendi, açık `P0/P1` var mı).
- **Aktif UI Sayfaları:** `src/app/**/page.tsx`
- **Aktif API Uçları:** `src/app/api/**/route.ts`
- **Veritabanı Şeması:** `src/db/schema.ts`
- **Son Değişiklikler:** `git status` ve `git diff` (çalışma ağacı temizse `git show --stat HEAD`)

Yeni bir modül/sayfa eklendiğinde `AUDIT_LOG.md` ve aşağıdaki 13 modül haritası da güncellenir.

---

## 2. 13 Modüllük Sistem Haritası

### A) 10 Çekirdek İş Modülü
| # | Modül | Ana Rota (ve Uyumlu Rotalar) | Yoğunluk | Temel API Kapsamı |
|---|---|---|---|---|
| 1 | **Ana Sayfa & Bento Kokpit** | `/` | Kompakt | `/api/dashboard/composite`, `/api/dashboard/layout` |
| 2 | **Planlama & İcra Merkezi** | `/tasks` (`/calendar`, `/habits`) | Orta-Ağır | `/api/tasks`, `/api/time-blocks`, `/api/habits` |
| 3 | **Finans & Bütçe** | `/budget` | Ağır | `/api/budget/*`, `/api/transactions`, `/api/market-rates`, `/api/scan-receipt` |
| 4 | **Sağlık & Yaşam Merkezi** | `/health` (`/wellness`, `/boost`) | Ağır | `/api/health/*`, `/api/wellness/*` |
| 5 | **Kütüphane** | `/library` | Orta-Ağır | `/api/library/*` |
| 6 | **Notlar & İkinci Beyin** | `/notes` | Orta | `/api/notes`, `/api/notes/ai` |
| 7 | **Araç & Ev Operasyonları** | `/vehicles` | Orta | `/api/vehicles/*`, `/api/home-operations/*` |
| 8 | **Alışveriş / Market Listesi** | `/shopping` | Kompakt | `/api/shopping-list/*` |
| 9 | **Dijital Kasa** | `/vault` | Kompakt | `/api/digital-vault/*` |
| 10 | **Vizyon & Analitik** | `/analytics` (`/okr`) | Orta-Ağır | `/api/analytics/*`, `/api/okr` |

### B) 3 Yatay / Altyapı Modülü
| # | Modül | Kapsam | Yoğunluk | Temel Dosya / API Kapsamı |
|---|---|---|---|---|
| 11 | **Kimlik, Oturum, PIN Kilidi & Giriş** | `/auth/*`, `/welcome` | Ağır | `/api/auth/*`, `src/middleware.ts`, `src/lib/auth.ts`, `src/lib/rate-limit.ts` |
| 12 | **Ayarlar, Aile, Yedekleme & Otomasyon** | `/settings` | Orta-Ağır | `/api/family-members`, `/api/backup`, `/api/notifications`, `/api/telegram`, `/api/cron/telegram-notifications` |
| 13 | **Paylaşımlı PWA Kabuğu & Çapraz Motorlar** | Tüm sayfalar | Orta | `SharedLayout.tsx`, `public/sw.js`, `/api/search`, `/api/voice-command`, `src/lib/events.ts`, `src/lib/date-utils.ts`, `src/db/index.ts` |

*(Not: Çok yoğun olan **Finans & Bütçe**, **Sağlık & Yaşam** ve **Planlama & İcra** modülleri gerekirse tek oturumda boğulmamak için 2 alt-turda incelenebilir.)*

---

## 3. 8 Denetim Başlığı (Her Modül İçin Standart Kontrol Matrisi)

Her modül denetimi aşağıdaki 8 başlık üzerinden geçer. Modülün doğasında olmayan bir başlık varsa zorlama bulgu üretilmez; **"Kapsam Dışı"** olarak işaretlenir.

1. **Güvenlik, Yetkilendirme & Mahremiyet**
   - Her korumalı uçta `getAuthUser()` + kilitli oturum (`is_locked`) engeli.
   - `userId` vs `familyId` vs `member_id` (BOLA/IDOR) izolasyonu ve `is_family_shared` sınırları.
   - Dosya yükleme/indirmede MIME beyaz listesi, XSS/SVG/CSP engeli; harici link çekmede SSRF koruması; rate-limit ve cron/webhook gizli anahtar doğrulaması.
2. **Veri Tabanı & Veri Bütünlüğü**
   - Drizzle şeması (`src/db/schema.ts`) ↔ canlı PostgreSQL uyumu ve RLS etkinliği.
   - Çok adımlı mutasyonlarda `db.transaction` atomikliği, `N+1` / eksik indeks kontrolü.
   - Mükerrer kayıt kalkanı (`409`/idempotensi), `reset-user-data`/`delete-account` sonrası yetim kayıt kalmaması, backup/restore ebeveyn-çocuk tutarlılığı.
3. **Performans & Ağ Verimliliği**
   - Mükerrer/waterfall API çağrıları, seçici veri çekme (aktif sekme/composite), büyük listelerde render ve INP (etkileşim gecikmesi).
   - Ağır modalların `dynamic` yüklenmesi, önbellek stratejisi (`no-store` vs `ETag`/SW) ve Vercel serverless zaman aşımı riskleri.
4. **Kullanıcı Arayüzü (UI) Düzgünlüğü & Kullanılabilirlik (UX)**
   - Canlı tarayıcıda masaüstü (`~1280px`) ve mobil (`~390px`) kırılma/taşma/kesilme kontrolü, koyu/açık tema kontrastı ve dokunmatik alanlar.
   - Loading/empty/error + `"Tekrar Dene"` durumları, çift tıklama koruması, form doğrulama mesajları ve %100 Türkçe kullanıcı metinleri.
5. **İş Mantığı, Matematik & Saat Dilimi (`Europe/Istanbul`)**
   - Bütçe/kur/taksit-kuruş yuvarlaması, FIRE/TÜFE, kalori/makro, 16 biyo-impedans eşiği, WPM/runway hesaplarında sıfıra bölünme, sınır değer ve yanlış sınıflandırma kontrolü.
   - Tüm gün/ay/takvim/seri (streak) hesaplarının UTC kayması olmadan `src/lib/date-utils.ts` kullanması.
6. **AI Güvenlik Kalkanı & Harici Entegrasyon Dayanıklılığı**
   - Fiş, fatura, yemek, tartı, ISBN/barkod, belge ve sesli komut çıktıları **kullanıcı onay/düzenleme ekranından geçmeden** DB'ye yazılmamalı.
   - Gemini, Strava, Telegram, piyasa kurları veya ISBN kaynakları hata/timeout verdiğinde sahte/mock veri üretmeden net hata gösterilmeli.
7. **Çapraz Modül Senkronu & Event Bus**
   - Modül köprüleri (Görev↔Alışkanlık↔Takvim, Alışveriş→Cüzdan, Kitap Satın Alma→Bütçe, Not/OKR→Görev, Bakım/Fatura→Bildirim & Telegram), `EventBus` (`src/lib/events.ts`), `singularity-refresh` ve sayfa yenileme (F5) kalıcılığı.
8. **Kod Sağlığı, Test & Doğrulama Kapısı**
   - `npm run verify` (`tsc --noEmit` + `eslint .` + `vitest run`); kapsamlı/aylık turlarda `npm run verify:full` (`next build` dahil) ve `npm run test:e2e` (Playwright).
   - Yeni `any` / ölü kod / tarayıcı konsol hatası olmaması; kapatılan her `P0/P1` bug için regresyon testi (mümkünse modül için 1 gerçek CRUD + F5 Playwright akışı) eklenmesi.

---

## 4. Şiddet Sınıflandırması, Rapor Formatı ve Durma Sözleşmesi

### Şiddet Seviyeleri
- **`P0` (Kritik / Bloker):** Güvenlik/BOLA açığı, veri kaybı, yanlış finansal/sağlık/tarih hesabı, AI onaysız yazım, çöken ekran veya `500` sunucu hatası, kırılan `npm run verify`.
- **`P1` (Önemli):** Performans darboğazı (`N+1`, yüksek `INP`), mobil/masaüstü kullanımı bozan UI kırığı, eksik hata/`Tekrar Dene` akışı veya kopuk modüller arası senkron.
- **`P2` (Opsiyonel İyileştirme):** Ergonomi, kozmetik veya "olsa iyi olur" önerileri.

### Raporlama & Onay Akışı
1. **Önce Salt-Okunur Rapor (Kod Değiştirmeden):** Modül denetimi tamamlandığında kullanıcıya önce 8 başlık özet tablosu ve `P0` / `P1` / `P2` bulguları **sade Türkçe** ile sunulur.
2. **Hibrit Düzeltme & En Fazla 2 Tur (Anti-Loop):**
   - `P0` veya `P1` düzeltmeleri kullanıcı onayıyla (veya `/goal` gibi otonom akışta doğrudan) **Tur 1**'de uygulanır ve `npm run verify` + canlı kontrolle doğrulanır.
   - **Tur 2**'de yalnızca Tur 1'de değişen `git diff` üzerinde regresyon kontrolü yapılır; **3. tura geçilmez**.
3. **Kapanış & `P2` Sınırı:**
   - Açık `P0/P1` kalmadığında modül **`PASS (Sorun Yok)`** olarak kapatılır.
   - `P2` opsiyonel notlar **en fazla 10 madde** ile sınırlıdır; sayıyı doldurmak için zorlama madde uydurulmaz (`0 öneri` tamamen normaldir). Kullanıcı istemedikçe uygulanmaz; istenenler `BACKLOG.md`'ye aktarılır.
4. **Sicil Güncellemesi (Zorunlu):** Her tamamlanan denetim sonunda kök dizindeki `AUDIT_LOG.md` güncellenir (tarih, commit, kullanılan model, durum, açık `P0/P1`, E2E durumu).
5. **Git Kuralı:** Kullanıcı açıkça *"commit at / pushla"* veya `!bitti` demedikçe otomatik `git commit` veya `git push` yapılmaz.

---

## 5. Periyot & Rotasyon Ritmi

- **Değişiklik Sonrası (Hızlı):** Sadece değişen modül + `npm run verify` + ilgili E2E.
- **Haftalık Rotasyon (Derin):** Her oturumda **1 ağır modül** veya **2 kompakt modül** (tüm 13 modül dengeli sırayla turlanır; sırayı `AUDIT_LOG.md` belirler).
- **Aylık Yatay Tarama (`!denetle aylık`):** 3 yatay altyapı modülü (`11–13`) + `npm run verify:full` + `npm run test:e2e` + `npm audit --omit=dev` (bağımlılık güvenliği) + canlı Vercel/Supabase sağlık kontrolü (cron, env, RLS).

---

## 6. Önerilen Yapay Zekâ Modeli ve Düşünme Gücü

Denetim başlatılırken veya düzeltmeye geçilirken işin ağırlığına göre şu seçim önerilir:

| Aşama / Kapsam | Önerilen Model | Düşünme Gücü |
|---|---|---|
| **Ağır Modül Denetimi** *(Finans & Bütçe, Sağlık & Yaşam, Kimlik/Güvenlik, Vizyon & Analitik)* | **Gemini 4 Neon** *(derin güvenlik/mimari taramada **Gemini 4 Carbon**)* | **High** *(sistem geneli taramada **XHigh**)* |
| **Orta Modül Denetimi** *(Planlama & İcra, Kütüphane, Notlar, Araç & Ev, Ayarlar, PWA Kabuğu)* | **Gemini 4 Neon** | **Medium** / **High** |
| **Kompakt Modül Denetimi** *(Ana Sayfa, Alışveriş, Dijital Kasa)* | **Gemini 4 Neon** *(veya **Gemini 4 Hydrogen**)* | **Medium** *(Hydrogen: **High**)* |
| **Canlı Görsel / UI Tarayıcı Kontrolü** | **Gemini 4 Neon** veya **Hydrogen** | **Medium** |
| **Çok Dosyalı Düzeltme + Test (Varsayılan)** | **Orchestrator (Neon)** *(ağır DB/güvenlikte **Orchestrator (Carbon)**)* | Otomatik |
| **Tek Model Kritik Düzeltme** *(BOLA/RLS, şema, finansal matematik)* | **Gemini 4 Neon** *(veya **Carbon**)* | **High** *(çok karmaşıkta **Neon XHigh**)* |
| **Standart Bugfix & Regresyon Testi** | **Gemini 4 Neon** | **Medium** |
| **Küçük UI/CSS/Metin Rötuşu** | **Gemini 4 Hydrogen** | **Low** / **Medium** |
| **Tur 2 Regresyon & Kapanış** | **Gemini 4 Neon (Medium)** veya **Hydrogen (High)** | **Medium** / **High** |

---

## 7. Komut Modları

- **`!denetle`** *(Varsayılan — Son Değişiklik)*: `npm run verify` + `git diff` kapsamındaki modül/dosyalar + UI değiştiyse canlı masaüstü/mobil kontrol.
- **`!denetle sıradaki`**: `AUDIT_LOG.md` tablosuna bakıp en uzun süredir denetlenmemiş (veya açık `P0/P1` bulunan) sıradaki 1 ağır veya 2 kompakt modülü 8 başlıkta denetler.
- **`!denetle <modül>`** *(Örn. `!denetle bütçe`, `!denetle sağlık`, `!denetle kimlik`, `!denetle kütüphane`)*: İlgili modülü 8 başlık altında tam denetler, önce raporu sunar, onay sonrası düzeltir ve `AUDIT_LOG.md`'yi günceller.
- **`!denetle güvenlik`**: Tüm `src/app/api/**/route.ts` uçlarını Auth/BOLA/dosya/AI kalkanı/rate-limit açısından salt-okunur tarar ve özet tablo verir.
- **`!denetle görsel`**: Tüm aktif `src/app/**/page.tsx` sayfalarını `npm run dev:http` üzerinde 3–4'lük gruplar hâlinde masaüstü (`~1280px`) + mobil (`~390px`) canlı inceler.
- **`!denetle aylık`**: 3 altyapı modülü (`11–13`) + `npm run verify:full` + `npm run test:e2e` + `npm audit --omit=dev` kontrolünü yürütür ve aylık sicile işler.
- **`!denetle hepsi`**: Kapsamlı tam sistem taraması — `verify:full` → güvenlik → görsel → kritik akışlar sırasıyla parça parça ilerler.
