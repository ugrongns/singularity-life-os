# Singularity Life OS — Kullanılabilirlik, Sürtünme Analizi ve İyileştirme Yol Haritası

> **Tarih:** 2026-12-07  
> **Durum:** Beklemede (Sonraki Sprint / İyileştirme Dönemi İçin Referans Raporu)  
> **Amaç:** Sistemin güçlü mimarisini, veri kesinliğini ve güvenlik/onay kalkanlarını bozmadan günlük kullanım sürtünmesini azaltmak.

---

## 1. Sistemin Özeti ve Kullanıcıya Sağladığı Temel Faydalar

**Singularity Life OS**, bireysel ve aile içi yaşam operasyonlarını tek çatı altında toplayan online-only (Web/PWA) bir **Kişisel ve Aile Yaşam İşletim Sistemi**dir.

* **Uygulama Dağınıklığını Bitirir:** 16 ana modül, 55 veritabanı tablosu ve 66 aksiyon penceresi ile bütçe, görevler, zaman bloklama, OKR, alışkanlıklar, notlar, sağlık/beslenme, wellness, kütüphane, araç/ev, market ve dijital kasa tek kabukta (`SharedLayout.tsx` + `Ctrl+K`) birleşir.
* **Modüller Arası Otomatik Akış:** Olay omurgası (`src/lib/events.ts`) ve çapraz modül köprüleri sayesinde çift kayıt zahmeti ortadan kalkar (satın alınan kitap/araç bakımı → bütçe gideri; fatura/bakım → görev; öğün/görev → alışkanlık).
* **Aile Ortaklığı + Bireysel Mahremiyet:** Ortak ev bütçesi, market listesi, araç/ev ve kütüphane aile havuzunda (`familyId`) paylaşılırken; sağlık, kilo, oruç, özel notlar ve kişisel cüzdanlar yalnızca kullanıcıya (`userId`) özel kalır.
* **AI Hızlı Giriş + Onay Kalkanı:** Fiş, yemek tabağı, barkod/ISBN, akıllı tartı ve sesli komutlarla hızlı veri yakalanır; ancak veritabanına yazılmadan önce mutlaka kullanıcı onayından geçer.
* **Proaktif Bildirim ve Bütünsel Bakış:** Sabah 08:00 TR Telegram özeti ve **5x20 Holistik Skor** ile günlük durum tek bakışta takip edilir.

---

## 2. Tespit Edilen 6 Kullanım Sürtünmesi ve Yapıyı Bozmadan Çözümleri

Buradaki temel mühendislik yaklaşımı **özellik silmek değil**, **"Kademeli Açılım" (*Progressive Disclosure*)** ve **"Akıllı Varsayılanlar" (*Smart Defaults*)** uygulamaktır.

### 2.1. İlk Kurulum ("Soğuk Başlangıç") ve 16 Modül Yoğunluğu
* **Sorun:** `OnboardingModal.tsx` yalnızca hesap/PIN açılışı yapıyor; yeni kullanıcı ilk girişte sol menüde 14+ modülle ve boş ekranlarla karşılaşıyor.
* **Çözüm:**
  * **Modüler Sol Menü:** Hiçbir modül kaldırılmadan, sol menüyü kullanıcının seçtiği **5–6 Ana Modül** + katlanabilir **"Diğer Araçlar"** grubu olarak sunmak (`Ctrl+K` tüm modüllere erişimi her zaman açık tutar).
  * **Başlangıç Tohumlaması (Starter Seed):** Kayıt anında 1–2 temel hesabın ("Nakit Cüzdan", "Ana Banka Hesabı") `0 ₺` bakiyeyle hazır oluşturulması.
  * **Ana Sayfada "İlk 5 Adım" Kurulum Kartı:** İlk ayarları tek seferde dayatmak yerine tamamlandıkça kaybolan mini ilerleme kartı.

### 2.2. AI Onay Kalkanının Getirdiği Ekstra Tıklama
* **Kırmızı Çizgi:** AI çıktısını onaysız doğrudan veritabanına yazmak veri ve finansal kesinliği bozacağı için **onay kalkanı korunmalıdır**.
* **Çözüm (Onayı Kaldırmak Yerine Tek Tuşa İndirmek):**
  * **Akıllı Ön-Seçim:** `ReceiptScanModal.tsx` ve `VoiceCommandModal.tsx` gibi onay ekranlarında hesap ve kategorinin son seçime veya işyerine göre dolu gelmesi (kullanıcı yalnızca `Enter` veya **"Onayla"** ile bitirir).
  * **Belirsiz Alan Vurgusu:** Yalnızca düşük güvenli veya eksik alanların sarı vurguyla doğrudan odakta (*auto-focus*) açılması.
  * **Toplu Onay Sepeti:** Birden fazla fiş veya komut aksiyonu için tek listede *"Tümünü Kaydet"* akışı.

### 2.3. İnternet Bağlantısı Zorunluluğu (Offline Kısıtı)
* **Kırmızı Çizgi:** Tam çift yönlü offline SQLite senkronizasyonu aile bakiyelerinde ve BOLA yetki sınırlarında çatışma riski yaratır; bu mimariye girilmemelidir.
* **Çözüm ("Çevrimdışı Yakalama Taslağı / Draft Inbox"):**
  * Yerelde hesaplama yapmadan yalnızca ham girdiyi (`IndexedDB` içinde: fiş fotoğrafı, tutar+not, görev, sayfa sayısı, barkod) saklayan hafif bir taslak kutusu.
  * İnternet geldiğinde üst barda *"Bekleyen taslaklar hazır — İncele & Gönder"* bildirimiyle mevcut güvenli API + onay akışına aktarılması.

### 2.4. Ortak (Aile) vs. Kişisel Kapsam Seçimi Karmaşası
* **Sorun:** Çok üyeli kullanımda bir kaydın ortak aile havuzuna mı yoksa kişisel alana mı yazıldığı gözden kaçabiliyor.
* **Çözüm:**
  * **Renk Kodlu Net Kapsam Anahtarı:** Ekleme/düzenleme modallarının en üstünde belirgin `👨‍👩‍👧 Ortak Aile` vs `🔒 Sadece Ben` anahtarı.
  * **Bağlama Duyarlı Varsayılan:** Sayfa o an *"Kişisel"* filtresindeyse modalın varsayılan olarak kişisel, *"Aile"* filtresindeyse ortak açılması.
  * **Tek Tıkla Kapsam Taşıma:** Kaydı silip baştan oluşturmadan *"Ortak Havuza Taşı / Kişisele Çevir"* aksiyonu.

### 2.5. Analitik Modüllerin Bilişsel Yükü
* **Sorun:** Günlük hızlı kontrol yapmak isteyen kullanıcı; kredi itfa simülatörü, TÜFE/FIRE parametreleri, BIA korelasyon matrisi veya WPM kuyruk matematiğini aynı yüzeyde gördüğünde yorulabiliyor.
* **Çözüm (2 Katmanlı Ekran Mimarisi):**
  * `/budget`, `/analytics`, `/library`, `/wellness` ve `/okr` sayfalarında üst katmanda yalnızca **3–4 temel metrik ve tek bir birincil aksiyon** tutulması.
  * İleri seviye simülatör ve grafiklerin **"Gelişmiş Analiz & Simülatör"** sekmesi/çekmecesi altına alınması.

### 2.6. Kamera, Işık ve Dış Kaynak (ISBN/Barkod) Kısıtları
* **Sorun:** Kamera barkodu okuyamadığında veya canlı Vercel ortamında dış ISBN kaynakları (`/api/library/scan-isbn`) zaman aşımına düştüğünde akış kesiliyor.
* **Çözüm:**
  * **Aynı Modalda Kesintisiz Geçiş (Zero-Dead-End Fallback):** Kamera 4–5 saniyede okuyamazsa modalı kapatmadan aynı pencere içinde *"Başlık/Yazar Ara"*, *"Mağaza Linki Yapıştır"* (`fetch-link`) veya *"Kapak Fotoğrafından AI ile Oku"* sekmesine geçiş.
  * **Yerel `BarcodeDetector` Önceliği:** Destekleyen cihazlarda donanım hızlandırmalı tarayıcı `BarcodeDetector` API'sinin birincil, ZXing'in yedek olarak kullanılması.
  * **Sıkı Dış Kaynak Timeout'u:** Sunucuda dış kitap servislerine `2.5–3 sn` `AbortController` sınırı koyarak takılan kaynağı beklemeden hızlı fallback'e düşmek.

---

## 3. Uygulama Yol Haritası (Yapılması Gerekenler)

### Faz 1 — Hızlı Ergonomi ve Sürtünme Azaltma *(Düşük Risk, Yüksek Günlük Etki)*
1. **Sol Menü Kişiselleştirme (`src/components/layout/SharedLayout.tsx`):** Sık kullanılan modülleri sabitleme, diğerlerini katlanabilir *"Diğer Modüller"* grubunda toplama.
2. **Formlarda Akıllı Hafıza (`localStorage` + Aktif Filtre):** Harcama, fiş ve görev modallarında son seçilen hesap, kategori ve kapsamın otomatik ön-seçili gelmesi.
3. **AI Onay Ekranlarında Hızlı Tamamlama:** Düşük güvenli alanların vurgulanması, masaüstünde `Enter` ve mobilde sabit alt buton ile tek dokunuş onay.
4. **Standart Görsel Kapsam Anahtarı:** Ortak/Kişisel ayrımı olan tüm formlarda üst şerit `👨‍👩‍👧 Ortak` / `🔒 Kişisel` seçicisi.

### Faz 2 — Kademeli Ekran Sadeleştirmesi ve İlk Kurulum *(Orta Efor)*
5. **Yoğun Sayfalarda "Özet / Gelişmiş" Katmanlaması:** `/budget`, `/analytics`, `/library` ve `/wellness` ekranlarında simülatör ve derin matrislerin sekme/akordeon altına alınması.
6. **Kayıt Sonrası Başlangıç Paketi & Ana Sayfa Rehberi:** Yeni kullanıcı/aile açılışında varsayılan hesapların otomatik oluşturulması ve Ana Sayfa'da kapatılabilir *"Kurulum Kontrol Listesi"*.
7. **Kütüphane & Barkod Kesintisiz Geçişi:** Barkod/ISBN modalında pencere değiştirmeden alternatif arama/link/OCR geçişi ve dış ISBN API çağrılarına sıkı timeout eklenmesi.

### Faz 3 — Saha Dayanıklılığı *(İleri Adım)*
8. **Hafif Çevrimdışı Taslak Kutusu (`IndexedDB` Draft Inbox):** İnternet yokken girilen hızlı harcama, görev, su/okuma veya fiş fotoğrafını taslak olarak tutup bağlantı gelince mevcut onay/API akışına aktaran istemci sepeti.
9. **Telegram Bot Kısayollarının Genişletilmesi:** Uygulamayı açmadan sahada en sık yapılan işlemlerin (hızlı gider taslağı, su, görev, market ürünü) Telegram'dan tek satırla kaydedilmesi.
