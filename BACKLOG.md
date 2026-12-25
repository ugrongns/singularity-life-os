# Singularity Life OS — Yapılacaklar (Backlog)

Bu dosya, ileride yapılacak geliştirme isteklerini kaydeder. Henüz uygulanmamıştır.

> **Sohbet Kuralı:** Bu sohbet (`803b8e43-a68d-481b-b710-27612f17c3bc`) yalnızca **backlog kaydı tutmak** için kullanılır. Kullanıcı açıkça *"uygula / yap"* demedikçe hiçbir kod veya veritabanı değişikliği yapılmaz; gelen istekler sadece bu dosyaya kaydedilir.

## [TAMAMLANDI] Akıllı Tartı & Biyo-İmpedans Analitiği — Sağlıklı Aralık ve Eşikler

- **Kayıt tarihi:** 2026-12-19
- **Tamamlanma tarihi:** 2026-12-21
- **Durum:** Tamamlandı (`user_health_profile` tablosuna `gender`, `height_cm`, `age_years` eklendi; `src/lib/smart-scale-ranges.ts` ile 16 metrik için 5 bölgeli iki yönlü eşikler tanımlandı ve tekli/çoklu/radar/matris grafiklerine işlendi).
- **İstek:**
  - Modüldeki her ölçüm verisi için **sağlıklı aralık** belirlenmesi.
  - **İki yönde de** sağlıksız eşiklerin tanımlanması (alt eşik: çok düşük, üst eşik: çok yüksek).
  - Bu aralıkların ve eşiklerin **grafiklerde görsel olarak belirtilmesi** (ör. sağlıklı bölge bandı, uyarı/risk bölgeleri).
- **Notlar (uygulama öncesi):**
  - Aralıklar cinsiyet/yaş/boy gibi profile göre değişebilir; kaynak ve yaklaşım uygulama öncesi plan olarak sunulup onaylanmalı.
  - Şema değişikliği gerekirse AGENTS.md uyarınca önce plan ve açık onay alınmalı.

## [TAMAMLANDI] Akıllı Tartı & Biyo-İmpedans Analitiği — Daha Geniş Grafik Zaman Aralıkları

- **Kayıt tarihi:** 2026-12-19
- **Tamamlanma tarihi:** 2026-12-21
- **Durum:** Tamamlandı (`7G`, `30G`, `90G`, `6A`, `1Y`, `Tümü` zaman aralığı filtresi ve `Geniş (Eşikler)` / `Yakın (Veri)` dikey skala modu eklendi).
- **İstek:** Kullanıcı, modüldeki grafikteki değerlere daha geniş zaman aralıklarında bakabilmeli.
- **Not:** Hangi aralıkların sunulacağı (ör. 3 ay, 6 ay, 1 yıl, tümü) uygulama öncesi netleştirilmeli. Sağlıklı aralık/eşik geliştirmesiyle aynı grafikleri etkilediği için birlikte planlanabilir.

## [BEKLEMEDE] Tema Yenileme — Minimalist Açık/Taş Tonlu Editorial Arayüz

- **Kayıt tarihi:** 2026-12-24
- **Durum:** Kaydedildi, sonra yapılacak (kod değişikliği yapılmadı).
- **Referans görsel:** `media_1798109949665_9c7abde2.png` (WinningCircle Intelligence tarzı sade, yüksek okunabilirlikli açık tema).
- **İstenen tasarım dili & temel özellikler:**
  - **Renk paleti:** Sıcak kırık beyaz / taş / alabaster arka plan, yumuşak koyu antrasit ana metin, ince çizgi (`hairline`) sınırlar ve çok hafif/sade gölgelendirme.
  - **Anlamsal renkler:** Neon/parlak renkler yerine mat ve dengeli tonlar (risk/negatif için mat gül kurusu/terrakotta, olumlu/sağlıklı için mat adaçayı yeşili, nötr için sıcak gri/taupe).
  - **Tipografi & hiyerarşi:** Geniş harf aralıklı küçük büyük-harf bölüm üst başlıkları, net ve iri ana başlıklar, `tabular-nums` sağa hizalı sayısal değerler.
  - **Layout & bileşenler:**
    - İnce monokrom ikonlu, gruplanmış ve sade sol kenar menüsü (aktif öğede yumuşak gri vurgu).
    - Minimalist üst bar (arama, tema geçişi, bildirim, kullanıcı baş harf rozeti).
    - Kutu/kart kalabalığı yerine ince yatay ayırıcı çizgili satırlar, yatay ince aralık/ölçek çubukları (`DÜŞÜK` — `YÜKSEK`) ve yanında küçük durum noktası.
- **Notlar (uygulama öncesi):**
  - Mevcut koyu tema korunarak **yeni açık tema / tema varyantı** olarak mı yoksa varsayılan tema olarak mı uygulanacağı netleştirilmeli.
  - `src/styles/globals.css` CSS değişkenleri (`[data-theme="light"]` / yeni tema token'ları) üzerinden tüm modüllere tutarlı yayılacak şekilde plan sunulup açık onay alınmalı.

## [TAMAMLANDI] Görevler — Görev Süresi Belirleme

- **Kayıt tarihi:** 2026-12-24
- **Tamamlanma tarihi:** 2026-12-25
- **Durum:** Tamamlandı (`focus_planned_minutes` üzerinden `15/30/45/60/90/120 dk` + özel `5–480 dk` seçici, görev/MIT kart rozetleri, Pomodoro başlatma ve `time-blocks` `schedule_from_task` entegrasyonu eklendi).
- **İstek:** Görevler için süre belirleyebilme.
- **Mevcut şema notu (`src/db/schema.ts`):** `tasks` tablosunda zaten `focus_planned_minutes` (varsayılan `25`), `focus_logged_minutes` (`0`), `start_date`, `due_date` ve `due_time` alanları mevcut.
- **Uygulama öncesi netleştirilecekler:**
  - Yalnızca tahmini/planlanan süre (ör. 15 dk, 30 dk, 1 sa, özel dakika) mi gösterilip düzenlenecek, yoksa başlangıç–bitiş saat aralığı da mı istenecek?
  - Mevcut `focus_planned_minutes` alanı doğrudan kullanılabilir mi (şema değişikliği gerekmeden), yoksa ayrı bir `estimated_minutes` alanı mı gerekecek?
  - Görev kartlarında süre rozeti, günlük toplam süre özeti, Pomodoro sayacı ve Zaman Bloklama (`time_blocks`) ile otomatik eşleme isteniyor mu?

## [TAMAMLANDI] Hata — Görev Modalı Tarih Sırası Doğrulaması & `startDate` Sıfırlama Eksikliği

- **Kayıt tarihi:** 2026-12-24
- **Tamamlanma tarihi:** 2026-12-25
- **Durum:** Tamamlandı (`AddTaskModal.tsx` ve `/api/tasks` üzerinde `start_date <= due_date` ile `due_date <= recurrence_end_date` doğrulaması, yeni görev açılışında `startDate`/süre/rutin sıfırlaması, `GET /api/tasks` eksik alanları, ileri `start_date` MIT sızıntı koruması ve tek alev ikonlu MIT butonu düzeltildi).
- **Görsel kanıt:** `uploaded_media_1798138261778.jpg` (Başlangıç: `25.12.2026`, Vade/Bitiş: `24.12.2026` girilmiş durumda).
- **Tespit edilen kök nedenler:**
  1. **Tarih sırası doğrulaması yok:** `src/components/modals/AddTaskModal.tsx` (`handleSubmit` ve `<input type="date">` `min`/`max`) ile `src/app/api/tasks/route.ts` (`normalizeValidatedTaskFields`) `start_date > due_date` durumunu engellemiyor.
  2. **`startDate` sıfırlanmıyor:** `AddTaskModal.tsx` içinde yeni görev oluşturma (`initialData` boş) dalında `setStartDate('')` unutulmuş; önceki görevden kalan başlangıç tarihi formda takılı kalabiliyor.
  3. **Küçük UX notu:** `Günün Odağı (MIT)` butonunda `<Flame />` ikonu ve metindeki `🔥` emojisi çift görünüyor.
- **Not:** `Günün Odağı (MIT)` işaretliyken görev tarihinin yarın/ilerisi olması konusundaki davranış da düzeltme öncesi netleştirilmeli.

## [TAMAMLANDI] Görevler — Tarih ve Saate Göre Sıralama

- **Kayıt tarihi:** 2026-12-25
- **Tamamlanma tarihi:** 2026-12-25
- **Durum:** Tamamlandı (`sortTasksForDisplay`, `summarizeTodayMit`, `GET /api/tasks` ve `TasksClient` `selectedDate` görünümü tarih ve saate göre artan sıralamaya alındı).
- **Görsel referans:** `media_1798173450367_85f98eb3.png` (`Planlama & İcra Merkezi` → `Görevler & Odak`).
- **İstek:** Görevler listesinin ve üstteki `Günün 3 Odak Görevi (MIT)` şeridinin **tarih ve saate göre (artan)** sıralanarak listelenmesi.
- **Not:** `src/lib/tasks-engine.ts` (`sortTasksForDisplay`, `summarizeTodayMit`) ve `src/components/tasks/TasksClient.tsx` (`selectedDate` listesi) etkilenecek.
