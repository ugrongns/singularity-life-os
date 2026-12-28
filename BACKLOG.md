# Singularity Life OS — Tekil Yapılacaklar Listesi (`BACKLOG.md`)

Bu dosya, projede **hiç başlanmamış ve yapılacak olarak tanımlanmış tüm işlerin** tek kaynağıdır. Tamamlanan maddeler burada tutulmaz.

> **Sohbet Kuralı:** Bu sohbet (`803b8e43-a68d-481b-b710-27612f17c3bc`) yalnızca **backlog kaydı tutmak** için kullanılır. Kullanıcı açıkça *"uygula / yap"* demedikçe hiçbir kod veya veritabanı değişikliği yapılmaz; gelen istekler sadece bu dosyaya kaydedilir.

---

## 1. Ürün & Özellik İstekleri

### [BEKLEMEDE] Görevler & Odak — Göreve Tıklayınca Detay Modalının Açılması
- **Kayıt tarihi:** 2026-12-28
- **Referans görsel:** `media_1798445581186_6df6d15c.png` (`/tasks` — **Planlama & İcra Merkezi > Görevler & Odak** listesi).
- **İstenen davranış:** Görevler & Odak ekranında bir işin/görevin üzerine tıklandığında, tüm detaylarını gösteren bir pencere (modal) açılsın. Tam sayfa olmasına gerek yok; mevcut **"Görevi Düzenle"** formuna benzer boyutlarda olması yeterli.
- **İlgili mevcut kod noktaları:**
  - `src/components/tasks/TaskCardItem.tsx` (liste satır kartları)
  - `src/components/tasks/MitHeroSection.tsx` (Günün 3 Odak Görevi kartları)
  - `src/components/tasks/TasksClient.tsx` (durum yönetimi ve modal açılışı)
- **Uygulama öncesi netleştirilecekler:**
  - Açılan pencerenin salt-okunur detay görünümü (+ `Düzenle` butonu / alt görev işaretleme) olarak mı yoksa doğrudan düzenlenebilir görünüm olarak mı çalışacağı netleştirilmeli.
  - Satır içi aksiyon butonlarına (`Yarına`, `Zamanla`, `Odak`, `MIT`, `Düzenle`, `Sil`) tıklamaların detay penceresini yanlışlıkla açmaması için tıklama alanı ayrımı korunmalı.

### [BEKLEMEDE] Zaman Bloklamaya Alınan Görevlerin Detaylarının (`notes`) Otomatik Aktarılması
- **Kayıt tarihi:** 2026-12-28
- **Referans görsel:** `media_1798436411355_07e3d91e.png` (`Görevi Düzenle` penceresindeki açıklama/notlar ve alt görev checklist alanları).
- **İstenen davranış:** Tanımlanmış bir görev zaman bloklamaya alındığında, görevin detayları (açıklama/notlar ve varsa alt görevler/checklist maddeleri) zaman bloğunun ilgili `notes` alanına otomatik olarak eklensin.
- **İlgili mevcut kod noktaları:**
  - `src/app/api/time-blocks/route.ts` (`schedule_from_task` akışı — şu an `notes: null` oluşturuyor ve güncellemede `notes` alanını aktarmıyor).
  - `src/lib/task-timeblock-sync.ts` (`upsertTimeBlockForTask` — şu an `notes: null` oluşturuyor ve güncellemede `notes` alanını aktarmıyor).
- **Uygulama öncesi netleştirilecekler:**
  - Alt görevlerin (`subtasks_json`) metin/checklist formatında `notes` alanına eklenip eklenmeyeceği ve kullanıcının zaman bloğu notunu elle düzenlemiş olması durumunda üzerine yazma/koruma davranışı netleştirilmeli.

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

---

## 2. Kullanılabilirlik & Sürtünme Azaltma Yol Haritası

### Faz 1 — Hızlı Ergonomi ve Sürtünme Azaltma *(Düşük Risk, Yüksek Günlük Etki)*
- **[BEKLEMEDE] AI Onay Ekranlarında Hızlı Tamamlama:** `ReceiptScanModal.tsx` ve `VoiceCommandModal.tsx` gibi onay ekranlarında düşük güvenli/eksik alanların sarı vurgu + auto-focus ile açılması, masaüstünde `Enter` ve mobilde sabit alt buton ile tek dokunuş onay; çoklu aksiyonlarda *"Tümünü Kaydet"* toplu onay akışı.

### Faz 2 — Kademeli Ekran Sadeleştirmesi ve İlk Kurulum *(Orta Efor)*
- **[BEKLEMEDE] Yoğun Sayfalarda "Özet / Gelişmiş" Katmanlaması:** `/budget`, `/analytics`, `/library`, `/wellness` ve `/okr` ekranlarında üst katmanda yalnızca 3–4 temel metrik ve tek birincil aksiyon tutulması; simülatör ve derin matrislerin *"Gelişmiş Analiz & Simülatör"* sekme/akordeonu altına alınması.
### Faz 3 — Saha Dayanıklılığı *(İleri Adım)*
- **[BEKLEMEDE] Hafif Çevrimdışı Taslak Kutusu (`IndexedDB` Draft Inbox):** İnternet yokken girilen ham girdileri (hızlı harcama, görev, su/okuma, barkod veya fiş fotoğrafı) yerelde taslak tutup bağlantı gelince mevcut güvenli API + onay akışına aktaran istemci sepeti (tam çift yönlü SQLite senkronu yapılmadan).
- **[BEKLEMEDE] Telegram Bot Kısayollarının Genişletilmesi:** Uygulamayı açmadan sahada en sık yapılan işlemlerin (hızlı gider taslağı, su, görev, market ürünü) Telegram'dan tek satırla kaydedilmesi.

---

## 3. Bilinen Teknik Açıklar & Bakım İşleri

- **[BEKLEMEDE] [HATA] Canlıda "Bir Hata Oluştu" — Minified React error #306:**
  - **Kayıt tarihi:** 2026-12-28 (canlı Vercel / PWA penceresi)
  - **Referans görsel:** `media_1798456727693_216105f6.png`
  - **Hata metni:** `Minified React error #306; args[]=[object Object]&args[]=` → *"Element type is invalid. Received a promise that resolves to: [object Object]. Lazy element type must resolve to a class or function."*
  - **Olası kök neden:** `React.lazy()` / `next/dynamic` ile yüklenen bir bileşen modülünün `default` export yerine adlandırılmış export (veya nesne) döndürmesi; ya da eski önbellekli chunk (Service Worker) ile yeni deploy arasındaki uyumsuzluk.
  - **Netleştirilecekler:** Hatanın hangi sayfada / hangi tıklamadan sonra oluştuğu; `Yeniden Dene` veya sayfa yenileme ile geçip geçmediği.
  - **İnceleme noktaları:** `src/` altındaki tüm `dynamic(() => import(...))` / `lazy(() => import(...))` çağrılarında `.then(m => m.X)` eşlemesi; `public/sw.js` önbellek sürümü.

- **[BEKLEMEDE] Tip Sıkılaştırma — Faz 3B (`src/app/` sayfaları & `src/components/`):** `src/lib/` ve `src/app/api/` için `@typescript-eslint/no-explicit-any: 'error'` aktif edildi (0 hata, 0 uyarı). Kalan `src/app/` sayfaları (57 `any`, 8 dosya) ve `src/components/` (231 `any`, 59 dosya) sıkılaştırılıp kural tüm `src/` geneline yayılacak.
