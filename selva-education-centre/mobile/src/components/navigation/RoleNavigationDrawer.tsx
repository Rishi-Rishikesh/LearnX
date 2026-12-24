import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { useAuthStore } from '../../store/authStore';
import { UserAvatar } from '../ui/UserAvatar';
import { AppIcon, AppIconName } from '../icons/NavIcons';

interface DrawerItem {
  label: string;
  route: string;
  icon: AppIconName;
  params?: Record<string, unknown>;
}

interface DrawerGroup {
  title: string;
  items: DrawerItem[];
}

export const RoleNavigationDrawer: React.FC<{
  visible: boolean;
  onClose: () => void;
  navigation: any;
  activeRouteName?: string;
}> = ({ visible, onClose, navigation, activeRouteName }) => {
  const { palette } = useTheme();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  const role = user?.role ?? 'STUDENT';
  const roleLabel =
    role === 'ADMIN' ? 'Academy Admin' : role === 'TEACHER' ? 'Teacher' : 'Student';

  const groups: DrawerGroup[] =
    role === 'ADMIN'
      ? [
          {
            title: 'Administration',
            items: [
              { label: 'Home Dashboard', route: 'AdminHome', icon: 'home' },
              { label: 'Users & Registrations', route: 'AdminUsers', icon: 'users' },
              { label: 'Content & Exam Approvals', route: 'AdminApprovals', icon: 'approvals' },
              { label: 'More Tools', route: 'AdminMore', icon: 'sliders' },
            ],
          },
          {
            title: 'Academy Operations',
            items: [
              { label: 'Timetable Management', route: 'AdminTimetable', icon: 'calendar' },
              { label: 'Fee Management', route: 'AdminFees', icon: 'wallet' },
              { label: 'Monthly Reports', route: 'AdminReports', icon: 'file-text' },
              { label: 'Broadcast & Alerts', route: 'AdminBroadcast', icon: 'megaphone' },
              { label: 'Audit Logs', route: 'AdminAuditLogs', icon: 'shield' },
              { label: 'Academic Calendar', route: 'Calendar', icon: 'clock' },
            ],
          },
        ]
      : role === 'TEACHER'
        ? [
            {
              title: 'Teaching Workspace',
              items: [
                { label: 'Dashboard', route: 'TeacherHome', icon: 'home' },
                { label: 'Learning Materials', route: 'TeacherContent', icon: 'content' },
                { label: 'Grading & Submissions', route: 'TeacherGrading', icon: 'grading' },
                { label: 'Lesson Builder', route: 'TeacherLessonBuilder', icon: 'learn' },
                { label: 'Exam Builder', route: 'TeacherExamBuilder', icon: 'exams' },
              ],
            },
            {
              title: 'Classroom',
              items: [
                { label: 'My Timetable', route: 'TeacherTimetable', icon: 'calendar' },
                { label: 'Mark Attendance', route: 'TeacherAttendance', icon: 'check-circle' },
                { label: 'Class Announcements', route: 'TeacherAnnouncement', icon: 'megaphone' },
                { label: 'Notifications', route: 'Notifications', icon: 'bell' },
                { label: 'Calendar', route: 'Calendar', icon: 'clock' },
              ],
            },
          ]
        : [
            {
              title: 'Learning',
              items: [
                { label: 'Home', route: 'HomeTab', icon: 'home' },
                { label: 'My Lessons', route: 'LearnTab', icon: 'learn' },
                { label: 'Assessments', route: 'AssessmentsTab', icon: 'exams' },
                { label: 'Timetable', route: 'TimetableTab', icon: 'calendar' },
                { label: 'Alerts', route: 'NotificationsTab', icon: 'bell' },
              ],
            },
            {
              title: 'My Records',
              items: [
                { label: 'Progress & Results', route: 'Progress', icon: 'trophy' },
                { label: 'Attendance', route: 'Attendance', icon: 'check-circle' },
                { label: 'Saved Bookmarks', route: 'Bookmarks', icon: 'bookmark' },
                { label: 'Fee Records', route: 'Fees', icon: 'wallet' },
                { label: 'Academic Calendar', route: 'Calendar', icon: 'clock' },
                { label: 'Help & Support', route: 'HelpSupport', icon: 'help' },
              ],
            },
          ];

  const handleNavigate = (route: string, params?: Record<string, unknown>) => {
    onClose();
    if (params) {
      navigation?.navigate?.(route, params);
    } else {
      navigation?.navigate?.(route);
    }
  };

  const handleLogout = async () => {
    onClose();
    await signOut();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <SafeAreaView
          edges={['top', 'bottom', 'left']}
          style={[
            styles.drawerPanel,
            {
              backgroundColor: palette.backgroundSecondary,
              borderRightColor: palette.border,
            },
          ]}
        >
          {/* Profile Header */}
          <Pressable
            onPress={() => handleNavigate('Profile')}
            style={[styles.profileHeader, { borderBottomColor: palette.divider }]}
          >
            <UserAvatar
              uri={user?.profileImageUrl}
              role={role}
              size={52}
              borderColor={palette.accent}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[typography.h3, { color: palette.textPrimary }]} numberOfLines={1}>
                {user?.fullName || 'Selva User'}
              </Text>
              <View style={styles.rolePillRow}>
                <View style={[styles.rolePill, { backgroundColor: palette.accentSoft }]}>
                  <Text style={[styles.rolePillText, { color: palette.accentBright }]}>
                    {roleLabel}
                  </Text>
                </View>
                {user?.student?.grade?.nameEn ? (
                  <Text style={[typography.caption, { color: palette.textSecondary }]}>
                    {user.student.grade.nameEn}
                  </Text>
                ) : null}
              </View>
            </View>
            <AppIcon name="chevron-right" size={18} color={palette.textSecondary} />
          </Pressable>

          {/* Grouped Role Navigation */}
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.scrollBody}
            showsVerticalScrollIndicator={false}
          >
            {groups.map((group) => (
              <View key={group.title} style={styles.groupBlock}>
                <Text style={[styles.groupTitle, { color: palette.textMuted }]}>
                  {group.title}
                </Text>
                {group.items.map((item) => {
                  const isActive = activeRouteName === item.route;
                  return (
                    <Pressable
                      key={item.route}
                      onPress={() => handleNavigate(item.route, item.params)}
                      style={({ pressed }) => [
                        styles.navItem,
                        {
                          backgroundColor: isActive
                            ? palette.accentSoft
                            : pressed
                              ? palette.surface
                              : 'transparent',
                          borderLeftColor: isActive ? palette.accent : 'transparent',
                        },
                      ]}
                    >
                      <AppIcon
                        name={item.icon}
                        size={19}
                        color={isActive ? palette.accentBright : palette.textSecondary}
                        strokeWidth={isActive ? 2.2 : 1.8}
                      />
                      <Text
                        style={[
                          styles.navLabel,
                          {
                            color: isActive ? palette.textPrimary : palette.textSecondary,
                            fontWeight: isActive ? '700' : '500',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>

          {/* Footer: Settings & Logout */}
          <View style={[styles.footer, { borderTopColor: palette.divider }]}>
            <Pressable
              onPress={() => handleNavigate('Settings')}
              style={({ pressed }) => [
                styles.footerBtn,
                { backgroundColor: pressed ? palette.surface : 'transparent' },
              ]}
            >
              <AppIcon name="settings" size={19} color={palette.textSecondary} />
              <Text style={[styles.navLabel, { color: palette.textPrimary }]}>Settings</Text>
            </Pressable>

            <Pressable
              onPress={handleLogout}
              style={({ pressed }) => [
                styles.footerBtn,
                { backgroundColor: pressed ? palette.accentSoft : 'transparent' },
              ]}
            >
              <AppIcon name="shield" size={19} color={palette.danger} />
              <Text style={[styles.navLabel, { color: palette.danger, fontWeight: '600' }]}>
                Sign Out
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>

        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close navigation drawer" />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  drawerPanel: {
    width: '80%',
    maxWidth: 310,
    borderRightWidth: 1,
  },
  backdrop: {
    flex: 1,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
  },
  rolePillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scrollBody: {
    paddingVertical: spacing.sm,
  },
  groupBlock: {
    marginBottom: spacing.md,
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    paddingHorizontal: spacing.lg,
    marginBottom: 6,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 46,
    paddingHorizontal: spacing.lg,
    borderLeftWidth: 3,
  },
  navLabel: {
    fontSize: 14.5,
    flex: 1,
  },
  footer: {
    borderTopWidth: 1,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
  },
});
