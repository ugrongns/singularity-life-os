# Singularity Life OS — Özelleştirilebilir Ana Sayfa & Birleşik Sağlık/Yaşam Mimarisi Raporu

> **Tarih:** 2026-12-07  
> **Durum:** Beklemede (Uygulama Öncesi Mimari Tasarım Raporu)  
> **İlişkili Doküman:** [UX_FRICTION_AND_IMPROVEMENT_REPORT.md](./UX_FRICTION_AND_IMPROVEMENT_REPORT.md)

---

## 1. Özelleştirilebilir Ana Sayfa (Widget Kataloğu & Bento Kokpit)

### Mevcut Sorun
* `src/app/page.tsx` şu an tüm kullanıcılara sabit 4 kart sunmaktadır (*Bugünün Programı*, *Hızlı Giriş*, *Bağlamsal Akış*, *Net Servet*).
* Arka plandaki `/api/dashboard/composite` uç noktası açılışta **12 modülün verisini zaten çekmesine** rağmen (hatta `vehicles` verisi çekilip ekranda hiç kullanılmamaktadır), kullanıcı kendi önceliklerine göre Ana Sayfa'ya kart ekleyip çıkaramadığı için sürekli modüller arası gezinmek zorunda kalmaktadır.

### Önerilen Mimari: Standart Bento Widget Kataloğu
Tam serbest piksel sürükle-bırak yerine mevcut 12 sütunlu Bento ızgarasına (`bento-grid`) tam oturan, mobilde (`390px`) kırılmadan tek sütuna dizilen standart boyutlu (`Geniş`, `Yarım`, `Kompakt`) bir **Widget Kataloğu** yapısı kurulmalıdır.

* **Düzenleme Modu & Hazır Şablonlar:**
  * Sağ üstte **"Ana Sayfayı Düzenle"** butonu ile kullanıcı istediği kartları açıp kapatabilir, sırasını yukarı/aşağı değiştirebilir.
  * Tek tıkla uygulanabilir hazır düzen şablonları sunulabilir (*Günlük Operasyon*, *Odak & Üretkenlik*, *Sağlık & Rutin*, *Finans Kokpiti*).
* **Etkileşimli ("İş Bitiren") Kart Kataloğu:**
  1. **Bugünün Programı:** Zaman blokları ve günlük MIT/görevlere tek tık tik atma.
  2. **Hızlı Giriş Hub'ı:** Fiş, tabak, sesli komut, barkod, okuma ve hızlı su/takviye aksiyonları.
  3. **Market Listesi:** Alınacak ürünlere tik atma ve satır içi hızlı ürün ekleme.
  4. **Oruç & Beslenme / Su:** Aktif oruç sayacı (başlat/bitir), `+250ml` su, günlük kalori/makro özeti ve tabak tarama.
  5. **Takviye & Alışkanlıklar:** Günlük takviyeleri ve aktif alışkanlık zincirlerini tek tıkla tamamlama.
  6. **Aktif Kitap & Okuma:** Okunan kitabın kapağı, ilerleme çubuğu ve tek tıkla okuma seansı/sayfa kaydı.
  7. **Net Servet & Bütçe Özeti:** Konsolide varlıklar ve aylık bütçe limit durumu.
  8. **Yaklaşan Ödemeler & Faturalar:** Yaklaşan sabit faturalar, kredi kartı kesimleri ve tek tık ödeme.
  9. **Araç & Ev Yaklaşanlar:** Muayene, sigorta, bakım ve aidat/kira hatırlatıcıları.
  10. **OKR & Yaşam Skoru (5x20):** Çeyreklik hedefler ve genel yaşam skoru özeti.
  11. **Bağlamsal Günlük Akış (`TimeContextualFeed`):** Günün saatine göre öne çıkan akıllı özet.
* **Kalıcılık ve Performans Kazanımı:**
  * Kullanıcı düzeni `app_settings` içinde (`dashboard_layout_${userId}`) saklanarak masaüstü ve mobilde senkronize tutulur.
  * `/api/dashboard/composite` uç noktası tüm 12 modülü körü körüne sorgulamak yerine yalnızca kullanıcının Ana Sayfa'sında aktif olan kartların verisini paralel çeker.

---

## 2. `Sağlık & Beslenme` ve `Wellness & Rutin` Modüllerinin Birleştirilmesi

### Mevcut Durumdaki Gizli Tekrar ve Kopukluk
* `SharedLayout.tsx` sol menüsünde `/health` (**Sağlık & Beslenme**) ve `/wellness` (**Wellness & Rutin**) iki ayrı modül gibi görünmesine rağmen her ikisinin tepesinde de aynı geçiş çubuğu (`HealthSubNav.tsx`) ve aynı `Aile Üyesi Seçici` bulunmaktadır.
* **Birebir Kart Tekrarı:** `HomeWorkoutTrackerCard` (*Antrenman & Egzersiz Panosu*) hem `src/app/health/page.tsx` hem `src/components/wellness/WellnessTrackerClient.tsx` içinde iki kez render edilmektedir. Su tüketimi de her iki sayfada ayrı yerlerde tekrarlanmaktadır.
* **Durum Kaybı:** Üstteki çubuktan sekme değiştirildiğinde tam sayfa yönlendirmesi gerçekleştiği için seçili aile üyesi (`selectedMemberId`) sıfırlanmakta ve yeniden yükleme ekranı çıkmaktadır.

### Önerilen Birleşik Yapı: Tek Modül, 3 Odaklı Sekme (`🧬 Sağlık & Yaşam` — `/health`)
Tüm kartları tek uzun bir sayfaya yığmak yerine, sol menüde tek bir **`/health` (`Sağlık & Yaşam`)** girişi bırakılır (eski `/wellness` ve `/boost` URL'leri geriye dönük uyumluluk için ilgili sekmeye yönlendirilir). Üstte sabit **Aile Üyesi Seçici** korunur, altında sayfa yenilenmeden anında geçiş yapan **3 sekme** yer alır:

1. **🍽️ Beslenme & Oruç**
   * *Üst Katman:* `MacroSummaryCard` (Kalori/Makro/Su) + `FastingTimerCard` (Aralıklı Oruç).
   * *Alt Katman (Katlanabilir / İkincil):* `NutrientProfileCard` (360° Vitamin Profili) ve `FoodQualityScoreCard` (Paketli Gıda Barkod Karnesi).
2. **💊 Rutin, Takviye & Uyku**
   * `DailyTrackerCalendarBar` (14 günlük takvim) + `WellnessCard` (Takviyeler, Uyku, Ruh Hali/Enerji/Stres, Su).
3. **🏋️ Antrenman & Vücut (Tartı)**
   * Tekilleştirilmiş `HomeWorkoutTrackerCard` (Antrenman & Egzersiz) + `SmartScaleTrendDashboard` (Akıllı Tartı BIA vücut kompozisyonu trendleri).

### Kazanımlar
* Sol menüdeki modül sayısı ve görsel kalabalık azalır.
* Mükerrer antrenman ve su kartları ortadan kalkar.
* Sekmeler arası geçişte seçili aile üyesi korunur; yalnızca aktif sekmenin verisi yüklendiği için sayfa açılışı hafifler.
