import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { APP_VERSION } from '../constants/appVersion';
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';

const CONTACT_EMAIL = 'gokberkoner46@gmail.com';

/** Subtle copyright and feedback contact footer displayed at the bottom of every screen. */
export const AppFooter: React.FC = () => {
  const { themeMode } = useFinance();
  const colors = getThemeColors(themeMode);

  const handleOpenMail = () => {
    void Linking.openURL(`mailto:${CONTACT_EMAIL}`);
  };

  return (
    <View style={[styles.footerWrap, { borderTopColor: colors.border }]}>
      <Text style={[styles.copyrightText, { color: colors.textMuted }]}>
        © Copyright by GokberkEren • {APP_VERSION}
      </Text>
      <View style={styles.contactRow}>
        <Text style={[styles.contactLabel, { color: colors.textMuted }]}>
          Görüş ve önerileriniz için iletişim adresimiz:{' '}
        </Text>
        <Pressable
          onPress={handleOpenMail}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <Text style={[styles.emailLink, { color: colors.accent }]}>
            {CONTACT_EMAIL}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  footerWrap: {
    marginTop: 28,
    paddingTop: 16,
    paddingBottom: 10,
    borderTopWidth: 1,
    alignItems: 'center',
    gap: 5,
  },
  copyrightText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  contactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
  },
  contactLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  emailLink: {
    fontSize: 11,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
