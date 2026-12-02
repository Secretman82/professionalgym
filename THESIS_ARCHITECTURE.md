# THESIS_ARCHITECTURE.md — Bütüncül ve Sıfır Maliyetli Akıllı Antrenman, Adaptif Beslenme ve Cihaz İçi Biyomekanik/VBT Analiz Sistemi

> **Proje Konumlandırması (Yaklaşım A — İzole Çekirdek Modüllü Entegre Mimari):**
> Bu çalışma, açık kaynaklı ve çevrimdışı öncelikli (*offline-first*) `openGym` (`v1.4.5`, `AGPL-3.0`) antrenman takip platformunu temel altyapı olarak kullanmakta; üzerine **sıfır sunucu ve işletme maliyetiyle (\$0)** çalışan dört özgün mühendislik ve veri bilimi modülü inşa etmektedir. Mevcut temel platform ile bu tez kapsamında geliştirilen modüller hem dosya düzeyinde hem de algoritmik arayüzlerde izole edilmiştir.

---

## 1. Özgün Katkılar ve Modül Envanteri (Original Contributions)

Jüri, akademik danışman ve teknik portföy incelemeleri için mevcut `openGym` tabanı ile **bu proje kapsamında geliştirilen yeni modüllerin** ayrımı aşağıdaki tabloda verilmiştir:

| Faz / Katman | Dosya Yolu | Özgün Mühendislik & Algoritmik Katkı |
|---|---|---|
| **Faz 1: Yerleşik Beslenme, Barkod & Türk Mutfağı Motoru** | [`frontend/src/data/foods-tr.json`](frontend/src/data/foods-tr.json)<br>[`frontend/src/lib/nutrition.js`](frontend/src/lib/nutrition.js)<br>[`frontend/src/views/Nutrition.jsx`](frontend/src/views/Nutrition.jsx)<br>[`frontend/src/views/Home.jsx`](frontend/src/views/Home.jsx) | • **160 benzersiz Türk mutfağı, ev yemeği ve sporcu besinini** içeren çevrimdışı katalog (TR/EN çift dil destekli, benzersiz ID ve barkod doğrulamalı).<br>• Türkçe karakter duyarsız (*diacritic-insensitive*) çoklu-token arama algoritması (`normalizeTr`).<br>• `@capacitor-mlkit/barcode-scanning` / `jsQR` ile Open Food Facts v2 API barkod sorgulama.<br>• Öğün, tek dokunuşla dünden öğün kopyalama (`copyMealFromDate`), favori öğün şablonları (`saveMealTemplate`), su, takviye (*kreatin streak*), yerel bildirimler (`@capacitor/local-notifications`), aralıklı oruç (*fasting*), 14 günlük Kalori/EMA Kilo trend grafiği ve CSV dışa aktarma (`exportNutritionCSV`).<br>• Alan bazlı zaman damgalı (*field-stamped*) CRDT benzeri çatışmasız senkronizasyon + ID bazlı şablon birleştirme ([`sync-merge.js`](frontend/src/lib/sync-merge.js), [`api/sync-stamps.js`](api/sync-stamps.js)). |
| **Faz 2: Adaptif TDEE & Antrenmana Duyarlı Makro Döngüsü** | [`frontend/src/lib/adaptive-tdee.js`](frontend/src/lib/adaptive-tdee.js) | • Günlük tartım gürültüsünü (ödem/glikojen) süzen Üstel Hareketli Ortalama (**EMA**, $\alpha=0.2$) sinyal filtresi.<br>• 14–28 günlük kayan pencerede enerji dengesi denklemiyle kişisel **Adaptif TDEE** tahmini ve güven ağırlıklı (*confidence-weighted*) Mifflin-St Jeor / Katch-McArdle soğuk başlangıç (*cold-start*) harmanlaması.<br>• Planlanan veya tamamlanan antrenmanın efektif set, tonaj ve büyük kas grubu yüküne göre günlük karbonhidrat/kalori döngüsü (**Workout-Aware Macro Cycling**). |
| **Faz 3: Bütüncül Hazırlık (Readiness) & RPE/RIR Otomatik Regülasyon** | [`frontend/src/lib/readiness.js`](frontend/src/lib/readiness.js)<br>[`frontend/src/lib/progression.js`](frontend/src/lib/progression.js)<br>[`frontend/src/views/Workout.jsx`](frontend/src/views/Workout.jsx) | • Uyku/otonom vitaller (%40 — Health Connect / Apple Health `loadHealth()` uyku ve HRV/RHR otomatik beslemeli), yarı-ömür (*half-life*) tabanlı hedef kas yorgunluğu (%35) ve son 48 saatlik kalori/protein uyumunu (%25) eksik veri yeniden ağırlıklandırmasıyla birleştiren `0–100` **Readiness** motoru (Ana Sayfa, Beslenme ve Antrenman üst bandında canlı).<br>• Seanslar arası (`autoregulatedPrescription`) ve seans içi setten sete (`calibrateNextSet` — `Workout.jsx` ve `SetVideo.jsx` içinde canlı uygulanan) RIR/RPE sapması, Readiness skoru ve VBT hız kaybına göre otomatik yük/set kalibrasyonu. |
| **Faz 4: 4-Hareket Kinematik, Bar Path & VBT Analiz Motoru** | [`frontend/src/lib/vbt-analyzer.js`](frontend/src/lib/vbt-analyzer.js)<br>[`frontend/src/components/SetVideo.jsx`](frontend/src/components/SetVideo.jsx) | • **Squat, Bench Press, Deadlift ve Overhead Press (OHP)** için 3-noktalı eklem açısı kinematiği, derinlik/ROM, kilitleme (*lockout*) ve 2B **Bar Yolu Eğrisi (Bar Path Trajectory + yatay sapma $\Delta X\%$)** doğrulaması.<br>• Otomatik tekrar bölütleme durum makinesi (*state machine*), konsantrik ortalama/tepe hız (m/s), set içi hız kaybı yüzdesi (**Velocity Loss %**) ve González-Badillo eşikleriyle RIR/RPE tahmini.<br>• İki katmanlı istemci boru hattı: (1) İsteğe bağlı (`loadMediaPipePoseDetector`) 33 noktalı MediaPipe Pose WASM dedektörü veya tarayıcı `<canvas>` dikey parlaklık/kontrast sentroidi örneklemesi; (2) Çevrimdışı/başsız ortamlar için deterministik kinematik yörünge modeli (`synthesizeFrameLandmarks`) + `<canvas>` iskelet ve Bar Path katmanı. |
| **ProGym Marka, 720p HD Medya, Çoklu Dil (26 Dil) & Çift APK Paketleme** | [`frontend/src/components/BrandLogo.jsx`](frontend/src/components/BrandLogo.jsx)<br>[`frontend/src/components/Media.jsx`](frontend/src/components/Media.jsx)<br>[`frontend/src/views/OnboardingWizard.jsx`](frontend/src/views/OnboardingWizard.jsx)<br>[`frontend/src/locales/`](frontend/src/locales/)<br>[`KULLANIM_REHBERI.md`](KULLANIM_REHBERI.md) | • **ProGym** uygulama adı ve 8 parçalı simetrik olimpik halter logosu ([`resources/icon.svg`](frontend/resources/icon.svg), [`app-icons.mjs`](frontend/scripts/app-icons.mjs)).<br>• 873 egzersiz için 1.746 adet **720p HD WebP** açık lisanslı (`The Unlicense`) görsel paketi + `CLEAN_MEDIA=1` temiz mağaza derleme modu.<br>• Tüm yeni modüller (**6.038 anahtar/dil**) **25 çeviri paketinin tamamına** + İngilizce temel dile (toplam 26 dil) senkronize edildi (`check-locales.mjs`, `check-source-strings.mjs --strict`).<br>• İlk kurulum sihirbazı (`OnboardingWizard.jsx`) ve iki imzalı Android APK (`ProGym-v1.5.0.apk` ~240 MB Tam Sürüm & `ProGym-Lite-v1.5.0.apk` ~47 MB Temiz Mağaza Sürümü, `targetSdk 36`). |
| **AI Koç & Sistem Mühendisliği Deneyleri** | [`api/coach/core/context.js`](api/coach/core/context.js)<br>[`api/coach/core/payload.js`](api/coach/core/payload.js)<br>[`scripts/thesis-benchmark.mjs`](scripts/thesis-benchmark.mjs) | • Gizlilik korumalı (*allowlist*) AI Coach bağlamına beslenme, Adaptif TDEE, Readiness ve VBT özetlerinin entegrasyonu.<br>• 12 haftalık deterministik sentetik sporcu simülasyonu ve 1.000 antrenmanlık JSON vs yerleşik `node:sqlite` performans karşılaştırması. |

---

## 2. Sistem Mimarisi (System Architecture)

```mermaid
flowchart TB
    subgraph Client["İstemci Katmanı (Offline-First PWA & Capacitor Mobil - $0 Maliyet)"]
        direction TB
        HomeUI["Home.jsx (Bugünkü Beslenme & Canlı Readiness Özeti)"]
        NutUI["Nutrition.jsx (Öğün, Barkod, Su, Takviye, Oruç)"]
        Barcode["Barkod Okuyucu (@capacitor-mlkit / jsQR) + foods-tr.json + Open Food Facts v2"]
        TDEE["adaptive-tdee.js (EMA Filtresi + Enerji Dengesi TDEE + Carb Cycling)"]
        Ready["readiness.js (Uyku %40 + Kas Yorgunluğu %35 + 48s Beslenme %25)"]
        Prog["progression.js ('autoregulated' Politikası & calibrateNextSet)"]
        WorkUI["Workout.jsx & SetVideo.jsx (Set İçi Yük Kalibrasyonu + 4-Hareket Bar Path & VBT)"]
        Store["Zustand Store (S) + Alan Damgalı Senkronizasyon (sync-merge.js)"]
    end

    subgraph Server["Opsiyonel Kendi Sunucunuz (Node.js HTTP + Yerel Ollama / Gemini Free Tier)"]
        SyncAPI["PUT/GET /api/data (api/sync-stamps.js 409 Alan Birleştirme)"]
        Coach["api/coach/core/payload.js (Bütüncül Antrenman + Beslenme + VBT Bağlamı)"]
        SQLite["Yerleşik node:sqlite Analitik Depolama Benchmark"]
    end

    Barcode --> NutUI
    NutUI --> Store
    Store --> TDEE
    TDEE --> HomeUI
    TDEE --> Ready
    Ready --> HomeUI
    Ready --> Prog
    WorkUI -->|"RIR/VBT Set Sonu"| Prog
    Prog --> WorkUI
    Prog --> Store
    Store <-->|"Alan Bazlı _ts Senkronizasyonu"| SyncAPI
    Store --> Coach
    SyncAPI -.->|"Benchmark Deneyi"| SQLite
```

---

## 3. Matematiksel Modeller ve Algoritmik Tasarım

### 3.1. Üstel Hareketli Ortalama (EMA) Tartım Filtresi ve Adaptif TDEE
Günlük tartımlar; glikojen depoları, sodyum ve sıvı tutulumu nedeniyle $\pm 0.5\text{–}1.5\text{ kg}$ yüksek frekanslı gürültü içerir. Gerçek doku kütlesi değişimini yakalamak için $\alpha = 0.2$ düzeltme katsayılı **Üstel Hareketli Ortalama (EMA)** filtresi uygulanır:

$$W_{\text{EMA}}(t) = \alpha \cdot W(t) + (1 - \alpha) \cdot W_{\text{EMA}}(t-1), \quad W_{\text{EMA}}(0) = W(0)$$

$\Delta t \in [14, 28]$ günlük pencerede ortalama günlük enerji alımı $\overline{E}_{\text{in}}$ ve filtrelenmiş kütle değişimi $\Delta W_{\text{EMA}} = W_{\text{EMA}}(t) - W_{\text{EMA}}(t - \Delta t)$ kullanılarak ham adaptif enerji harcaması ($\kappa = 7700\text{ kcal/kg}$) hesaplanır:

$$\text{TDEE}_{\text{raw}}(t) = \overline{E}_{\text{in}} - \frac{\Delta W_{\text{EMA}} \times 7700}{\Delta t}$$

Soğuk başlangıç (*cold-start*) döneminde veri sayısı arttıkça güven katsayısı $c \in [0, 1]$ yükselir ve statik tahmin ($\text{TDEE}_{\text{statik}} = \text{BMR} \times M_{\text{aktivite}}$) ile doğrusal olarak harmanlanır:

$$\text{TDEE}(t) = \text{round}\Big(c \cdot \text{TDEE}_{\text{raw}}(t) + (1 - c) \cdot \text{TDEE}_{\text{statik}}\Big)$$

### 3.2. Antrenmana Duyarlı Makro ve Karbonhidrat Döngüsü (Workout-Aware Macro Cycling)
Günlük antrenman talebi, efektif çalışma setleri ($S_{\text{eff}}$), büyük kas grubu setleri ($S_{\text{large}}$) ve toplam tonaj ($V_{\text{kg}}$) üzerinden 4 kademede sınıflandırılır:
* **Yüksek Yük (`high`, $S_{\text{eff}} \ge 16$ veya $S_{\text{large}} \ge 10$):** Baz kalori hedefinin **$+\%10$'u** glikojen resentezi için karbonhidratlara eklenir.
* **Orta Yük (`moderate`, $S_{\text{eff}} \ge 8$):** Baz kalorinin **$+\%3$'ü** eklenir.
* **Hafif Yük (`light`, $S_{\text{eff}} > 0$):** Baz kalori (**$\%0$** değişim) korunur.
* **Dinlenme Günü (`rest`, $S_{\text{eff}} = 0$):** Kalori **$-\%8$** düşürülürken kas protein sentezini korumak için protein hedefi $+0.1\text{ g/kg}$ artırılır.

### 3.3. Çok Faktörlü Readiness (Hazırlık) Skoru ve Otomatik Yük Regülasyonu
Hazırlık puanı $R(t) \in [0, 100]$, aktif olan fizyolojik alanların ağırlıklı ortalamasıdır:

$$R(t) = \frac{w_S \cdot S_{\text{uyku}}(t) + w_M \cdot S_{\text{kas}}(t) + w_N \cdot S_{\text{beslenme}}(t)}{w_S + w_M + w_N}$$

* **Uyku ve Otonom Vitaller ($w_S = 0.40$):** Uyku süresi, öznel enerji/stres ve 30 günlük bazale göre HRV/RHR sapması.
* **Hedef Kas Toparlanması ($w_M = 0.35$):** O günkü antrenmanın hedeflediği kaslardaki yarı-ömür üstel yorgunluk haritası ($F_m(t) = \sum_i L_{i,m} \cdot 2^{-\Delta t_i / \tau_m}$).
* **Son 48 Saatlik Beslenme Uyumu ($w_N = 0.25$):** Adaptif protein (%60 ağırlık) ve kalori (%40 ağırlık) hedeflerini tutturma oranı.

`'autoregulated'` ilerleme politikası, gerçekleşen RIR ile hedef RIR arasındaki sapmayı ($\Delta \text{RIR} = \overline{\text{RIR}}_{\text{gerçek}} - \text{RIR}_{\text{hedef}}$), VBT hız kaybını ($\text{VL}_{\%}$) ve $R(t)$ skorunu birleştirerek bir sonraki seansın ağırlığını belirler; seans sırasında ise `calibrateNextSet` her tamamlanan setin RIR/VBT çıktısına göre sıradaki açık çalışma setinin ağırlığını (`Workout.jsx` ve `SetVideo.jsx`) otomatik olarak kalibre eder.

### 3.4. 4-Hareket Biyomekanik, Bar Yolu (Bar Path) ve Bar Hızı Kaybı (VBT) Analizörü
`analyzePoseSequence` hem `athleteHeightM` (m) hem de `athleteHeightCm` (cm) parametrelerini otomatik normalize ederek ($1.75\text{ m}$ referansına göre $0.75\text{–}1.35$ aralığında ölçekleyerek) teorik konsantrik ROM uzunluğunu hesaplar. 3 noktalı eklem açısı ($A, B, C$ koordinatlarında $B$ tepe noktası):

$$\theta_{ABC} = \arccos\left(\frac{\vec{BA} \cdot \vec{BC}}{\|\vec{BA}\| \, \|\vec{BC}\|}\right) \cdot \frac{180}{\pi}$$

* **Squat:** Kalça–Diz–Ayak Bileği açısı ($\theta_{\text{dip}} \le 95^\circ$ paralel derinlik, $\theta_{\text{kilit}} \ge 162^\circ$).
* **Bench Press:** Omuz–Dirsek–El Bileği açısı ($\theta_{\text{dip}} \le 92^\circ$, $\theta_{\text{kilit}} \ge 158^\circ$).
* **Deadlift:** Omuz–Kalça–Diz menteşe açısı ($\theta_{\text{başlangıç}} \le 120^\circ$, $\theta_{\text{kilit}} \ge 166^\circ$).
* **Overhead Press (OHP):** Omuz–Dirsek–El Bileği açısı ($\theta_{\text{dip}} \le 95^\circ$ omuz hizası başlangıç, $\theta_{\text{kilit}} \ge 162^\circ$ baş üstü tam kilitleme) ve 2B **Bar Yolu Eğrisi (`barPath`, yatay sapma $\Delta X\%$)**.

Her tekrarın konsantrik faz ortalama hızı $v_i = \frac{\Delta y_{\text{ROM}, i}}{t_{\text{kilit}, i} - t_{\text{dip}, i}}$ ve set içi hız kaybı yüzdesi:

$$\text{VL}_{\%} = \max\left(0, \frac{v_{\text{en iyi}} - v_{\text{son}}}{v_{\text{en iyi}}} \times 100\right)$$

**Tarayıcı Video İşleme (`analyzeVideoElement`):** Fonksiyon, tarayıcıda gerçek `<video>` karesi erişilebilir olduğunda her örnekleme noktasında `videoEl.currentTime` ile kare ilerleterek (`seeked` eşzamanlı) üç izleme kipini şeffaf `trackingMode` alanı ile raporlar:
1. `pose_detector`: Harici veya `window.FilesetResolver` / `window.PoseLandmarker` üzerinden yüklenen 33 noktalı MediaPipe Pose WASM dedektörü (`loadMediaPipePoseDetector` veya `poseDetector`) sağlandığında gerçek kare-bazlı eklem koordinatlarını kullanır.
2. `canvas_optical_kinematics`: Yerleşik WASM modeli bulunmadığında (`frontend/public/mediapipe/` APK boyutunu şişirmemek için pakete gömülmemiştir), tarayıcıda `<video>` karelerini zaman çizelgesinde ilerletip (`160x120` offscreen `<canvas>`) orta bölgeden (`96x96`) kare-kare dikey parlaklık/kontrast sentroidi çıkararak kinematik derinlik eğrisini videodaki gerçek harekete modüle eder.
3. `kinematic_trajectory_model`: Başsız/birim test ortamlarında veya kare erişimi olmadığında deterministik biyomekanik yörünge modeli (`synthesizeFrameLandmarks`) ile tekrar, bar yolu ve hız eğrisini simüle eder.

---

## 4. Deneysel Değerlendirme ve Benchmark Sonuçları (`scripts/thesis-benchmark.mjs`)

Tüm deneyler `node scripts/thesis-benchmark.mjs` komutuyla deterministik (`Mulberry32` PRNG) olarak saniyeler içinde yeniden üretilebilir.

### Deney 1: 12 Haftalık Adaptif TDEE Yakınsaması vs. Statik Mifflin-St Jeor
84 günlük sentetik sporcu simülasyonunda ($\pm 0.65\text{ kg}$ günlük tartım gürültüsü altında) 1–4. haftalar **Bulk** ($2850\text{ kcal}$), 5–8. haftalar **Metabolik Adaptasyonlu Cut** ($2450\text{ kcal}$) ve 9–12. haftalar **Recomp** ($2650\text{ kcal}$) olarak modellenmiştir:

| Metrik (Soğuk Başlangıç Sonrası, Hafta 3–12) | Statik Mifflin-St Jeor TDEE | Önerilen EMA + Adaptif TDEE | İyileşme |
|---|---|---|---|
| **Ortalama Mutlak Hata (MAE)** | $213.6\text{ kcal/gün}$ | **$77.6\text{ kcal/gün}$** | **%63.7 Daha Düşük Hata** |
| **Metabolik Adaptasyon Fazı (Hafta 8) Hatası** | $356.0\text{ kcal/gün}$ | **$10.0\text{ kcal/gün}$** | **%97.2 Daha Düşük Hata** |

### Deney 2: 12 Haftalık Otomatik Regülasyon (`autoregulated`) vs. Doğrusal İlerleme (`linear`)
Periyodik uyku ve kalori açığı stresörleri altında 24 Bench Press antrenmanı (12 hafta) simülasyonu:

| İlerleme Politikası | Başlangıç 1RM | 12. Hafta Sonu 1RM | Başarısız Seans (Stall) | Toplam Tonaj |
|---|---|---|---|---|
| **Linear Progression (`linear`)** | $105.0\text{ kg}$ | $112.0\text{ kg}$ | $12\text{ seans}$ | $44.245\text{ kg}$ |
| **Readiness + RIR (`autoregulated`)** | $105.0\text{ kg}$ | **$114.6\text{ kg}$** | **$5\text{ seans}$ (-%58.3)** | **$45.743\text{ kg}$ (+1.498 kg)** |

### Deney 3: 4 Temel Harekette Kinematik, Bar Path ve VBT Doğrulaması (`athleteHeightCm = 175`)

| Hareket | Tespit Edilen Tekrar | Geçerli ROM Tekrarı | En İyi Hız (m/s) | Son Tekrar Hızı (m/s) | Hız Kaybı ($\text{VL}_{\%}$) | Bar Yolu Sapması ($\Delta X\%$) | Tahmini RIR / RPE |
|---|---|---|---|---|---|---|---|
| **Barbell Squat** | $5$ | $5$ (%100) | $0.67\text{ m/s}$ | $0.40\text{ m/s}$ | $\%40.3$ | $\%22$ | $\text{RIR } 0 \text{ (RPE } 10\text{)}$ |
| **Bench Press** | $4$ | $4$ (%100) | $0.55\text{ m/s}$ | $0.41\text{ m/s}$ | $\%25.5$ | $\%16$ | $\text{RIR } 2 \text{ (RPE } 8\text{)}$ |
| **Deadlift** | $3$ | $3$ (%100) | $0.40\text{ m/s}$ | $0.40\text{ m/s}$ | $\%0.0$ | $\%0$ | $\text{RIR } 4 \text{ (RPE } 6\text{)}$ |
| **Overhead Press (OHP)** | $4$ | $4$ (%100) | $0.67\text{ m/s}$ | $0.45\text{ m/s}$ | $\%32.8$ | $\%7$ | $\text{RIR } 1 \text{ (RPE } 9\text{)}$ |

### Deney 4: 1.000 Antrenmanlık (15.000 Set) JSON Blob vs. Yerleşik `node:sqlite` Depolama Benchmarkı

| İşlem | Tekil JSON Dosyası (`state-<uid>.json`) | Yerleşik `node:sqlite` (WAL + İndeksli) | Hızlanma Katsayısı |
|---|---|---|---|
| **Tarih Aralığında Egzersiz 1RM Analitik Sorgusu** | $11.86\text{–}13.33\text{ ms}$ | **$0.61\text{–}1.39\text{ ms}$** | **8.5x – 21.9x Daha Hızlı** |
| **Tekil Antrenman Ekleme (Artımlı Yazma)** | $22.34\text{–}22.85\text{ ms}$ | **$0.08\text{–}0.09\text{ ms}$** | **253.9x – 279.3x Daha Hızlı** |

---

## 5. Sınırlılıklar ve Gelecek Çalışmalar (Limitations & Future Work)

1. **Cihaz İçi Bilgisayarlı Görü (MediaPipe WASM Ağırlıkları ve Tek Kamera Perspektifi):**
   - `loadMediaPipePoseDetector()` arayüzü, 4 hareket (Squat, Bench Press, Deadlift, OHP) ve 2B Bar Path çıkarımı çekirdek motora entegre edilmiş olsa da, ~12 MB'lık `@mediapipe/tasks-vision` WASM + `pose_landmarker_lite.task` ağırlık dosyaları APK boyutunu ve WebView bellek tüketimini büyütmemek adına `frontend/public/mediapipe/` dizinine gömülmemiştir; bu nedenle harici dedektör sağlanmadığında `analyzeVideoElement` kare-kare `<canvas>` optik parlaklık sentroidi ile kinematik öncül modeli birleştirir.
   - Gelecek çalışmada isteğe bağlı indirilebilir (on-demand) yerel MediaPipe WASM varlık paketi ve çok açılı kamera perspektif kalibrasyonu hedeflenmektedir.
2. **İlişkisel Depolama Geçişi (`node:sqlite`):**
   - Deney 4'te `node:sqlite` motorunun sorgu ve artımlı yazma gecikmesinde büyük hızlanma sağladığı deneysel olarak kanıtlanmıştır; ancak mevcut canlı `api/server.js` sunucusu geriye dönük uyumluluk için tekil `state-<uid>.json` kalıcılığını sürdürmektedir. Üretim ortamı için `STORAGE=sqlite` adaptörünün eklenmesi sonraki aşama olarak bırakılmıştır.
3. **Klinik ve Saha Doğrulaması:**
   - Health Connect / Apple Health `loadHealth()` uyku ve HRV/RHR verileri Readiness motoruna (`Home.jsx` ve `Nutrition.jsx`) yazılım düzeyinde bağlanmış olmakla birlikte, Deney 1 ve 2 sentetik sporcu simülasyonlarına (`Mulberry32`) dayanmaktadır. Gerçek kullanıcı kohortunda uzunlamasına saha doğrulaması, doğrusal konum transdüseri (LPT) ile VBT karşılaştırması ve SUS (*System Usability Scale*) kullanılabilirlik anketi gelecek saha çalışması kapsamındadır.

---

## 6. Çalıştırma ve Doğrulama Komutları

Proje kök dizininden (`professionalgym/`) sırayla çalıştırılabilir:

```bash
# 1. Tüm 4 tez modülü ve ilk açılış ekranı birim + fast-check özellik testleri
(cd frontend && npx vitest run src/lib/nutrition.test.js src/lib/adaptive-tdee.test.js src/lib/readiness.test.js src/lib/vbt-analyzer.test.js src/views/LanguageOnboarding.test.jsx)

# 2. 25 çeviri paketi ve kaynak metin bütünlüğü doğrulaması (26 dil)
(cd frontend && node scripts/check-locales.mjs && node scripts/check-source-strings.mjs --strict)

# 3. AI Coach payload ve şema doğrulama testleri
(cd api && node --test test/payload.test.js test/validate.test.js)

# 4. 12 haftalık sentetik sporcu simülasyonu ve SQLite vs JSON tez benchmarkı
node scripts/thesis-benchmark.mjs
```
