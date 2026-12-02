# ProGym (professionalGym) — Kapsamlı Kullanım Rehberi

Bu rehber, **ProGym v1.5.0** (`openGym v1.4.5` tabanlı; **Yerleşik Beslenme, Barkod & Türk Mutfağı**, **Adaptif TDEE & Enerji-Nötr Makro Döngüsü**, **Readiness, Haftalık Check-in & Eklem Ağrısı Koruması** ve **4-Hareket Kamera Bar Path & VBT Analizi** modülleri entegre edilmiş sürüm) uygulamasını hem telefonunuzda hem de bilgisayarınızda en verimli şekilde kullanmanız için hazırlanmıştır.

---

## 1. Kurulum ve İlk Başlangıç

### 1.1. Android Telefona APK Kurulumu (Önerilen)
İki imzalı APK seçeneği sunulur (ikisi de **26 dil**, 408 temel egzersiz için çevrimdışı 720px kamu malı HD fotoğraf çifti, vektörel SVG kas haritası ve tüm tez modüllerini barındırır):

1. İhtiyacınıza uygun APK dosyasını telefonunuza aktarın:
   - **`ProGym-v1.5.0.apk` (239,73 MB — Tam Çevrimdışı Paket):** 720px HD fotoğrafların yanı sıra 6.554 egzersiz animasyonunun tamamını internet olmadan cihazda barındırır.
   - **`ProGym-Lite-v1.5.0.apk` (46,74 MB — Hafif & Temiz Lisanslı Paket):** Yalnızca kamu malı 720px HD fotoğraflar, vektörel SVG kas haritası ve tek tık `HD video` bağlantısı içerir (~%80 daha küçük boyut).
2. Telefonda dosyaya dokunun. İstendiğinde **"Bilinmeyen kaynaklardan uygulama yüklemeye izin ver"** seçeneğini onaylayıp **Yükle** deyin.
3. **İlk Açılış:**
   - **İlk Kurulum Dil Seçimi + 4 Adımlık Kurulum Sihirbazı:** Uygulama ilk açıldığında önce **Dil Seçimi (`LanguageOnboarding`)**, hemen ardından atlanabilir **4 Adımlık Kurulum Sihirbazı (`OnboardingWizard`)** gelir. 30 saniyede hedefinizi, boy/kilo/yaş bilginizi, ekipmanınızı ve başlangıç programınızı (Push/Pull/Bacak, Üst/Alt, Tüm Vücut, 5×5 veya Ev Dambıl) tek dokunuşla kurabilirsiniz.
   - **Sunucusuz / Çevrimdışı Kullanım:** **"Bu cihazda kullan"** (*Hesapsız devam et*) seçeneğiyle tüm verileriniz telefonunuzda yerel olarak saklanır ve **\$0** maliyetle çalışır.
   - **Sonradan Dil Değiştirme:** İstediğiniz zaman **Ana Sayfa → Sağ üst Ayarlar → Birimler ve dil → Dil** menüsünden dili tekrar değiştirebilirsiniz.

> **İpucu & Paket Kimliği Notu:** Uygulama, Android Health Connect, Wear OS ve saat widget entegrasyonlarıyla uyumluluğu korumak ve verilerinizi kaybetmeden doğrudan güncelleme yapabilmek için temel `ch.duartesantos.opengym` paket kimliğini korur. Aynı imza anahtarıyla (`professionalgym-local.jks`) derlenen yeni APK'yı doğrudan mevcut uygulamanın üzerine kurabilirsiniz.

### 1.2. Bilgisayarda (Web + Yerel API) Çalıştırma
Proje kök dizininde (`professionalgym/`) iki PowerShell penceresinde şu komutları çalıştırabilirsiniz:

```powershell
# 1. Pencere: API Sunucusu (Port 3000)
cd api
$env:DATA_DIR = "$PWD\..\data"
$env:PORT = "3000"
$env:ORIGIN = "http://localhost:8080"
$env:RP_ID = "localhost"
node server.js
```

```powershell
# 2. Pencere: Web Arayüzü (Port 5173)
cd frontend
npx vite --host localhost --port 5173
```

Tarayıcınızdan `http://localhost:5173/` adresine giderek uygulamayı açabilirsiniz.

---

## 2. Antrenman Planlama ve Kayıt

### 2.1. Program Oluşturma (`Plan` Sekmesi)
1. Alt menüden **Plan** sekmesine geçin.
2. **Hazır Başlangıç Planı:** *"Başlangıç planı yükle"* butonuyla **Push / Pull / Bacak (PPL)**, **Üst / Alt (Upper/Lower)**, **Tüm Vücut (Full Body)** veya **5×5** şablonlarından birini tek dokunuşla yükleyebilirsiniz.
3. **Programlama Modu:**
   - **Sabit Hafta:** Rutinleri Pazartesi–Pazar günlerine atar.
   - **Döngü (Rotasyon):** Gün bağımsız `A → B → C → Dinlenme` sırasıyla ilerler; antrenman kaçırdığınızda sıra kaymaz.
4. **Blok Programlar (`/plan/programmes`):** 4–16 haftalık periyotlama (%1RM veya hedef RPE + deload haftası) tanımlayabilirsiniz.

### 2.2. Antrenman Yapma (`Başla` Butonu)
- Alt ortadaki yeşil **Başla (▶)** butonuna dokunarak bugünün antrenmanını başlatın (basılı tutarsanız rutin seçici açılır).
- **Set Kaydı:** Ağırlık (`kg`) ve tekrar sayısını girip sağdaki onay kutusunu işaretleyin.
- **Set Menüsü (Set numarasına dokunun):**
  - **Isınma Seti (`W`):** Otomatik plaka ve ısınma rampası oluşturur.
  - **Drop Set / Rest-Pause:** Tükeniş sonrası alt ağırlık kademeleri ekler.
  - **RIR / RPE Puanlama:** Set sonunda kaç tekrar rezerv kaldığını (`RIR 0` = tükeniş, `RIR 2` = 2 tekrar yedekte) işaretleyin.
  - **Bu Seti Çek (Kamera):** Setinizin form videosunu kaydedip cihaz içi VBT analizini çalıştırır.

---

## 3. Beslenme, Barkod, Türk Mutfağı, Su, Takviye ve Oruç (Faz 1)

**Ana Sayfa (`Home`)** üzerindeki **"Bugün · Beslenme"** kartına dokunarak `/nutrition` ekranını açın.

### 3.1. Öğün, Dünden Kopyalama, Şablonlar ve Besin Kaydı
1. **Kahvaltı**, **Öğle yemeği**, **Akşam yemeği** veya **Ara öğün / Antrenman öncesi ve sonrası** kartındaki **+ Ekle** (veya üstteki **+ Kaydet**) butonuna dokunun.
   - **Dünden Kopyala & Favori Şablonlar:** Bir önceki gün aynı öğünde kayıt varsa kart başlığındaki **Dünden** butonuyla tek dokunuşla bugüne kopyalayabilir, **Kaydet** butonuyla mevcut öğünü favori şablon olarak kaydedip sonraki günlerde tek dokunuşla (`+ Şablon`) ekleyebilirsiniz.
2. **Çevrimdışı Türk Mutfağı & Sporcu Kataloğu (160+ Besin):**
   - Arama kutusuna Türkçe karakter düşünmeden yazabilirsiniz (ör. `"suzme"`, `"tavuk"`, `"ezogelin"`, `"karniyarik"`, `"manti"`, `"lahmacun"`, `"protein sut"`, `"ton baligi"`, `"mercimek"`, `"pilav"`, `"yulaf"`, `"kefir"`, `"whey"`).
   - Kategori çipleriyle (*Et, tavuk ve balık*, *Yumurta ve süt ürünleri*, *Tahıllar*, *Yemekler ve baklagiller*, *Kuruyemiş*, *Meyveler*, *Sporcu takviyeleri*) filtreleyebilirsiniz.
   - Besine dokunun, gramajı seçin (`50g`, `100g`, varsayılan porsiyon veya özel gram) ve **Kaydet** butonuna basın.
3. **Barkod Okutma:**
   - **Barkod tara** butonuyla telefon kamerasını açıp ürün barkodunu (EAN-13) okutun veya **Fotoğraf** ile galeriden barkod görseli seçin.
   - Önce çevrimdışı katalog ve özel besinleriniz taranır; bulunamazsa ücretsiz **Open Food Facts API** üzerinden ürün makroları otomatik çekilip yerel kataloğunuza kaydedilir.
4. **+ Özel Besin:** Sağ üstteki **+ Özel besin** butonuyla kendi ev yemeğinizi veya ürününüzü (100g başına kcal, protein, karbonhidrat, yağ ve porsiyon gramajı) kaydedebilirsiniz.

### 3.2. Su, Takviye, Yerel Bildirimler, Oruç ve 14 Günlük Trend Grafiği
- **Su Takibi:** `+250 ml` ve `+500 ml` butonlarıyla günlük su tüketiminizi (varsayılan hedef `3.000 ml`) kaydedin.
- **Günlük Takviyeler, Kreatin Serisi & Hatırlatıcı:** *Kreatin monohidrat (5g)*, *Antrenman öncesi kafein (200mg)*, *Omega-3*, *D3+K2*, *Magnezyum* ve *Whey* çiplerine dokunarak günlük alımı işaretleyin. Sağ üstteki **Hatırlat** butonuyla yerel kreatin/su bildirimi kurabilirsiniz.
- **Aralıklı Oruç (Intermittent Fasting):** `16:8`, `18:6`, `20:4` veya `14:10` protokollerinden birini başlattığınızda geçen/kalan süre canlı takip edilir ve oruç hedefi dolduğunda otomatik yerel bildirim gönderilir.
- **14 Günlük Kalori & EMA Kilo Trendi + CSV İndirme:** Beslenme ekranının altındaki grafik kartından son 14 günlük kalori ve EMA kilo eğrinizi izleyebilir, **CSV** butonuyla tüm beslenme/su/kreatin geçmişinizi Excel uyumlu `.csv` olarak indirebilirsiniz.

---

## 4. Adaptif TDEE ve Antrenmana Duyarlı Makro Döngüsü (Faz 2)

Beslenme ekranının sağ üstündeki **ayar (Slider)** ikonuna dokunarak **Adaptif TDEE ve makro ayarları** panelini açın:

- **Boy (cm)**, **Yaş**, **Protein (g/kg)** (varsayılan `1.8–2.1 g/kg`) ve **Hedef** (*Definasyon -500*, *Koruma*, *Hacim +300*) değerlerinizi kaydedin.

| Özellik | Nasıl Çalışır? | Kullanıcı İçin Gereksinim |
|---|---|---|
| **EMA Tartım Filtresi** | Günlük ödem/glikojen dalgalanmalarını (±0.5–1.5 kg) Üstel Hareketli Ortalama (α=0.2) ile filtreleyip gerçek doku değişimini (`EMA kilo` ve `kg/hf` hız) hesaplar. | Ana sayfadan veya antrenman öncesi tartımlarınızı kaydedin. |
| **Adaptif TDEE** | İlk günlerde **Statik BMR** (Mifflin-St Jeor / Katch-McArdle) kullanır. En az **10 günlük pencere (4+ tartım ve 7+ tam beslenme günü)** biriktiğinde **Karma (Blended)** ve ardından **Adaptif** moda geçerek gerçek metabolizma hızınızı öğrenir. | Günlük aldığınız kalorileri eksiksiz girin (<800 kcal yarım günler otomatik hariç tutulur). |
| **Makro Döngüsü (Macro Cycling)** | O günkü antrenmanınızın efektif set ve büyük kas grubu yüküne göre kalori/karbonhidrat hedefini otomatik ayarlar: **Yüksek yük (+%10)**, **Orta yük (+%3)**, **Hafif yük (%0)**, **Dinlenme günü (-%8 kcal, +0.1 g/kg protein)**. | Planınızda o günkü rutinin seçili olması veya antrenmanın tamamlanması yeterlidir. |

---

## 5. Hazırlık (Readiness) Skoru ve Otomatik Yük Regülasyonu (Faz 3)

### 5.1. Hazırlık Puanı (`0–100`) ve Antrenman İçi Bilgi Bandı
Sistem üç fizyolojik alanı birleştirerek günlük hazırlık durumunuzu (**Zirve 80+**, **İyi 60–79**, **Orta 40–59**, **Düşük <40**) hesaplar ve **Ana Sayfa → Beslenme kartında**, `/nutrition` ekranında ve aktif **Antrenman (`Workout`) ekranının üst bandında** (günlük kalan kalori/protein hedefiyle birlikte) canlı gösterir:
1. **Uyku & Vitaller (%40):** Antrenman öncesi günlük check-in (*Uyku, Enerji, Stres*) ve varsa Health Connect / Apple Health uyku süresi, HRV ve dinlenik nabız.
2. **Hedef Kas Toparlanması (%35):** O günkü rutinin çalıştıracağı kas gruplarının yarı-ömür (*half-life*) yorgunluk haritası + kas ağrısı (*Soreness*).
3. **Son 48 Saat Beslenme Uyumu (%25):** Son 2 gündeki protein (%60 ağırlık) ve kalori (%40 ağırlık) hedefini tutturma oranınız.

### 5.2. Otomatik Regülasyon (`Autoregulated`) ve Seans İçi Set Kalibrasyonu
1. **Plan → Rutin Düzenle** ekranında rutinin veya tek bir egzersizin **İlerleme (Progression)** kuralını **"Otomatik Regülasyon (RPE ve Hazırlık)"** olarak seçin.
2. **Hedef RIR** değerini (ör. `2.0`) belirleyin.
3. **Seanslar Arası Karar:**
   - Hedef tekrarlar hedef RIR'da (`RIR 2`) ve iyi hazırlıkla (`60+`) çıktıysa → Bir sonraki antrenmanda ağırlığı **1 adım (+2.5 kg)** artırır.
   - Çok kolay çıktıysa (`RIR >= Hedef + 1.5`) → **Çift adım (+5 kg)** artırır.
   - Tükenişte zorlanarak çıktıysa (`RIR 0`) veya VBT hız kaybı `%35`'i aştıysa → Sakatlanmayı ve aşırı sürantrene olmayı önlemek için ağırlığı sabit tutar veya 1 adım düşürür.
   - Hazırlık puanınız **Düşük (<40)** ise → O günkü çalışma ağırlığını **-%10** ölçekler ve **1 çalışma seti** eksiltir.
4. **Seans İçi Setten Sete Kalibrasyon (`calibrateNextSet`):** Antrenman sırasında RIR/RPE veya VBT sonucuyla bir seti tamamladığınızda sistem efor sapmasına göre sıradaki çalışma setinin ağırlığını otomatik olarak ayarlar ve açıklama mesajı gösterir.

---

## 6. Cihaz İçi Kamera Form, Bar Yolu (Bar Path) & VBT Analizi (Faz 4 — Squat, Bench Press, Deadlift, OHP)

Sunucuya hiçbir video göndermeden, tamamen cihaz üzerinde eklem açısı, hareket açıklığı (ROM), 2B bar yolu eğrisi ve bar hızı kaybı analizi yapar:

1. Antrenman sırasında **Squat**, **Bench Press**, **Deadlift** veya **Overhead Press (OHP)** setinin solundaki set numarasına dokunup **Bu seti çek (Form videosu)** seçeneğiyle yandan vücudunuz tam görünecek şekilde setinizi kaydedin (veya galeriden seçin).
2. Setin altında açılan video oynatıcı çubuğundaki **VBT** butonuna dokunun.
3. Açılan VBT panelinde ve video üzerindeki `<canvas>` katmanında:
   - **İskelet + Renkli Bar Yolu Eğrisi (Bar Path Trajectory):** İniş (eksantrik) fazı mavi, kalkış (konsantrik) fazı yeşil çizgiyle ve yatay sapma yüzdesi (`ΔX %`) ile gösterilir.
   - **Tespit Edilen Tekrar & Geçerli ROM %:** Squat derinliği (≤95°), Bench dirsek açısı (≤92°), Deadlift kalça menteşesi (≤120°) ve OHP omuz hizası başlangıç (≤95°) + tam kilitleme (*lockout*) kontrolü.
   - **Ortalama ve Tepe Hız (m/sn):** Konsantrik faz bar hızı.
   - **Hız Kaybı (`VL %`) ve Tahmini RIR / RPE:** Set içi hız düşüşünden otomatik hesaplanan yorgunluk ve RIR değeri.
4. Paneldeki **✓ RIR X** butonuna dokunarak hesaplanan RIR ve VBT özetini tek dokunuşla o sete kaydedebilirsiniz.

---

## 7. Veri Yedekleme ve Tez Doğrulama Komutları

- **Yedekleme & Raporlar:** **Ayarlar → Veri ve yedekleme** menüsünden tüm verilerinizi **JSON**, fotoğraflı/videolu **ZIP**, **Excel (CSV)** veya grafikli **Performans Raporu (PDF)** olarak dışa aktarabilirsiniz.
- **Tez Testleri ve Benchmark Betiği:** Jüri sunumu veya akademik doğrulama için terminalde şu komutları çalıştırabilirsiniz:

```powershell
# 1. 12 Haftalık Sentetik Sporcu Simülasyonu + 1.000 Antrenman JSON vs SQLite Benchmarkı
node scripts/thesis-benchmark.mjs

# 2. Tez Modülleri ve 25 Dil Bütünlük Testleri
cd frontend
npx vitest run src/lib/nutrition.test.js src/lib/adaptive-tdee.test.js src/lib/readiness.test.js src/lib/vbt-analyzer.test.js src/lib/sync-merge.test.js
node scripts/check-locales.mjs
node scripts/check-source-strings.mjs --strict
```
