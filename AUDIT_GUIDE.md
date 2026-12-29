# Singularity Life OS — Periyodik Denetim Rehberi & Hazır Prompt Kılavuzu (`AUDIT_GUIDE.md`)

> **Yürürlük Tarihi:** 2026-12-28  
> **İlgili Dosyalar:**  
> - Denetim Kuralı (Skill): `.agents/skills/singularity-audit/SKILL.md`  
> - Canlı Denetim Sicili: `AUDIT_LOG.md`  
> - Bekleyen İyileştirmeler: `BACKLOG.md`  
> - Proje Kuralları: `AGENTS.md`

Bu doküman, Singularity Life OS için belirlenen **13 Modül × 8 Başlık** periyodik denetim mekanizmasının çalışma rehberi ve tek tıkla kopyalayıp kullanabileceğin hazır prompt kütüphanesidir.

---

## 1. Mekanizma Nasıl Çalışır? (Temel Kurallar)

1. **Önce Salt-Okunur Rapor, Sonra Onaylı Düzeltme:** Denetim promptu verildiğinde ajan önce kod değiştirmez; modülü 8 başlıkta inceler ve bulguları `P0 / P1 / P2` olarak sade Türkçe raporlar.
2. **Şiddet Sınıflandırması:**
   - **`P0` (Kritik / Bloker):** Güvenlik/BOLA açığı, veri kaybı, yanlış finansal/sağlık/tarih hesabı, AI onaysız yazım, çöken ekran/`500` hatası, kırılan `npm run verify`.
   - **`P1` (Önemli):** Performans darboğazı (`N+1`, yüksek `INP`), mobil/masaüstü kullanım bozan UI kırığı, eksik hata/`Tekrar Dene` akışı veya kopuk çapraz modül senkronu.
   - **`P2` (Opsiyonel İyileştirme):** Ergonomi/kozmetik öneriler — **en fazla 10 salt-okunur madde** (zorlama madde uydurulmaz; `0 öneri` tamamdır). İstenenler `BACKLOG.md`'ye aktarılır, denetim turunu uzatmaz.
3. **Anti-Loop (En Fazla 2 Tur):**
   - **Tur 1:** Onaylanan `P0/P1` bulguları düzeltilir, regresyon testi (ve uygunsa Playwright E2E) eklenir, `npm run verify` + canlı kontrol yapılır.
   - **Tur 2:** Yalnızca değişen `git diff` üzerinde regresyon kontrolü yapılır ve kapatılır (**3. tura geçilmez**).
4. **Sicil Güncellemesi:** Her tamamlanan denetim `AUDIT_LOG.md` tablosuna (tarih, commit, model, durum, açık `P0/P1`, E2E durumu) işlenir.
5. **Git Sınırı:** Sen açıkça *"commit at / pushla"* veya `!bitti` demedikçe otomatik commit/push yapılmaz.

---

## 2. 13 Modüllük Sistem Haritası

### A) 10 Çekirdek İş Modülü
| # | Modül | Rota (ve Uyumlu Rotalar) | Yoğunluk |
|---|---|---|---|
| 1 | **✅ Ana Sayfa & Bento Kokpit** | `/` | Kompakt |
| 2 | **✅ Planlama & İcra Merkezi** | `/tasks` (`/calendar`, `/habits`) | Orta-Ağır |
| 3 | **✅ Finans & Bütçe** | `/budget` | Ağır |
| 4 | **✅ Sağlık & Yaşam Merkezi** | `/health` (`/wellness`, `/boost`) | Ağır |
| 5 | **✅ Kütüphane** | `/library` | Orta-Ağır |
| 6 | **✅ Notlar & İkinci Beyin** | `/notes` | Orta |
| 7 | **✅ Araç & Ev Operasyonları** | `/vehicles` | Orta |
| 8 | **✅ Alışveriş / Market Listesi** | `/shopping` | Kompakt |
| 9 | **✅ Dijital Kasa** | `/vault` | Kompakt |
| 10 | **✅ Vizyon & Analitik** | `/analytics` (`/okr`) | Orta-Ağır |

### B) 3 Yatay / Altyapı Modülü
| # | Modül | Kapsam | Yoğunluk |
|---|---|---|---|
| 11 | **✅ Kimlik, Oturum, PIN Kilidi & Giriş** | `/auth/*`, `/welcome`, `src/middleware.ts`, `/api/auth/*` | Ağır |
| 12 | **✅ Ayarlar, Aile, Yedekleme & Otomasyon** | `/settings`, `family-members`, `backup`, `notifications`, `telegram`, `cron` | Orta-Ağır |
| 13 | **✅ Paylaşımlı PWA Kabuğu & Çapraz Motorlar** | `SharedLayout`, `public/sw.js`, `/api/search`, `/api/voice-command`, `events.ts`, `date-utils.ts`, `db/index.ts` | Orta |

---

## 3. 8 Denetim Başlığı

1. **Güvenlik, Yetkilendirme & Mahremiyet** — `getAuthUser()`, `is_locked`, `userId`/`familyId`/`member_id` (BOLA), MIME/XSS/CSP, SSRF, rate-limit, cron/webhook doğrulaması.
2. **Veri Tabanı & Veri Bütünlüğü** — Drizzle ↔ Supabase uyumu, RLS, `db.transaction` atomikliği, `N+1`/indeks, `409`/idempotensi, `reset`/`delete-account` temizliği, backup/restore tutarlılığı.
3. **Performans & Ağ Verimliliği** — Mükerrer/waterfall istekler, seçici veri çekme, INP/render yükü, `dynamic` modallar, önbellek (`no-store`/`ETag`/SW), Vercel serverless timeout sınırları.
4. **UI Düzgünlüğü & Kullanılabilirlik (UX)** — Masaüstü (`~1280px`) & mobil (`~390px`) kırılma/taşma, tema kontrastı, loading/empty/error + `"Tekrar Dene"`, çift tıklama engeli, %100 Türkçe arayüz.
5. **İş Mantığı, Matematik & Saat Dilimi (`Europe/Istanbul`)** — Kur/taksit/kuruş, FIRE/TÜFE, makro/kalori, 16 tartı eşiği, WPM/runway uç değerleri; UTC kaymasız `date-utils.ts` kullanımı.
6. **AI Güvenlik Kalkanı & Harici Entegrasyonlar** — AI/OCR/ses çıktılarının kullanıcı onayı olmadan DB'ye yazılmaması; Gemini/Strava/Telegram/kur/ISBN hatasında sahte veri üretilmemesi.
7. **Çapraz Modül Senkronu & Event Bus** — Görev↔Alışkanlık↔Takvim, Alışveriş→Cüzdan, Kitap→Bütçe, Not/OKR→Görev, Bakım/Fatura→Bildirim & Telegram, `EventBus`, F5 kalıcılığı.
8. **Kod Sağlığı, Test & Doğrulama Kapısı** — `npm run verify` (`verify:full`), `npm run test:e2e` (Playwright), yeni `any`/ölü kod/konsol hatası olmaması ve kritik buglar için regresyon testi.

---

## 4. Periyot Ritmi & Model / Düşünme Gücü Seçim Matrisi

### Periyot Ritmi
- **Değişiklik Sonrası (Hızlı):** Sadece değişen modül + `npm run verify`.
- **Haftalık Rotasyon (Derin):** Her oturumda **1 ağır modül** veya **2 kompakt modül** (`AUDIT_LOG.md` sırasına göre).
- **Aylık Yatay Tarama:** 3 altyapı modülü (`11–13`) + `npm run verify:full` + `npm run test:e2e` + `npm audit --omit=dev` + canlı Vercel/Supabase/Cron kontrolü.

### Model & Düşünme Gücü Rehberi
| Ne Yapıyorsun? | Seçilecek Model | Düşünme Gücü |
|---|---|---|
| **Ağır Modül Denetimi** *(3, 4, 10, 11)* | **Gemini 4 Neon** *(derin güvenlik/mimaride **Gemini 4 Carbon**)* | **High** *(sistem geneli taramada **XHigh**)* |
| **Orta Modül Denetimi** *(2, 5, 6, 7, 12, 13)* | **Gemini 4 Neon** | **Medium** veya **High** |
| **Kompakt Modül Denetimi** *(1, 8, 9)* | **Gemini 4 Neon** *(veya **Gemini 4 Hydrogen**)* | **Medium** *(Hydrogen: **High**)* |
| **Canlı Görsel / UI Tarayıcı Kontrolü** | **Gemini 4 Neon** veya **Hydrogen** | **Medium** |
| **Denetim Sonrası Çok Dosyalı Düzeltme + Test** | **Orchestrator (Neon)** *(ağır DB/güvenlikte **Orchestrator (Carbon)**)* | Otomatik |
| **Tek Model Kritik Düzeltme** *(BOLA/RLS, şema, finans)* | **Gemini 4 Neon** *(veya **Carbon**)* | **High** *(çok karmaşıkta **Neon XHigh**)* |
| **Küçük UI / CSS / Türkçe Metin Rötuşu** | **Gemini 4 Hydrogen** | **Low** veya **Medium** |
| **Tur 2 Regresyon & Kapanış** | **Gemini 4 Neon (Medium)** veya **Hydrogen (High)** | **Medium / High** |

---

## 5. Kopyala-Yapıştır Hazır Promptlar — Sistem Geneli & Süreç

### A) Sıradaki Modülü Otomatik Seçip Denetleme *(Haftalık Rotasyon)*
> **Önerilen Model:** `AUDIT_LOG.md` sırasındaki modüle göre **Gemini 4 Neon (High)**

```text
!denetle sıradaki — AUDIT_LOG.md dosyasındaki rotasyon sırasına bak, sıradaki modülü seç ve 8 denetim başlığı altında salt-okunur olarak denetle. Kod değişikliği yapma; önce 8 başlık özet tablosu ile P0/P1/P2 bulgularını sade Türkçe raporla ve düzeltme için onayımı bekle.
```

### B) Son Değişiklikleri Hızlı Denetleme *(Özellik/Bugfix Sonrası)*
> **Önerilen Model:** **Gemini 4 Neon (Medium)**

```text
!denetle — Sadece son değişiklikleri (git diff / son commit) 8 başlık kapsamında kontrol et, npm run verify çalıştır, arayüz değiştiyse masaüstü ve mobilde canlı kontrol yap. Yalnızca gerçek P0/P1 bulgularını raporla; onay almadan büyük kod değişikliği yapma.
```

### C) Tüm Sistem Güvenlik Taraması *(Salt-Okunur)*
> **Önerilen Model:** **Gemini 4 Carbon (High)** veya **Gemini 4 Neon (XHigh)**

```text
!denetle güvenlik — Diskteki tüm aktif src/app/api/**/route.ts uçlarını, src/middleware.ts ve dosya/AI uçlarını Auth, PIN kilidi, BOLA/IDOR, familyId/userId/member_id izolasyonu, MIME/XSS/SSRF, rate-limit ve AI onay kalkanı açısından salt-okunur tara. Kod değiştirme; sade Türkçe özet tablosu ve varsa P0/P1 listesi ver.
```

### D) Tüm Sistem Canlı Görsel & Mobil Kontrolü
> **Önerilen Model:** **Gemini 4 Neon (Medium)**

```text
!denetle görsel — Yerel sunucuda tüm aktif sayfaları 3-4 sayfalık gruplar hâlinde hem masaüstü (~1280px) hem mobil (~390px) genişlikte canlı incele. Yalnızca gerçek kırılmaları (taşma, kesilme, tıklanamayan buton, kontrast bozukluğu, boş/hatalı ekran, konsol/500 hatası) raporla; kod değiştirme.
```

### E) Aylık Yatay Altyapı & Sağlık Taraması
> **Önerilen Model:** **Gemini 4 Neon (High)**

```text
!denetle aylık — 3 yatay altyapı modülünü (#11 Kimlik/Oturum/PIN, #12 Ayarlar/Aile/Yedekleme/Cron, #13 Paylaşımlı PWA Kabuğu/EventBus/RLS) 8 başlık altında tara. Ayrıca npm run verify:full, npm run test:e2e ve npm audit --omit=dev sonuçlarını raporla. Kod değiştirme; önce P0/P1/P2 özetini sun.
```

### F) Kapsamlı Tam Sistem Denetimi
> **Önerilen Model:** **Gemini 4 Neon (High)** veya **Orchestrator (Neon)**

```text
!denetle hepsi — Sistemi parçalı ve düzenli şekilde denetle: önce npm run verify:full ve npm run test:e2e, ardından güvenlik taraması, ardından 3-4'lü gruplar hâlinde canlı görsel kontrol. Her aşamanın sonunda kısa özet ver; kritik bulguları onayımı almadan değiştirme.
```

### G) Denetim Raporundan Sonra Düzeltmeyi Başlatma Promptu *(Tur 1)*
> **Önerilen Model:** **Orchestrator (Neon)** *(ağır güvenlik/DB işinde **Orchestrator (Carbon)**)*

```text
Rapordaki tüm P0 ve P1 bulgularının düzeltilmesini onaylıyorum (P2 maddelerine dokunma). Düzeltmeleri uygula, kritik hatalar için regresyon testi (ve uygunsa bu modül için 1 Playwright E2E akışı) ekle, npm run verify ve canlı kontrol ile doğrula. Ardından yalnızca değişen git diff üzerinde Tur 2 regresyon kontrolünü yapıp AUDIT_LOG.md dosyasını güncelle. Commit/push yapma.
```

### H) Beğenilen P2 Maddelerini Backlog'a Aktarma Promptu
> **Önerilen Model:** **Gemini 4 Hydrogen (Low/Medium)**

```text
Rapordaki P2 maddelerinden şu numaraları BACKLOG.md dosyasına uygun başlık altına [BEKLEMEDE] olarak ekle (kod değişikliği yapma): [madde numaralarını yaz]
```

---

## 6. Kopyala-Yapıştır Hazır Promptlar — 13 Modül (Tek Tek Denetim)

> Aşağıdaki tüm promptlar **önce salt-okunur rapor verir**, onay vermeden kod değiştirmez.

### ✅ 1. Ana Sayfa & Bento Kokpit (`/`) — *Tamamlandı (2026-12-28, `d6804d4`)*
> **Önerilen Model:** **Gemini 4 Neon (Medium)**

```text
!denetle ana-sayfa — #1 Ana Sayfa & Bento Kokpit modülünü (/, dashboard/composite, dashboard/layout, 12 widget kataloğu ve hızlı ekleme akışları) 8 başlık altında salt-okunur denetle. Özellikle seçici veri çekme performansını, önbellek/503 davranışını, mahremiyet maskesini ve masaüstü/mobil Bento düzenini kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 2. Planlama & İcra Merkezi (`/tasks`, `/calendar`, `/habits`) — *Tamamlandı (2026-12-28, `d6804d4`)*
> **Önerilen Model:** **Gemini 4 Neon (High)**

```text
!denetle görevler — #2 Planlama & İcra Merkezi modülünü (/tasks, /calendar, /habits; görevler, MIT, Kanban, Pomodoro, periyodik işler, zaman bloklama ve alışkanlıklar) 8 başlık altında salt-okunur denetle. Özellikle görev↔alışkanlık↔zaman bloğu çift yönlü senkronunu, Europe/Istanbul gün sınırlarını, aile/kişisel BOLA izolasyonunu ve INP/mobil akışını kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 3. Finans & Bütçe (`/budget`) — *Tamamlandı (2026-12-28, `e313fe6`)*
> **Önerilen Model:** **Gemini 4 Neon (High)** *(veya **Gemini 4 Carbon (High)**)*

```text
!denetle bütçe — #3 Finans & Bütçe modülünü (/budget, 14 API ucu, hesaplar, işlemler, kredi kartı kesimi, faturalar, şahıs borç/alacak, birikim hedefleri, vadeli mevduat, kredi itfa/CSV, piyasa kurları ve fiş tarama) 8 başlık altında salt-okunur denetle. Özellikle BOLA/aile sınırı, db.transaction atomikliği, finansal/kur/taksit kuruş matematiği, AI fiş onay kalkanı ve mobil/masaüstü tabloları kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 4. Sağlık & Yaşam Merkezi (`/health`, `/wellness`, `/boost`) — *Tamamlandı (2026-12-29, `5645d1f+`)*
> **Önerilen Model:** **Gemini 4 Neon (High)** *(veya **Gemini 4 Carbon (High)**)*

```text
!denetle sağlık — #4 Sağlık & Yaşam Merkezi modülünü (/health, /wellness, /boost; beslenme, oruç, su, antrenman/Strava, takviyeler, uyku, ruh hali ve akıllı tartı 16 biyo-impedans analitiği) 8 başlık altında salt-okunur denetle. Özellikle çoklu aile üyesi (member_id) BOLA izolasyonunu, kalori/makro/tartı eşik matematiğini, Europe/Istanbul gün gruplamasını, barkod/tabak/tartı/antrenman AI onay kalkanlarını ve mobil grafikleri kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 5. Kütüphane (`/library`) — *Tamamlandı (2026-12-28, `e313fe6`)*
> **Önerilen Model:** **Gemini 4 Neon (Medium / High)**

```text
!denetle kütüphane — #5 Kütüphane modülünü (/library; kitaplık, alınacaklar/to_buy, ISBN/barkod tarama, 409 mükerrer kalkanı, link künye çekici, canlı kronometre, okuma koçu/runway, yer imleri, alıntılar, sayfa OCR, Goodreads CSV ve book_covers kapak deposu) 8 başlık altında salt-okunur denetle. Özellikle SSRF/kapak sahiplik güvenliğini, 409/allowDuplicate kalkanını, WPM/runway hesabını, bütçe satın alma köprüsünü ve INP/mobil arayüzü kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 6. Notlar & İkinci Beyin (`/notes`) — *Tamamlandı (2026-12-28, `e313fe6`)*
> **Önerilen Model:** **Gemini 4 Neon (Medium / High)**

```text
!denetle notlar — #6 Notlar & İkinci Beyin modülünü (/notes; Markdown editör/önizleme, auto-save, [[Wiki-Links]]/backlinks, Bugünün Notu, checklist→görev köprüsü, .md/A4 PDF çıktısı, AI analiz ve Vault soru-cevap) 8 başlık altında salt-okunur denetle. Özellikle Markdown/PDF XSS güvenliğini, BOLA/klasör izolasyonunu, AI analiz onay kalkanını ve mobil/bölünmüş editör deneyimini kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 7. Araç & Ev Operasyonları (`/vehicles`) — *Tamamlandı (2026-12-28, `0aa3f6b`)*
> **Önerilen Model:** **Gemini 4 Neon (Medium / High)**

```text
!denetle araç — #7 Araç & Ev Operasyonları modülünü (/vehicles; araç filosu, bakım/yakıt/MTV/muayene/sigorta, ev operasyonları, TÜFE kira artışı ve fatura OCR) 8 başlık altında salt-okunur denetle. Özellikle BOLA/familyId izolasyonunu, bakım/yakıt→EventBus/bütçe ve bildirim köprülerini, fatura OCR onay kalkanını, tarih/TÜFE hesaplarını ve mobil kart düzenini kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 8. Alışveriş / Market Listesi (`/shopping`) — *Tamamlandı (2026-12-28, `e313fe6`)*
> **Önerilen Model:** **Gemini 4 Neon (Medium)**

```text
!denetle alışveriş — #8 Alışveriş / Market Listesi modülünü (/shopping; liste CRUD, reyon gruplama, fiş tarama ve cüzdana aktarım) 8 başlık altında salt-okunur denetle. Özellikle familyId izolasyonunu, cüzdana aktarım (CheckoutToWallet) atomikliğini ve bütçe tutarlılığını, fiş OCR onay kalkanını ve mobil dock/hata durumlarını kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 9. Dijital Kasa (`/vault`) — *Tamamlandı (2026-12-28, `0aa3f6b+`)*
> **Önerilen Model:** **Gemini 4 Neon (Medium / High)**

```text
!denetle kasa — #9 Dijital Kasa modülünü (/vault; kasa kayıtları, dosya yükleme/indirme, belge OCR, önemli tarihler ve evcil hayvan kayıtları) 8 başlık altında salt-okunur denetle. Özellikle dosya MIME/XSS/CSP/nosniff güvenliğini, dosya ve kayıt BOLA izolasyonunu, belge OCR onay kalkanını ve bildirim/tarih hesaplarını kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 10. Vizyon & Analitik (`/analytics`, `/okr`) — *Tamamlandı (2026-12-29, `5645d1f+`)*
> **Önerilen Model:** **Gemini 4 Neon (High)**

```text
!denetle analitik — #10 Vizyon & Analitik modülünü (/analytics, /okr; 5x20 Holistik Skor, FIRE & TÜFE analizi, Yaşam Takvimi Isı Haritası ve OKR hedef/KR + görev köprüsü) 8 başlık altında salt-okunur denetle. Özellikle kişisel/aile veri mahremiyetini (su/alışkanlık/bütçe), FIRE/enflasyon/gelir-gider sınıflandırma matematiğini, Europe/Istanbul ısı haritası gün eşlemesini ve OKR→Görev köprüsünü kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 11. Kimlik, Oturum, PIN Kilidi & Giriş (`/auth/*`, `/welcome`) — *Tamamlandı (2026-12-28, `0aa3f6b+`)*
> **Önerilen Model:** **Gemini 4 Carbon (High)** veya **Gemini 4 Neon (High / XHigh)**

```text
!denetle kimlik — #11 Kimlik, Oturum, PIN Kilidi & Giriş modülünü (/auth/*, /welcome, src/middleware.ts, src/lib/auth.ts, rate-limit ve 9 auth API ucu) 8 başlık altında salt-okunur denetle. Özellikle oturum çerezi/önbellek güvenliğini, sunucu taraflı PIN kilidi (is_locked) engellerini, brute-force rate-limit'i, reset-user-data/delete-account sonrası yetim veri kalmamasını ve mobil giriş akışını kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 12. Ayarlar, Aile, Yedekleme & Otomasyon (`/settings`) — *Tamamlandı (2026-12-29, `5645d1f+`)*
> **Önerilen Model:** **Gemini 4 Neon (High)**

```text
!denetle ayarlar — #12 Ayarlar, Aile, Yedekleme & Otomasyon modülünü (/settings, family-members, backup export/restore, notifications, telegram webhook ve cron/telegram-notifications) 8 başlık altında salt-okunur denetle. Özellikle backup restore ebeveyn-çocuk sahiplik izolasyonunu, Telegram webhook/cron gizli anahtar ve günlük idempotensi kalkanını, aile üyesi yetki sınırlarını ve ayar kaydetme/hata akışlarını kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```

### ✅ 13. Paylaşımlı PWA Kabuğu & Çapraz Motorlar (`SharedLayout`, `sw.js`, `EventBus`) — *Tamamlandı (2026-12-29, `5645d1f+`)*
> **Önerilen Model:** **Gemini 4 Neon (High)**

```text
!denetle altyapı — #13 Paylaşımlı PWA Kabuğu & Çapraz Motorlar katmanını (SharedLayout, public/sw.js, Ctrl+K /api/search, /api/voice-command, küresel hızlı aksiyon modalları, src/lib/events.ts, src/lib/date-utils.ts ve src/db/index.ts RLS/havuz yapısı) 8 başlık altında salt-okunur denetle. Özellikle önbellek/SW sızıntısı, sesli komut onay kalkanı, arama BOLA izolasyonu, EventBus güvenilirliği ve mobil navigasyon/tema tutarlılığını kontrol et. Kod değiştirme; önce P0/P1/P2 raporu sun.
```
