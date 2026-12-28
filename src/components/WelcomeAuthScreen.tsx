import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_VERSION } from '../constants/appVersion';
import { useFinance } from '../context/FinanceContext';
import { getLiquidGlassStyle, getThemeColors } from '../theme/colors';

const logoLightSource = require('../../assets/logo-light.png');
const logoDarkSource = require('../../assets/logo-dark.png');

export interface GuideStepItem {
  step: string;
  icon: string;
  title: string;
  subtitle: string;
  bullets: string[];
  accent: string;
}

export const ONBOARDING_GUIDE_STEPS: GuideStepItem[] = [
  {
    step: '1. Adım',
    icon: '🏦',
    title: 'Kartlarım & Kredilerim Tanımı',
    subtitle: 'Kredi kartlarını ve kredilerini gerçek kesim / son ödeme günleriyle kaydet.',
    bullets: [
      'Kredi kartlarında hesap kesim günü (örn. Ayın 30\'u) ve son ödeme günü (örn. Ayın 9\'u) girilir.',
      'Son ödeme günü ertesi aya sarkan kartlar, ödenecek ekranında otomatik olarak ödemenin yapılacağı ertesi ayda gösterilir.',
      'Kredilerde ödeme günü ve banka logosu seçilir; borcu biten krediler gelecek aylardan otomatik kaldırılır.',
    ],
    accent: '#0284C7',
  },
  {
    step: '2. Adım',
    icon: '💳',
    title: 'Taksit & Ödemeler + Aylık Matris',
    subtitle: 'Harcamalarını tek çekim, vade farksız veya vadeli taksit olarak ekle.',
    bullets: [
      'Daha önce ödenmiş taksitlerin varsa eklerken işaretleyebilirsin; kalan taksit ve ilerleme yüzdesi otomatik hesaplanır.',
      '📊 Aylık Ödeme Matrisi görünümünde tüm kart ve kredilerinin 10 aylık dağılımını tek tabloda görür, hücreye dokunarak tutar düzenlersin.',
      'Taksiti biten alt harcamalar gelecek aylarda listeden otomatik silinir, yalnızca geçmiş aylara döndüğünde görünür.',
    ],
    accent: '#2563EB',
  },
  {
    step: '3. Adım',
    icon: '💰',
    title: 'Gelirler, Devreden Bakiye & Portföy',
    subtitle: 'Maaşını, süreli alacaklarını, cebindeki nakdi ve yatırımlarını tek yerden yönet.',
    bullets: [
      '🏦 Hesap / Nakit Bakiye ile hesabındaki parayı kaydedebilir, "💸 Harcadım / Güncelle" ile harcadıkça düşebilirsin; kalan bakiye sonraki aya otomatik devreder.',
      '📅 Belirli Süre (Örn: 3 Ay) seçeneğiyle yalnızca belirli aylarda alacağın gelirleri tanımlayabilirsin.',
      '📈 Portföy ekranında BIST hisse ve TEFAS fonlarını canlı fiyatlarla takip edebilirsin.',
    ],
    accent: '#059669',
  },
  {
    step: '4. Adım',
    icon: '☁️',
    title: 'Yedekleme Açık & Çoklu Cihaz Eşitleme',
    subtitle: 'Hesabınla giriş yaptığında tüm cihazların en güncel yedeği baz alarak çalışır.',
    bullets: [
      'Giriş yaptığında tüm verilerin eşitlenmişse durum doğrudan "☁️ Yedekleme Açık" olarak görünür.',
      'Yeni bir kart veya ödeme eklediğinde gönderim sırasında "🔄 Buluta kaydediliyor...", bekleyen bir değişiklik varsa "💾 Yerel Kayıt • Buluta Kaydet" yazar (dokunarak anında kaydedebilirsin).',
      'Kaydedilmeyen değişiklikler masaüstü tarayıcıda 15 dakikada bir, mobil uygulama ve telefon/tabletlerde ise 1 dakikada bir otomatik kontrol edilip yalnızca değişen kayıtlar buluta kaydedilir.',
    ],
    accent: '#7C3AED',
  },
];

export const WelcomeAuthScreen: React.FC = () => {
  const { width } = useWindowDimensions();
  const isWide = width >= 920;
  const insets = useSafeAreaInsets();

  const {
    themeMode,
    toggleTheme,
    isAuthLoading,
    signInCloud,
    signUpCloud,
    enterGuestMode,
    completeOnboarding,
  } = useFinance();

  const colors = getThemeColors(themeMode);

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [activeGuideIdx, setActiveGuideIdx] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleAuthSubmit = async () => {
    setFeedback(null);
    if (!email.trim() || !password) {
      setFeedback({
        ok: false,
        msg: 'Lütfen e-posta adresinizi ve şifrenizi girin.',
      });
      return;
    }

    if (authTab === 'signin') {
      const res = await signInCloud(email.trim(), password);
      if (!res.ok) {
        setFeedback({
          ok: false,
          msg: res.error || 'Giriş yapılamadı. Bilgilerinizi kontrol edin.',
        });
      } else {
        await completeOnboarding();
      }
      return;
    }

    if (password.length < 6) {
      setFeedback({
        ok: false,
        msg: 'Yeni hesap için şifre en az 6 karakter olmalıdır.',
      });
      return;
    }

    const res = await signUpCloud(email.trim(), password);
    if (!res.ok) {
      setFeedback({
        ok: false,
        msg: res.error || 'Hesap oluşturulamadı.',
      });
    } else {
      await completeOnboarding();
      setFeedback({
        ok: true,
        msg: res.message || 'Hesabınız oluşturuldu ve yedekleme açıldı!',
      });
    }
  };

  const handleGuestEntry = async () => {
    await enterGuestMode();
  };

  const currentGuide = ONBOARDING_GUIDE_STEPS[activeGuideIdx] ?? ONBOARDING_GUIDE_STEPS[0];

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 16, 24),
            paddingBottom: Math.max(insets.bottom + 24, 32),
            paddingLeft: Math.max(insets.left + 16, 16),
            paddingRight: Math.max(insets.right + 16, 16),
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Bar */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <View>
              <View style={styles.brandTitleRow}>
                <Image
                  source={themeMode === 'dark' ? logoDarkSource : logoLightSource}
                  style={styles.brandWordmark}
                  resizeMode="contain"
                  accessibilityLabel="Akçera"
                />
                <View
                  style={[
                    styles.versionBadge,
                    { backgroundColor: colors.primarySoft, borderColor: colors.glassBorder },
                  ]}
                >
                  <Text style={[styles.versionText, { color: colors.primary }]}>
                    {APP_VERSION}
                  </Text>
                </View>
              </View>
              <Text style={[styles.brandSub, { color: colors.textMuted }]}>
                Akıllı Taksit, Kredi Kartı, Gelir & Portföy Yönetimi
              </Text>
            </View>
          </View>

          <Pressable
            onPress={toggleTheme}
            style={[
              styles.themeBtn,
              { backgroundColor: colors.surface, borderColor: colors.glassBorder },
            ]}
          >
            <Text style={[styles.themeBtnText, { color: colors.textSecondary }]}>
              {themeMode === 'dark' ? '☀️ Açık Tema' : '🌙 Koyu Tema'}
            </Text>
          </Pressable>
        </View>

        {/* Main Split Grid (Desktop: Side-by-Side, Mobile: Stacked) */}
        <View style={[styles.mainGrid, isWide && styles.mainGridWide]}>
          {/* Left / Top Card: Account Sign-In, Sign-Up & Guest Mode */}
          <View
            style={[
              styles.authCard,
              isWide && styles.authCardWide,
              getLiquidGlassStyle(themeMode, true),
              {
                backgroundColor: colors.surface,
                borderColor: colors.glassBorder,
              },
            ]}
          >
            <View style={styles.authHeaderBlock}>
              <View
                style={[
                  styles.welcomeTag,
                  { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                ]}
              >
                <Text style={[styles.welcomeTagText, { color: colors.primary }]}>
                  👋 Hoş Geldiniz • Başlangıç & Yedekleme
                </Text>
              </View>
              <Text style={[styles.authTitle, { color: colors.text }]}>
                Hesabınızla Giriş Yapın veya Yeni Hesap Oluşturun
              </Text>
              <Text style={[styles.authSubtitle, { color: colors.textSecondary }]}>
                Hesabınız varsa giriş yaptığınızda ekran doğrudan en son bulut yedeğinizden açılır. Hesabınız yoksa hemen oluşturabilir veya aşağıdan hesapsız girişle uygulamayı deneyebilirsiniz.
              </Text>
            </View>

            {/* Sign In / Sign Up Switcher */}
            <View
              style={[
                styles.tabSwitch,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              <Pressable
                onPress={() => {
                  setAuthTab('signin');
                  setFeedback(null);
                }}
                style={[
                  styles.tabBtn,
                  authTab === 'signin' && {
                    backgroundColor: colors.primary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    { color: authTab === 'signin' ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  🔐 Giriş Yap (Hesabım Var)
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setAuthTab('signup');
                  setFeedback(null);
                }}
                style={[
                  styles.tabBtn,
                  authTab === 'signup' && {
                    backgroundColor: colors.primary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    { color: authTab === 'signup' ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  ✨ Hesap Oluştur (Yeni)
                </Text>
              </Pressable>
            </View>

            {/* Form Inputs */}
            <View style={styles.formBlock}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                E-posta Adresi
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Örn: ad@gmail.com"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                autoCorrect={false}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Şifre {authTab === 'signup' ? '(En az 6 karakter)' : ''}
              </Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                autoCapitalize="none"
                onSubmitEditing={() => void handleAuthSubmit()}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              {feedback && (
                <View
                  style={[
                    styles.feedbackBanner,
                    {
                      backgroundColor: feedback.ok ? colors.successSoft : colors.dangerSoft,
                      borderColor: feedback.ok ? colors.success : colors.danger,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.feedbackText,
                      { color: feedback.ok ? colors.success : colors.danger },
                    ]}
                  >
                    {feedback.msg}
                  </Text>
                </View>
              )}

              <Pressable
                onPress={() => void handleAuthSubmit()}
                disabled={isAuthLoading}
                style={({ pressed }) => [
                  styles.submitBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: isAuthLoading ? 0.7 : pressed ? 0.9 : 1,
                  },
                ]}
              >
                {isAuthLoading ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>
                      {authTab === 'signin'
                        ? 'Yedeğiniz Yükleniyor & Giriş Yapılıyor...'
                        : 'Hesap Oluşturuluyor...'}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.submitBtnText}>
                    {authTab === 'signin'
                      ? '🔐 Hesaba Giriş Yap & Yedekten Aç'
                      : '✨ Hesap Oluştur & Yedeklemeyi Aç'}
                  </Text>
                )}
              </Pressable>
            </View>

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.textMuted }]}>
                VEYA KAYIT OLMADAN DENE
              </Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            {/* Guest Mode Button */}
            <View
              style={[
                styles.guestBox,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <View style={styles.guestTextWrap}>
                <Text style={[styles.guestTitle, { color: colors.text }]}>
                  💾 Hesapsız Giriş (Yerel Kayıt ile Dene)
                </Text>
                <Text style={[styles.guestDesc, { color: colors.textMuted }]}>
                  Hesap açmadan tüm özellikleri hemen deneyebilirsiniz. Verileriniz cihazınızda (Yerel Kayıt) saklanır; dilediğiniz zaman ayarlardan hesabınıza bağlayabilirsiniz.
                </Text>
              </View>
              <Pressable
                onPress={() => void handleGuestEntry()}
                disabled={isAuthLoading}
                style={({ pressed }) => [
                  styles.guestBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text style={[styles.guestBtnText, { color: colors.primary }]}>
                  🚀 Hesapsız Giriş Yap (Uygulamayı Dene) →
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Right / Bottom Card: Step-by-Step Interactive First-Time Guide */}
          <View
            style={[
              styles.guideCard,
              isWide && styles.guideCardWide,
              getLiquidGlassStyle(themeMode, true),
              {
                backgroundColor: colors.surface,
                borderColor: colors.glassBorder,
              },
            ]}
          >
            <View style={styles.guideHeader}>
              <Text style={[styles.guideBadge, { color: colors.primary }]}>
                📖 İLK GİRİŞ YÖNERGELERİ & KULLANIM REHBERİ
              </Text>
              <Text style={[styles.guideTitle, { color: colors.text }]}>
                Akçera Nasıl Kullanılır?
              </Text>
              <Text style={[styles.guideSubtitle, { color: colors.textSecondary }]}>
                İlk kez giriş yapıyorsanız aşağıdaki 4 kısa adımı inceleyerek sistemin nasıl çalıştığını hemen öğrenebilirsiniz:
              </Text>
            </View>

            {/* Step Selector Pills */}
            <View style={styles.stepTabsRow}>
              {ONBOARDING_GUIDE_STEPS.map((g, idx) => {
                const active = idx === activeGuideIdx;
                return (
                  <Pressable
                    key={g.step}
                    onPress={() => setActiveGuideIdx(idx)}
                    style={[
                      styles.stepPill,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepPillText,
                        { color: active ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      {g.icon} {g.step}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Active Step Detail Box */}
            <View
              style={[
                styles.activeStepBox,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.activeStepHeader}>
                <View
                  style={[
                    styles.stepIconBadge,
                    { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <Text style={styles.stepIconEmoji}>{currentGuide.icon}</Text>
                </View>
                <View style={styles.activeStepTitleWrap}>
                  <Text style={[styles.activeStepLabel, { color: colors.primary }]}>
                    {currentGuide.step} / {ONBOARDING_GUIDE_STEPS.length}
                  </Text>
                  <Text style={[styles.activeStepTitle, { color: colors.text }]}>
                    {currentGuide.title}
                  </Text>
                </View>
              </View>

              <Text style={[styles.activeStepSub, { color: colors.textSecondary }]}>
                {currentGuide.subtitle}
              </Text>

              <View style={styles.bulletList}>
                {currentGuide.bullets.map((b, i) => (
                  <View key={i} style={styles.bulletRow}>
                    <View
                      style={[styles.bulletDot, { backgroundColor: colors.primary }]}
                    />
                    <Text style={[styles.bulletText, { color: colors.text }]}>{b}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.stepNavRow}>
                <Pressable
                  onPress={() =>
                    setActiveGuideIdx((prev) =>
                      prev > 0 ? prev - 1 : ONBOARDING_GUIDE_STEPS.length - 1
                    )
                  }
                  style={[
                    styles.stepNavBtn,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.stepNavBtnText, { color: colors.textSecondary }]}>
                    ← Önceki Adım
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() =>
                    setActiveGuideIdx((prev) =>
                      prev < ONBOARDING_GUIDE_STEPS.length - 1 ? prev + 1 : 0
                    )
                  }
                  style={[
                    styles.stepNavBtn,
                    { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                  ]}
                >
                  <Text style={[styles.stepNavBtnText, { color: colors.primary }]}>
                    Sonraki Adım →
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Quick Summary Cards of All 4 Steps */}
            <View style={styles.allStepsCompact}>
              {ONBOARDING_GUIDE_STEPS.map((g, idx) => {
                const isSelected = idx === activeGuideIdx;
                return (
                  <Pressable
                    key={g.step}
                    onPress={() => setActiveGuideIdx(idx)}
                    style={[
                      styles.compactStepRow,
                      {
                        backgroundColor: isSelected
                          ? colors.primarySoft
                          : colors.surfaceMuted,
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={styles.compactStepEmoji}>{g.icon}</Text>
                    <View style={styles.compactStepTextWrap}>
                      <Text
                        style={[
                          styles.compactStepTitle,
                          { color: isSelected ? colors.primary : colors.text },
                        ]}
                      >
                        {g.step}: {g.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.compactStepSub, { color: colors.textMuted }]}
                      >
                        {g.subtitle}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

interface OnboardingGuideModalProps {
  visible: boolean;
  onClose: () => void;
  onSwitchToAccount?: () => void;
}

export const OnboardingGuideModal: React.FC<OnboardingGuideModalProps> = ({
  visible,
  onClose,
  onSwitchToAccount,
}) => {
  const { themeMode, supabaseUser, isGuestMode, completeOnboarding } = useFinance();
  const colors = getThemeColors(themeMode);
  const [stepIdx, setStepIdx] = useState(0);

  if (!visible) return null;

  const step = ONBOARDING_GUIDE_STEPS[stepIdx] ?? ONBOARDING_GUIDE_STEPS[0];

  const handleFinish = async () => {
    await completeOnboarding();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => void handleFinish()}
          accessibilityLabel="Kapat"
        />
        <View
          style={[
            styles.modalCard,
            getLiquidGlassStyle(themeMode, true),
            { backgroundColor: colors.surface, borderColor: colors.glassBorder },
          ]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <View style={styles.modalHeaderTextWrap}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                📖 Kullanım Yönergeleri & Rehber
              </Text>
              <Text style={[styles.modalSub, { color: colors.textMuted }]}>
                {supabaseUser
                  ? '☁️ Yedekleme Açık'
                  : isGuestMode
                    ? '💾 Yerel Kayıt (Hesapsız Deneme Modu)'
                    : 'Akçera Hızlı Başlangıç Rehberi'}
              </Text>
            </View>
            <Pressable
              onPress={() => void handleFinish()}
              style={[styles.modalCloseBtn, { backgroundColor: colors.surfaceElevated }]}
            >
              <Text style={[styles.modalCloseText, { color: colors.textSecondary }]}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.stepTabsRow}>
              {ONBOARDING_GUIDE_STEPS.map((g, idx) => {
                const active = idx === stepIdx;
                return (
                  <Pressable
                    key={g.step}
                    onPress={() => setStepIdx(idx)}
                    style={[
                      styles.stepPill,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepPillText,
                        { color: active ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      {g.icon} {g.step}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={[
                styles.activeStepBox,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <View style={styles.activeStepHeader}>
                <View style={[styles.stepIconBadge, { backgroundColor: colors.primarySoft }]}>
                  <Text style={styles.stepIconEmoji}>{step.icon}</Text>
                </View>
                <View style={styles.activeStepTitleWrap}>
                  <Text style={[styles.activeStepLabel, { color: colors.primary }]}>
                    {step.step} / {ONBOARDING_GUIDE_STEPS.length}
                  </Text>
                  <Text style={[styles.activeStepTitle, { color: colors.text }]}>
                    {step.title}
                  </Text>
                </View>
              </View>

              <Text style={[styles.activeStepSub, { color: colors.textSecondary }]}>
                {step.subtitle}
              </Text>

              <View style={styles.bulletList}>
                {step.bullets.map((b, i) => (
                  <View key={i} style={styles.bulletRow}>
                    <View style={[styles.bulletDot, { backgroundColor: colors.primary }]} />
                    <Text style={[styles.bulletText, { color: colors.text }]}>{b}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.modalFooterRow}>
              {stepIdx > 0 ? (
                <Pressable
                  onPress={() => setStepIdx((p) => p - 1)}
                  style={[
                    styles.stepNavBtn,
                    { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.stepNavBtnText, { color: colors.textSecondary }]}>
                    ← Önceki
                  </Text>
                </Pressable>
              ) : (
                <View />
              )}

              <View style={styles.modalRightBtns}>
                {!supabaseUser && onSwitchToAccount && (
                  <Pressable
                    onPress={onSwitchToAccount}
                    style={[
                      styles.stepNavBtn,
                      { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                    ]}
                  >
                    <Text style={[styles.stepNavBtnText, { color: colors.primary }]}>
                      🔐 Hesaba Giriş / Kayıt Ol
                    </Text>
                  </Pressable>
                )}

                {stepIdx < ONBOARDING_GUIDE_STEPS.length - 1 ? (
                  <Pressable
                    onPress={() => setStepIdx((p) => p + 1)}
                    style={[
                      styles.stepNavBtn,
                      { backgroundColor: colors.primary, borderColor: colors.primary },
                    ]}
                  >
                    <Text style={[styles.stepNavBtnText, { color: '#FFFFFF' }]}>
                      Sonraki Adım →
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => void handleFinish()}
                    style={[
                      styles.stepNavBtn,
                      { backgroundColor: colors.success, borderColor: colors.success },
                    ]}
                  >
                    <Text style={[styles.stepNavBtnText, { color: '#FFFFFF' }]}>
                      ✓ Anladım, Uygulamaya Başla
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    maxWidth: 1240,
    width: '100%',
    alignSelf: 'center',
    gap: 20,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandWordmark: {
    width: 148,
    height: 48,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  versionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  versionText: {
    fontSize: 11,
    fontWeight: '800',
  },
  brandSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  themeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  themeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  mainGrid: {
    flexDirection: 'column',
    gap: 20,
  },
  mainGridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  authCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 22,
    gap: 18,
  },
  authCardWide: {
    flex: 5,
  },
  authHeaderBlock: {
    gap: 8,
  },
  welcomeTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  welcomeTagText: {
    fontSize: 11,
    fontWeight: '800',
  },
  authTitle: {
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 27,
  },
  authSubtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  tabSwitch: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 6,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  formBlock: {
    gap: 10,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  feedbackBanner: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
  },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  guestBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  guestTextWrap: {
    gap: 4,
  },
  guestTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  guestDesc: {
    fontSize: 12,
    lineHeight: 18,
  },
  guestBtn: {
    borderRadius: 12,
    borderWidth: 1.5,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  guideCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 22,
    gap: 16,
  },
  guideCardWide: {
    flex: 6,
  },
  guideHeader: {
    gap: 6,
  },
  guideBadge: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  guideTitle: {
    fontSize: 20,
    fontWeight: '900',
  },
  guideSubtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  stepTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  stepPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  activeStepBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  activeStepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepIconEmoji: {
    fontSize: 22,
  },
  activeStepTitleWrap: {
    flex: 1,
    gap: 2,
  },
  activeStepLabel: {
    fontSize: 11,
    fontWeight: '800',
  },
  activeStepTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  activeStepSub: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 19,
  },
  bulletList: {
    gap: 8,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bulletDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    marginTop: 6,
  },
  bulletText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  stepNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
    gap: 10,
  },
  stepNavBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  stepNavBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  allStepsCompact: {
    gap: 8,
  },
  compactStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  compactStepEmoji: {
    fontSize: 18,
  },
  compactStepTextWrap: {
    flex: 1,
    gap: 2,
  },
  compactStepTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  compactStepSub: {
    fontSize: 11.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  modalCard: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '90%',
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  modalHeaderTextWrap: {
    flex: 1,
    paddingRight: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '900',
  },
  modalSub: {
    fontSize: 12,
    marginTop: 2,
    fontWeight: '600',
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalScroll: {
    flexGrow: 0,
  },
  modalContent: {
    padding: 18,
    gap: 14,
  },
  modalFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  modalRightBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
});
