import React, { useState } from 'react';
import { Image, ImageSourcePropType, StyleSheet, View } from 'react-native';
import Svg, { Path, Polygon, Rect } from 'react-native-svg';
import {
  BankKey,
  CardAccount,
  CardNetwork,
  extractCleanDomain,
  inferBankKeyFromName,
  inferCardNetworkFromNameOrNumber,
} from '../types/finance';

const TROY_LOGO_ASSET: ImageSourcePropType = require('../../assets/networks/troy.png');

const VISA_WORDMARK_PATH =
  'm651.19.5c-70.93,0-134.32,36.77-134.32,104.69,0,77.9,112.42,83.28,112.42,122.42,0,16.48-18.88,31.23-51.14,31.23-45.77,0-79.98-20.61-79.98-20.61l-14.64,68.55s39.41,17.41,91.73,17.41c77.55,0,138.58-38.57,138.58-107.66,0-82.32-112.89-87.54-112.89-123.86,0-12.91,15.5-27.05,47.66-27.05,36.29,0,65.89,14.99,65.89,14.99l14.33-66.2S696.61.5,651.18.5h0ZM2.22,5.5L.5,15.49s29.84,5.46,56.72,16.36c34.61,12.49,37.07,19.77,42.9,42.35l63.51,244.83h85.14L379.93,5.5h-84.94l-84.28,213.17-34.39-180.7c-3.15-20.68-19.13-32.48-38.68-32.48,0,0-135.41,0-135.41,0Zm411.87,0l-66.63,313.53h81L494.85,5.5h-80.76Zm451.76,0c-19.53,0-29.88,10.46-37.47,28.73l-118.67,284.8h84.94l16.43-47.47h103.48l9.99,47.47h74.95L934.12,5.5h-68.27Zm11.05,84.71l25.18,117.65h-67.45l42.28-117.65h0Z';

const MASTERCARD_WORDMARK_PATH =
  'M181.1,774.3v-51.5c0-19.7-12-32.6-32.6-32.6c-10.3,0-21.5,3.4-29.2,14.6c-6-9.4-14.6-14.6-27.5-14.6c-8.6,0-17.2,2.6-24,12v-10.3h-18v82.4h18v-45.5c0-14.6,7.7-21.5,19.7-21.5s18,7.7,18,21.5v45.5h18v-45.5c0-14.6,8.6-21.5,19.7-21.5c12,0,18,7.7,18,21.5v45.5H181.1z M448.1,691.9h-29.2V667h-18v24.9h-16.3v16.3h16.3v37.8c0,18.9,7.7,30,28.3,30c7.7,0,16.3-2.6,22.3-6l-5.2-15.5c-5.2,3.4-11.2,4.3-15.5,4.3c-8.6,0-12-5.2-12-13.7v-36.9h29.2V691.9z M600.9,690.1c-10.3,0-17.2,5.2-21.5,12v-10.3h-18v82.4h18v-46.4c0-13.7,6-21.5,17.2-21.5c3.4,0,7.7,0.9,11.2,1.7l5.2-17.2C609.4,690.1,604.3,690.1,600.9,690.1L600.9,690.1z M370,698.7c-8.6-6-20.6-8.6-33.5-8.6c-20.6,0-34.3,10.3-34.3,26.6c0,13.7,10.3,21.5,28.3,24l8.6,0.9c9.4,1.7,14.6,4.3,14.6,8.6c0,6-6.9,10.3-18.9,10.3c-12,0-21.5-4.3-27.5-8.6l-8.6,13.7c9.4,6.9,22.3,10.3,35.2,10.3c24,0,37.8-11.2,37.8-26.6c0-14.6-11.2-22.3-28.3-24.9l-8.6-0.9c-7.7-0.9-13.7-2.6-13.7-7.7c0-6,6-9.4,15.5-9.4c10.3,0,20.6,4.3,25.8,6.9L370,698.7L370,698.7z M848.9,690.1c-10.3,0-17.2,5.2-21.5,12v-10.3h-18v82.4h18v-46.4c0-13.7,6-21.5,17.2-21.5c3.4,0,7.7,0.9,11.2,1.7L861,691C857.5,690.1,852.4,690.1,848.9,690.1L848.9,690.1z M618.9,733.1c0,24.9,17.2,42.9,43.8,42.9c12,0,20.6-2.6,29.2-9.4l-8.6-14.6c-6.9,5.2-13.7,7.7-21.5,7.7c-14.6,0-24.9-10.3-24.9-26.6c0-15.5,10.3-25.8,24.9-26.6c7.7,0,14.6,2.6,21.5,7.7l8.6-14.6c-8.6-6.9-17.2-9.4-29.2-9.4C636.1,690.1,618.9,708.2,618.9,733.1L618.9,733.1L618.9,733.1z M785.4,733.1v-41.2h-18v10.3c-6-7.7-14.6-12-25.8-12c-23.2,0-41.2,18-41.2,42.9c0,24.9,18,42.9,41.2,42.9c12,0,20.6-4.3,25.8-12v10.3h18V733.1L785.4,733.1z M719.3,733.1c0-14.6,9.4-26.6,24.9-26.6c14.6,0,24.9,11.2,24.9,26.6c0,14.6-10.3,26.6-24.9,26.6C728.8,758.8,719.3,747.6,719.3,733.1L719.3,733.1z M503.9,690.1c-24,0-41.2,17.2-41.2,42.9c0,25.8,17.2,42.9,42.1,42.9c12,0,24-3.4,33.5-11.2l-8.6-12.9c-6.9,5.2-15.5,8.6-24,8.6c-11.2,0-22.3-5.2-24.9-19.7h60.9c0-2.6,0-4.3,0-6.9C542.5,707.3,527,690.1,503.9,690.1L503.9,690.1L503.9,690.1z M503.9,705.6c11.2,0,18.9,6.9,20.6,19.7h-42.9C483.3,714.2,491,705.6,503.9,705.6L503.9,705.6z M951.1,733.1v-73.8h-18v42.9c-6-7.7-14.6-12-25.8-12c-23.2,0-41.2,18-41.2,42.9c0,24.9,18,42.9,41.2,42.9c12,0,20.6-4.3,25.8-12v10.3h18V733.1L951.1,733.1z M885,733.1c0-14.6,9.4-26.6,24.9-26.6c14.6,0,24.9,11.2,24.9,26.6c0,14.6-10.3,26.6-24.9,26.6C894.4,758.8,885,747.6,885,733.1L885,733.1z M282.4,733.1v-41.2h-18v10.3c-6-7.7-14.6-12-25.8-12c-23.2,0-41.2,18-41.2,42.9c0,24.9,18,42.9,41.2,42.9c12,0,20.6-4.3,25.8-12v10.3h18V733.1L282.4,733.1z M215.5,733.1c0-14.6,9.4-26.6,24.9-26.6c14.6,0,24.9,11.2,24.9,26.6c0,14.6-10.3,26.6-24.9,26.6C224.9,758.8,215.5,747.6,215.5,733.1z';

const BANK_LOGO_ASSETS: Partial<Record<BankKey, ImageSourcePropType>> = {
  qnb: require('../../assets/banks/qnb.png'),
  isbank: require('../../assets/banks/isbank.png'),
  akbank: require('../../assets/banks/akbank.png'),
  ziraat: require('../../assets/banks/ziraat.png'),
  garanti: require('../../assets/banks/garanti.png'),
  yapikredi: require('../../assets/banks/yapikredi.png'),
  enpara: require('../../assets/banks/enpara.png'),
  denizbank: require('../../assets/banks/denizbank.png'),
  halkbank: require('../../assets/banks/halkbank.png'),
  vakifbank: require('../../assets/banks/vakifbank.png'),
  ing: require('../../assets/banks/ing.png'),
  teb: require('../../assets/banks/teb.png'),
  kuveytturk: require('../../assets/banks/kuveytturk.png'),
  albaraka: require('../../assets/banks/albaraka.png'),
  turkiyefinans: require('../../assets/banks/turkiyefinans.png'),
  ziraatkatilim: require('../../assets/banks/ziraatkatilim.png'),
  vakifkatilim: require('../../assets/banks/vakifkatilim.png'),
  fibabanka: require('../../assets/banks/fibabanka.png'),
  odeabank: require('../../assets/banks/odeabank.png'),
  sekerbank: require('../../assets/banks/sekerbank.png'),
};

export function getWebsiteFaviconUrl(domain: string, fallback = false): string {
  const clean = extractCleanDomain(domain);
  if (!clean) return '';
  if (fallback) {
    return `https://icons.duckduckgo.com/ip3/${encodeURIComponent(clean)}.ico`;
  }
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=128`;
}

export function resolveCardBranding(
  cardName: string,
  cards: CardAccount[]
): {
  bankKey: BankKey;
  cardNetwork?: CardNetwork;
  customLogoDomain?: string;
  bankWebsite?: string;
} {
  const target = cardName.trim().toLowerCase();
  const matched = cards.find((c) => c.name.trim().toLowerCase() === target);
  if (matched) {
    return {
      bankKey: matched.bankKey ?? inferBankKeyFromName(matched.name),
      cardNetwork: matched.isLoan
        ? undefined
        : matched.cardNetwork ??
          inferCardNetworkFromNameOrNumber(matched.name, matched.cardNumber),
      customLogoDomain: matched.customLogoDomain,
      bankWebsite: matched.bankWebsite,
    };
  }
  return {
    bankKey: inferBankKeyFromName(cardName),
    cardNetwork: inferCardNetworkFromNameOrNumber(cardName),
  };
}

const GenericBankFallbackIcon: React.FC<{ size: number; radius: number }> = ({
  size,
  radius,
}) => (
  <View
    style={[
      styles.fallbackBox,
      { width: size, height: size, borderRadius: radius },
    ]}
  >
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Rect x="0" y="0" width="40" height="40" rx="10" fill="#475569" />
      <Polygon points="20,8 31,15 9,15" fill="#FFFFFF" />
      <Rect x="11.5" y="17" width="3" height="10" rx="1" fill="#E2E8F0" />
      <Rect x="18.5" y="17" width="3" height="10" rx="1" fill="#E2E8F0" />
      <Rect x="25.5" y="17" width="3" height="10" rx="1" fill="#E2E8F0" />
      <Rect x="9" y="29" width="22" height="3" rx="1.5" fill="#FFFFFF" />
    </Svg>
  </View>
);

const RemoteWebsiteLogo: React.FC<{
  domain: string;
  size: number;
  radius: number;
  fallbackAsset?: ImageSourcePropType;
}> = ({ domain, size, radius, fallbackAsset }) => {
  const [stage, setStage] = useState<0 | 1 | 2>(0);

  if (stage === 2) {
    if (fallbackAsset) {
      return (
        <Image
          source={fallbackAsset}
          style={[styles.logoImage, { width: size, height: size, borderRadius: radius }]}
          resizeMode="cover"
        />
      );
    }
    return <GenericBankFallbackIcon size={size} radius={radius} />;
  }

  const uri = getWebsiteFaviconUrl(domain, stage === 1);
  return (
    <View
      style={[
        styles.remoteFrame,
        { width: size, height: size, borderRadius: radius },
      ]}
    >
      <Image
        source={{ uri }}
        onError={() => setStage((s) => (s === 0 ? 1 : 2))}
        style={{
          width: Math.max(16, size - 4),
          height: Math.max(16, size - 4),
          borderRadius: Math.max(4, radius - 2),
        }}
        resizeMode="contain"
      />
    </View>
  );
};

export const BankLogo: React.FC<{
  bankKey: BankKey;
  customLogoDomain?: string;
  size?: number;
}> = ({ bankKey, customLogoDomain, size = 34 }) => {
  const radius = Math.max(6, Math.round(size * 0.24));
  const cleanDomain = customLogoDomain ? extractCleanDomain(customLogoDomain) : '';
  const bundledAsset = BANK_LOGO_ASSETS[bankKey];

  if (cleanDomain) {
    return (
      <RemoteWebsiteLogo
        key={cleanDomain}
        domain={cleanDomain}
        size={size}
        radius={radius}
        fallbackAsset={bundledAsset}
      />
    );
  }

  if (bundledAsset) {
    return (
      <View
        style={[
          styles.logoContainer,
          { width: size, height: size, borderRadius: radius },
        ]}
      >
        <Image
          source={bundledAsset}
          style={{ width: size, height: size, borderRadius: radius }}
          resizeMode="cover"
        />
      </View>
    );
  }

  return <GenericBankFallbackIcon size={size} radius={radius} />;
};

export const CardNetworkBadge: React.FC<{
  network: CardNetwork;
  variant?: 'light' | 'dark';
  compact?: boolean;
}> = ({ network, variant = 'light', compact = false }) => {
  const isDark = variant === 'dark';

  const borderColor = isDark
    ? 'rgba(255, 255, 255, 0.28)'
    : 'rgba(15, 23, 42, 0.14)';

  return (
    <View
      style={[
        styles.networkPill,
        compact && styles.networkPillCompact,
        { borderColor },
      ]}
    >
      {network === 'troy' && (
        <Image
          source={TROY_LOGO_ASSET}
          style={compact ? styles.troyImgCompact : styles.troyImgFull}
          resizeMode="contain"
        />
      )}

      {network === 'mastercard' &&
        (compact ? (
          <Svg width={28} height={17} viewBox="0 0 1000 618">
            <Path fill="#EB001B" d="m308,0a309,309 0 1,0 2,0z" />
            <Path fill="#F79E1B" d="m690,0a309,309 0 1,0 2,0z" />
            <Path fill="#FF5F00" d="m500,66a309,309 0 0,0 0,486 309,309 0 0,0 0-486" />
          </Svg>
        ) : (
          <View style={styles.networkInner}>
            <Svg width={28} height={17} viewBox="0 0 1000 618">
              <Path fill="#EB001B" d="m308,0a309,309 0 1,0 2,0z" />
              <Path fill="#F79E1B" d="m690,0a309,309 0 1,0 2,0z" />
              <Path fill="#FF5F00" d="m500,66a309,309 0 0,0 0,486 309,309 0 0,0 0-486" />
            </Svg>
            <Svg width={82} height={11} viewBox="46 656 908 122">
              <Path fill="#111827" d={MASTERCARD_WORDMARK_PATH} />
            </Svg>
          </View>
        ))}

      {network === 'visa' && (
        <Svg
          width={compact ? 36 : 56}
          height={compact ? 12 : 18}
          viewBox="0 0 1000 324.68"
        >
          <Path fill="#1434CB" d={VISA_WORDMARK_PATH} />
        </Svg>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  logoContainer: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  logoImage: {
    overflow: 'hidden',
  },
  remoteFrame: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
  },
  fallbackBox: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  networkPill: {
    backgroundColor: '#FFFFFF',
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 11,
    height: 36,
    minWidth: 74,
    alignItems: 'center',
    justifyContent: 'center',
  },
  networkPillCompact: {
    borderRadius: 6,
    paddingHorizontal: 7,
    height: 24,
    minWidth: 44,
  },
  networkInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  troyImgCompact: {
    width: 36,
    height: 16,
  },
  troyImgFull: {
    width: 54,
    height: 24,
  },
});
