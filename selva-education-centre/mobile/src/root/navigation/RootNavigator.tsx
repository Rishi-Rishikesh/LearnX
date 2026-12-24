import React, { useEffect, useRef, useState } from 'react';
import { createNavigationContainerRef, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { useAuthStore } from '../../store/authStore';
import { SelvaTabBar } from '../../components/navigation/SelvaTabBar';
import { FixedHeaderContext, FixedTopBrandBar } from '../../components/navigation/FixedTopBrandBar';
import { operationsApi } from '../../api/endpoints';
import { subscribeToNotificationTaps } from '../../utils/pushNotifications';
import type { NotificationNavTarget } from '../../utils/notificationDeepLink';

import { ForgotPasswordScreen, LoginScreen } from '../../features/auth/LoginScreen';
import { RegistrationRoleSelectScreen } from '../../features/auth/RegistrationRoleSelectScreen';
import { StudentRegistrationWizardScreen } from '../../features/auth/StudentRegistrationWizardScreen';
import { TeacherRegistrationWizardScreen } from '../../features/auth/TeacherRegistrationWizardScreen';
import {
  PendingApprovalScreen,
  RejectedApplicationScreen,
  TeacherEmailVerificationScreen,
} from '../../features/auth/RegistrationStatusScreens';
import { PreAuthLoginRedirect } from '../../features/auth/registrationUtils';
import { RegistrationApplicationStatusResponse } from '../../types/domain';
import { SettingsScreen } from '../../features/shared/SettingsScreen';
import { ProfileScreen } from '../../features/shared/ProfileScreen';
import { CalendarScreen, HelpSupportScreen, NotificationsScreen } from '../../features/shared/SharedUtilityScreens';
import { TimetableManageScreen } from '../../features/shared/TimetableManageScreen';
import { ImageViewerScreen, PdfViewerScreen, VideoLessonScreen } from '../../components/media/MediaViewers';

import { StudentDashboardScreen } from '../../features/student/StudentDashboardScreen';
import { LearningHubScreen, MaterialDetailScreen } from '../../features/student/LearningHubScreen';
import { LessonDetailScreen } from '../../features/student/LessonDetailScreen';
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
import { TeacherLessonBuilderScreen } from '../../features/teacher/TeacherLessonBuilderScreen';

import {
  AdminApprovalsScreen,
  AdminAuditLogsScreen,
  AdminBroadcastScreen,
  AdminDashboardScreen,
  AdminFeesScreen,
  AdminMoreScreen,
  AdminReportsScreen,
  AdminTimetableManageScreen,
  AdminUsersScreen,
} from '../../features/admin/AdminScreens';
import { AdminApplicationDetailScreen } from '../../features/admin/AdminApplicationDetailScreen';
import { AdminUserProfileScreen } from '../../features/admin/AdminUserProfileScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

type AuthView =
  | 'login'
  | 'forgot'
  | 'role_select'
  | 'register_student'
  | 'register_teacher'
  | 'verify_email'
  | 'pending_approval'
  | 'rejected';

const AuthNavigator: React.FC = () => {
  const [view, setView] = useState<AuthView>('login');
  const [applicationToken, setApplicationToken] = useState('');
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [rejectedStatus, setRejectedStatus] = useState<RegistrationApplicationStatusResponse | null>(null);
  const [resubmitContext, setResubmitContext] = useState<{
    token: string;
    status: RegistrationApplicationStatusResponse;
  } | null>(null);
  const [loginBanner, setLoginBanner] = useState<string | null>(null);

  const handlePreAuthRedirect = (redirect: Exclude<PreAuthLoginRedirect, { route: 'banner' }>) => {
    setLoginBanner(null);
    setApplicationToken(redirect.applicationToken);
    if (redirect.route === 'verify_email') {
      setPendingEmail(redirect.email ?? null);
      setView('verify_email');
    } else if (redirect.route === 'pending_approval') {
      setView('pending_approval');
    } else if (redirect.route === 'rejected') {
      setRejectedStatus(null);
      setView('rejected');
    }
  };

  if (view === 'forgot') {
    return <ForgotPasswordScreen onBack={() => setView('login')} />;
  }

  if (view === 'role_select') {
    return (
      <RegistrationRoleSelectScreen
        onSelectStudent={() => {
          setResubmitContext(null);
          setView('register_student');
        }}
        onSelectTeacher={() => {
          setResubmitContext(null);
          setView('register_teacher');
        }}
        onBackToLogin={() => setView('login')}
      />
    );
  }

  if (view === 'register_student') {
    return (
      <StudentRegistrationWizardScreen
        resubmitToken={resubmitContext?.token}
        existingApplication={resubmitContext?.status ?? null}
        onSubmitted={(token) => {
          setApplicationToken(token);
          setResubmitContext(null);
          setRejectedStatus(null);
          setView('pending_approval');
        }}
        onCancel={() => setView(resubmitContext ? 'rejected' : 'role_select')}
      />
    );
  }

  if (view === 'register_teacher') {
    return (
      <TeacherRegistrationWizardScreen
        resubmitToken={resubmitContext?.token}
        existingApplication={resubmitContext?.status ?? null}
        onSubmitted={({ applicationToken: token, requiresEmailVerification, email }) => {
          setApplicationToken(token);
          setPendingEmail(email);
          setResubmitContext(null);
          setRejectedStatus(null);
          setView(requiresEmailVerification ? 'verify_email' : 'pending_approval');
        }}
        onCancel={() => setView(resubmitContext ? 'rejected' : 'role_select')}
      />
    );
  }

  if (view === 'verify_email') {
    return (
      <TeacherEmailVerificationScreen
        applicationToken={applicationToken}
        email={pendingEmail}
        onVerified={() => setView('pending_approval')}
        onBackToLogin={() => setView('login')}
      />
    );
  }

  if (view === 'pending_approval') {
    return (
      <PendingApprovalScreen
        applicationToken={applicationToken}
        onRejected={(status) => {
          setRejectedStatus(status);
          setView('rejected');
        }}
        onApproved={() => {
          setLoginBanner('Your account has been approved! You may now sign in.');
          setView('login');
        }}
        onBackToLogin={() => setView('login')}
      />
    );
  }

  if (view === 'rejected') {
    return (
      <RejectedApplicationScreen
        applicationToken={applicationToken}
        initialStatus={rejectedStatus}
        onEditAndResubmit={(status) => {
          setResubmitContext({ token: applicationToken, status });
          setView(status.role === 'TEACHER' ? 'register_teacher' : 'register_student');
        }}
        onStartNewRegistration={() => {
          setResubmitContext(null);
          setRejectedStatus(null);
          setApplicationToken('');
          setView('role_select');
        }}
        onBackToLogin={() => setView('login')}
      />
    );
  }

  return (
    <LoginScreen
      onForgotPassword={() => setView('forgot')}
      onRegister={() => {
        setLoginBanner(null);
        setResubmitContext(null);
        setView('role_select');
      }}
      onPreAuthRedirect={handlePreAuthRedirect}
      infoBanner={loginBanner}
    />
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
    <FixedHeaderContext.Provider value={true}>
      <Tab.Navigator
        tabBar={(props) => <SelvaTabBar {...props} />}
        screenOptions={{
          headerShown: true,
          header: ({ navigation, route }) => (
            <FixedTopBrandBar
              navigation={navigation}
              subtitle="Mathematics & Science"
              unreadCount={unread?.unreadCount ?? 0}
              notificationRoute="NotificationsTab"
              activeRouteName={route.name}
            />
          ),
        }}
      >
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
    </FixedHeaderContext.Provider>
  );
};

const TeacherTabNavigator: React.FC = () => {
  const { t } = useTranslation();
  const { data: unread } = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: operationsApi.getUnreadCount,
    refetchInterval: 60_000,
  });
  return (
    <FixedHeaderContext.Provider value={true}>
      <Tab.Navigator
        tabBar={(props) => <SelvaTabBar {...props} />}
        screenOptions={{
          headerShown: true,
          header: ({ navigation, route }) => (
            <FixedTopBrandBar
              navigation={navigation}
              subtitle="Mathematics & Science"
              unreadCount={unread?.unreadCount ?? 0}
              notificationRoute="Notifications"
              activeRouteName={route.name}
            />
          ),
        }}
      >
        <Tab.Screen name="TeacherHome" component={TeacherDashboardScreen} options={{ title: t('nav.classes') }} />
        <Tab.Screen name="TeacherContent" component={TeacherContentScreen} options={{ title: t('nav.content') }} />
        <Tab.Screen name="TeacherGrading" component={TeacherGradingScreen} options={{ title: t('nav.grading') }} />
        <Tab.Screen name="SettingsTab" component={SettingsScreen} options={{ title: t('nav.settings') }} />
      </Tab.Navigator>
    </FixedHeaderContext.Provider>
  );
};

const AdminTabNavigator: React.FC = () => {
  const { t } = useTranslation();
  const { data: unread } = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: operationsApi.getUnreadCount,
    refetchInterval: 60_000,
  });
  return (
    <FixedHeaderContext.Provider value={true}>
      <Tab.Navigator
        tabBar={(props) => <SelvaTabBar {...props} />}
        screenOptions={{
          headerShown: true,
          header: ({ navigation, route }) => (
            <FixedTopBrandBar
              navigation={navigation}
              subtitle="Academy Administration"
              unreadCount={unread?.unreadCount ?? 0}
              notificationRoute="Notifications"
              activeRouteName={route.name}
            />
          ),
        }}
      >
        <Tab.Screen name="AdminHome" component={AdminDashboardScreen} options={{ title: 'Home' }} />
        <Tab.Screen name="AdminUsers" component={AdminUsersScreen} options={{ title: t('nav.users') }} />
        <Tab.Screen name="AdminApprovals" component={AdminApprovalsScreen} options={{ title: t('nav.approvals') }} />
        <Tab.Screen name="AdminMore" component={AdminMoreScreen} options={{ title: 'More' }} />
      </Tab.Navigator>
    </FixedHeaderContext.Provider>
  );
};

export const RootNavigator: React.FC = () => {
  const { palette, isDark } = useTheme();
  const { isAuthenticated, user } = useAuthStore();
  const navigationRef = useRef(createNavigationContainerRef<any>()).current;
  const pendingTargetRef = useRef<NotificationNavTarget | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !user) return undefined;
    return subscribeToNotificationTaps((target) => {
      if (navigationRef.isReady()) {
        navigationRef.navigate(target.screen, target.params);
      } else {
        pendingTargetRef.current = target;
      }
    });
  }, [isAuthenticated, user, navigationRef]);

  const handleNavReady = () => {
    const pending = pendingTargetRef.current;
    if (pending && navigationRef.isReady()) {
      pendingTargetRef.current = null;
      navigationRef.navigate(pending.screen, pending.params);
    }
  };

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
    <NavigationContainer ref={navigationRef} onReady={handleNavReady} theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: palette.surfaceElevated },
          headerTintColor: palette.textPrimary,
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="MainTabs" component={MainRoleRoot} options={{ headerShown: false }} />
        <Stack.Screen name="LessonDetail" component={LessonDetailScreen as any} options={{ title: 'Lesson' }} />
        <Stack.Screen name="MaterialDetail" component={MaterialDetailScreen as any} options={{ title: '' }} />
        <Stack.Screen name="PdfViewer" component={PdfViewerScreen as any} options={{ title: 'PDF' }} />
        <Stack.Screen name="ImageViewer" component={ImageViewerScreen as any} options={{ title: 'Image' }} />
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
        <Stack.Screen name="TeacherLessonBuilder" component={TeacherLessonBuilderScreen} options={{ title: 'Lesson Builder' }} />
        <Stack.Screen name="AdminReports" component={AdminReportsScreen} options={{ title: 'Monthly Reports' }} />
        <Stack.Screen name="AdminAuditLogs" component={AdminAuditLogsScreen} options={{ title: 'Audit Logs' }} />
        <Stack.Screen name="AdminFees" component={AdminFeesScreen} options={{ title: 'Fees' }} />
        <Stack.Screen name="AdminTimetable" component={AdminTimetableManageScreen} options={{ title: 'Timetable' }} />
        <Stack.Screen name="AdminBroadcast" component={AdminBroadcastScreen} options={{ title: 'Broadcast' }} />
        <Stack.Screen
          name="AdminApplicationDetail"
          component={AdminApplicationDetailScreen as any}
          options={{ title: 'Application Review' }}
        />
        <Stack.Screen
          name="AdminUserProfile"
          component={AdminUserProfileScreen as any}
          options={{ title: 'User Profile' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
