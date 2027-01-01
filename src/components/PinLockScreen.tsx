import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { getThemeColors } from '../theme/colors';

const appAvatarSource = require('../../assets/icon.png');

export const PinLockScreen: React.FC = () => {
  const { themeMode, unlockWithPin } = useFinance();
  const colors = getThemeColors(themeMode);

  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleUnlock = () => {
    if (!unlockWithPin(pin)) {
      setError('Hatalı PIN kodu. Lütfen tekrar deneyin.');
      return;
    }
    setError(null);
    setPin('');
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        ]}
      >
        <Image source={appAvatarSource} style={styles.avatar} />

        <Text style={[styles.title, { color: colors.text }]}>Hesap &amp; Kitap Kilitli</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Devam etmek için kişisel PIN kodunu gir
        </Text>

        <TextInput
          value={pin}
          onChangeText={(val) => {
            setPin(val);
            if (error) setError(null);
          }}
          onSubmitEditing={handleUnlock}
          keyboardType="number-pad"
          secureTextEntry
          maxLength={8}
          placeholder="••••"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: error ? colors.danger : colors.border,
              color: colors.text,
            },
          ]}
        />

        {error && <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>}

        <Pressable
          onPress={handleUnlock}
          style={({ pressed }) => [
            styles.btn,
            { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={styles.btnText}>Kilidi Aç</Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 1,
    padding: 26,
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 18,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
  },
  input: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 16,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 6,
    marginTop: 6,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
  },
  btn: {
    width: '100%',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
