import React from 'react';
import {
  Image,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_VERSION } from '../constants/appVersion';
import { useFinance } from '../context/FinanceContext';
import { getLiquidGlassStyle, getThemeColors } from '../theme/colors';
import { ActiveScreen } from '../types/finance';

const logoLightSource = require('../../assets/logo-light.png');
const logoDarkSource = require('../../assets/logo-dark.png');

interface SuperAppLayoutProps {
  children: React.ReactNode;
  onOpenAddModal: () => void;
  onOpenSettingsModal: () => void;
}

export const SuperAppLayout: React.FC<SuperAppLayoutProps> = ({
  children,
  onOpenAddModal,
  onOpenSettingsModal,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const insets = useSafeAreaInsets();

  const {
    activeScreen,
    setActiveScreen,
    themeMode,
    toggleTheme,
    supabaseUser,
    supabaseStatus,
    hasPendingCloudSync,
    pendingChangeCount,
    saveChangesNow,
    monthlySummary,
    portfolioSummary,
    pinCode,
    lockApp,
    openOnboardingGuide,
  } = useFinance();

  const colors = getThemeColors(themeMode);

  const syncMeta = (() => {
    if (!supabaseUser) {
      return {
        label: '💾 Yerel Kayıt',
        shortLabel: '💾 Yerel Kayıt',
        dot: colors.warning,
        bg: colors.warningSoft,
        saveOnTap: false,
      };
    }
    if (supabaseStatus === 'syncing') {
      return {
        label: '🔄 Buluta kaydediliyor...',
        shortLabel: '🔄 Kaydediliyor...',
        dot: colors.accent,
        bg: colors.accentSoft,
        saveOnTap: false,
      };
    }
    if (supabaseStatus === 'error') {
      return {
        label: '⚠️ Kaydedilemedi • Tekrar Dene',
        shortLabel: '⚠️ Tekrar Dene',
        dot: colors.danger,
        bg: colors.dangerSoft,
        saveOnTap: true,
      };
    }
    if (hasPendingCloudSync || pendingChangeCount > 0) {
      return {
        label: '💾 Yerel Kayıt • Buluta Kaydet',
        shortLabel: '💾 Buluta Kaydet',
        dot: colors.warning,
        bg: colors.warningSoft,
        saveOnTap: true,
      };
    }
    return {
      label: '☁️ Yedekleme Açık',
      shortLabel: '☁️ Yedekleme Açık',
      dot: colors.success,
      bg: colors.successSoft,
      saveOnTap: false,
    };
  })();

  const handleSyncPillPress = () => {
    if (syncMeta.saveOnTap) {
      void saveChangesNow();
    } else {
      onOpenSettingsModal();
    }
  };

  const topInset =
    Platform.OS === 'web'
      ? 0
      : Math.max(
          insets.top,
          Platform.OS === 'ios' ? 44 : (StatusBar.currentHeight ?? 24) + 4
        );

  const bottomInset =
    Platform.OS === 'web'
      ? 10
      : Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 10) + 6;

  const navItems: { key: ActiveScreen; icon: string; label: string; badge?: number }[] = [
    { key: 'hub', icon: '🏠', label: 'Genel Özet Ekranı' },
    {
      key: 'installments',
      icon: '💳',
      label: 'Taksit & Ödemeler',
      badge: monthlySummary.unpaidCount > 0 ? monthlySummary.unpaidCount : undefined,
    },
    { key: 'cards', icon: '🏦', label: 'Kartlarım & Kredilerim' },
    { key: 'incomes', icon: '💰', label: 'Gelirler & Net Denge' },
    {
      key: 'portfolio',
      icon: '📈',
      label: 'Portföy & Yatırımlar',
      badge: portfolioSummary.holdingsCount > 0 ? portfolioSummary.holdingsCount : undefined,
    },
  ];

  if (isDesktop) {
    return (
      <View
        style={[
          styles.root,
          {
            backgroundColor: colors.bg,
            paddingTop: topInset,
            paddingBottom: Platform.OS === 'web' ? 0 : insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        {/* Desktop / Tablet Floating Glass Sidebar */}
        <View
          style={[
            styles.sidebar,
            getLiquidGlassStyle(themeMode, true),
            {
              backgroundColor: colors.glassBg,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          <View style={styles.brandBlock}>
            <Image
              source={themeMode === 'dark' ? logoDarkSource : logoLightSource}
              style={styles.brandWordmark}
              resizeMode="contain"
              accessibilityLabel="Rasyo"
            />
            <View
              style={[
                styles.brandVersionBadge,
                { backgroundColor: colors.primarySoft, borderColor: colors.glassBorder },
              ]}
            >
              <Text style={[styles.brandSub, { color: colors.primary }]}>
                {APP_VERSION}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={onOpenAddModal}
            style={({ pressed }) => [
              styles.primaryCta,
              { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
            ]}
          >
            <Text style={styles.primaryCtaText}>➕ Yeni Ödeme / Taksit</Text>
          </Pressable>

          <View style={styles.navList}>
            {navItems.map((item) => {
              const active = activeScreen === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setActiveScreen(item.key)}
                  style={({ pressed }) => [
                    styles.sidebarItem,
                    {
                      backgroundColor: active
                        ? colors.glassPillActive
                        : pressed
                          ? colors.surfaceElevated
                          : 'transparent',
                      borderColor: active ? colors.glassBorder : 'transparent',
                    },
                  ]}
                >
                  <View style={styles.sidebarItemLeft}>
                    <Text style={styles.navEmoji}>{item.icon}</Text>
                    <Text
                      style={[
                        styles.sidebarItemText,
                        { color: active ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </View>
                  {item.badge !== undefined && (
                    <View style={[styles.badge, { backgroundColor: colors.warningSoft }]}>
                      <Text style={[styles.badgeText, { color: colors.warning }]}>
                        {item.badge}
                      </Text>
                    </View>
                  )}
                </Pressable>
              );
            })}

          </View>

          <View style={styles.sidebarFooter}>
            <Pressable
              onPress={handleSyncPillPress}
              style={({ pressed }) => [
                styles.syncPill,
                {
                  backgroundColor: syncMeta.bg,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <View style={[styles.syncDot, { backgroundColor: syncMeta.dot }]} />
              <Text style={[styles.syncText, { color: colors.text }]}>{syncMeta.label}</Text>
              <Pressable
                onPress={onOpenSettingsModal}
                hitSlop={8}
              >
                <Text style={[styles.syncGear, { color: colors.textMuted }]}>⚙️</Text>
              </Pressable>
            </Pressable>

            <View style={styles.footerRow}>
              <Pressable
                onPress={openOnboardingGuide}
                style={({ pressed }) => [
                  styles.smallBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text numberOfLines={1} style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                  📖 Yönergeler
                </Text>
              </Pressable>

              <Pressable
                onPress={toggleTheme}
                style={({ pressed }) => [
                  styles.smallBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text numberOfLines={1} style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                  {themeMode === 'dark' ? '☀️ Açık' : '🌙 Koyu'}
                </Text>
              </Pressable>
            </View>

            {pinCode && (
              <Pressable
                onPress={lockApp}
                style={({ pressed }) => [
                  styles.lockFullBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                  🔒 Uygulamayı Kilitle
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Main Desktop Workspace */}
        <View style={styles.desktopMain}>{children}</View>
      </View>
    );
  }

  // Mobile Layout (iOS 27 Liquid Glass)
  return (
    <View style={[styles.rootMobile, { backgroundColor: colors.bg }]}>
      <View
        style={[
          styles.mobileHeader,
          getLiquidGlassStyle(themeMode),
          {
            paddingTop: topInset + 10,
            paddingLeft: Math.max(14, insets.left),
            paddingRight: Math.max(14, insets.right),
            backgroundColor: colors.glassBg,
            borderBottomColor: colors.glassBorder,
          },
        ]}
      >
        <View style={styles.mobileBrand}>
          <Image
            source={themeMode === 'dark' ? logoDarkSource : logoLightSource}
            style={styles.mobileWordmark}
            resizeMode="contain"
            accessibilityLabel="Rasyo"
          />
          <Text numberOfLines={1} style={[styles.mobileBrandSub, { color: colors.textMuted }]}>
            {activeScreen === 'hub'
              ? 'Genel Özet Ekranı'
              : activeScreen === 'installments'
                ? 'Taksit & Ödemeler'
                : activeScreen === 'cards'
                  ? 'Kartlarım & Kredilerim'
                  : activeScreen === 'portfolio'
                    ? 'Portföy & Yatırımlar'
                    : 'Gelir Yönetimi & Net Denge'}
          </Text>
        </View>

        <View style={styles.mobileHeaderActions}>
          <Pressable
            onPress={handleSyncPillPress}
            style={[
              styles.mobileSyncChip,
              { backgroundColor: syncMeta.bg, borderWidth: 1, borderColor: colors.glassBorder },
            ]}
          >
            <View style={[styles.syncDot, { backgroundColor: syncMeta.dot }]} />
            <Text style={[styles.mobileSyncText, { color: colors.text }]}>
              {syncMeta.shortLabel}
            </Text>
          </Pressable>

          <Pressable
            onPress={onOpenSettingsModal}
            style={[
              styles.iconCircleBtn,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.glassBorder },
            ]}
          >
            <Text style={styles.iconBtnEmoji}>⚙️</Text>
          </Pressable>

          <Pressable
            onPress={openOnboardingGuide}
            style={[
              styles.iconCircleBtn,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.glassBorder },
            ]}
          >
            <Text style={styles.iconBtnEmoji}>📖</Text>
          </Pressable>

          <Pressable
            onPress={toggleTheme}
            style={[
              styles.iconCircleBtn,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.glassBorder },
            ]}
          >
            <Text style={styles.iconBtnEmoji}>{themeMode === 'dark' ? '☀️' : '🌙'}</Text>
          </Pressable>

          {pinCode && (
            <Pressable
              onPress={lockApp}
              style={[
                styles.iconCircleBtn,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.glassBorder },
              ]}
            >
              <Text style={styles.iconBtnEmoji}>🔒</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.mobileContent}>{children}</View>

      {/* Mobile Floating iOS 27 Liquid Glass Pill Dock */}
      <View
        style={[
          styles.floatingDockWrap,
          {
            paddingBottom: Math.max(bottomInset - 6, 8),
            paddingLeft: Math.max(10, insets.left),
            paddingRight: Math.max(10, insets.right),
          },
        ]}
      >
        <View
          style={[
            styles.bottomBar,
            getLiquidGlassStyle(themeMode, true),
            {
              backgroundColor: colors.glassBg,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          <Pressable
            onPress={() => setActiveScreen('hub')}
            style={[
              styles.bottomTab,
              activeScreen === 'hub' && { backgroundColor: colors.glassPillActive },
            ]}
          >
            <Text style={styles.bottomTabIcon}>🏠</Text>
            <Text
              numberOfLines={1}
              style={[
                styles.bottomTabLabel,
                { color: activeScreen === 'hub' ? colors.primary : colors.textMuted },
              ]}
            >
              Özet
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveScreen('installments')}
            style={[
              styles.bottomTab,
              activeScreen === 'installments' && { backgroundColor: colors.glassPillActive },
            ]}
          >
            <View style={styles.tabIconWrap}>
              <Text style={styles.bottomTabIcon}>💳</Text>
              {monthlySummary.unpaidCount > 0 && (
                <View style={[styles.mobileBadge, { backgroundColor: colors.warning }]}>
                  <Text style={styles.mobileBadgeText}>{monthlySummary.unpaidCount}</Text>
                </View>
              )}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.bottomTabLabel,
                { color: activeScreen === 'installments' ? colors.primary : colors.textMuted },
              ]}
            >
              Taksitler
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveScreen('cards')}
            style={[
              styles.bottomTab,
              activeScreen === 'cards' && { backgroundColor: colors.glassPillActive },
            ]}
          >
            <Text style={styles.bottomTabIcon}>🏦</Text>
            <Text
              numberOfLines={1}
              style={[
                styles.bottomTabLabel,
                { color: activeScreen === 'cards' ? colors.primary : colors.textMuted },
              ]}
            >
              Kartlarım
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveScreen('incomes')}
            style={[
              styles.bottomTab,
              activeScreen === 'incomes' && { backgroundColor: colors.glassPillActive },
            ]}
          >
            <Text style={styles.bottomTabIcon}>💰</Text>
            <Text
              numberOfLines={1}
              style={[
                styles.bottomTabLabel,
                { color: activeScreen === 'incomes' ? colors.primary : colors.textMuted },
              ]}
            >
              Gelirler
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveScreen('portfolio')}
            style={[
              styles.bottomTab,
              activeScreen === 'portfolio' && { backgroundColor: colors.glassPillActive },
            ]}
          >
            <View style={styles.tabIconWrap}>
              <Text style={styles.bottomTabIcon}>📈</Text>
              {portfolioSummary.holdingsCount > 0 && (
                <View style={[styles.mobileBadge, { backgroundColor: colors.primary }]}>
                  <Text style={styles.mobileBadgeText}>
                    {portfolioSummary.holdingsCount}
                  </Text>
                </View>
              )}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.bottomTabLabel,
                { color: activeScreen === 'portfolio' ? colors.primary : colors.textMuted },
              ]}
            >
              Portföy
            </Text>
          </Pressable>

          <Pressable
            onPress={onOpenAddModal}
            style={({ pressed }) => [
              styles.mobileAddBtn,
              { backgroundColor: colors.primary, opacity: pressed ? 0.88 : 1 },
            ]}
          >
            <Text numberOfLines={1} style={styles.mobileAddBtnText}>+ Ekle</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 268,
    margin: 12,
    marginRight: 0,
    borderWidth: 1,
    borderRadius: 26,
    padding: 18,
    justifyContent: 'space-between',
  },
  brandBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 18,
  },
  brandWordmark: {
    width: 106,
    height: 32,
  },
  mobileWordmark: {
    width: 86,
    height: 26,
  },
  brandVersionBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  brandSub: {
    fontSize: 11,
    fontWeight: '800',
  },
  primaryCta: {
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginBottom: 20,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  navList: {
    flex: 1,
    gap: 6,
  },
  sidebarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  sidebarItemDisabled: {
    opacity: 0.65,
    borderStyle: 'dashed',
  },
  sidebarItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  navEmoji: {
    fontSize: 16,
  },
  sidebarItemText: {
    fontSize: 14,
    fontWeight: '600',
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sidebarFooter: {
    gap: 8,
    paddingTop: 14,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 10,
    gap: 8,
  },
  syncDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  syncText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  syncGear: {
    fontSize: 14,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  lockFullBtn: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  desktopMain: {
    flex: 1,
  },
  rootMobile: {
    flex: 1,
  },
  mobileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  mobileBrand: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    flexShrink: 1,
  },
  mobileBrandSub: {
    fontSize: 11,
    fontWeight: '500',
  },
  mobileHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mobileSyncChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  mobileSyncText: {
    fontSize: 12,
    fontWeight: '700',
  },
  iconCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnEmoji: {
    fontSize: 15,
  },
  mobileContent: {
    flex: 1,
  },
  floatingDockWrap: {
    paddingTop: 6,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    paddingHorizontal: 7,
    borderRadius: 30,
    borderWidth: 1,
  },
  bottomTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 6,
    borderRadius: 20,
  },
  tabIconWrap: {
    position: 'relative',
  },
  bottomTabIcon: {
    fontSize: 18,
  },
  bottomTabLabel: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  mobileBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  mobileBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  mobileAddBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
    marginLeft: 4,
  },
  mobileAddBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
