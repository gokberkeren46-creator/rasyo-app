import React from 'react';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

export type NavIconName =
  | 'overview'
  | 'installments'
  | 'cards'
  | 'incomes'
  | 'portfolio'
  | 'history'
  | 'plus'
  | 'settings'
  | 'book'
  | 'sun'
  | 'moon'
  | 'lock'
  | 'arrowRight'
  | 'calendar';

interface NavIconProps {
  name: NavIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/**
 * Crisp 1.5px Swiss-minimalist SVG icon set backed by react-native-svg
 * (renders identically across Web, iOS, and Android).
 */
export const NavIcon: React.FC<NavIconProps> = ({
  name,
  size = 18,
  color = 'currentColor',
  strokeWidth = 1.65,
}) => {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'overview' && (
        <>
          <Rect x="3" y="3" width="7" height="9" rx="1.5" {...common} />
          <Rect x="14" y="3" width="7" height="5" rx="1.5" {...common} />
          <Rect x="14" y="12" width="7" height="9" rx="1.5" {...common} />
          <Rect x="3" y="16" width="7" height="5" rx="1.5" {...common} />
        </>
      )}
      {name === 'installments' && (
        <>
          <Rect x="3" y="5" width="18" height="14" rx="2" {...common} />
          <Line x1="3" y1="10" x2="21" y2="10" {...common} />
          <Line x1="7" y1="15" x2="11" y2="15" {...common} />
        </>
      )}
      {name === 'cards' && (
        <>
          <Path d="M3 9L12 4L21 9" {...common} />
          <Line x1="3" y1="20" x2="21" y2="20" {...common} />
          <Line x1="6" y1="12" x2="6" y2="17" {...common} />
          <Line x1="10" y1="12" x2="10" y2="17" {...common} />
          <Line x1="14" y1="12" x2="14" y2="17" {...common} />
          <Line x1="18" y1="12" x2="18" y2="17" {...common} />
        </>
      )}
      {name === 'incomes' && (
        <>
          <Rect x="3" y="6" width="18" height="12" rx="2" {...common} />
          <Circle cx="12" cy="12" r="2.75" {...common} />
          <Line x1="7" y1="12" x2="7.01" y2="12" {...common} />
          <Line x1="17" y1="12" x2="17.01" y2="12" {...common} />
        </>
      )}
      {name === 'portfolio' && (
        <>
          <Polyline points="3 17 9 11 13 15 21 7" {...common} />
          <Polyline points="15 7 21 7 21 13" {...common} />
        </>
      )}
      {name === 'history' && (
        <>
          <Circle cx="12" cy="12" r="8.5" {...common} />
          <Polyline points="12 7.5 12 12 15.2 13.8" {...common} />
        </>
      )}
      {name === 'plus' && (
        <>
          <Line x1="12" y1="5" x2="12" y2="19" {...common} />
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
        </>
      )}
      {name === 'settings' && (
        <>
          <Circle cx="12" cy="12" r="3" {...common} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z"
            {...common}
          />
        </>
      )}
      {name === 'book' && (
        <>
          <Path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" {...common} />
          <Path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" {...common} />
        </>
      )}
      {name === 'sun' && (
        <>
          <Circle cx="12" cy="12" r="4" {...common} />
          <Line x1="12" y1="2.5" x2="12" y2="4.5" {...common} />
          <Line x1="12" y1="19.5" x2="12" y2="21.5" {...common} />
          <Line x1="4.93" y1="4.93" x2="6.34" y2="6.34" {...common} />
          <Line x1="17.66" y1="17.66" x2="19.07" y2="19.07" {...common} />
          <Line x1="2.5" y1="12" x2="4.5" y2="12" {...common} />
          <Line x1="19.5" y1="12" x2="21.5" y2="12" {...common} />
          <Line x1="4.93" y1="19.07" x2="6.34" y2="17.66" {...common} />
          <Line x1="17.66" y1="6.34" x2="19.07" y2="4.93" {...common} />
        </>
      )}
      {name === 'moon' && (
        <Path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11z" {...common} />
      )}
      {name === 'lock' && (
        <>
          <Rect x="5" y="11" width="14" height="10" rx="2" {...common} />
          <Path d="M8 11V7a4 4 0 0 1 8 0v4" {...common} />
        </>
      )}
      {name === 'arrowRight' && (
        <>
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
          <Polyline points="13 6 19 12 13 18" {...common} />
        </>
      )}
      {name === 'calendar' && (
        <>
          <Rect x="3" y="5" width="18" height="16" rx="2" {...common} />
          <Line x1="16" y1="3" x2="16" y2="7" {...common} />
          <Line x1="8" y1="3" x2="8" y2="7" {...common} />
          <Line x1="3" y1="10" x2="21" y2="10" {...common} />
        </>
      )}
    </Svg>
  );
};
