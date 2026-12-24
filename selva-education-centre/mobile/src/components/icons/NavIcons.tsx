import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Selva Education Centre — vector icon set.
 * Clean 24x24 rounded-stroke vector icons (Lucide-style geometry, ISC-licensed shapes),
 * rendered with react-native-svg so they stay razor sharp on every Android density
 * and automatically follow the active White / Black / Orange / Teal theme colour.
 */
export type NavIconName =
  | 'home'
  | 'learn'
  | 'exams'
  | 'assignments'
  | 'settings'
  | 'classes'
  | 'content'
  | 'grading'
  | 'dashboard'
  | 'users'
  | 'approvals'
  | 'calendar'
  | 'bell';

export type AppIconName =
  | NavIconName
  | 'bell'
  | 'calendar'
  | 'bookmark'
  | 'video'
  | 'trophy'
  | 'clock'
  | 'sparkles'
  | 'sun'
  | 'moon'
  | 'flame'
  | 'droplet'
  | 'search'
  | 'chevron-right'
  | 'megaphone'
  | 'wallet'
  | 'help'
  | 'shield'
  | 'file-text'
  | 'check-circle'
  | 'sliders';

interface AppIconProps {
  name: AppIconName;
  color: string;
  size?: number;
  strokeWidth?: number;
}

interface NavIconProps {
  name: NavIconName;
  color: string;
  size?: number;
  strokeWidth?: number;
}

export const AppIcon: React.FC<AppIconProps> = ({ name, color, size = 24, strokeWidth = 2 }) => {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {renderPaths(name, common)}
    </Svg>
  );
};

export const NavIcon: React.FC<NavIconProps> = ({ name, color, size = 24, strokeWidth = 2 }) => (
  <AppIcon name={name} color={color} size={size} strokeWidth={strokeWidth} />
);

function renderPaths(name: AppIconName, p: Record<string, unknown>): React.ReactNode {
  switch (name) {
    case 'home':
      return (
        <>
          <Path {...p} d="M3 10a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <Path {...p} d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
        </>
      );
    case 'learn':
    case 'content':
      return (
        <>
          <Path {...p} d="M12 7v14" />
          <Path {...p} d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
        </>
      );
    case 'exams':
      return (
        <>
          <Path {...p} d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
          <Path {...p} d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
          <Path {...p} d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
        </>
      );
    case 'assignments':
      return (
        <>
          <Rect {...p} x="8" y="2" width="8" height="4" rx="1" />
          <Path {...p} d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <Path {...p} d="m9 14 2 2 4-4" />
        </>
      );
    case 'settings':
      return (
        <>
          <Path
            {...p}
            d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
          />
          <Circle {...p} cx="12" cy="12" r="3" />
        </>
      );
    case 'classes':
    case 'users':
      return (
        <>
          <Path {...p} d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <Circle {...p} cx="9" cy="7" r="4" />
          <Path {...p} d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <Path {...p} d="M16 3.13a4 4 0 0 1 0 7.75" />
        </>
      );
    case 'grading':
      return (
        <>
          <Path {...p} d="M12 20h9" />
          <Path {...p} d="M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.86.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.86z" />
        </>
      );
    case 'dashboard':
      return (
        <>
          <Rect {...p} x="3" y="3" width="7" height="7" rx="1.5" />
          <Rect {...p} x="14" y="3" width="7" height="7" rx="1.5" />
          <Rect {...p} x="14" y="14" width="7" height="7" rx="1.5" />
          <Rect {...p} x="3" y="14" width="7" height="7" rx="1.5" />
        </>
      );
    case 'approvals':
      return (
        <>
          <Path {...p} d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
          <Path {...p} d="m9 12 2 2 4-4" />
        </>
      );
    case 'bell':
      return (
        <>
          <Path {...p} d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <Path {...p} d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </>
      );
    case 'calendar':
      return (
        <>
          <Rect {...p} x="3" y="4" width="18" height="18" rx="2" />
          <Path {...p} d="M16 2v4M8 2v4M3 10h18" />
        </>
      );
    case 'bookmark':
      return <Path {...p} d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />;
    case 'video':
      return (
        <>
          <Rect {...p} x="2" y="5" width="14" height="14" rx="2" />
          <Path {...p} d="m22 7-6 5 6 5V7z" />
        </>
      );
    case 'trophy':
      return (
        <>
          <Path {...p} d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <Path {...p} d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <Path {...p} d="M4 22h16" />
          <Path {...p} d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <Path {...p} d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <Path {...p} d="M18 2H6v7a6 6 0 0 0 12 0V2z" />
        </>
      );
    case 'clock':
      return (
        <>
          <Circle {...p} cx="12" cy="12" r="10" />
          <Path {...p} d="M12 6v6l4 2" />
        </>
      );
    case 'sparkles':
      return (
        <>
          <Path {...p} d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
          <Path {...p} d="M5 3v4M3 5h4" />
        </>
      );
    case 'sun':
      return (
        <>
          <Circle {...p} cx="12" cy="12" r="4" />
          <Path {...p} d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2M20 12h2m-15.66 5.66-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </>
      );
    case 'moon':
      return <Path {...p} d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />;
    case 'flame':
      return (
        <Path
          {...p}
          d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
        />
      );
    case 'droplet':
      return (
        <Path
          {...p}
          d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"
        />
      );
    case 'search':
      return (
        <>
          <Circle {...p} cx="11" cy="11" r="8" />
          <Path {...p} d="m21 21-4.3-4.3" />
        </>
      );
    case 'chevron-right':
      return <Path {...p} d="m9 18 6-6-6-6" />;
    case 'megaphone':
      return (
        <>
          <Path {...p} d="m3 11 18-5v12L3 14v-3z" />
          <Path {...p} d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </>
      );
    case 'wallet':
      return (
        <>
          <Path {...p} d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
          <Path {...p} d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
        </>
      );
    case 'help':
      return (
        <>
          <Circle {...p} cx="12" cy="12" r="10" />
          <Path {...p} d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <Path {...p} d="M12 17h.01" />
        </>
      );
    case 'shield':
      return (
        <Path
          {...p}
          d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
        />
      );
    case 'file-text':
      return (
        <>
          <Path {...p} d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
          <Path {...p} d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8" />
        </>
      );
    case 'check-circle':
      return (
        <>
          <Circle {...p} cx="12" cy="12" r="10" />
          <Path {...p} d="m9 12 2 2 4-4" />
        </>
      );
    case 'sliders':
      return (
        <>
          <Path {...p} d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4" />
        </>
      );
    default:
      return null;
  }
}

/** Maps each role's tab route name to its icon. */
export const ROUTE_ICON_MAP: Record<string, NavIconName> = {
  // Student
  HomeTab: 'home',
  LearnTab: 'learn',
  AssessmentsTab: 'exams',
  TimetableTab: 'calendar',
  NotificationsTab: 'bell',
  ExamsTab: 'exams',
  AssignmentsTab: 'assignments',
  SettingsTab: 'settings',
  // Teacher
  TeacherHome: 'classes',
  TeacherContent: 'content',
  TeacherGrading: 'grading',
  // Admin
  AdminHome: 'home',
  AdminUsers: 'users',
  AdminApprovals: 'approvals',
  AdminMore: 'dashboard',
};
