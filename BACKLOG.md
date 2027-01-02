# Singularity Life OS — Tekil Yapılacaklar Listesi (`BACKLOG.md`)

Bu dosya, projede **hiç başlanmamış ve yapılacak olarak tanımlanmış tüm işlerin** tek kaynağıdır. Tamamlanan maddeler burada tutulmaz.

> **Sohbet Kuralı:** Bu sohbet (`803b8e43-a68d-481b-b710-27612f17c3bc`) yalnızca **backlog kaydı tutmak** için kullanılır. Kullanıcı açıkça *"uygula / yap"* demedikçe hiçbir kod veya veritabanı değişikliği yapılmaz; gelen istekler sadece bu dosyaya kaydedilir.

---

## 1. Ürün & Özellik İstekleri

*(Şu an bekleyen ürün/özellik kaydı yok.)*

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

*(Şu an bekleyen açık teknik kayıt yok.)*
