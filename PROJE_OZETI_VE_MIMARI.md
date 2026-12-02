# ProGym (`professionalGym`) — Kapsamlı Proje Özeti, Özellik Envanteri ve Sistem Mimarisi

> **Proje Kimliği:** **ProGym** (`professionalGym` — `v1.5.0`, `AGPL-3.0`)
> **Mimari Konumlandırma (Yaklaşım A — İzole Çekirdek Modüllü Entegre Çatal):** Açık kaynaklı ve çevrimdışı öncelikli (*offline-first*) [`DuarteSantos8/openGym`](https://github.com/DuarteSantos8/openGym) altyapısı üzerine **sıfır sunucu ve işletme maliyetiyle (\$0)** çalışan dört özgün veri bilimi / mühendislik modülü, açık lisanslı 720px HD görsel katmanı, 26 dilli ilk kurulum akışı ve imzalı Android APK paketlemesi inşa eden bütüncül akıllı antrenman, adaptif beslenme ve cihaz içi biyomekanik/VBT platformu.
> **Hedef GitHub Deposu:** `https://github.com/Secretman82/professionalgym`

---

## İçindekiler
1. [Yönetici Özeti ve Temel Değer Önerisi](#1-yönetici-özeti-ve-temel-değer-önerisi)
2. [Teknoloji Yığını (Tech Stack) ve Dizin Yapısı](#2-teknoloji-yığını-tech-stack-ve-dizin-yapısı)
3. [Uçtan Uca Sistem Mimarisi ve Veri Akışı](#3-uçtan-uca-sistem-mimarisi-ve-veri-akışı)
4. [Tüm Özellikler Envanteri](#4-tüm-özellikler-envanteri)
   - [4.1. Temel Antrenman, Planlama ve Ekosistem Özellikleri](#41-temel-antrenman-planlama-ve-ekosistem-özellikleri)
   - [4.2. Faz 1 — Yerleşik Beslenme, Barkod ve Türk Mutfağı Motoru](#42-faz-1--yerleşik-beslenme-barkod-ve-türk-mutfağı-motoru)
   - [4.3. Faz 2 — EMA Filtreli Adaptif TDEE ve Antrenmana Duyarlı Makro Döngüsü](#43-faz-2--ema-filtreli-adaptif-tdee-ve-antrenmana-duyarlı-makro-döngüsü)
   - [4.4. Faz 3 — Bütüncül Hazırlık (Readiness) ve Otomatik Yük Regülasyonu](#44-faz-3--bütüncül-hazırlık-readiness-ve-otomatik-yük-regülasyonu)
   - [4.5. Faz 4 — 4-Hareket Kinematik, 2B Bar Yolu (Bar Path) ve VBT Motoru](#45-faz-4--4-hareket-kinematik-2b-bar-yolu-bar-path-ve-vbt-motoru)
   - [4.6. HD Egzersiz Görselleri (720px) ve Akıllı Bölünmüş Kart Mimarisi](#46-hd-egzersiz-görselleri-720px-ve-akıllı-bölünmüş-kart-mimarisi)
   - [4.7. ProGym Marka, Çoklu Dil (26 Dil) ve İlk Kurulum Akışı](#47-progym-marka-çoklu-dil-26-dil-ve-ilk-kurulum-akışı)
5. [Matematiksel Modeller ve Algoritmalar](#5-matematiksel-modeller-ve-algoritmalar)
6. [Veri Modeli, Çatışmasız Senkronizasyon (Sync) ve Güvenlik Mimarisi](#6-veri-modeli-çatışmasız-senkronizasyon-sync-ve-güvenlik-mimarisi)
7. [Deneysel Değerlendirme ve Benchmark Sonuçları](#7-deneysel-değerlendirme-ve-benchmark-sonuçları)
8. [Test Kapsamı, Lisans Uyumu ve Dağıtım (APK & Web)](#8-test-kapsamı-lisans-uyumu-ve-dağıtım-apk--web)

---

## 1. Yönetici Özeti ve Temel Değer Önerisi

Geleneksel fitness ve beslenme uygulamaları çoğunlukla verileri kapalı bulut sunucularında tutar, aylık abonelik gerektirir ve antrenman hacmi, uyku/toparlanma, kalori alımı ile kaldırma biyomekaniğini birbirinden kopuk silolar hâlinde işler. **ProGym**, bu beş sinyali tek bir **çevrimdışı öncelikli (offline-first)** kapalı döngü (*closed-loop*) mimaride birleştirir:

| Boyut | ProGym Yaklaşımı |
|---|---|
| **Altyapı Maliyeti** | **\$0** — Tüm hesaplamalar cihaz üzerinde (React PWA / Android Capacitor APK) çalışır; ücretli API, bulut veritabanı veya GPU sunucusu gerekmez. |
| **Gizlilik & Veri Sahipliği** | Sıfır telemetri, sıfır reklam, hesapsız yerel kullanım; isteğe bağlı kendi kendine barındırılabilir (*self-hosted*) Node.js API + Passkey (WebAuthn) kimlik doğrulama. |
| **Kapalı Döngü Zekâsı** | `Tartım (EMA)` + `Beslenme (160 TR besin + Barkod)` → `Adaptif TDEE & Makro Döngüsü` → `Readiness (Uyku/HRV + Kas Yorgunluğu + 48s Beslenme)` → `Otomatik Yük Regülasyonu (Seanslar Arası + Setten Sete)` ← `4-Hareket Kamera VBT & Bar Path`. |
| **Katalog & Görsel Kalite** | **5.632** kanonik egzersiz (**6.554** animasyon + önizleme) + **408** temel egzersiz için çevrimdışı **720px HD WebP** fotoğraf çifti + sonsuz keskinlikte vektörel **SVG Kas Haritası**. |
| **Erişilebilirlik & Dil** | **26 dil** (25 çeviri paketi + İngilizce, **6.038** senkronize anahtar), RTL desteği (Arapça, Farsça), ilk kurulum dil seçici ve 4 adımlık kurulum sihirbazı. |

---

## 2. Teknoloji Yığını (Tech Stack) ve Dizin Yapısı

### 2.1. Teknoloji Yığını

| Katman | Teknolojiler ve Sürümler |
|---|---|
| **İstemci (Frontend & PWA)** | React `19.3.1`, Vite `8.3.4`, React Router `7.18.4`, Zustand `5.0.15`, Leaflet `1.9.4`, `jsQR 1.4.0`, `lean-qr 2.7.4` |
| **Mobil Paketleme (Android / iOS)** | Capacitor `8.5.3` (`@capacitor/android`, `@capacitor/ios`, `@capacitor/filesystem`, `@capacitor/local-notifications`, `@capacitor/share`, `@capacitor/splash-screen`, `@capacitor-mlkit/barcode-scanning`, `@aparajita/capacitor-secure-storage`), OpenJDK 21, Android SDK (`targetSdk 36`) |
| **Opsiyonel Sunucu (API)** | Saf `node:http` (`Node.js 22+`), yalnızca **3 çekirdek bağımlılık**: `@simplewebauthn/server 13.3.3` (Passkey), `web-push 3.6.7`, `undici 7.30.1` (+ opsiyonel `@anthropic-ai/claude-agent-sdk`) |
| **AI & Entegrasyonlar** | Kendi anahtarınızla çalışan AI Coach (Anthropic, OpenAI, Gemini Free Tier, Yerel Ollama), yerel MCP sunucusu (`mcp/`), Apple Health / Health Connect, Apple Watch / Wear OS / Garmin / Zepp saat uygulamaları |
| **Test & Doğrulama** | Vitest `4.1.12`, `fast-check 4.10.2` (özellik tabanlı testler), `happy-dom`, `node:test`, `node:sqlite` (yerleşik benchmark), `check-locales.mjs`, `check-source-strings.mjs`, `check-mobile-bundle.mjs` |

### 2.2. Depo Dizin Mimarisi

```text
professionalgym/
├── frontend/                         # React 19 + Vite PWA ve Capacitor mobil istemcisi
│   ├── src/
│   │   ├── data/
│   │   │   ├── foods-tr.json         # [Faz 1] 160 benzersiz Türk mutfağı & sporcu besini + 30 GS1 EAN-13 barkod + sodyum
│   │   │   └── hd-media-map.json     # [HD] 408 egzersiz -> 363 benzersiz 720px WebP çifti haritası
│   │   ├── lib/
│   │   │   ├── nutrition.js          # [Faz 1] Öğün, TR arama, Open Food Facts, su, takviye, oruç, CSV, bildirim
│   │   │   ├── adaptive-tdee.js      # [Faz 2] EMA filtresi, Adaptif TDEE, Workout-Aware Macro Cycling
│   │   │   ├── readiness.js          # [Faz 3] Uyku/HRV + Kas Yorgunluğu + 48s Beslenme Readiness (0–100)
│   │   │   ├── progression.js        # [Faz 3] Linear/Double/Triple + 'autoregulated' & calibrateNextSet
│   │   │   ├── vbt-analyzer.js       # [Faz 4] 4-Hareket eklem açısı, ROM, 2B Bar Path, VBT & MediaPipe kancası
│   │   │   ├── hd-media.js           # [HD] 720px HD fotoğraf yükleyici, HD/180p tercihi, YouTube form araması
│   │   │   ├── sync-merge.js         # Alan damgalı (field-stamped) çatışmasız çoklu-cihaz birleştirme
│   │   │   ├── muscles.js            # 21 kas grubu ağırlıklandırma ve yarı-ömür toparlanma verisi
│   │   │   ├── update.js             # Secretman82/professionalgym sürüm denetleyici
│   │   │   └── exercises.js          # 5.632 kanonik egzersiz indeksi, arama ve medya çözümleyici
│   │   ├── components/
│   │   │   ├── Media.jsx             # [HD + Split] 720px 2-kare HD oynatıcı & 156px + SVG BodyMap bölünmüş kart
│   │   │   ├── BodyMap.jsx           # Vektörel SVG ön/arka kas haritası
│   │   │   ├── SetVideo.jsx          # [Faz 4] Set video oynatıcı + <canvas> iskelet, Bar Path & VBT paneli
│   │   │   └── BrandLogo.jsx         # 8 parçalı simetrik olimpik halter ProGym logosu
│   │   ├── views/
│   │   │   ├── Home.jsx              # Ana sayfa (Bugünkü antrenman + canlı Beslenme & Readiness özeti)
│   │   │   ├── Nutrition.jsx         # [Faz 1 & 2] Tam beslenme, barkod, su, kreatin, oruç, 14g grafik & CSV
│   │   │   ├── Workout.jsx           # Aktif antrenman (üst Readiness/Makro bandı + set içi calibrateNextSet)
│   │   │   ├── LanguageOnboarding.jsx# İlk kurulum 26 dilli canlı önizlemeli dil seçici
│   │   │   ├── OnboardingWizard.jsx  # 4 adımlık (atlanabilir) Hedef, TDEE/Makro, Ekipman & Başlangıç Planı sihirbazı
│   │   │   └── Plan.jsx / Programmes.jsx / Stats.jsx / Settings.jsx ...
│   │   └── locales/                  # 25 çeviri paketi (6.038 anahtar senkronize)
│   ├── scripts/                      # check-locales, check-source-strings, check-mobile-bundle, app-icons
│   └── android/                      # Capacitor Android projesi (sideload/play/fdroid, Wear OS modülü)
├── api/                              # Opsiyonel Node.js self-hosted sync, passkey & AI Coach sunucusu
│   ├── server.js                     # REST API + dosya kalıcılığı (state-<uid>.json)
│   ├── sync-stamps.js                # 409 Conflict alan bazlı zaman damgası birleştirme
│   └── coach/core/                   # context.js, payload.js, validate.js, starter-plans.js
├── catalogue/
│   ├── media/still/                  # 6.554 adet 180px .webp önizleme (Gym Visual, değiştirilmemiş)
│   ├── media/clip/                   # 6.554 adet 180px .mp4 animasyon (Gym Visual, değiştirilmemiş)
│   └── media/hd/                     # 726 adet 720px .webp HD fotoğraf (free-exercise-db, The Unlicense)
├── scripts/
│   ├── thesis-benchmark.mjs          # 4 deterministik tez deneyi (TDEE, Autoreg, 4-Lift VBT, node:sqlite)
│   └── catalogue/                    # stage-media.mjs, fetch-hd-media.mjs
├── mcp/                              # Yerel Model Context Protocol (MCP) sunucusu
├── watch-zepp/                       # Zepp OS saat uygulaması (iOS WatchCore & Android Wear OS ilgili klasörlerde)
├── ProGym-v1.5.0.apk                 # İmzalı, çevrimdışı tam paket Android APK (239,73 MB)
├── ProGym-Lite-v1.5.0.apk            # İmzalı, temiz kamu malı lisanslı hafif Android APK (46,74 MB, CLEAN_MEDIA=1)
└── *.md                              # README, PROJE_OZETI_VE_MIMARI, THESIS_ARCHITECTURE, KULLANIM_REHBERI, NOTICE
```

---

## 3. Uçtan Uca Sistem Mimarisi ve Veri Akışı

### 3.1. Bütüncül Sistem Mimarisi (Kapalı Döngü)

```mermaid
flowchart TB
    subgraph Client["İstemci Katmanı (Offline-First PWA & Capacitor Android APK — $0 Maliyet)"]
        direction TB
        Onboard["LanguageOnboarding.jsx (İlk Kurulum — 26 Dil)"]
        HomeUI["Home.jsx (Bugünkü Seans + Canlı Beslenme & Readiness Kartı)"]
        NutUI["Nutrition.jsx (Öğün, Şablon, 14g Grafik, Su, Kreatin, Oruç, CSV)"]
        Barcode["Barkod & Katalog (ML Kit / jsQR + foods-tr.json 160 + Open Food Facts v2)"]
        TDEE["adaptive-tdee.js (EMA Filtresi + Enerji Dengesi TDEE + Macro Cycling)"]
        Health["health-sync.js (Health Connect / Apple Health Uyku & HRV/RHR)"]
        Ready["readiness.js (Uyku/HRV %40 + Kas Yorgunluğu %35 + 48s Beslenme %25)"]
        Prog["progression.js ('autoregulated' Politikası & calibrateNextSet)"]
        WorkUI["Workout.jsx (Canlı Readiness/Makro Bandı + Set İçi Kalibrasyon)"]
        MediaUI["Media.jsx (720px HD 2-Kare Oynatıcı / 156px + SVG BodyMap Bölünmüş Kart)"]
        VBT["vbt-analyzer.js & SetVideo.jsx (4-Hareket Kinematik, 2B Bar Path & VBT)"]
        Store["Zustand Store (S) + sync-merge.js (Alan Damgalı CRDT Benzeri Birleştirme)"]
    end

    subgraph Server["Opsiyonel Kendi Sunucunuz (Node.js HTTP — $0 Yerel / Self-Hosted)"]
        SyncAPI["PUT/GET /api/data (api/sync-stamps.js — 409 Conflict Alan Birleştirme)"]
        Coach["api/coach/core/payload.js (Allowlist AI Coach: Antrenman + TDEE + Readiness + VBT)"]
        MCP["mcp/ (Claude Desktop vb. için Yerel MCP Sunucusu)"]
        SQLite["Yerleşik node:sqlite Analitik Depolama Benchmarkı"]
    end

    Onboard --> HomeUI
    Barcode --> NutUI
    NutUI --> Store
    Health --> Ready
    Store --> TDEE
    TDEE --> HomeUI
    TDEE --> Ready
    Ready --> HomeUI
    Ready --> WorkUI
    Ready --> Prog
    MediaUI --> WorkUI
    VBT -->|"RIR / VL% / Bar Path"| Prog
    WorkUI -->|"Set Sonu RIR/VBT"| Prog
    Prog -->|"Sonraki Set & Seans Yükü"| WorkUI
    Prog --> Store
    Store <-->|"Alan Bazlı _ts Senkronizasyonu"| SyncAPI
    Store --> Coach
    SyncAPI --> MCP
    SyncAPI -.->|"Deney 4 Benchmark"| SQLite
```

### 3.2. Medya Çözümleme ve HD Görsel Akışı (`Media.jsx`)

```mermaid
flowchart LR
    Ex["Egzersiz (EXIDX[id])"] --> Own{"Kullanıcının kendi\nfoto/videosu var mı?"}
    Own -- Evet --> Custom["CustomMedia\n(Yerel Medya Deposu)"]
    Own -- Hayır --> StorePack{"Store Paketi veya\n'Sadece sabit kare'?"}
    StorePack -- Evet --> Legacy["Animations.jsx Akışı\n(Play/App Store Paketleri)"]
    StorePack -- Hayır --> HDCheck{"hd-media-map.json içinde\neşleşme var mı ve HD açık mı?"}
    HDCheck -- Evet --> HDPlayer["720px HD 2-Kare Oynatıcı\n(Crossfade + '180p anim' geçişi\n+ 'HD video' kısayolu)"]
    HDCheck -- Hayır --> Split["Akıllı Bölünmüş Kart\nSol: 156px Net 180p Klip\nSağ: Vektörel SVG BodyMap\nÜst: 'HD video' kısayolu"]
```

---

## 4. Tüm Özellikler Envanteri

### 4.1. Temel Antrenman, Planlama ve Ekosistem Özellikleri
* **Egzersiz Kütüphanesi ve Planlama:**
  * **5.632 kanonik egzersiz** (kas haritası, ekipman ve tür filtreli; Türkçe dâhil 26 dilde arama).
  * **8 Hazır Başlangıç Planı (`Plan → Başlangıç planı yükle`):** *Push / Pull / Bacak*, *Üst / Alt*, *Tüm vücut*, *5×5* + spor salonu dışı (*Vücut ağırlığı*, *Dambıl*, *Direnç bandı*, *Otel odası*) — sahip olunan ekipmana göre otomatik egzersiz ikamesi (`fitRoutines`).
  * **Haftalık Sabit Program** veya **Döngüsel Rotasyon (`A → B → C → Dinlenme`)**, çok haftalık blok **Programlar (`Programmes`)** (haftalık %1RM / RPE ve deload planlı).
  * Süperset, ısınma seti, drop set, rest-pause, piramit setler, cluster set, zamanlı egzersizler ve EMOM / AMRAP / Tabata devre zamanlayıcısı (`CircuitPlayer`).
* **Aktif Antrenman & İlerleme:**
  * Plaka/dambıl/makine ağırlık yığını matematiği, çoklu spor salonu profilleri (*Gym Cards* + konum bazlı salon hatırlatıcısı).
  * Egzersiz başına `kg`/`lb`, tek taraflı tekrar, yedek egzersizle tek dokunuşta değişim, kaydırma hareketiyle set silme/kopyalama (Undo destekli), ekran açık tutma ve yüksek sesli salonlar için flaşlı dinlenme uyarısı.
  * **İlerleme Politikaları:** Linear, Greyskull LP, Double / Steady / Triple Progression, Undulating, Density, Skill Ladder ve yeni **Autoregulated (Readiness + RIR + VBT)**.
* **Analitik, Vücut Takibi ve Cihaz Ekosistemi:**
  * Tahmini 1RM eğrileri, Yapısal Güç Dengesi (*Poliquin, Thibaudeau, ATG*), yıllık aktivite ısı haritası, 3 kipli kas haritası (*Hacim / Toparlanma / Çalışılmayan*), mezura ölçümleri, önce/sonra ilerleme fotoğrafları.
  * Apple Watch, Wear OS, Garmin Connect IQ ve Zepp OS saat uygulamaları; Apple Health ve Health Connect çift yönlü senkronizasyon.
  * FitNotes, Strong, Hevy (CSV/API) ve Apple Health içe aktarma; JSON, ZIP (medyalı), CSV ve grafikli **PDF** dışa aktarma; imzalı Webhook'lar (Home Assistant, n8n, ntfy); modül bazlı özellik açma/kapatma (`Settings → Modules`).

### 4.2. Faz 1 — Yerleşik Beslenme, Barkod ve Türk Mutfağı Motoru
* **Çevrimdışı Türk Mutfağı & Sporcu Kataloğu ([foods-tr.json](frontend/src/data/foods-tr.json)):** **160 benzersiz** Türk ev yemeği, kahvaltılık, çorba, et/balık, tahıl ve sporcu besini; TR/EN çift ad, 100 g + porsiyon makroları ve **36 çakışmasız EAN-13 barkodu**.
* **Türkçe Duyarlı Arama (`normalizeTr`):** `ç/ğ/ı/İ/ö/ş/ü` karakterlerini katlayarak çoklu-token arama (ör. `"mercimek corbasi"`, `"tavuk gogsu"`).
* **Barkod Tarayıcı & Özel Besin:** Yerel `@capacitor-mlkit/barcode-scanning` (mobil) ve `jsQR` / fotoğraf seçici (web) ile önce yerel katalog, bulunamazsa ücretsiz **Open Food Facts API v2** sorgulanır ve sonuç yerel özel besinlere önbelleklenir.
* **Günlük Kullanım Kolaylıkları ([Nutrition.jsx](frontend/src/views/Nutrition.jsx), [nutrition.js](frontend/src/lib/nutrition.js)):**
  * 4 öğün (Kahvaltı, Öğle, Akşam, Ara Öğün), **tek dokunuşla dünden öğün kopyalama (`copyMealFromDate`)** ve **favori öğün şablonları (`saveMealTemplate` / `applyMealTemplate`)**.
  * **Su takibi** (`+250/+500/-250 ml`), **günlük takviyeler & kreatin serisi (*streak*)**, **aralıklı oruç sayacı** (`16:8`, `18:6`, `20:4`, `14:10`).
  * **Yerel Bildirimler:** `@capacitor/local-notifications` ile kreatin/su ve oruç bitiş hatırlatıcıları (`scheduleNutritionNotification`).
  * **14 Günlük Trend Grafiği & CSV:** `LineChart` üzerinde 14 günlük Kalori ve EMA Kilo eğrisi + Excel uyumlu tek tık **CSV dışa aktarma (`exportNutritionCSV`)**.

### 4.3. Faz 2 — EMA Filtreli Adaptif TDEE ve Antrenmana Duyarlı Makro Döngüsü
* **EMA Tartım Filtresi ([adaptive-tdee.js](frontend/src/lib/adaptive-tdee.js)):** Günlük ödem/glikojen gürültüsünü ($\pm 0.5\text{–}1.5\text{ kg}$) $\alpha = 0.2$ üstel hareketli ortalama ile süzer ve haftalık gerçek kütle değişim hızını (`kg/hf`) üretir.
* **Adaptif TDEE Tahmini:** Soğuk başlangıçta Mifflin-St Jeor / Katch-McArdle BMR kullanır; 14–28 günlük pencerede (4+ tartım, 7+ tam beslenme günü, `<800 kcal` eksik günler elenerek) güven ağırlıklı (*confidence-weighted*) gerçek enerji harcamasına yakınsar.
* **Workout-Aware Macro Cycling:** O günkü planlı veya tamamlanan antrenmanın efektif set, büyük kas grubu seti ve tonajına göre günlük kalori/karbonhidrat hedefini 4 kademede otomatik ölçekler (`high +%10`, `moderate +%3`, `light %0`, `rest -%8 kcal & +0.1 g/kg protein`).

### 4.4. Faz 3 — Bütüncül Hazırlık (Readiness) ve Otomatik Yük Regülasyonu
* **Çok Faktörlü Readiness Motoru ([readiness.js](frontend/src/lib/readiness.js)):** Uyku/otonom vitaller (%40 — `loadHealth()` ile Health Connect / Apple Health uyku & HRV/RHR otomatik beslemeli), hedef kas grubu yorgunluğu (%35 — yarı-ömür modeli) ve son 48 saat beslenme uyumunu (%25) eksik veri yeniden ağırlıklandırmasıyla birleştirip `0–100` skor üretir (*Zirve / İyi / Orta / Düşük*).
* **Canlı Arayüz Entegrasyonu:** Skor ve günlük kalan kalori/protein hedefi **Ana Sayfa (`Home.jsx`)**, **Beslenme (`Nutrition.jsx`)** ve aktif **Antrenman (`Workout.jsx`)** ekranının üst bandında canlı gösterilir.
* **Çift Katmanlı Otomatik Regülasyon ([progression.js](frontend/src/lib/progression.js)):**
  * *Seanslar Arası (`autoregulatedPrescription`):* Gerçekleşen RIR vs hedef RIR sapması, VBT hız kaybı ($\text{VL}_\%$) ve Readiness puanına göre bir sonraki antrenman ağırlığını ve set sayısını otomatik belirler (Düşük hazırlıkta `<40`: `-%10` yük, `-1` set).
  * *Seans İçi Setten Sete (`calibrateNextSet`):* Antrenman sırasında her tamamlanan setin RIR/VBT çıktısına göre sıradaki açık çalışma setinin ağırlığını `Workout.jsx` ve `SetVideo.jsx` içinde canlı kalibre eder.

### 4.5. Faz 4 — 4-Hareket Kinematik, 2B Bar Yolu (Bar Path) ve VBT Motoru
* **Desteklenen 4 Temel Hareket ([vbt-analyzer.js](frontend/src/lib/vbt-analyzer.js), [SetVideo.jsx](frontend/src/components/SetVideo.jsx)):** **Barbell Squat**, **Bench Press**, **Deadlift** ve **Overhead Press (OHP)**.
* **Biyomekanik & Hız Metrikleri:**
  * 3 noktalı eklem açısı, derinlik/ROM ve kilitleme (*lockout*) doğrulaması; boy bazlı ROM normalizasyonu (`athleteHeightCm` / `athleteHeightM`).
  * Otomatik tekrar bölütleme durum makinesi, konsantrik ortalama/tepe hız (`m/s`), set içi hız kaybı (**Velocity Loss %**), González-Badillo tabanlı **RIR / RPE** tahmini.
  * **2B Bar Yolu Eğrisi (`barPath`, `barPathDriftPct`):** Video üzerindeki `<canvas>` katmanında eksantrik faz mavi, konsantrik faz yeşil çizgiyle çizilir ve yatay sapma ($\Delta X\%$) raporlanır.
* **Üç Katmanlı Video İşleme (`trackingMode`):**
  1. `pose_detector`: `loadMediaPipePoseDetector()` / harici 33 noktalı MediaPipe Pose WASM dedektörü sağlandığında gerçek eklem koordinatları.
  2. `canvas_optical_kinematics`: Gerçek `<video>` karelerinde `seekVideoFrame` (`currentTime` + `seeked` eşzamanlı) ile ilerleyerek `160×120` offscreen `<canvas>` üzerinden dikey parlaklık/kontrast sentroidi takibi.
  3. `kinematic_trajectory_model`: Başsız/test ortamları için deterministik kinematik yörünge modeli (`synthesizeFrameLandmarks`).

### 4.6. HD Egzersiz Görselleri (720px) ve Akıllı Bölünmüş Kart Mimarisi
* **Seçenek 1 — Çevrimdışı 720px HD Fotoğraf Katmanı ([fetch-hd-media.mjs](scripts/catalogue/fetch-hd-media.mjs), [hd-media.js](frontend/src/lib/hd-media.js)):**
  * Kamu malı (`The Unlicense`) `yuhonas/free-exercise-db` veri setinden katı ekipman + kas grubu + ad eşleştirmesiyle **408 temel egzersiz** (Push/Pull/Legs, Upper/Lower, Full Body, 5×5 ve Dambıl planlarının tamamı %100 dâhil) **363 benzersiz 720px WebP çiftine** (`726` dosya, yalnızca **21,22 MB**) dönüştürülüp APK'ya gömüldü.
  * `Media.jsx` üzerinde yumuşak `0.35s` crossfade ile 2-kareli akıcı geçiş (`1.35s` aralık, `prefers-reduced-motion` uyumlu); sağ üstte tek tık **`HD görsel` ↔ `180p anim`** geçişi ve hata anında otomatik 180p yedeği.
* **Seçenek 2 — Akıllı Bölünmüş Kart ([Media.jsx](frontend/src/components/Media.jsx), [index.css](frontend/src/index.css)):**
  * HD eşleşmesi olmayan nadir hareketlerde (veya `180p` kipinde) animasyon aşırı büyütülmeden **`156×156 px`** doğal netlikte sol tarafta, sonsuz çözünürlüklü vektörel **SVG `BodyMap`** (`musclesOf(ex)` birincil/ikincil kas vurgulu) sağ tarafta gösterilir.
  * Sol üstteki **`HD video`** butonu yalnızca kullanıcı dokunduğunda o hareket için YouTube form aramasını açar (otomatik ağ çağrısı yapmaz).

### 4.7. ProGym Marka, Çoklu Dil (26 Dil) ve İlk Kurulum Akışı
* **Marka & Logo:** Uygulama adı **ProGym**; 8 parçalı simetrik olimpik halter + kalkan logosu ([BrandLogo.jsx](frontend/src/components/BrandLogo.jsx), [icon.svg](frontend/resources/icon.svg)) tüm PWA, Android adaptive ve iOS ikonlarına (`app-icons.mjs`) üretildi.
* **26 Dil Tam Senkronizasyon:** 25 çeviri paketi (`ar`, `bn`, `cs`, `da`, `de`, `es`, `fa`, `fr`, `hi`, `hu`, `id`, `it`, `ko`, `lt`, `pl`, `pt`, `pt-BR`, `ru`, `sv`, `th`, `tr`, `uk`, `vi`, `zh`, `zh-TW`) + İngilizce temel dil; **6.038 anahtar** `%100` senkronize (`5.025` kaynak metin `--strict` doğrulamalı).
* **İlk Kurulum Akışı ([LanguageOnboarding.jsx](frontend/src/views/LanguageOnboarding.jsx) + [OnboardingWizard.jsx](frontend/src/views/OnboardingWizard.jsx)):** Yeni kurulumda önce 26 dilli canlı önizlemeli dil seçici, hemen ardından 4 adımlık atlanabilir kurulum sihirbazı (Hedef, Vücut Ölçüleri/TDEE Önizleme, Ekipman & Otomatik Isınma, Tek Tık Başlangıç Planı) açılır.

---

## 5. Matematiksel Modeller ve Algoritmalar

### 5.1. EMA Tartım Filtresi ve Adaptif TDEE
$$W_{\text{EMA}}(t) = \alpha \cdot W(t) + (1 - \alpha) \cdot W_{\text{EMA}}(t-1), \quad \alpha = 0.2$$

$$\text{TDEE}_{\text{raw}}(t) = \overline{E}_{\text{in}} - \frac{\big(W_{\text{EMA}}(t) - W_{\text{EMA}}(t - \Delta t)\big) \times 7700}{\Delta t}, \quad \Delta t \in [14, 28]$$

$$\text{TDEE}(t) = \text{round}\Big(c \cdot \text{TDEE}_{\text{raw}}(t) + (1 - c) \cdot \text{TDEE}_{\text{statik}}\Big), \quad c \in [0, 1]$$

### 5.2. Çok Faktörlü Readiness (Hazırlık) Puanı ve Kas Yorgunluğu
$$F_m(t) = \sum_{i} L_{i,m} \cdot 2^{-\Delta t_i / \tau_m}$$

$$R(t) = \frac{w_S \cdot S_{\text{uyku/HRV}}(t) + w_M \cdot S_{\text{kas}}(t) + w_N \cdot S_{\text{beslenme,48s}}(t)}{w_S + w_M + w_N}, \quad (w_S, w_M, w_N) = (0.40, 0.35, 0.25)$$

*(Eksik fizyolojik alanlarda ilgili ağırlık paydadan düşülerek kalan aktif sinyaller dinamik olarak yeniden normalize edilir.)*

### 5.3. 4-Hareket Eklem Açısı Kinematiği ve VBT Hız Kaybı
$$\theta_{ABC} = \arccos\left(\frac{\vec{BA} \cdot \vec{BC}}{\|\vec{BA}\| \, \|\vec{BC}\|}\right) \cdot \frac{180}{\pi}$$

| Hareket | Eklem Üçlüsü | Dip / Başlangıç ROM Kriteri | Kilitleme (*Lockout*) Kriteri |
|---|---|---|---|
| **Barbell Squat** | Kalça – Diz – Ayak Bileği | $\theta_{\text{dip}} \le 95^\circ$ | $\theta_{\text{kilit}} \ge 162^\circ$ |
| **Bench Press** | Omuz – Dirsek – El Bileği | $\theta_{\text{dip}} \le 92^\circ$ | $\theta_{\text{kilit}} \ge 158^\circ$ |
| **Deadlift** | Omuz – Kalça – Diz | $\theta_{\text{başlangıç}} \le 120^\circ$ | $\theta_{\text{kilit}} \ge 166^\circ$ |
| **Overhead Press (OHP)** | Omuz – Dirsek – El Bileği | $\theta_{\text{dip}} \le 95^\circ$ | $\theta_{\text{kilit}} \ge 162^\circ$ |

$$v_i = \frac{\Delta y_{\text{ROM}, i}}{t_{\text{kilit}, i} - t_{\text{dip}, i}}, \qquad \text{VL}_{\%} = \max\left(0, \frac{v_{\text{en iyi}} - v_{\text{son}}}{v_{\text{en iyi}}} \times 100\right)$$

---

## 6. Veri Modeli, Çatışmasız Senkronizasyon (Sync) ve Güvenlik Mimarisi

### 6.1. İstemci Durum Şeması (`S`) ve Çatışmasız Birleştirme
Tüm kullanıcı verisi istemcide tek bir yapısal durum nesnesinde (`S`) ve yerel depolamada tutulur. İsteğe bağlı sunucu bağlantısında **iyimser eşzamanlılık (`_rev`)** ve **alan bazlı zaman damgalı birleştirme** (`sync-merge.js` + `api/sync-stamps.js`) çalışır:
* **Damgalı Haritalar (`STAMPED_MAPS`):** `nutritionDays`, `customFoods`, `hydration`, `supplements`, `dayForm`, `dayNotes`, `dayPhotos`, `activities` vb. anahtar (gün/ID) bazında kendi `_ts` zaman damgasıyla birleştirilir — telefon ve bilgisayar aynı anda çevrimdışı değişiklik yapsa bile veri kaybı olmaz.
* **Öğün Şablonları (`nutritionProfile.templates`):** `sync-merge.js` içinde ID bazlı (`unionById`) birleştirilir; iki farklı cihazda çevrimdışı eklenen şablonlar birbirini ezmez.
* **Silme ve Sıfırlama Kayıtları (`deleted`, `resetAt`, `resetIds`):** Bir cihazda silinen kayıtlar çevrimdışı kalmış eski cihazlardan geri gelmez; `Undo` işlemleri nedensel zaman damgasıyla korunur.

### 6.2. Güvenlik ve Gizlilik Kontrolleri
* **Kimlik Doğrulama:** Passkey (WebAuthn, özel anahtar cihazın güvenli donanımında kalır); opsiyonel parola ve OIDC.
* **Sunucu Korumaları:** SSRF koruması (`api/net-guard.js`), yüklenen medyada magic-byte doğrulaması ve konum/EXIF temizliği (`api/media.js`), `allowlist` tabanlı AI Coach bağlam filtresi (`api/coach/core/payload.js` — ham video/medya hash'leri veya özel sırlar LLM'e asla gönderilmez).
* **Güncelleme Koruması (`frontend/src/lib/update.js`):** Üretimde `Secretman82/professionalgym` deposunu kontrol eder; birim test ortamında upstream sözleşmesini korur.

---

## 7. Deneysel Değerlendirme ve Benchmark Sonuçları

Tüm sonuçlar `node scripts/thesis-benchmark.mjs` komutuyla deterministik (`Mulberry32` PRNG) olarak saniyeler içinde yeniden üretilebilir:

| Deney | Karşılaştırma | Temel Sonuç |
|---|---|---|
| **Deney 1: 12 Haftalık Adaptif TDEE** | Statik Mifflin-St Jeor vs. EMA + Adaptif TDEE (Clamping) | Soğuk başlangıç sonrası MAE: **`72.5 kcal/gün`** (Statik: `213.6 kcal/gün` → **%66.1 daha düşük hata**); 8. hafta metabolik adaptasyon hatası: **`10.0 kcal/gün`** (Statik: `356.0 kcal` → **%97.2 iyileşme**). |
| **Deney 2: 12 Haftalık Otomatik Regülasyon** | `linear` vs. `autoregulated` (Readiness + RIR + -%12.5 Taban) | Başarısız seans (*stall*): **`5`** vs. `12` (**-%58.3**); 12. hafta sonu 1RM: **`114.6 kg`** vs. `112.0 kg`; Toplam tonaj: **`45.743 kg`** vs. `44.245 kg`. |
| **Deney 3: 4-Hareket Kinematik, Bar Path & VBT** | Squat / Bench / Deadlift / OHP (Sıfır-Fazlı One-Euro Filtre) | **Squat:** 5/5 (%100 ROM), `0.72→0.42 m/s`, `VL %41.7`, `ΔX %22`, RIR 0 · **Bench:** 4/4 (%100), `0.59→0.42 m/s`, `VL %28.8`, `ΔX %16`, RIR 2 · **Deadlift:** 3/3 (%100), `0.43→0.41 m/s`, `VL %4.7`, `ΔX %0`, RIR 4 · **OHP:** 4/4 (%100), `0.71→0.46 m/s`, `VL %35.2`, `ΔX %7`, RIR 1. |
| **Deney 4: 1.000 Antrenman (15.000 Set) Depolama** | Tekil JSON Blob vs. Yerleşik `node:sqlite` (WAL + İndeks) | Analitik 1RM sorgusu: **`0.61–0.68 ms`** vs. `11.56–13.33 ms` (**~17.8× hızlanma**); Tekil antrenman artımlı yazma: **`0.08–0.19 ms`** vs. `21.29–24.23 ms` (**127×–279× hızlanma**). |

---

## 8. Test Kapsamı, Lisans Uyumu ve Dağıtım (APK & Web)

### 8.1. Doğrulanan Test ve Kalite Metrikleri
* **Birim & Özellik Tabanlı Testler (`Vitest` + `fast-check`):** `nutrition.test.js` (160 tekil ID + 36 barkod koruması dâhil), `adaptive-tdee.test.js`, `readiness.test.js`, `vbt-analyzer.test.js`, `hd-media.test.js` (`5/5`), `Media.test.jsx` (`28/28`), `Animations.test.jsx` (`13/13`), `Workout.test.jsx` (`248/248`), `sync-merge.test.js` (`86/86`), `update.test.js` (`45/45`), `LanguageOnboarding.test.jsx`, `pt-br-locale.test.js` (`5/5`), `empty-placeholder.test.js`, `locale-coverage.test.js`.
* **Çoklu Dil & Paket Bütünlüğü:** `check-locales.mjs` (`25 locales, 6038 keys each — in sync`), `check-source-strings.mjs --strict` (`5025 translated strings in src/`), `check-mobile-bundle.mjs` (`Mobile bundle OK` + `CLEAN_MEDIA=1`), `api/test/payload.test.js` & `validate.test.js` (`101/101`), Vitest (`462/462`).

### 8.2. Lisans Matrisi (`NOTICE.md` ve `LICENSE` Uyumlu)
| Bileşen | Lisans | Kural / Not |
|---|---|---|
| ProGym & openGym kaynak kodu | **GNU AGPL v3.0** | Açık kaynak kalmalıdır; ağ servisi olarak çalıştırıldığında kaynak sunulur (AGPL §5(a) değişiklik bildirimi `NOTICE.md`'de). |
| `catalogue/media/still/` & `clip/` (180px) | **Gym Visual (Özel)** | Yalnızca ticari olmayan `openGym` çatalında tutulur; `CLEAN_MEDIA=1` (`ProGym-Lite`) paketinde tamamen dışarıda bırakılır. |
| `catalogue/media/hd/` (720px WebP) | **The Unlicense** | `yuhonas/free-exercise-db` kamu malı fotoğrafları; tamamen ayrı klasörde, sınırsız kullanım. |
| Open Food Facts API v2 | **ODbL v1.0** | Yalnızca bilinmeyen barkodlarda özel `User-Agent`, hız sınırı ve 30 gün yerel önbellekle sorgulanır. |
| Kas haritası SVG geometrisi | **MIT License** | `MuscleMap` (Melih Colpan) türevi. |
| Barkod/QR (`jsQR`, `ML Kit`, `lean-qr`) | **Apache-2.0 / MIT** | İzin verici açık kaynak lisanslar. |

### 8.3. Derleme, Test ve Çalıştırma Komutları

*(Tüm komutlar proje kök dizini `professionalgym/` içinden çalıştırılır.)*

```powershell
# 1. Tüm tez testleri, CRDT/EAN-13/VBT testleri ve 25 dil bütünlük kontrolü
cd frontend
npx vitest run src/lib/nutrition.test.js src/lib/adaptive-tdee.test.js src/lib/readiness.test.js src/lib/vbt-analyzer.test.js src/lib/hd-media.test.js src/lib/sync-merge.test.js src/lib/update.test.js src/lib/pt-br-locale.test.js src/components/Media.test.jsx src/components/Animations.test.jsx src/views/LanguageOnboarding.test.jsx src/views/Workout.test.jsx
node scripts/check-locales.mjs
node scripts/check-source-strings.mjs --strict

# 2. Tez simülasyonları ve SQLite vs JSON benchmarkı
cd ..
node scripts/thesis-benchmark.mjs

# 3A. Tam Çevrimdışı Android APK (ProGym-v1.5.0.apk — 239,73 MB)
cd frontend
$env:VITE_MOBILE = "1"
npx vite build
node ../scripts/catalogue/stage-media.mjs dist
npx cap sync android
node scripts/check-mobile-bundle.mjs
cd android
.\gradlew.bat :app:assembleSideloadRelease --no-daemon

# 3B. Temiz Kamu Malı Lisanslı Hafif APK (ProGym-Lite-v1.5.0.apk — 46,74 MB)
cd ..
$env:VITE_MOBILE = "1"; $env:VITE_CLEAN_MEDIA = "1"; $env:CLEAN_MEDIA = "1"
npx vite build
node ../scripts/catalogue/stage-media.mjs dist
npx cap sync android
node scripts/check-mobile-bundle.mjs
cd android
.\gradlew.bat :app:assembleSideloadRelease --no-daemon
```
