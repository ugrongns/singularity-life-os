# Singularity Life OS — Tekil Yapılacaklar Listesi (`BACKLOG.md`)

Bu dosya, projede **hiç başlanmamış ve yapılacak olarak tanımlanmış tüm işlerin** tek kaynağıdır. Tamamlanan maddeler burada tutulmaz.

> **Sohbet Kuralı:** Bu sohbet (`803b8e43-a68d-481b-b710-27612f17c3bc`) yalnızca **backlog kaydı tutmak** için kullanılır. Kullanıcı açıkça *"uygula / yap"* demedikçe hiçbir kod veya veritabanı değişikliği yapılmaz; gelen istekler sadece bu dosyaya kaydedilir.

---

## 1. Ürün & Özellik İstekleri

### [BEKLEMEDE] Tema Yenileme — Minimalist Açık/Taş Tonlu Editorial Arayüz
- **Kayıt tarihi:** 2026-12-24
- **Referans görsel:** `media_1798109949665_9c7abde2.png` (WinningCircle Intelligence tarzı sade, yüksek okunabilirlikli açık tema).
- **İstenen tasarım dili & temel özellikler:**
  - **Renk paleti:** Sıcak kırık beyaz / taş / alabaster arka plan, yumuşak koyu antrasit ana metin, ince çizgi (`hairline`) sınırlar ve çok hafif/sade gölgelendirme.
  - **Anlamsal renkler:** Neon/parlak renkler yerine mat ve dengeli tonlar (risk/negatif için mat gül kurusu/terrakotta, olumlu/sağlıklı için mat adaçayı yeşili, nötr için sıcak gri/taupe).
  - **Tipografi & hiyerarşi:** Geniş harf aralıklı küçük büyük-harf bölüm üst başlıkları, net ve iri ana başlıklar, `tabular-nums` sağa hizalı sayısal değerler.
  - **Layout & bileşenler:** İnce monokrom ikonlu sade sol menü (aktif öğede yumuşak gri vurgu), minimalist üst bar (arama, tema geçişi, bildirim, baş harf rozeti), kutu kalabalığı yerine ince yatay ayırıcı çizgili satırlar, yatay ince aralık/ölçek çubukları (`DÜŞÜK` — `YÜKSEK`) ve küçük durum noktası.
- **Uygulama öncesi netleştirilecekler:**
  - Mevcut koyu tema korunarak **yeni açık tema / tema varyantı** olarak mı yoksa mevcut açık temanın yerini alacak şekilde mi uygulanacağı netleştirilmeli.
  - `src/styles/globals.css` CSS değişkenleri (`[data-theme="light"]` / yeni tema token'ları) üzerinden tüm modüllere tutarlı yayılacak şekilde plan sunulup açık onay alınmalı.

### [BEKLEMEDE] Görevler → Zaman Bloklama Otomatik Yerleştirme & Doğru Tarih Kullanımı
- **Kayıt tarihi:** 2026-12-26
- **İstek:**
  - Görev tanımlanırken veya güncellenirken başlangıç saati (`due_time`) ve süresi (`focus_planned_minutes`) belirliyse, `time_blocks` tablosunda doğru tarih/saat aralığına otomatik olarak blok oluşturulması veya mevcut bağlı bloğun güncellenmesi.
  - Görev kartındaki `🕒` (`handleQuickScheduleToday`) butonunun her zaman `todayStr` göndermek yerine `task.due_date || todayStr` tarihini kullanması.
- **Uygulama öncesi netleştirilecekler:**
  - Mükerrer blok oluşumunu önlemek için `time_blocks.linked_task_id` üzerinden upsert/senkron davranışı planlanmalı.
  - Saat çakışması durumunda otomatik kaydırma (`auto_slot`) mı yoksa kullanıcıya uyarı mı gösterileceği netleştirilmeli.
  - Etkilenecek dosyalar: `src/app/api/tasks/route.ts`, `src/app/api/time-blocks/route.ts`, `src/components/tasks/TasksClient.tsx`.

---

## 2. Kullanılabilirlik & Sürtünme Azaltma Yol Haritası

### Faz 1 — Hızlı Ergonomi ve Sürtünme Azaltma *(Düşük Risk, Yüksek Günlük Etki)*
- **[BEKLEMEDE] Sol Menü Kişiselleştirme (`src/components/layout/SharedLayout.tsx`):** Sık kullanılan 5–6 modülü sabitleme, diğerlerini katlanabilir *"Diğer Modüller"* grubunda toplama (`Ctrl+K` tüm modüllere erişimi her zaman açık tutar).
- **[BEKLEMEDE] Formlarda Akıllı Hafıza (`localStorage` + Aktif Filtre):** Harcama, fiş ve görev modallarında son seçilen hesap, kategori ve kapsamın otomatik ön-seçili gelmesi.
- **[BEKLEMEDE] AI Onay Ekranlarında Hızlı Tamamlama:** `ReceiptScanModal.tsx` ve `VoiceCommandModal.tsx` gibi onay ekranlarında düşük güvenli/eksik alanların sarı vurgu + auto-focus ile açılması, masaüstünde `Enter` ve mobilde sabit alt buton ile tek dokunuş onay; çoklu aksiyonlarda *"Tümünü Kaydet"* toplu onay akışı.
- **[BEKLEMEDE] Standart Görsel Kapsam Anahtarı:** Ortak/Kişisel ayrımı olan tüm formlarda üst şerit `👨‍👩‍👧 Ortak` / `🔒 Kişisel` seçicisi, aktif filtreye göre varsayılan seçim ve kaydı silmeden *"Ortak Havuza Taşı / Kişisele Çevir"* aksiyonu.

### Faz 2 — Kademeli Ekran Sadeleştirmesi ve İlk Kurulum *(Orta Efor)*
- **[BEKLEMEDE] Yoğun Sayfalarda "Özet / Gelişmiş" Katmanlaması:** `/budget`, `/analytics`, `/library`, `/wellness` ve `/okr` ekranlarında üst katmanda yalnızca 3–4 temel metrik ve tek birincil aksiyon tutulması; simülatör ve derin matrislerin *"Gelişmiş Analiz & Simülatör"* sekme/akordeonu altına alınması.
- **[BEKLEMEDE] Kayıt Sonrası Başlangıç Paketi & Ana Sayfa Rehberi:** Yeni kullanıcı/aile açılışında 1–2 varsayılan hesabın ("Nakit Cüzdan", "Ana Banka Hesabı", `0 ₺`) otomatik oluşturulması ve Ana Sayfa'da tamamlandıkça kaybolan kapatılabilir *"İlk 5 Adım"* kurulum kartı.
- **[BEKLEMEDE] Kütüphane & Barkod Kesintisiz Geçişi:** Barkod/ISBN modalında pencere kapatmadan *"Başlık/Yazar Ara"*, *"Mağaza Linki Yapıştır"* (`fetch-link`) veya *"Kapak Fotoğrafından AI ile Oku"* geçişi; yerel `BarcodeDetector` API önceliği (ZXing yedek) ve dış ISBN servislerine `2.5–3 sn` `AbortController` timeout eklenmesi.

### Faz 3 — Saha Dayanıklılığı *(İleri Adım)*
- **[BEKLEMEDE] Hafif Çevrimdışı Taslak Kutusu (`IndexedDB` Draft Inbox):** İnternet yokken girilen ham girdileri (hızlı harcama, görev, su/okuma, barkod veya fiş fotoğrafı) yerelde taslak tutup bağlantı gelince mevcut güvenli API + onay akışına aktaran istemci sepeti (tam çift yönlü SQLite senkronu yapılmadan).
- **[BEKLEMEDE] Telegram Bot Kısayollarının Genişletilmesi:** Uygulamayı açmadan sahada en sık yapılan işlemlerin (hızlı gider taslağı, su, görev, market ürünü) Telegram'dan tek satırla kaydedilmesi.

---

## 3. Bilinen Teknik Açıklar & Bakım İşleri

- **[BEKLEMEDE] ESLint Uyarıları & Tip Sıkılaştırma:** Mevcut legacy uyarılar (`no-unused-vars`, `exhaustive-deps`, `no-img-element`) küçük adımlarla temizlenip `@typescript-eslint/no-explicit-any` kademeli olarak açılabilir.
- **[BEKLEMEDE] Canlı UI/E2E Smoke Test Kapsamı:** Mevcut test dosyaları `@/db` katmanını bellek içi mock'larla çalıştırıyor; kritik kullanıcı akışları için canlı UI/E2E smoke kontrolleri artırılmalı.
- **[BEKLEMEDE] Büyük Dosyaların Bölünmesi:** `src/components/tasks/TasksClient.tsx`, `src/app/api/tasks/route.ts` ve `src/lib/tasks-engine.ts` daha küçük ve bakımı kolay parçalara ayrılmalı.
- **[BEKLEMEDE] Vercel Serverless Kütüphane ISBN Sorunu:** Bazı ISBN'lerde (ör. `9786254416170`) canlı Vercel ortamında dış kaynak timeout/IP kısıtı yaşanabiliyor.
