import React from 'react';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

export type AppIconName =
  | 'home'
  | 'card'
  | 'bank'
  | 'wallet'
  | 'chart'
  | 'settings'
  | 'book'
  | 'sun'
  | 'moon'
  | 'lock'
  | 'cloud'
  | 'cloud-off'
  | 'sync'
  | 'plus'
  | 'calendar'
  | 'history'
  | 'chevron-left'
  | 'chevron-right'
  | 'check'
  | 'close'
  | 'trash'
  | 'edit'
  | 'bell'
  | 'search'
  | 'alert'
  | 'download'
  | 'upload'
  | 'sparkles'
  | 'pin'
  | 'refresh';

interface AppIconProps {
  name: AppIconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}

export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size = 18,
  color,
  strokeWidth = 1.9,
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
      {name === 'home' && (
        <>
          <Path d="M3 10.5L12 3l9 7.5" {...common} />
          <Path d="M5 9.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5" {...common} />
          <Path d="M9.5 21v-6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6" {...common} />
        </>
      )}
      {name === 'card' && (
        <>
          <Rect x="2" y="5" width="20" height="14" rx="3" {...common} />
          <Line x1="2" y1="10" x2="22" y2="10" {...common} />
          <Line x1="6" y1="15" x2="10" y2="15" {...common} />
        </>
      )}
      {name === 'bank' && (
        <>
          <Path d="M3 9.5L12 4l9 5.5" {...common} />
          <Line x1="3" y1="20" x2="21" y2="20" {...common} />
          <Line x1="5" y1="10" x2="5" y2="17" {...common} />
          <Line x1="9.5" y1="10" x2="9.5" y2="17" {...common} />
          <Line x1="14.5" y1="10" x2="14.5" y2="17" {...common} />
          <Line x1="19" y1="10" x2="19" y2="17" {...common} />
        </>
      )}
      {name === 'wallet' && (
        <>
          <Path
            d="M3 7a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"
            {...common}
          />
          <Path d="M16 12h4" {...common} />
          <Circle cx="16" cy="12" r="1" fill={color} />
        </>
      )}
      {name === 'chart' && (
        <>
          <Polyline points="3 17 9 11 13 15 21 7" {...common} />
          <Polyline points="16 7 21 7 21 12" {...common} />
        </>
      )}
      {name === 'settings' && (
        <>
          <Circle cx="12" cy="12" r="3" {...common} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"
            {...common}
          />
        </>
      )}
      {name === 'book' && (
        <>
          <Path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5v-12z" {...common} />
          <Path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20" {...common} />
        </>
      )}
      {name === 'sun' && (
        <>
          <Circle cx="12" cy="12" r="4" {...common} />
          <Line x1="12" y1="2" x2="12" y2="4.5" {...common} />
          <Line x1="12" y1="19.5" x2="12" y2="22" {...common} />
          <Line x1="4.93" y1="4.93" x2="6.7" y2="6.7" {...common} />
          <Line x1="17.3" y1="17.3" x2="19.07" y2="19.07" {...common} />
          <Line x1="2" y1="12" x2="4.5" y2="12" {...common} />
          <Line x1="19.5" y1="12" x2="22" y2="12" {...common} />
          <Line x1="4.93" y1="19.07" x2="6.7" y2="17.3" {...common} />
          <Line x1="17.3" y1="6.7" x2="19.07" y2="4.93" {...common} />
        </>
      )}
      {name === 'moon' && (
        <Path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" {...common} />
      )}
      {name === 'lock' && (
        <>
          <Rect x="5" y="11" width="14" height="10" rx="2" {...common} />
          <Path d="M8 11V7a4 4 0 0 1 8 0v4" {...common} />
        </>
      )}
      {name === 'cloud' && (
        <Path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" {...common} />
      )}
      {name === 'cloud-off' && (
        <>
          <Path d="M22.61 16.95A5 5 0 0 0 18 10h-1.26a8 8 0 0 0-7.05-6" {...common} />
          <Path d="M5 5a8 8 0 0 0 4 15h9a5 5 0 0 0 1.7-.3" {...common} />
          <Line x1="1" y1="1" x2="23" y2="23" {...common} />
        </>
      )}
      {name === 'sync' && (
        <>
          <Polyline points="23 4 23 10 17 10" {...common} />
          <Polyline points="1 20 1 14 7 14" {...common} />
          <Path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" {...common} />
        </>
      )}
      {name === 'plus' && (
        <>
          <Line x1="12" y1="5" x2="12" y2="19" {...common} />
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
        </>
      )}
      {name === 'calendar' && (
        <>
          <Rect x="3" y="4" width="18" height="18" rx="3" {...common} />
          <Line x1="16" y1="2" x2="16" y2="6" {...common} />
          <Line x1="8" y1="2" x2="8" y2="6" {...common} />
          <Line x1="3" y1="10" x2="21" y2="10" {...common} />
        </>
      )}
      {name === 'history' && (
        <>
          <Path d="M3 12a9 9 0 1 0 3-6.7L3 8" {...common} />
          <Polyline points="3 3 3 8 8 8" {...common} />
          <Polyline points="12 7 12 12 15.5 14" {...common} />
        </>
      )}
      {name === 'chevron-left' && <Polyline points="15 18 9 12 15 6" {...common} />}
      {name === 'chevron-right' && <Polyline points="9 18 15 12 9 6" {...common} />}
      {name === 'check' && <Polyline points="20 6 9 17 4 12" {...common} />}
      {name === 'close' && (
        <>
          <Line x1="18" y1="6" x2="6" y2="18" {...common} />
          <Line x1="6" y1="6" x2="18" y2="18" {...common} />
        </>
      )}
      {name === 'trash' && (
        <>
          <Polyline points="3 6 5 6 21 6" {...common} />
          <Path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" {...common} />
          <Path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" {...common} />
        </>
      )}
      {name === 'edit' && (
        <>
          <Path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" {...common} />
          <Path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" {...common} />
        </>
      )}
      {name === 'bell' && (
        <>
          <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" {...common} />
          <Path d="M13.73 21a2 2 0 0 1-3.46 0" {...common} />
        </>
      )}
      {name === 'search' && (
        <>
          <Circle cx="11" cy="11" r="7" {...common} />
          <Line x1="21" y1="21" x2="16.65" y2="16.65" {...common} />
        </>
      )}
      {name === 'alert' && (
        <>
          <Circle cx="12" cy="12" r="10" {...common} />
          <Line x1="12" y1="8" x2="12" y2="12" {...common} />
          <Circle cx="12" cy="16" r="0.8" fill={color} />
        </>
      )}
      {name === 'download' && (
        <>
          <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" {...common} />
          <Polyline points="7 10 12 15 17 10" {...common} />
          <Line x1="12" y1="15" x2="12" y2="3" {...common} />
        </>
      )}
      {name === 'upload' && (
        <>
          <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" {...common} />
          <Polyline points="17 8 12 3 7 8" {...common} />
          <Line x1="12" y1="3" x2="12" y2="15" {...common} />
        </>
      )}
      {name === 'sparkles' && (
        <Path
          d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"
          {...common}
        />
      )}
      {name === 'pin' && (
        <>
          <Path d="M12 21s-6-5.686-6-10a6 6 0 1 1 12 0c0 4.314-6 10-6 10z" {...common} />
          <Circle cx="12" cy="11" r="2" {...common} />
        </>
      )}
      {name === 'refresh' && (
        <>
          <Polyline points="23 4 23 10 17 10" {...common} />
          <Path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" {...common} />
        </>
      )}
    </Svg>
  );
};
