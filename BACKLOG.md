# Singularity Life OS — Yapılacaklar (Backlog)

Bu dosya, ileride yapılacak geliştirme isteklerini kaydeder. Henüz uygulanmamıştır.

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
