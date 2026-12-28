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
import { NavIcon, NavIconName } from './NavIcons';
import { SpringPressable } from './MotionPrimitives';
import { WebMotionBox } from './WebMotionBox';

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
  const isNativePhone = !isDesktop;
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
        shortLabel: isNativePhone ? '💾 Yerel' : '💾 Yerel Kayıt',
        dot: colors.warning,
        bg: colors.warningSoft,
        saveOnTap: false,
      };
    }
    if (supabaseStatus === 'syncing') {
      return {
        label: '🔄 Buluta kaydediliyor...',
        shortLabel: isNativePhone ? '🔄 Kayıt' : '🔄 Kaydediliyor...',
        dot: colors.accent,
        bg: colors.accentSoft,
        saveOnTap: false,
      };
    }
    if (supabaseStatus === 'error') {
      return {
        label: '⚠️ Kaydedilemedi • Tekrar Dene',
        shortLabel: isNativePhone ? '⚠️ Hata' : '⚠️ Tekrar Dene',
        dot: colors.danger,
        bg: colors.dangerSoft,
        saveOnTap: true,
      };
    }
    if (hasPendingCloudSync || pendingChangeCount > 0) {
      return {
        label: '💾 Yerel Kayıt • Buluta Kaydet',
        shortLabel: isNativePhone ? '💾 Kaydet' : '💾 Buluta Kaydet',
        dot: colors.warning,
        bg: colors.warningSoft,
        saveOnTap: true,
      };
    }
    return {
      label: '☁️ Yedekleme Açık',
      shortLabel: isNativePhone ? '☁️ Bulut' : '☁️ Yedekleme Açık',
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

  const navItems: { key: ActiveScreen; icon: NavIconName; label: string; badge?: number }[] = [
    { key: 'hub', icon: 'overview', label: 'Genel Özet' },
    {
      key: 'installments',
      icon: 'installments',
      label: 'Taksit ve Ödemeler',
      badge: monthlySummary.unpaidCount > 0 ? monthlySummary.unpaidCount : undefined,
    },
    { key: 'cards', icon: 'cards', label: 'Kartlar ve Krediler' },
    { key: 'incomes', icon: 'incomes', label: 'Gelir ve Denge' },
    {
      key: 'portfolio',
      icon: 'portfolio',
      label: 'Portföy',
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
              accessibilityLabel="Akçera"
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
              {
                backgroundColor: colors.primary,
                opacity: pressed ? 0.88 : 1,
                flexDirection: 'row',
                justifyContent: 'center',
                gap: 8,
              },
            ]}
          >
            <NavIcon name="plus" size={16} color={colors.primaryText} strokeWidth={2} />
            <Text style={[styles.primaryCtaText, { color: colors.primaryText }]}>
              Yeni Ödeme Ekle
            </Text>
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
                      borderColor: active ? colors.border : 'transparent',
                    },
                  ]}
                >
                  <View style={styles.sidebarItemLeft}>
                    <NavIcon
                      name={item.icon}
                      size={17}
                      color={active ? colors.primary : colors.textMuted}
                    />
                    <Text
                      style={[
                        styles.sidebarItemText,
                        {
                          color: active ? colors.text : colors.textSecondary,
                          fontWeight: active ? '700' : '500',
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </View>
                  {item.badge !== undefined && (
                    <View style={[styles.badge, { backgroundColor: colors.surfaceElevated }]}>
                      <Text style={[styles.badgeText, { color: colors.textSecondary }]}>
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
                <NavIcon name="settings" size={15} color={colors.textMuted} />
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
                    flexDirection: 'row',
                    justifyContent: 'center',
                    gap: 6,
                  },
                ]}
              >
                <NavIcon name="book" size={14} color={colors.textSecondary} />
                <Text numberOfLines={1} style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                  Rehber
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
                    flexDirection: 'row',
                    justifyContent: 'center',
                    gap: 6,
                  },
                ]}
              >
                <NavIcon
                  name={themeMode === 'dark' ? 'sun' : 'moon'}
                  size={14}
                  color={colors.textSecondary}
                />
                <Text numberOfLines={1} style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                  {themeMode === 'dark' ? 'Açık' : 'Koyu'}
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
                    flexDirection: 'row',
                    justifyContent: 'center',
                    gap: 6,
                  },
                ]}
              >
                <NavIcon name="lock" size={14} color={colors.textSecondary} />
                <Text style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                  Uygulamayı Kilitle
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Main Desktop Workspace */}
        <View style={styles.desktopMain}>
          <WebMotionBox
            transitionKey={activeScreen}
            yOffset={6}
            style={styles.desktopMainInner}
          >
            {children}
          </WebMotionBox>
        </View>
      </View>
    );
  }

  const mobileBrandLabel = isNativePhone
    ? activeScreen === 'hub'
      ? 'Genel Özet'
      : activeScreen === 'installments'
        ? 'Taksit & Ödemeler'
        : activeScreen === 'cards'
          ? 'Kartlarım & Krediler'
          : activeScreen === 'portfolio'
            ? 'Portföy'
            : 'Gelir & Denge'
    : activeScreen === 'hub'
      ? 'Genel Özet Ekranı'
      : activeScreen === 'installments'
        ? 'Taksit & Ödemeler'
        : activeScreen === 'cards'
          ? 'Kartlarım & Kredilerim'
          : activeScreen === 'portfolio'
            ? 'Portföy & Yatırımlar'
            : 'Gelir Yönetimi & Net Denge';

  // Mobile Layout (iOS 27 Liquid Glass on Web; Floating Opaque 5-Tab Bar on Native Phone)
  return (
    <View style={[styles.rootMobile, { backgroundColor: colors.bg }]}>
      <View
        style={[
          styles.mobileHeader,
          getLiquidGlassStyle(themeMode),
          {
            paddingTop: topInset + 10,
            paddingLeft: Math.max(isNativePhone ? 12 : 14, insets.left),
            paddingRight: Math.max(isNativePhone ? 12 : 14, insets.right),
            backgroundColor: colors.glassBg,
            borderBottomColor: colors.glassBorder,
          },
        ]}
      >
        <View style={[styles.mobileBrand, isNativePhone && styles.mobileBrandNative]}>
          <Image
            source={themeMode === 'dark' ? logoDarkSource : logoLightSource}
            style={isNativePhone ? styles.mobileWordmarkNative : styles.mobileWordmark}
            resizeMode="contain"
            accessibilityLabel="Akçera"
          />
          <Text numberOfLines={1} style={[styles.mobileBrandSub, { color: colors.textMuted }]}>
            {mobileBrandLabel}
          </Text>
        </View>

        <View
          style={[styles.mobileHeaderActions, isNativePhone && styles.mobileHeaderActionsNative]}
        >
          <Pressable
            onPress={handleSyncPillPress}
            style={[
              styles.mobileSyncChip,
              isNativePhone && styles.mobileSyncChipNative,
              { backgroundColor: syncMeta.bg, borderWidth: 1, borderColor: colors.glassBorder },
            ]}
          >
            <View style={[styles.syncDot, { backgroundColor: syncMeta.dot }]} />
            <Text
              numberOfLines={1}
              style={[
                styles.mobileSyncText,
                isNativePhone && styles.mobileSyncTextNative,
                { color: colors.text },
              ]}
            >
              {syncMeta.shortLabel}
            </Text>
          </Pressable>

          <Pressable
            onPress={onOpenSettingsModal}
            style={[
              styles.iconCircleBtn,
              isNativePhone && styles.iconCircleBtnNative,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.glassBorder },
            ]}
          >
            <NavIcon name="settings" size={16} color={colors.textSecondary} />
          </Pressable>

          <Pressable
            onPress={openOnboardingGuide}
            style={[
              styles.iconCircleBtn,
              isNativePhone && styles.iconCircleBtnNative,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.glassBorder },
            ]}
          >
            <NavIcon name="book" size={16} color={colors.textSecondary} />
          </Pressable>

          <Pressable
            onPress={toggleTheme}
            style={[
              styles.iconCircleBtn,
              isNativePhone && styles.iconCircleBtnNative,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.glassBorder },
            ]}
          >
            <NavIcon
              name={themeMode === 'dark' ? 'sun' : 'moon'}
              size={16}
              color={colors.textSecondary}
            />
          </Pressable>

          {pinCode && (
            <Pressable
              onPress={lockApp}
              style={[
                styles.iconCircleBtn,
                isNativePhone && styles.iconCircleBtnNative,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.glassBorder },
              ]}
            >
              <NavIcon name="lock" size={15} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.mobileContent}>
        <WebMotionBox
          transitionKey={activeScreen}
          yOffset={6}
          style={styles.desktopMainInner}
        >
          {children}
        </WebMotionBox>
      </View>

      {isNativePhone ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.floatingDockWrapNative,
            {
              bottom: Math.max(insets.bottom, Platform.OS === 'web' ? 12 : 10),
              left: Math.max(12, insets.left + 4),
              right: Math.max(12, insets.right + 4),
            },
          ]}
        >
          <View
            style={[
              styles.bottomBarNative,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderStrong,
                shadowOpacity: themeMode === 'dark' ? 0.45 : 0.12,
              },
            ]}
          >
            <SpringPressable
              onPress={() => setActiveScreen('installments')}
              style={[
                styles.bottomTabNative,
                activeScreen === 'installments' && { backgroundColor: colors.primarySoft },
              ]}
            >
              <View style={styles.tabIconWrap}>
                <NavIcon
                  name="installments"
                  size={19}
                  color={activeScreen === 'installments' ? colors.primary : colors.textMuted}
                />
                {monthlySummary.unpaidCount > 0 && (
                  <View style={[styles.mobileBadge, { backgroundColor: colors.warning }]}>
                    <Text style={styles.mobileBadgeText}>{monthlySummary.unpaidCount}</Text>
                  </View>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.bottomTabLabelNative,
                  { color: activeScreen === 'installments' ? colors.primary : colors.textMuted },
                ]}
              >
                Taksitler
              </Text>
            </SpringPressable>

            <SpringPressable
              onPress={() => setActiveScreen('cards')}
              style={[
                styles.bottomTabNative,
                activeScreen === 'cards' && { backgroundColor: colors.primarySoft },
              ]}
            >
              <NavIcon
                name="cards"
                size={19}
                color={activeScreen === 'cards' ? colors.primary : colors.textMuted}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.bottomTabLabelNative,
                  { color: activeScreen === 'cards' ? colors.primary : colors.textMuted },
                ]}
              >
                Kartlar
              </Text>
            </SpringPressable>

            <SpringPressable
              onPress={() => setActiveScreen('hub')}
              style={[
                styles.bottomTabCenterNative,
                {
                  backgroundColor: activeScreen === 'hub' ? colors.primary : colors.primarySoft,
                  borderColor: colors.primary,
                },
              ]}
            >
              <NavIcon
                name="overview"
                size={19}
                color={activeScreen === 'hub' ? colors.primaryText : colors.primary}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.bottomTabCenterLabelNative,
                  { color: activeScreen === 'hub' ? colors.primaryText : colors.primary },
                ]}
              >
                Özet
              </Text>
            </SpringPressable>

            <SpringPressable
              onPress={() => setActiveScreen('incomes')}
              style={[
                styles.bottomTabNative,
                activeScreen === 'incomes' && { backgroundColor: colors.primarySoft },
              ]}
            >
              <NavIcon
                name="incomes"
                size={19}
                color={activeScreen === 'incomes' ? colors.primary : colors.textMuted}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.bottomTabLabelNative,
                  { color: activeScreen === 'incomes' ? colors.primary : colors.textMuted },
                ]}
              >
                Gelirler
              </Text>
            </SpringPressable>

            <SpringPressable
              onPress={() => setActiveScreen('portfolio')}
              style={[
                styles.bottomTabNative,
                activeScreen === 'portfolio' && { backgroundColor: colors.primarySoft },
              ]}
            >
              <View style={styles.tabIconWrap}>
                <NavIcon
                  name="portfolio"
                  size={19}
                  color={activeScreen === 'portfolio' ? colors.primary : colors.textMuted}
                />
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
                  styles.bottomTabLabelNative,
                  { color: activeScreen === 'portfolio' ? colors.primary : colors.textMuted },
                ]}
              >
                Portföy
              </Text>
            </SpringPressable>
          </View>
        </View>
      ) : (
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
                Kartlar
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
      )}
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
    width: 132,
    height: 43,
  },
  mobileWordmark: {
    width: 108,
    height: 35,
  },
  mobileWordmarkNative: {
    width: 86,
    height: 28,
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
  mobileBrandNative: {
    flex: 1,
    minWidth: 0,
    marginRight: 6,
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
  mobileHeaderActionsNative: {
    gap: 5,
    flexShrink: 0,
  },
  mobileSyncChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  mobileSyncChipNative: {
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  mobileSyncText: {
    fontSize: 12,
    fontWeight: '700',
  },
  mobileSyncTextNative: {
    fontSize: 11,
  },
  iconCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleBtnNative: {
    width: 30,
    height: 30,
  },
  iconBtnEmoji: {
    fontSize: 15,
  },
  iconBtnEmojiNative: {
    fontSize: 13,
  },
  mobileContent: {
    flex: 1,
  },
  floatingDockWrapNative: {
    position: 'absolute',
    zIndex: 50,
  },
  bottomBarNative: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
    gap: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 16,
    elevation: 12,
  },
  bottomTabNative: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 7,
    borderRadius: 999,
  },
  bottomTabIconNative: {
    fontSize: 20,
  },
  bottomTabLabelNative: {
    fontSize: 10.5,
    fontWeight: '700',
    marginTop: 2,
  },
  bottomTabCenterNative: {
    flex: 1.15,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  bottomTabCenterIconNative: {
    fontSize: 22,
  },
  bottomTabCenterLabelNative: {
    fontSize: 11.5,
    fontWeight: '800',
    marginTop: 2,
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
  desktopMainInner: {
    flex: 1,
    minHeight: 0,
    width: '100%',
  },
});
