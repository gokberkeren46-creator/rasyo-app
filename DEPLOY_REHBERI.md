# Finansal Tablo — Canlı Web (Vercel), Android APK (EAS) ve Bulut Senkron Rehberi

Bu rehberle **Finansal Tablo** uygulamasını hem herkesin/kendinin erişebileceği canlı bir web adresine (**Vercel**) hem de telefonuna doğrudan kurabileceğin **Android APK** dosyasına dönüştürüp verilerini **E-posta & Şifre** ile güvenli şekilde senkronize edebilirsin.

---

## 1. Supabase Bulut Veritabanı ve Güvenlik Kurulumu (Ücretsiz)

Verilerinin başkaları tarafından görülmemesi için tüm 4 modül (`Taksitler`, `Kartlar/Krediler`, `Gelirler`, `Portföy`) kullanıcı girişine (`auth.uid() = user_id`) kilitlenmiştir.

1. [supabase.com](https://supabase.com) üzerinden ücretsiz bir proje oluştur.
2. Sol menüden **SQL Editor** → **New query** aç.
3. Projedeki `supabase/schema.sql` dosyasının **tamamını** kopyalayıp yapıştır ve **Run** butonuna bas.
   - Bu işlem 4 tabloyu (`payment_items`, `card_accounts`, `incomes`, `portfolio_holdings`), RLS güvenlik kurallarını ve Realtime eşitlemeyi kurar.
4. Sol menüden **Authentication → Providers → Email** bölümünün açık olduğundan emin ol.
   - *(Hızlı test için dilersen aynı ekranda **"Confirm email"** seçeneğini geçici olarak kapatıp e-posta onayı beklemeden hemen giriş yapabilirsin.)*
5. **Project Settings → API** bölümünden şu iki değeri kopyala:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **anon public key**

---

## 2. Canlı Web Yayını (Vercel)

Projedeki `vercel.json` ve `api/*.js` dosyaları sayesinde statik Expo Web çıktısı (`dist/`) ve canlı kur/TEFAS/BIST sunucu fonksiyonları (`/api/google-finance-rates`, `/api/tefas-quote`, `/api/bist-quote`) tek komutla yayına alınır.

### Yöntem A: Terminalden Tek Komutla (Vercel CLI)
Proje klasöründe (`d:\superapp`) sırayla çalıştır:

```powershell
npx vercel login
npx vercel
```

Kurulum sorularında varsayılanları (`Enter`) onaylayabilirsin (`buildCommand` ve `outputDirectory: dist` `vercel.json` dosyasından otomatik okunur).

Ardından canlı ortam değişkenlerini Vercel'e ekle:

```powershell
npx vercel env add EXPO_PUBLIC_SUPABASE_URL
npx vercel env add EXPO_PUBLIC_SUPABASE_ANON_KEY
npx vercel --prod
```

*(İstersen bu iki değişkeni **Vercel Dashboard → Project Settings → Environment Variables** üzerinden de ekleyip **Redeploy** yapabilirsin.)*

---

## 3. Android APK Oluşturma (Expo EAS Bulut Derlemesi)

Bilgisayarına Android Studio kurmadan doğrudan indirilebilir `.apk` üretmek için proje içindeki `eas.json` (`"apk"` profili) hazırdır.

1. Önce yerel ayarlarını (opsiyonel ama önerilen) `.env` dosyasına yaz (şablon için `.env.example` dosyasına bak):
   - `EXPO_PUBLIC_SUPABASE_URL=...`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY=...`
   - `EXPO_PUBLIC_API_BASE_URL=https://SENIN-VERCEL-ADRESIN.vercel.app` *(Android cihazında Google Finans/TEFAS/BIST doğrudan bağlanamazsa yedek proxy olarak kullanır)*
2. [expo.dev](https://expo.dev) hesabınla giriş yap ve APK derlemesini başlat:

```powershell
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build --platform android --profile apk
```

3. Derleme tamamlandığında terminalde verilen **QR kodu veya `.apk` indirme bağlantısını** telefonundan açıp **Finansal Tablo**'yu yükle!
   - *(Önemli: Bulut değişkenlerini `.env` yerine EAS Secrets olarak tanımlamak istersen `npx eas-cli@latest env:create` kullanabilirsin; veya uygulama içindeki **Bulut Hesabı & Ayarlar → Sunucu Bağlantı Ayarları** bölümünden URL & Key girebilirsin.)*

---

## 4. Mevcut (`localhost:8081`) Verilerini Canlıya ve Telefona Taşıma

1. Şu an kullandığın yerel tarayıcıda (`http://localhost:8081`) sağ üst/kenar menüden **Ayarlar / Bulut Modu** butonuna bas.
2. **📦 Tam Yedekleme v2** altından **`⬇️ Tam Yedek İndir (.json)`** butonuna tıkla (tüm taksit, kart/CVV/IBAN, gelir, portföy ve kur verilerin tek dosyaya iner).
3. Yeni **Canlı Vercel URL**'ni aç → **Bulut Hesabı & Ayarlar** içinden **Yeni Hesap Oluştur** / **Giriş Yap** yap.
4. Ardından **`⬆️ Yedek Dosyası Yükle (.json)`** butonuna basıp indirdiğin dosyayı seç — verilerin **anında yerel hafızaya ve şifreli buluta** aktarılır.
5. Telefondaki **Android APK**'yı açıp **Ayarlar** ekranından aynı **E-posta & Şifre** ile giriş yaptığında, bilgisayardaki tüm verilerin telefonuna otomatik olarak gelir ve her değişiklik çift yönlü senkron olur!
