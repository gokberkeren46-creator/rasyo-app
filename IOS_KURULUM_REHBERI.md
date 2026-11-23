# Finansal Tablo — iPhone / iPad (iOS) Kurulum ve Çevrimdışı Eşitleme Rehberi

Windows bilgisayarınızda macOS olmadan **Finansal Tablo**'yu iPhone veya iPad'inize kurmanın **iki yolu** hazırdır.

---

## Offline → Online Otomatik Senkron Nasıl Çalışır?
- Hem **iOS Native (`.ipa`)**, hem **Android (`.apk`)**, hem de **Offline PWA** internetsiz (uçak modu dahil) ortamda tüm verileri cihaz içinde saklar; ekleme, düzenleme ve silme yapabilirsin.
- Çevrimdışı yapılan silme/ekleme/düzenleme işlemleri yerel kuyrukta (`📴 Çevrimdışı (Bekleyen)`) tutulur.
- İnternet geri geldiğinde veya uygulama tekrar açıldığında/ön plana geçtiğinde tüm bekleyen değişiklikler **otomatik olarak Supabase bulutuna eşitlenir**.

---

## Yöntem 1: Gerçek Native iOS Uygulaması (`.ipa`) — Ücretsiz (\$0, GitHub Actions + Sideloadly/SideStore)

### 1. Projeyi GitHub'a Yükle
1. [github.com](https://github.com) üzerinde **Private (Gizli)** bir yeni depo oluştur (ör. `finansal-tablo`).
2. `d:\superapp` klasöründe `.env` dosyasının `.gitignore` ile gizlendiğinden emin olarak kodu GitHub'a gönder:
   ```powershell
   git init
   git add .
   git commit -m "Finansal Tablo"
   git branch -M main
   git remote add origin https://github.com/KULLANICI_ADIN/finansal-tablo.git
   git push -u origin main
   ```

### 2. GitHub Secrets Ayarla (Bulut ve API'ler Uygulamaya Gömülsün)
GitHub deponda **Settings → Secrets and variables → Actions → New repository secret** altından şu 3 anahtarı ekle *(değerleri bilgisayarındaki `.env` dosyasında hazırdır)*:
- `EXPO_PUBLIC_SUPABASE_URL` → `https://qwsazkdhpbgginxyfmlk.supabase.co`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` → (`.env` içindeki publishable anahtarın)
- `EXPO_PUBLIC_API_BASE_URL` → `https://superapp-zeta-tawny.vercel.app`

### 3. Bulut Mac Üzerinde `.ipa` Dosyasını Üret (Ücretsiz)
1. GitHub deponda üstten **Actions** sekmesine gir.
2. Soldan **iOS Unsigned IPA Derlemesi** iş akışını seç → sağdan **Run workflow** butonuna bas.
3. Yaklaşık 8–12 dakika sonra iş tamamlanınca en alttaki **Artifacts** bölümünden **`FinansalTablo-ios-unsigned-ipa`** zip dosyasını indir ve içinden `FinansalTablo-unsigned.ipa` dosyasını çıkar.

### 4. iPhone'a Kur (Sideloadly veya SideStore)
- **Windows'tan USB ile (Sideloadly — en pratik):**
  1. [sideloadly.io](https://sideloadly.io) uygulamasını Windows bilgisayarına kur (iTunes/Apple Devices kurulu olmalıdır).
  2. iPhone'u USB ile bağla, `FinansalTablo-unsigned.ipa` dosyasını Sideloadly'e sürükle, Apple ID e-postanı yazıp **Start**'a bas.
  3. İlk kurulumda iPhone'da:
     - **Ayarlar → Genel → VPN ve Aygıt Yönetimi** → Apple hesabına dokun → **Güven** de.
     - İstenirse **Ayarlar → Gizlilik ve Güvenlik → Geliştirici Modu**'nu aç.
- **Bilgisayarsız 7 Günlük Otomatik Yenileme İçin (SideStore):**
  - Aynı `.ipa` dosyasını **SideStore** ile yüklersen, ilk kurulumdan sonra bilgisayara ihtiyaç duymadan iPhone üzerinden Wi-Fi ile tek tıkla yenileyebilirsin.

---

## Yöntem 2: Yedek / Hızlı Yol — iPhone Ana Ekranına Ekle (Süresiz & Offline PWA)

İmza yenilemeyle uğraşmadan hemen kullanmak veya ikinci cihazda yedek tutmak için:
1. iPhone'da **Safari**'yi aç ve canlı adresine git: `https://superapp-zeta-tawny.vercel.app`
2. Alt ortadaki **Paylaş (yukarı ok)** simgesine dokun → **Ana Ekrana Ekle**'yi seç.
3. Siyah-altın **Finansal Tablo** ikonu ana ekranına eklenir.
   - Çevrimdışı Service Worker (`/sw.js`) uygulamayı telefonda önbelleğe alır; internet yokken de açılıp yerel veri kaydı yapabilirsin (ancak ana kullanım için iOS önbellek temizleme kuralına takılmayan Yöntem 1 `.ipa` önerilir).
