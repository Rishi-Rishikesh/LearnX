import React, { useState } from 'react';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { useAuthStore } from '../../store/authStore';
import { SelvaTabBar } from '../../components/navigation/SelvaTabBar';
import { operationsApi } from '../../api/endpoints';

import { ForgotPasswordScreen, LoginScreen } from '../../features/auth/LoginScreen';
import { SettingsScreen } from '../../features/shared/SettingsScreen';
import { ProfileScreen } from '../../features/shared/ProfileScreen';
import { CalendarScreen, HelpSupportScreen, NotificationsScreen } from '../../features/shared/SharedUtilityScreens';
import { TimetableManageScreen } from '../../features/shared/TimetableManageScreen';
import { PdfViewerScreen, VideoLessonScreen } from '../../components/media/MediaViewers';

import { StudentDashboardScreen } from '../../features/student/StudentDashboardScreen';
import { LearningHubScreen, MaterialDetailScreen } from '../../features/student/LearningHubScreen';
import { StudentAssessmentsScreen } from '../../features/student/StudentAssessmentsScreen';
import {
  ExamHistoryScreen,
  ExamResultScreen,
  ExamRunnerScreen,
  StudentExamsScreen,
} from '../../features/student/StudentExamsScreen';
import {
  AssignmentsScreen,
  AttendanceScreen,
  BookmarksScreen,
  FeesScreen,
  ProgressScreen,
  TimetableScreen,
} from '../../features/student/StudentAcademicsScreen';

import {
  TeacherAnnouncementScreen,
  TeacherAttendanceScreen,
  TeacherContentScreen,
  TeacherDashboardScreen,
  TeacherGradingScreen,
} from '../../features/teacher/TeacherScreens';
import { TeacherExamBuilderScreen } from '../../features/teacher/TeacherExamBuilderScreen';

import {
  AdminApprovalsScreen,
  AdminAuditLogsScreen,
  AdminBroadcastScreen,
  AdminDashboardScreen,
  AdminFeesScreen,
  AdminReportsScreen,
  AdminTimetableManageScreen,
  AdminUsersScreen,
} from '../../features/admin/AdminScreens';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const AuthNavigator: React.FC = () => {
  const [showForgot, setShowForgot] = useState(false);
  return showForgot ? (
    <ForgotPasswordScreen onBack={() => setShowForgot(false)} />
  ) : (
    <LoginScreen onForgotPassword={() => setShowForgot(true)} />
  );
};

const StudentTabNavigator: React.FC = () => {
  const { t } = useTranslation();
  const { data: unread } = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: operationsApi.getUnreadCount,
    refetchInterval: 60_000,
  });

  return (
    <Tab.Navigator tabBar={(props) => <SelvaTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="HomeTab" component={StudentDashboardScreen} options={{ title: t('nav.dashboard') }} />
      <Tab.Screen name="LearnTab" component={LearningHubScreen} options={{ title: t('nav.learn') }} />
      <Tab.Screen name="AssessmentsTab" component={StudentAssessmentsScreen} options={{ title: t('nav.assessments') }} />
      <Tab.Screen name="TimetableTab" component={TimetableScreen} options={{ title: t('nav.timetable') }} />
      <Tab.Screen
        name="NotificationsTab"
        component={NotificationsScreen}
        options={{
          title: t('nav.notifications'),
          tabBarBadge: unread?.unreadCount ? unread.unreadCount : undefined,
        }}
      />
    </Tab.Navigator>
  );
};

const TeacherTabNavigator: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={(props) => <SelvaTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="TeacherHome" component={TeacherDashboardScreen} options={{ title: t('nav.classes') }} />
      <Tab.Screen name="TeacherContent" component={TeacherContentScreen} options={{ title: t('nav.content') }} />
      <Tab.Screen name="TeacherGrading" component={TeacherGradingScreen} options={{ title: t('nav.grading') }} />
      <Tab.Screen name="SettingsTab" component={SettingsScreen} options={{ title: t('nav.settings') }} />
    </Tab.Navigator>
  );
};

const AdminTabNavigator: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Tab.Navigator tabBar={(props) => <SelvaTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="AdminHome" component={AdminDashboardScreen} options={{ title: t('nav.dashboard') }} />
      <Tab.Screen name="AdminUsers" component={AdminUsersScreen} options={{ title: t('nav.users') }} />
      <Tab.Screen name="AdminApprovals" component={AdminApprovalsScreen} options={{ title: t('nav.approvals') }} />
      <Tab.Screen name="SettingsTab" component={SettingsScreen} options={{ title: t('nav.settings') }} />
    </Tab.Navigator>
  );
};

export const RootNavigator: React.FC = () => {
  const { palette, isDark } = useTheme();
  const { isAuthenticated, user } = useAuthStore();

  const navTheme = {
    ...DefaultTheme,
    dark: isDark,
    colors: {
      ...DefaultTheme.colors,
      primary: palette.textPrimary,
      background: palette.background,
      card: palette.surfaceElevated,
      text: palette.textPrimary,
      border: palette.border,
      notification: palette.textPrimary,
    },
  };

  if (!isAuthenticated || !user) {
    return (
      <NavigationContainer theme={navTheme}>
        <AuthNavigator />
      </NavigationContainer>
    );
  }

  const MainRoleRoot =
    user.role === 'ADMIN' ? AdminTabNavigator : user.role === 'TEACHER' ? TeacherTabNavigator : StudentTabNavigator;

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: palette.surfaceElevated },
          headerTintColor: palette.textPrimary,
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="MainTabs" component={MainRoleRoot} options={{ headerShown: false }} />
        <Stack.Screen name="MaterialDetail" component={MaterialDetailScreen as any} options={{ title: '' }} />
        <Stack.Screen name="PdfViewer" component={PdfViewerScreen as any} options={{ title: 'PDF' }} />
        <Stack.Screen name="VideoLesson" component={VideoLessonScreen as any} options={{ title: 'Video' }} />
        <Stack.Screen name="ExamRunner" component={ExamRunnerScreen as any} options={{ title: 'Exam' }} />
        <Stack.Screen name="ExamResult" component={ExamResultScreen as any} options={{ title: 'Result' }} />
        <Stack.Screen name="ExamHistory" component={ExamHistoryScreen} options={{ title: 'Exam History' }} />
        <Stack.Screen name="Assignments" component={AssignmentsScreen} />
        <Stack.Screen name="Bookmarks" component={BookmarksScreen} />
        <Stack.Screen name="Attendance" component={AttendanceScreen} />
        <Stack.Screen name="Timetable" component={TimetableScreen} />
        <Stack.Screen name="Fees" component={FeesScreen} />
        <Stack.Screen name="Calendar" component={CalendarScreen} />
        <Stack.Screen name="Progress" component={ProgressScreen} />
        <Stack.Screen name="Notifications" component={NotificationsScreen} />
        <Stack.Screen name="Exams" component={StudentExamsScreen} options={{ title: 'Exams' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
        <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
        <Stack.Screen name="HelpSupport" component={HelpSupportScreen} />
        <Stack.Screen name="TeacherAttendance" component={TeacherAttendanceScreen} options={{ title: 'Attendance' }} />
        <Stack.Screen name="TeacherTimetable" component={TimetableManageScreen} options={{ title: 'Timetable' }} />
        <Stack.Screen name="TeacherAnnouncement" component={TeacherAnnouncementScreen} options={{ title: 'Announcement' }} />
        <Stack.Screen name="TeacherExamBuilder" component={TeacherExamBuilderScreen} options={{ title: 'Exam Builder' }} />
        <Stack.Screen name="AdminReports" component={AdminReportsScreen} options={{ title: 'Monthly Reports' }} />
        <Stack.Screen name="AdminAuditLogs" component={AdminAuditLogsScreen} options={{ title: 'Audit Logs' }} />
        <Stack.Screen name="AdminFees" component={AdminFeesScreen} options={{ title: 'Fees' }} />
        <Stack.Screen name="AdminTimetable" component={AdminTimetableManageScreen} options={{ title: 'Timetable' }} />
        <Stack.Screen name="AdminBroadcast" component={AdminBroadcastScreen} options={{ title: 'Broadcast' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
