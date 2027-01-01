import * as Clipboard from 'expo-clipboard';
import React, { useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { APP_VERSION_LABEL } from '../constants/appVersion';
import { useFinance } from '../context/FinanceContext';
import { getLiquidGlassStyle, getThemeColors } from '../theme/colors';
import { sendTestNotifications } from '../utils/paymentNotifications';

interface CloudSettingsModalProps {
  visible: boolean;
  onClose: () => void;
}

const CloudSettingsContent: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    themeMode,
    supabaseConfig,
    supabaseUser,
    isAuthLoading,
    isEnvSupabaseConfigured,
    supabaseStatus,
    hasPendingCloudSync,
    pendingChangeCount,
    saveChangesNow,
    syncError,
    lastSyncedAt,
    lastBackupUpdatedAt,
    configureSupabase,
    disconnectSupabase,
    signInCloud,
    signUpCloud,
    signOutCloud,
    updateAccessCode,
    exitGuestMode,
    triggerManualSync,
    pinCode,
    savePinCode,
    lockApp,
    exportJsonData,
    importJsonData,
    clearAllItems,
    loadSampleItems,
    items,
    cards,
    incomes,
    portfolioHoldings,
  } = useFinance();

  const colors = getThemeColors(themeMode);

  const [urlInput, setUrlInput] = useState(supabaseConfig?.url ?? '');
  const [anonKeyInput, setAnonKeyInput] = useState(supabaseConfig?.anonKey ?? '');
  const [newAccessCode, setNewAccessCode] = useState('');
  const [newAccessCodeConfirm, setNewAccessCodeConfirm] = useState('');
  const [accessCodeMsg, setAccessCodeMsg] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [isDevModeUnlocked, setIsDevModeUnlocked] = useState(__DEV__);
  const [devTapCount, setDevTapCount] = useState(0);
  const [showServerConfig, setShowServerConfig] = useState(
    __DEV__ && !supabaseConfig && !isEnvSupabaseConfigured
  );
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [cloudFeedback, setCloudFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [isTestingCloud, setIsTestingCloud] = useState(false);
  const [isSendingTestNotif, setIsSendingTestNotif] = useState(false);
  const [testNotifFeedback, setTestNotifFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const handleVersionTap = () => {
    if (isDevModeUnlocked) return;
    const next = devTapCount + 1;
    if (next >= 5) {
      setIsDevModeUnlocked(true);
      setDevTapCount(0);
    } else {
      setDevTapCount(next);
    }
  };

  const handleSendTestNotifications = async () => {
    setIsSendingTestNotif(true);
    setTestNotifFeedback(null);
    const res = await sendTestNotifications(items, cards, portfolioHoldings);
    setIsSendingTestNotif(false);
    setTestNotifFeedback(res);
  };

  const [pinInput, setPinInput] = useState(pinCode ?? '');
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);

  const [jsonText, setJsonText] = useState('');
  const [jsonFeedback, setJsonFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{
    ok: boolean;
    hasUpdate?: boolean;
    latestVersion?: string;
    apkUrl?: string;
    releaseUrl: string;
    msg: string;
  } | null>(null);

  const handleCheckAndroidUpdate = async () => {
    setIsCheckingUpdate(true);
    setUpdateInfo(null);
    const fallbackReleaseUrl =
      'https://github.com/gokberkeren46-creator/rasyo-app/releases/latest';
    try {
      const candidates =
        Platform.OS === 'web'
          ? ['']
          : [
              process.env.EXPO_PUBLIC_API_BASE_URL || 'https://akcera.cloud.run',
              'https://akcera.vercel.app',
              'https://grasyo.vercel.app',
            ];
      let data: Record<string, unknown> | null = null;
      for (const base of candidates) {
        try {
          const resp = await fetch(`${base}/api/latest-android-release`, {
            cache: 'no-store',
          });
          if (resp.ok) {
            data = (await resp.json()) as Record<string, unknown>;
            break;
          }
        } catch {
          // try next base URL
        }
      }
      const currentClean = APP_VERSION_LABEL.replace(/^v\.?/i, '').trim();
      if (data?.ok && data.latestVersion) {
        const latestClean = String(data.latestVersion).replace(/^v\.?/i, '').trim();
        const isNewer = latestClean !== currentClean;
        setUpdateInfo({
          ok: true,
          hasUpdate: isNewer,
          latestVersion: latestClean,
          apkUrl: (data.apkUrl as string) || (data.releaseUrl as string) || fallbackReleaseUrl,
          releaseUrl: (data.releaseUrl as string) || fallbackReleaseUrl,
          msg: isNewer
            ? `Yeni sürüm hazır: v.${latestClean} (Mevcut: ${APP_VERSION_LABEL})`
            : `En güncel sürümü kullanıyorsun (${APP_VERSION_LABEL}).`,
        });
      } else {
        setUpdateInfo({
          ok: false,
          releaseUrl:
            (typeof data?.releaseUrl === 'string' && data.releaseUrl) || fallbackReleaseUrl,
          msg:
            (typeof data?.error === 'string' && data.error) ||
            'Otomatik sürüm kontrolü yapılamadı. Aşağıdan GitHub Sürümleri sayfasını açabilirsin.',
        });
      }
    } catch {
      setUpdateInfo({
        ok: false,
        releaseUrl: fallbackReleaseUrl,
        msg: 'Sunucuya ulaşılamadı. Aşağıdan GitHub Sürümleri sayfasını açabilirsin.',
      });
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleConnectSupabase = async () => {
    if (!urlInput.trim() || !anonKeyInput.trim()) {
      setCloudFeedback({
        ok: false,
        msg: 'Lütfen hem Supabase Project URL hem de Anon Key alanını doldurun.',
      });
      return;
    }

    setIsTestingCloud(true);
    setCloudFeedback(null);
    const res = await configureSupabase({
      url: urlInput.trim(),
      anonKey: anonKeyInput.trim(),
    });
    setIsTestingCloud(false);

    if (res.ok) {
      setShowServerConfig(false);
      setCloudFeedback({
        ok: true,
        msg: 'Supabase sunucusu bağlandı! Şimdi aşağıdan e-posta ve şifrenle giriş yapabilirsin.',
      });
    } else {
      setCloudFeedback({
        ok: false,
        msg: `Bağlantı başarısız: ${res.error || 'Bilinmeyen hata'}`,
      });
    }
  };

  const handleSignIn = async () => {
    setCloudFeedback(null);
    const res = await signInCloud(emailInput, passwordInput);
    if (res.ok) {
      setPasswordInput('');
      setCloudFeedback({
        ok: true,
        msg: 'Giriş başarılı! Tüm 4 modül bulutla eşitleniyor.',
      });
    } else {
      setCloudFeedback({
        ok: false,
        msg: res.error || 'Giriş yapılamadı.',
      });
    }
  };

  const handleSignUp = async () => {
    setCloudFeedback(null);
    const res = await signUpCloud(emailInput, passwordInput);
    if (res.ok) {
      setPasswordInput('');
      setCloudFeedback({
        ok: true,
        msg: res.message || 'Hesap oluşturuldu!',
      });
    } else {
      setCloudFeedback({
        ok: false,
        msg: res.error || 'Hesap oluşturulamadı.',
      });
    }
  };

  const handleSignOut = async () => {
    setCloudFeedback(null);
    await signOutCloud();
    setCloudFeedback({
      ok: true,
      msg: 'Bulut oturumu kapatıldı. Verilerin cihazda güvenle kalmaya devam ediyor.',
    });
  };

  const handleSaveChangesNow = async () => {
    setIsTestingCloud(true);
    const res = await saveChangesNow();
    setIsTestingCloud(false);
    setCloudFeedback(
      res.ok
        ? { ok: true, msg: 'Bekleyen değişiklikler buluta kaydedildi!' }
        : { ok: false, msg: res.error || 'Kaydetme başarısız.' }
    );
  };

  const handleManualSync = async () => {
    setIsTestingCloud(true);
    const res = await triggerManualSync();
    setIsTestingCloud(false);
    setCloudFeedback(
      res.ok
        ? { ok: true, msg: 'Taksit, Kart, Gelir ve Portföy verileri bulutla eşitlendi!' }
        : { ok: false, msg: res.error || 'Eşitleme başarısız.' }
    );
  };

  const handleSavePin = async () => {
    const clean = pinInput.replace(/\D/g, '');
    if (clean.length === 0) {
      await savePinCode(null);
      setPinInput('');
      setPinFeedback('PIN kilidi kaldırıldı.');
      return;
    }
    if (clean.length < 4) {
      setPinFeedback('PIN en az 4 rakamdan oluşmalıdır.');
      return;
    }
    await savePinCode(clean);
    setPinInput(clean);
    setPinFeedback('PIN kilidi kaydedildi.');
  };

  const handleRemovePin = async () => {
    await savePinCode(null);
    setPinInput('');
    setPinFeedback('PIN kilidi kaldırıldı.');
  };

  const handleCopyJson = async () => {
    const output = exportJsonData();
    setJsonText(output);
    try {
      await Clipboard.setStringAsync(output);
      setJsonFeedback({
        ok: true,
        msg: 'Tam yedek JSON (4 modül) oluşturuldu ve panoya kopyalandı.',
      });
    } catch {
      setJsonFeedback({
        ok: true,
        msg: 'Tam yedek JSON aşağıda oluşturuldu. Kopyalayıp saklayabilirsin.',
      });
    }
  };

  const handleDownloadJsonFile = () => {
    const output = exportJsonData();
    setJsonText(output);

    if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof Blob === 'undefined') {
      void handleCopyJson();
      return;
    }

    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const blob = new Blob([output], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `finansal-tablo-yedek-${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setJsonFeedback({
        ok: true,
        msg: `Tam yedek indirildi: finansal-tablo-yedek-${dateStr}.json`,
      });
    } catch {
      setJsonFeedback({
        ok: false,
        msg: 'Dosya indirilemedi; bunun yerine JSON Kopyala butonunu kullanabilirsin.',
      });
    }
  };

  const applyImportResult = (res: {
    ok: boolean;
    error?: string;
    count?: number;
    summary?: { payments: number; cards: number; incomes: number; portfolio: number };
  }) => {
    if (res.ok) {
      const s = res.summary;
      const detail = s
        ? `${s.payments} taksit, ${s.cards} kart, ${s.incomes} gelir, ${s.portfolio} portföy`
        : `${res.count ?? 0} kayıt`;
      setJsonFeedback({
        ok: true,
        msg: `Tam yedek yüklendi (${detail})!`,
      });
    } else {
      setJsonFeedback({ ok: false, msg: res.error || 'İçe aktarma başarısız.' });
    }
  };

  const handlePickJsonFile = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      file
        .text()
        .then(async (content) => {
          setJsonText(content);
          const res = await importJsonData(content);
          applyImportResult(res);
        })
        .catch(() => {
          setJsonFeedback({ ok: false, msg: 'Seçilen dosya okunamadı.' });
        });
    };
    input.click();
  };

  const handleImportJson = async () => {
    if (!jsonText.trim()) {
      setJsonFeedback({ ok: false, msg: 'Lütfen önce yedek JSON metnini yapıştırın.' });
      return;
    }
    const res = await importJsonData(jsonText);
    applyImportResult(res);
  };

  const hasUnsavedChanges = hasPendingCloudSync || pendingChangeCount > 0;

  const statusLabel = !supabaseConfig || !supabaseUser
    ? '💾 Yerel Kayıt'
    : supabaseStatus === 'syncing'
      ? '🔄 Buluta kaydediliyor...'
      : supabaseStatus === 'error'
        ? '⚠️ Kaydedilemedi'
        : hasUnsavedChanges
          ? '💾 Yerel Kayıt • Buluta Kaydet'
          : '☁️ Yedekleme Açık';

  const statusBg =
    supabaseUser && hasUnsavedChanges
      ? colors.warningSoft
      : supabaseUser && supabaseStatus !== 'error'
        ? colors.successSoft
        : supabaseStatus === 'error'
          ? colors.dangerSoft
          : colors.warningSoft;

  const statusColor =
    supabaseUser && hasUnsavedChanges
      ? colors.warning
      : supabaseUser && supabaseStatus !== 'error'
        ? colors.success
        : supabaseStatus === 'error'
          ? colors.danger
          : colors.warning;

  return (
    <View style={styles.backdrop}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel="Kapat"
      />
      <View
        style={[
          styles.card,
          getLiquidGlassStyle(themeMode, true),
          { backgroundColor: colors.surface, borderColor: colors.glassBorder },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={styles.headerTextWrap}>
            <Text style={[styles.title, { color: colors.text }]}>
              ☁️ Bulut Hesabı & Ayarlar
            </Text>
            <Pressable onPress={handleVersionTap} hitSlop={8}>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                {APP_VERSION_LABEL}
                {isDevModeUnlocked ? ' • 🛠️ Geliştirici Modu' : ''} • Taksit ({items.length}) • Kart ({cards.length}) • Gelir ({incomes.length}) • Portföy ({portfolioHoldings.length})
              </Text>
            </Pressable>
          </View>
          <Pressable
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
          >
            <Text style={[styles.closeText, { color: colors.textSecondary }]}>✕</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Section 1: Supabase Auth & 4-Module Cloud Sync */}
          <View
            style={[
              styles.section,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <View style={styles.sectionTop}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                ☁️ Bulut Eşitleme (PC ↔ Android ↔ iOS)
              </Text>
              <Pressable
                disabled={!hasUnsavedChanges || isTestingCloud}
                onPress={() => void handleSaveChangesNow()}
                style={[styles.statusTag, { backgroundColor: statusBg }]}
              >
                <Text style={[styles.statusTagText, { color: statusColor }]}>
                  {statusLabel}
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.helperText, { color: colors.textMuted }]}>
              Verilerin yalnızca kendi hesabınla (auth.uid) şifreli oturum üzerinden tüm 4 modülde eşlenir; linki başkası açsa bile verini göremez.
            </Text>

            {hasUnsavedChanges && supabaseUser && (
              <Text style={[styles.metaLine, { color: colors.warning }]}>
                💾 Yerelde henüz buluta gönderilmemiş değişiklik var. Rozete dokunarak hemen kaydedebilirsin; dokunmazsan otomatik zamanlayıcı (masaüstü tarayıcıda 15 dk, mobil uygulama ve telefon/tablette 1 dk) yalnızca değişen kayıtları otomatik kaydeder.
              </Text>
            )}

            {syncError && (
              <Text style={[styles.errorLine, { color: colors.danger }]}>
                ⚠️ Son hata: {syncError}
              </Text>
            )}

            {/* Auth Card when server is configured */}
            {supabaseConfig && !supabaseUser && (
              <View
                style={[
                  styles.authBox,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.authHeading, { color: colors.text }]}>
                  🔐 Hesap Girişi
                </Text>
                <TextInput
                  value={emailInput}
                  onChangeText={setEmailInput}
                  placeholder="E-posta adresin (örn. ad@gmail.com)"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
                <TextInput
                  value={passwordInput}
                  onChangeText={setPasswordInput}
                  placeholder="Şifre (en az 6 karakter)"
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry
                  autoCapitalize="none"
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
                <View style={styles.btnRow}>
                  <Pressable
                    onPress={() => void handleSignIn()}
                    disabled={isAuthLoading}
                    style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={styles.primaryBtnText}>
                      {isAuthLoading ? 'Bekleyin...' : '🔐 Giriş Yap'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleSignUp()}
                    disabled={isAuthLoading}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
                      ✨ Yeni Hesap Oluştur
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      onClose();
                      void exitGuestMode();
                    }}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>
                      🏠 Başlangıç & Yönergeler Ekranına Dön
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {supabaseConfig && supabaseUser && (
              <View
                style={[
                  styles.authBox,
                  { backgroundColor: colors.successSoft, borderColor: colors.success },
                ]}
              >
                <Text style={[styles.authHeading, { color: colors.success }]}>
                  👤 {supabaseUser.email || 'Aktif Kullanıcı'}
                </Text>
                <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                  Eşitlenen modüller: Taksit ({items.length}) • Kart ({cards.length}) • Gelir ({incomes.length}) • Portföy ({portfolioHoldings.length})
                </Text>
                {lastBackupUpdatedAt && (
                  <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
                    🕒 Son yedek zamanı:{' '}
                    {new Date(lastBackupUpdatedAt).toLocaleString('tr-TR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}{' '}
                    (En güncel cihaz yedeği baz alınır)
                  </Text>
                )}
                {lastSyncedAt && (
                  <Text style={[styles.metaLine, { color: colors.textMuted }]}>
                    Son eşitleme kontrolü: {new Date(lastSyncedAt).toLocaleTimeString('tr-TR')}
                  </Text>
                )}
                <View style={styles.btnRow}>
                  <Pressable
                    onPress={() => void handleManualSync()}
                    disabled={isTestingCloud}
                    style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={styles.primaryBtnText}>
                      {isTestingCloud ? 'Eşitleniyor...' : '🔄 Tümünü Şimdi Eşitle'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleSignOut()}
                    disabled={isAuthLoading}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>
                      🚪 Çıkış Yap
                    </Text>
                  </Pressable>
                </View>

                {/* Personal Vault Access Code Updater */}
                <View
                  style={{
                    marginTop: 12,
                    paddingTop: 12,
                    borderTopWidth: 1,
                    borderTopColor: colors.border,
                    gap: 8,
                  }}
                >
                  <Text style={[styles.metaLine, { color: colors.text, fontWeight: '700' }]}>
                    🔐 Özel Erişim Kodunu Değiştir
                  </Text>
                  <TextInput
                    value={newAccessCode}
                    onChangeText={(v) => {
                      setNewAccessCode(v);
                      if (accessCodeMsg) setAccessCodeMsg(null);
                    }}
                    placeholder="Yeni erişim kodu (en az 6 karakter)"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry
                    autoCapitalize="none"
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                  <TextInput
                    value={newAccessCodeConfirm}
                    onChangeText={(v) => {
                      setNewAccessCodeConfirm(v);
                      if (accessCodeMsg) setAccessCodeMsg(null);
                    }}
                    placeholder="Yeni erişim kodunu tekrar gir"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry
                    autoCapitalize="none"
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                  {accessCodeMsg && (
                    <Text
                      style={[
                        styles.metaLine,
                        { color: accessCodeMsg.ok ? colors.success : colors.danger },
                      ]}
                    >
                      {accessCodeMsg.text}
                    </Text>
                  )}
                  <Pressable
                    disabled={isAuthLoading}
                    onPress={async () => {
                      const c1 = newAccessCode.trim();
                      const c2 = newAccessCodeConfirm.trim();
                      if (c1.length < 6) {
                        setAccessCodeMsg({
                          ok: false,
                          text: 'Kod en az 6 karakter olmalıdır.',
                        });
                        return;
                      }
                      if (c1 !== c2) {
                        setAccessCodeMsg({
                          ok: false,
                          text: 'Girilen iki kod eşleşmiyor.',
                        });
                        return;
                      }
                      const res = await updateAccessCode(c1);
                      if (res.ok) {
                        setNewAccessCode('');
                        setNewAccessCodeConfirm('');
                        setAccessCodeMsg({
                          ok: true,
                          text: '✅ Özel erişim kodun güncellendi.',
                        });
                      } else {
                        setAccessCodeMsg({
                          ok: false,
                          text: res.error || 'Kod güncellenemedi.',
                        });
                      }
                    }}
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: colors.primarySoft,
                        borderColor: colors.primary,
                        opacity: isAuthLoading ? 0.65 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
                      🔑 Yeni Kodu Kaydet
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {/* Server URL + Anon Key config (hidden unless developer mode is unlocked) */}
            {isDevModeUnlocked && (supabaseConfig || isEnvSupabaseConfigured) && (
              <Pressable
                onPress={() => setShowServerConfig((prev) => !prev)}
                style={[
                  styles.collapseBtn,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.collapseBtnText, { color: colors.textSecondary }]}>
                  ⚙️ Sunucu Bağlantı Ayarları ({showServerConfig ? 'Gizle' : 'Göster / Düzenle'})
                </Text>
              </Pressable>
            )}

            {isDevModeUnlocked && showServerConfig && (
              <View style={styles.serverConfigBox}>
                <Text style={[styles.helperText, { color: colors.textMuted }]}>
                  Supabase Dashboard → SQL Editor&apos;de `supabase/schema.sql` dosyasını
                  çalıştırıp Project URL ve Anon Key bilgilerini aşağıya girin.
                </Text>
                <TextInput
                  value={urlInput}
                  onChangeText={setUrlInput}
                  placeholder="https://xxxx.supabase.co"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
                <TextInput
                  value={anonKeyInput}
                  onChangeText={setAnonKeyInput}
                  placeholder="Supabase anon public key"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                />
                <View style={styles.btnRow}>
                  <Pressable
                    onPress={() => void handleConnectSupabase()}
                    disabled={isTestingCloud}
                    style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={styles.primaryBtnText}>
                      {isTestingCloud ? 'Test Ediliyor...' : 'Sunucuya Bağlan'}
                    </Text>
                  </Pressable>

                  {supabaseConfig && (
                    <Pressable
                      onPress={() => void disconnectSupabase()}
                      style={[
                        styles.secondaryBtn,
                        { backgroundColor: colors.dangerSoft, borderColor: 'transparent' },
                      ]}
                    >
                      <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>
                        Bağlantıyı Kaldır
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )}

            {cloudFeedback && (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor: cloudFeedback.ok
                      ? colors.successSoft
                      : colors.dangerSoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.feedbackText,
                    { color: cloudFeedback.ok ? colors.success : colors.danger },
                  ]}
                >
                  {cloudFeedback.msg}
                </Text>
              </View>
            )}
          </View>

          {/* Section 2: Personal PIN Lock */}
          <View
            style={[
              styles.section,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              🔒 Kişisel PIN Kilidi (İsteğe Bağlı)
            </Text>
            <Text style={[styles.helperText, { color: colors.textMuted }]}>
              Uygulama açılışında 4+ haneli şifre sorması için PIN belirleyebilir, dilediğinde
              &quot;PIN Kaldır&quot; ile kapatabilirsin.
            </Text>

            <View style={styles.pinRow}>
              <TextInput
                value={pinInput}
                onChangeText={setPinInput}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={8}
                placeholder="Örn: 1234"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  styles.pinInput,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
              <Pressable
                onPress={() => void handleSavePin()}
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.primaryBtnText}>PIN Kaydet</Text>
              </Pressable>
            </View>

            {pinCode && (
              <View style={styles.pinActionsRow}>
                <Pressable
                  onPress={() => {
                    onClose();
                    lockApp();
                  }}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
                    🔒 Kilitle
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void handleRemovePin()}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: colors.dangerSoft, borderColor: 'transparent' },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>
                    🗑️ PIN Kaldır
                  </Text>
                </Pressable>
              </View>
            )}

            {pinFeedback && (
              <Text style={[styles.metaLine, { color: colors.accent }]}>{pinFeedback}</Text>
            )}
          </View>

          {/* Section 2.5: Notifications & Test */}
          <View
            style={[
              styles.section,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              🔔 Ödeme & Portföy Bildirimleri
            </Text>
            <Text style={[styles.helperText, { color: colors.textMuted }]}>
              ‼️ Ertesi gün ödenmemiş kart/kredi varsa yerel saat 23:00&apos;te; ▲/▼
              portföyünde fon ve hisse varsa hafta içi sabah TSİ 11:05&apos;te bildirim
              gönderilir.
            </Text>
            <View style={styles.btnRow}>
              <Pressable
                onPress={() => void handleSendTestNotifications()}
                disabled={isSendingTestNotif}
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.primaryBtnText}>
                  {isSendingTestNotif
                    ? 'Gönderiliyor...'
                    : '🧪 Deneme Bildirimlerini Gönder (3 Bildirim)'}
                </Text>
              </Pressable>
            </View>
            {testNotifFeedback && (
              <View
                style={[
                  styles.feedbackBox,
                  {
                    backgroundColor: testNotifFeedback.ok
                      ? colors.successSoft
                      : colors.dangerSoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.feedbackText,
                    { color: testNotifFeedback.ok ? colors.success : colors.danger },
                  ]}
                >
                  {testNotifFeedback.msg}
                </Text>
              </View>
            )}
          </View>

          {/* Section 3: Full v2 Backup & Restore (All 4 Modules) */}
          <View
            style={[
              styles.section,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            {Platform.OS === 'android' && (
              <View
                style={{
                  borderRadius: 14,
                  borderWidth: 1,
                  padding: 14,
                  gap: 10,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  marginBottom: 14,
                }}
              >
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  📲 Android Uygulama Güncellemesi
                </Text>
                <Text style={[styles.helperText, { color: colors.textMuted }]}>
                  Mevcut sürüm: {APP_VERSION_LABEL} • Yeni sürüm yayınlandığında tek tıkla GitHub
                  üzerinden en son Hesap &amp; Kitap APK dosyasını indirip kurabilirsin.
                </Text>

                <View style={styles.btnRow}>
                  <Pressable
                    onPress={() => void handleCheckAndroidUpdate()}
                    disabled={isCheckingUpdate}
                    style={[
                      styles.primaryBtn,
                      {
                        backgroundColor: colors.primary,
                        opacity: isCheckingUpdate ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text style={styles.primaryBtnText}>
                      {isCheckingUpdate
                        ? 'Kontrol ediliyor...'
                        : '🔍 Güncellemeleri Kontrol Et'}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() =>
                      void Linking.openURL(
                        updateInfo?.apkUrl ||
                          updateInfo?.releaseUrl ||
                          'https://github.com/gokberkeren46-creator/rasyo-app/releases/latest'
                      )
                    }
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: colors.primarySoft,
                        borderColor: colors.primary,
                      },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
                      {updateInfo?.hasUpdate && updateInfo.latestVersion
                        ? `⬇️ v.${updateInfo.latestVersion} APK İndir & Kur`
                        : '📦 GitHub En Son APK'}
                    </Text>
                  </Pressable>
                </View>

                {updateInfo && (
                  <Text
                    style={[
                      styles.helperText,
                      {
                        color: updateInfo.ok
                          ? updateInfo.hasUpdate
                            ? colors.primary
                            : colors.success
                          : colors.warning,
                        fontWeight: '700',
                      },
                    ]}
                  >
                    {updateInfo.msg}
                  </Text>
                )}
              </View>
            )}

            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              📦 Tam Yedekleme v2 (Tüm 4 Modül)
            </Text>
            <Text style={[styles.helperText, { color: colors.textMuted }]}>
              Taksitler, Kartlarım/Kredilerim (CVV/IBAN dahil), Gelirler ve Portföy + Kur
              ayarlarını tek dosyada taşır.
            </Text>

            <View style={styles.btnRow}>
              {Platform.OS === 'web' && (
                <>
                  <Pressable
                    onPress={handleDownloadJsonFile}
                    style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={styles.primaryBtnText}>⬇️ Tam Yedek İndir (.json)</Text>
                  </Pressable>
                  <Pressable
                    onPress={handlePickJsonFile}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
                      ⬆️ Yedek Dosyası Yükle (.json)
                    </Text>
                  </Pressable>
                </>
              )}

              <Pressable
                onPress={() => void handleCopyJson()}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
                  📋 JSON Kopyala
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handleImportJson()}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
                  📥 Yapıştırılan JSON&apos;u Yükle
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  void loadSampleItems();
                  setJsonFeedback({ ok: true, msg: 'Örnek taksit ve ödemeler yüklendi.' });
                }}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.textSecondary }]}>
                  Örnek Veri Yükle
                </Text>
              </Pressable>
            </View>

            <TextInput
              value={jsonText}
              onChangeText={setJsonText}
              multiline
              numberOfLines={4}
              placeholder="Dışa aktarılan tam yedek JSON burada görünür veya telefondan/web'den kopyaladığın JSON'u buraya yapıştırabilirsin..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.jsonInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />

            {jsonFeedback && (
              <Text
                style={[
                  styles.metaLine,
                  { color: jsonFeedback.ok ? colors.success : colors.danger },
                ]}
              >
                {jsonFeedback.msg}
              </Text>
            )}

            <View style={styles.dangerZone}>
              {confirmClear ? (
                <View style={styles.btnRow}>
                  <Pressable
                    onPress={() => {
                      void clearAllItems();
                      setConfirmClear(false);
                      setJsonFeedback({ ok: true, msg: 'Tüm ödeme kayıtları temizlendi.' });
                    }}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.danger, borderColor: colors.danger },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: '#FFFFFF' }]}>
                      Evet, Ödemeleri Sil
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setConfirmClear(false)}
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.textMuted }]}>
                      Vazgeç
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  onPress={() => setConfirmClear(true)}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: colors.dangerSoft, borderColor: 'transparent' },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>
                    🗑️ Ödeme Kayıtlarını Sıfırla
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
};

export const CloudSettingsModal: React.FC<CloudSettingsModalProps> = ({
  visible,
  onClose,
}) => {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible ? <CloudSettingsContent onClose={onClose} /> : null}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  card: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '90%',
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 16,
    fontWeight: '700',
  },
  scroll: {
    flexGrow: 0,
  },
  content: {
    padding: 18,
    gap: 16,
  },
  section: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  sectionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },
  statusTag: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusTagText: {
    fontSize: 11,
    fontWeight: '800',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 18,
  },
  errorLine: {
    fontSize: 12,
    fontWeight: '700',
  },
  metaLine: {
    fontSize: 12,
    fontWeight: '600',
  },
  authBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  authHeading: {
    fontSize: 13,
    fontWeight: '800',
  },
  collapseBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  collapseBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  serverConfigBox: {
    gap: 8,
    paddingTop: 2,
  },
  input: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  feedbackBox: {
    borderRadius: 10,
    padding: 10,
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '700',
  },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  primaryBtn: {
    borderRadius: 999,
    paddingHorizontal: 15,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  secondaryBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pinRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  pinActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  pinInput: {
    width: 130,
  },
  jsonInput: {
    borderRadius: 11,
    borderWidth: 1,
    padding: 12,
    fontSize: 12,
    minHeight: 90,
    textAlignVertical: 'top',
  },
  dangerZone: {
    paddingTop: 4,
    alignItems: 'flex-start',
  },
});
