import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_VERSION } from '../constants/appVersion';
import { useFinance } from '../context/FinanceContext';
import { getLiquidGlassStyle, getThemeColors } from '../theme/colors';
import { NavIcon } from './NavIcons';

const logoLightSource = require('../../assets/logo-light.png');
const logoDarkSource = require('../../assets/logo-dark.png');

const OWNER_EMAIL =
  process.env.EXPO_PUBLIC_OWNER_EMAIL?.trim() || 'gokberkoner46@gmail.com';

/**
 * Minimal single-code personal vault login for Hesap & Kitap.
 * Authenticates the fixed personal Supabase account with the entered secret code —
 * zero onboarding clutter, zero guest bypass, and zero hardcoded credentials.
 */
export const WelcomeAuthScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { themeMode, toggleTheme, isAuthLoading, signInCloud, completeOnboarding } =
    useFinance();

  const colors = getThemeColors(themeMode);

  const [accessCode, setAccessCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleUnlockVault = async () => {
    setFeedback(null);
    const trimmed = accessCode.trim();
    if (!trimmed) {
      setFeedback('Devam etmek için özel erişim kodunu gir.');
      return;
    }

    const res = await signInCloud(OWNER_EMAIL, trimmed);
    if (!res.ok) {
      setFeedback('Erişim kodu hatalı veya oturum doğrulanamadı.');
      return;
    }

    await completeOnboarding();
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 20, 28),
            paddingBottom: Math.max(insets.bottom + 24, 32),
            paddingLeft: Math.max(insets.left + 16, 16),
            paddingRight: Math.max(insets.right + 16, 16),
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topBar}>
          <View />
          <Pressable
            onPress={toggleTheme}
            style={({ pressed }) => [
              styles.themeBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderStrong,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <NavIcon
              name={themeMode === 'dark' ? 'sun' : 'moon'}
              size={15}
              color={colors.textSecondary}
            />
            <Text style={[styles.themeBtnText, { color: colors.text }]}>
              {themeMode === 'dark' ? 'Açık Tema' : 'Koyu Tema'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.centerWrap}>
          <View
            style={[
              styles.vaultCard,
              getLiquidGlassStyle(themeMode, true),
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderStrong,
              },
            ]}
          >
            <View style={styles.brandHeader}>
              <Image
                source={themeMode === 'dark' ? logoDarkSource : logoLightSource}
                style={styles.brandWordmark}
                resizeMode="contain"
                accessibilityLabel="Hesap & Kitap"
              />
              <View
                style={[
                  styles.versionBadge,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.glassBorder,
                  },
                ]}
              >
                <Text style={[styles.versionText, { color: colors.primary }]}>
                  {APP_VERSION}
                </Text>
              </View>
            </View>

            <View style={styles.copyBlock}>
              <Text style={[styles.vaultTitle, { color: colors.text }]}>
                Kişisel Kasa Girişi
              </Text>
              <Text style={[styles.vaultSubtitle, { color: colors.textMuted }]}>
                Özel erişim kodunu girerek finansal verilerine doğrudan ulaş.
              </Text>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Özel Erişim Kodu
              </Text>
              <View
                style={[
                  styles.inputWrap,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: feedback ? colors.danger : colors.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={accessCode}
                  onChangeText={(val) => {
                    setAccessCode(val);
                    if (feedback) setFeedback(null);
                  }}
                  placeholder="Erişim kodunu gir..."
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!showCode}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus={Platform.OS === 'web'}
                  returnKeyType="go"
                  onSubmitEditing={() => void handleUnlockVault()}
                  style={[styles.inputField, { color: colors.text }]}
                />
                <Pressable
                  onPress={() => setShowCode((v) => !v)}
                  hitSlop={8}
                  style={styles.eyeBtn}
                >
                  <Text style={[styles.eyeBtnText, { color: colors.textMuted }]}>
                    {showCode ? 'Gizle' : 'Göster'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {feedback && (
              <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {feedback}
                </Text>
              </View>
            )}

            <Pressable
              onPress={() => void handleUnlockVault()}
              disabled={isAuthLoading}
              style={({ pressed }) => [
                styles.submitBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: isAuthLoading ? 0.65 : pressed ? 0.88 : 1,
                },
              ]}
            >
              {isAuthLoading ? (
                <ActivityIndicator size="small" color={colors.primaryText} />
              ) : (
                <Text style={[styles.submitBtnText, { color: colors.primaryText }]}>
                  Kasayı Aç →
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    maxWidth: 1080,
    width: '100%',
    alignSelf: 'center',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  themeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  themeBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  centerWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 32,
  },
  vaultCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 26,
    paddingVertical: 28,
    gap: 20,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandWordmark: {
    width: 134,
    height: 72,
  },
  versionBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  versionText: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  copyBlock: {
    gap: 5,
  },
  vaultTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  vaultSubtitle: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  inputGroup: {
    gap: 8,
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  inputField: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    paddingVertical: 14,
  },
  eyeBtn: {
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  eyeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorBox: {
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
});
