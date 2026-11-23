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
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';
import { ActiveScreen } from '../types/finance';

const appAvatarSource = require('../../assets/icon.png');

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
    monthlySummary,
    portfolioSummary,
    pinCode,
    lockApp,
  } = useFinance();

  const colors = getThemeColors(themeMode);

  const syncMeta = (() => {
    if (supabaseUser && hasPendingCloudSync) {
      return {
        label: '📴 Çevrimdışı (Bekleyen)',
        shortLabel: '📴 Bekleyen',
        dot: colors.warning,
        bg: colors.warningSoft,
      };
    }
    switch (supabaseStatus) {
      case 'synced':
        return {
          label: '☁️ Bulut Aktif',
          shortLabel: '☁️ Bulut',
          dot: colors.success,
          bg: colors.successSoft,
        };
      case 'syncing':
        return {
          label: '🔄 Eşitleniyor...',
          shortLabel: '🔄 Eşitleniyor',
          dot: colors.accent,
          bg: colors.accentSoft,
        };
      case 'error':
        return {
          label: '⚠️ Senkron Hatası',
          shortLabel: '⚠️ Hata',
          dot: colors.danger,
          bg: colors.dangerSoft,
        };
      default:
        return {
          label: '💾 Yerel Mod',
          shortLabel: '💾 Yerel',
          dot: colors.warning,
          bg: colors.warningSoft,
        };
    }
  })();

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
        {/* Desktop Sidebar */}
        <View
          style={[
            styles.sidebar,
            {
              backgroundColor: colors.surface,
              borderRightColor: colors.border,
            },
          ]}
        >
          <View style={styles.brandBlock}>
            <Image source={appAvatarSource} style={styles.brandAvatar} />
            <View>
              <Text style={[styles.brandTitle, { color: colors.text }]}>Finansal Tablo</Text>
              <Text style={[styles.brandSub, { color: colors.textMuted }]}>✨ Kişisel Finans SuperApp&apos;i</Text>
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
                        ? colors.primarySoft
                        : pressed
                          ? colors.surfaceElevated
                          : 'transparent',
                      borderColor: active ? colors.primary : 'transparent',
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
              onPress={onOpenSettingsModal}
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
              <Text style={[styles.syncGear, { color: colors.textMuted }]}>⚙️</Text>
            </Pressable>

            <View style={styles.footerRow}>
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
                <Text style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                  {themeMode === 'dark' ? '☀️ Açık' : '🌙 Koyu'}
                </Text>
              </Pressable>

              {pinCode && (
                <Pressable
                  onPress={lockApp}
                  style={({ pressed }) => [
                    styles.smallBtn,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                    🔒 Kilitle
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>

        {/* Main Desktop Workspace */}
        <View style={styles.desktopMain}>{children}</View>
      </View>
    );
  }

  // Mobile Layout
  return (
    <View style={[styles.rootMobile, { backgroundColor: colors.bg }]}>
      <View
        style={[
          styles.mobileHeader,
          {
            paddingTop: topInset + 10,
            paddingLeft: Math.max(14, insets.left),
            paddingRight: Math.max(14, insets.right),
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={styles.mobileBrand}>
          <Image source={appAvatarSource} style={styles.mobileAvatar} />
          <View>
            <Text style={[styles.mobileBrandTitle, { color: colors.text }]}>
              Finansal Tablo
            </Text>
            <Text style={[styles.mobileBrandSub, { color: colors.textMuted }]}>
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
        </View>

        <View style={styles.mobileHeaderActions}>
          <Pressable
            onPress={onOpenSettingsModal}
            style={[styles.mobileSyncChip, { backgroundColor: syncMeta.bg }]}
          >
            <View style={[styles.syncDot, { backgroundColor: syncMeta.dot }]} />
            <Text style={[styles.mobileSyncText, { color: colors.text }]}>
              {syncMeta.shortLabel}
            </Text>
          </Pressable>

          <Pressable
            onPress={toggleTheme}
            style={[
              styles.iconCircleBtn,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Text style={styles.iconBtnEmoji}>{themeMode === 'dark' ? '☀️' : '🌙'}</Text>
          </Pressable>

          {pinCode && (
            <Pressable
              onPress={lockApp}
              style={[
                styles.iconCircleBtn,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <Text style={styles.iconBtnEmoji}>🔒</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View style={styles.mobileContent}>{children}</View>

      {/* Mobile Bottom Tab Bar */}
      <View
        style={[
          styles.bottomBar,
          {
            paddingBottom: bottomInset,
            paddingLeft: Math.max(6, insets.left),
            paddingRight: Math.max(6, insets.right),
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Pressable
          onPress={() => setActiveScreen('hub')}
          style={styles.bottomTab}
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
          style={styles.bottomTab}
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
          style={styles.bottomTab}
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
          style={styles.bottomTab}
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
          style={styles.bottomTab}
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
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 268,
    borderRightWidth: 1,
    padding: 20,
    justifyContent: 'space-between',
  },
  brandBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
  },
  brandAvatar: {
    width: 44,
    height: 44,
    borderRadius: 11,
  },
  mobileAvatar: {
    width: 34,
    height: 34,
    borderRadius: 9,
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  brandSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  primaryCta: {
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: 'center',
    marginBottom: 22,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  navList: {
    flex: 1,
    gap: 8,
  },
  sidebarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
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
    gap: 10,
    paddingTop: 14,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 12,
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
    borderRadius: 10,
    paddingVertical: 9,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mobileBrandTitle: {
    fontSize: 16,
    fontWeight: '800',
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
    borderRadius: 10,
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
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 6,
    borderTopWidth: 1,
  },
  bottomTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: 4,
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
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    marginLeft: 4,
  },
  mobileAddBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
