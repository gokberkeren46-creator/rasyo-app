import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CardsScreen } from './src/components/CardsScreen';
import { CloudSettingsModal } from './src/components/CloudSettingsModal';
import { HubScreen } from './src/components/HubScreen';
import { IncomeScreen } from './src/components/IncomeScreen';
import { InstallmentsScreen } from './src/components/InstallmentsScreen';
import { PaymentFormModal } from './src/components/PaymentFormModal';
import { PinLockScreen } from './src/components/PinLockScreen';
import { PortfolioScreen } from './src/components/PortfolioScreen';
import { SuperAppLayout } from './src/components/SuperAppLayout';
import { OnboardingGuideModal, WelcomeAuthScreen } from './src/components/WelcomeAuthScreen';
import { FinanceProvider, useFinance } from './src/context/FinanceContext';
import { getThemeColors } from './src/theme/colors';
import { PaymentItem } from './src/types/finance';

const SuperAppShell: React.FC = () => {
  const {
    isHydrated,
    isAuthChecked,
    isLocked,
    activeScreen,
    themeMode,
    supabaseUser,
    isGuestMode,
    hasCompletedOnboarding,
    isOnboardingOpen,
    closeOnboardingGuide,
    exitGuestMode,
  } = useFinance();
  const colors = getThemeColors(themeMode);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Finansal Tablo';
      document.documentElement.style.backgroundColor = colors.bg;
      document.body.style.backgroundColor = colors.bg;
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', colors.bg);
      }
    }
  }, [activeScreen, colors.bg]);

  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<PaymentItem | null>(null);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);

  const handleOpenAddModal = () => {
    setEditingItem(null);
    setPaymentModalVisible(true);
  };

  const handleEditItem = (item: PaymentItem) => {
    setEditingItem(item);
    setPaymentModalVisible(true);
  };

  if (!isHydrated || !isAuthChecked) {
    return (
      <View style={[styles.loadingRoot, { backgroundColor: colors.bg }]}>
        <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Finansal Tablo ve bulut yedeği hazırlanıyor...
        </Text>
      </View>
    );
  }

  if (isLocked) {
    return (
      <View style={styles.flexRoot}>
        <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
        <PinLockScreen />
      </View>
    );
  }

  if (!supabaseUser && !isGuestMode) {
    return (
      <View style={styles.flexRoot}>
        <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
        <WelcomeAuthScreen />
      </View>
    );
  }

  return (
    <View style={styles.flexRoot}>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
      <SuperAppLayout
        onOpenAddModal={handleOpenAddModal}
        onOpenSettingsModal={() => setSettingsModalVisible(true)}
      >
        {activeScreen === 'hub' ? (
          <HubScreen
            onOpenAddModal={handleOpenAddModal}
            onEditItem={handleEditItem}
          />
        ) : activeScreen === 'installments' ? (
          <InstallmentsScreen
            onOpenAddModal={handleOpenAddModal}
            onEditItem={handleEditItem}
          />
        ) : activeScreen === 'incomes' ? (
          <IncomeScreen />
        ) : activeScreen === 'portfolio' ? (
          <PortfolioScreen />
        ) : (
          <CardsScreen />
        )}
      </SuperAppLayout>

      <PaymentFormModal
        visible={paymentModalVisible}
        editingItem={editingItem}
        onClose={() => {
          setPaymentModalVisible(false);
          setEditingItem(null);
        }}
      />

      <CloudSettingsModal
        visible={settingsModalVisible}
        onClose={() => setSettingsModalVisible(false)}
      />

      <OnboardingGuideModal
        visible={!hasCompletedOnboarding || isOnboardingOpen}
        onClose={closeOnboardingGuide}
        onSwitchToAccount={() => {
          closeOnboardingGuide();
          void exitGuestMode();
        }}
      />
    </View>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <FinanceProvider>
        <SuperAppShell />
      </FinanceProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flexRoot: {
    flex: 1,
  },
  loadingRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
