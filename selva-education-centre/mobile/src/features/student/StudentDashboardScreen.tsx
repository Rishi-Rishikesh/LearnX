import React, { useMemo } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  AnimatedProgressBar,
  AppCard,
  FadeInSection,
  ScreenContainer,
  SkeletonCard,
  StateNotice,
} from '../../components/ui/Primitives';
import { AppIcon, AppIconName } from '../../components/icons/NavIcons';
import { assignmentsApi, lessonsApi, studentApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { useAuthStore } from '../../store/authStore';
import { pickLocalized } from '../../i18n';

interface ActivityItem {
  id: string;
  kind: 'ASSIGNMENT' | 'EXAM';
  title: string;
  subtitle: string;
  dateLabel: string;
  sortTime: number;
  statusLabel: string;
  statusColor: string;
  statusBg: string;
  onPress: () => void;
}

export const StudentDashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const authUser = useAuthStore((s) => s.user);

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: studentApi.getDashboard,
  });

  const { data: recommendations } = useQuery({
    queryKey: ['lesson-recommendations'],
    queryFn: lessonsApi.getRecommendations,
  });

  const { data: assignments } = useQuery({
    queryKey: ['student-assignments-home'],
    queryFn: () => assignmentsApi.list(),
  });

  const continueTarget = useMemo(() => {
    const recList: any[] = Array.isArray(recommendations) ? recommendations : [];
    const lessonRec = recList.find((r) => r.targetType === 'LESSON' && r.targetId);
    if (lessonRec) {
      const pct =
        typeof lessonRec.progressPercentage === 'number'
          ? Math.min(100, Math.max(0, Math.round(lessonRec.progressPercentage)))
          : 0;
      return {
        lessonId: lessonRec.targetId as string,
        title: pickLocalized(lang, lessonRec.titleEn, lessonRec.titleTa) || 'Continue Your Lesson',
        meta: lessonRec.reason || 'Resume where you left off',
        progressPct: pct,
      };
    }

    const latestMaterial = data?.recentMaterials?.[0];
    if (latestMaterial) {
      const subj = latestMaterial.subject
        ? pickLocalized(lang, latestMaterial.subject.nameEn, latestMaterial.subject.nameTa)
        : '';
      return {
        lessonId: latestMaterial.lessonId ?? null,
        materialId: latestMaterial.id as string,
        title: pickLocalized(lang, latestMaterial.titleEn, latestMaterial.titleTa),
        meta: subj ? `${subj} · Recently published` : 'Recently published material',
        progressPct: 0,
      };
    }

    const firstSubj = data?.subjects?.[0];
    return {
      lessonId: null as string | null,
      materialId: null as string | null,
      title: firstSubj
        ? pickLocalized(lang, firstSubj.nameEn, firstSubj.nameTa)
        : 'Explore Your Lessons',
      meta: 'Start a lesson to track your learning progress',
      progressPct: 0,
    };
  }, [recommendations, data, lang]);

  const upcomingActivities = useMemo<ActivityItem[]>(() => {
    const items: ActivityItem[] = [];

    const asgList: any[] = Array.isArray(assignments) ? assignments : [];
    for (const a of asgList.slice(0, 6)) {
      const hasSubmission = Boolean(a.mySubmission || (Array.isArray(a.submissions) && a.submissions.length > 0));
      const dueStr = a.dueDate ? String(a.dueDate).slice(0, 10) : '';
      const sortTime = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      items.push({
        id: `asg-${a.id}`,
        kind: 'ASSIGNMENT',
        title: pickLocalized(lang, a.titleEn, a.titleTa),
        subtitle: a.subject ? pickLocalized(lang, a.subject.nameEn, a.subject.nameTa) : 'Assignment',
        dateLabel: dueStr ? `Due: ${dueStr}` : 'Assignment',
        sortTime,
        statusLabel: hasSubmission ? 'Submitted' : 'Pending',
        statusColor: hasSubmission ? palette.success : palette.warning,
        statusBg: hasSubmission ? palette.successBg : palette.warningBg,
        onPress: () => navigation.navigate('AssessmentsTab', { initialFilter: 'ASSIGNMENT' }),
      });
    }

    const examList: any[] = Array.isArray(data?.upcomingExams) ? data.upcomingExams : [];
    for (const ex of examList.slice(0, 6)) {
      const startStr = ex.startTime ? String(ex.startTime).slice(0, 10) : '';
      const sortTime = ex.startTime ? new Date(ex.startTime).getTime() : Number.MAX_SAFE_INTEGER;
      items.push({
        id: `exam-${ex.id}`,
        kind: 'EXAM',
        title: pickLocalized(lang, ex.titleEn, ex.titleTa),
        subtitle: ex.subject ? pickLocalized(lang, ex.subject.nameEn, ex.subject.nameTa) : 'Examination',
        dateLabel: startStr ? `Date: ${startStr}` : `${ex.durationMinutes ?? 0} mins`,
        sortTime,
        statusLabel: 'Scheduled',
        statusColor: palette.info,
        statusBg: palette.infoBg,
        onPress: () => navigation.navigate('AssessmentsTab', { initialFilter: 'EXAM' }),
      });
    }

    return items.sort((a, b) => a.sortTime - b.sortTime).slice(0, 4);
  }, [assignments, data?.upcomingExams, lang, navigation, palette]);

  if (isLoading) {
    return (
      <ScreenContainer>
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </ScreenContainer>
    );
  }

  if (isError || !data) {
    return (
      <ScreenContainer>
        <StateNotice
          title={t('common.errorGeneric')}
          actionLabel={t('common.retry')}
          onAction={refetch}
          isError
        />
      </ScreenContainer>
    );
  }

  const studentName = data.student?.user?.fullName || authUser?.fullName || 'Student';
  const gradeLabel =
    pickLocalized(lang, data.student?.grade?.nameEn, data.student?.grade?.nameTa) || 'Student';
  const academicYearLabel =
    data.student?.academicYear?.name || `Academic Year ${new Date().getFullYear()}`;

  const quickCards: Array<{
    title: string;
    subtitle: string;
    icon: AppIconName;
    onPress: () => void;
  }> = [
    {
      title: 'My Lessons',
      subtitle: 'Browse topics',
      icon: 'learn',
      onPress: () => navigation.navigate('LearnTab'),
    },
    {
      title: 'Assignments',
      subtitle: 'Submit & track',
      icon: 'assignments',
      onPress: () => navigation.navigate('AssessmentsTab', { initialFilter: 'ASSIGNMENT' }),
    },
    {
      title: 'Examinations',
      subtitle: 'Quizzes & tests',
      icon: 'exams',
      onPress: () => navigation.navigate('AssessmentsTab', { initialFilter: 'EXAM' }),
    },
    {
      title: 'Timetable',
      subtitle: 'My class schedule',
      icon: 'calendar',
      onPress: () => navigation.navigate('TimetableTab'),
    },
  ];

  const handleOpenContinue = () => {
    if (continueTarget.lessonId) {
      navigation.navigate('LessonDetail', { lessonId: continueTarget.lessonId });
    } else if ((continueTarget as any).materialId) {
      navigation.navigate('MaterialDetail', { materialId: (continueTarget as any).materialId });
    } else {
      navigation.navigate('LearnTab');
    }
  };

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => {
            refetch();
          }}
          tintColor={palette.accent}
        />
      }
    >
      {/* A. Welcome Section */}
      <FadeInSection delay={0}>
        <View style={styles.welcomeBlock}>
          <Text style={[styles.welcomeSub, { color: palette.textSecondary }]}>Welcome back,</Text>
          <Text style={[styles.welcomeName, { color: palette.textPrimary }]}>
            {studentName} 👋
          </Text>
          <View style={styles.metaLine}>
            <View style={[styles.gradePill, { backgroundColor: palette.accent }]}>
              <Text style={[styles.gradePillText, { color: palette.accentText }]}>
                {gradeLabel}
              </Text>
            </View>
            <View style={[styles.metaDivider, { backgroundColor: palette.border }]} />
            <AppIcon name="calendar" size={14} color={palette.textSecondary} strokeWidth={1.9} />
            <Text style={[styles.academicYearText, { color: palette.textSecondary }]}>
              {academicYearLabel}
            </Text>
          </View>
        </View>
      </FadeInSection>

      {/* B. Continue Learning Featured Card */}
      <FadeInSection delay={60}>
        <Pressable
          onPress={handleOpenContinue}
          style={({ pressed }) => [
            styles.continueCard,
            {
              borderColor: palette.border,
              backgroundColor: palette.surface,
              opacity: pressed ? 0.92 : 1,
            },
          ]}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 340 165" preserveAspectRatio="xMidYMid slice">
              <Defs>
                <LinearGradient id="continueGrad" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={palette.surface} stopOpacity="1" />
                  <Stop offset="0.58" stopColor={palette.surfaceElevated} stopOpacity="1" />
                  <Stop offset="1" stopColor={palette.accentSoft} stopOpacity="1" />
                </LinearGradient>
                <RadialGradient id="continueGlow" cx="92%" cy="18%" r="58%">
                  <Stop offset="0" stopColor={palette.accent} stopOpacity="0.22" />
                  <Stop offset="1" stopColor={palette.accent} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="340" height="165" fill="url(#continueGrad)" />
              <Rect x="0" y="0" width="340" height="165" fill="url(#continueGlow)" />
              <Path
                d="M235 0 V165 M190 95 H340"
                stroke={palette.border}
                strokeWidth="0.7"
                strokeOpacity="0.35"
                strokeDasharray="3 4"
              />
            </Svg>
          </View>

          <View style={styles.continueInner}>
            <View
              style={[
                styles.continueIconBox,
                { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke },
              ]}
            >
              <Svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <Path
                  d="M5 7h14M9.5 7v9.5c0 .8-.4 1.5-1 1.8M14.8 7v8.2a2.2 2.2 0 0 0 2.2 2.2c.6 0 1.1-.2 1.5-.6"
                  stroke={palette.accentBright}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </View>

            <Text style={[styles.continueEyebrow, { color: palette.textSecondary }]}>
              Continue Learning
            </Text>
            <Text style={[styles.continueTitle, { color: palette.textPrimary }]} numberOfLines={1}>
              {continueTarget.title}
            </Text>
            <Text style={[styles.continueMeta, { color: palette.textSecondary }]} numberOfLines={1}>
              {continueTarget.meta}
            </Text>

            <View style={styles.continueBottomRow}>
              <View style={{ flex: 1 }}>
                <AnimatedProgressBar progress={continueTarget.progressPct} />
              </View>
              <Text style={[styles.progressPctText, { color: palette.textPrimary }]}>
                {continueTarget.progressPct}%
              </Text>
              <View style={[styles.circleArrow, { backgroundColor: palette.accent }]}>
                <AppIcon name="chevron-right" size={18} color={palette.accentText} strokeWidth={2.4} />
              </View>
            </View>
          </View>
        </Pressable>
      </FadeInSection>

      {/* C. 2x2 Quick Access Cards */}
      <FadeInSection delay={120}>
        <View style={styles.quickGrid}>
          {quickCards.map((card) => (
            <Pressable
              key={card.title}
              onPress={card.onPress}
              style={({ pressed }) => [
                styles.quickCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={[styles.quickIconBox, { backgroundColor: palette.accentSoft }]}>
                <AppIcon name={card.icon} size={20} color={palette.accentBright} strokeWidth={2} />
              </View>
              <View style={styles.quickTextWrap}>
                <Text style={[styles.quickTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                  {card.title}
                </Text>
                <Text style={[styles.quickSub, { color: palette.textSecondary }]} numberOfLines={1}>
                  {card.subtitle}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </FadeInSection>

      {/* D. Upcoming Activities */}
      <FadeInSection delay={180}>
        <View style={styles.sectionHeader}>
          <Text style={[typography.h2, { color: palette.textPrimary }]}>Upcoming Activities</Text>
          <Pressable
            onPress={() => navigation.navigate('AssessmentsTab')}
            hitSlop={8}
            style={styles.viewAllBtn}
          >
            <Text style={[styles.viewAllText, { color: palette.accentBright }]}>View All</Text>
            <AppIcon name="chevron-right" size={15} color={palette.accentBright} strokeWidth={2.4} />
          </Pressable>
        </View>

        {upcomingActivities.length === 0 ? (
          <AppCard>
            <Text style={[typography.body, { color: palette.textSecondary, textAlign: 'center' }]}>
              No upcoming assignments or examinations right now.
            </Text>
          </AppCard>
        ) : (
          <View style={{ gap: spacing.sm }}>
            {upcomingActivities.map((act) => (
              <Pressable
                key={act.id}
                onPress={act.onPress}
                style={({ pressed }) => [
                  styles.activityRow,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                    opacity: pressed ? 0.86 : 1,
                  },
                ]}
              >
                <View style={[styles.activityIconBox, { backgroundColor: palette.accentSoft }]}>
                  <AppIcon
                    name={act.kind === 'EXAM' ? 'exams' : 'assignments'}
                    size={19}
                    color={palette.accentBright}
                    strokeWidth={1.9}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.activityTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                    {act.title}
                  </Text>
                  <View style={styles.activityDateRow}>
                    <AppIcon name="calendar" size={12} color={palette.textSecondary} strokeWidth={1.9} />
                    <Text style={[styles.activityDate, { color: palette.textSecondary }]} numberOfLines={1}>
                      {act.dateLabel} · {act.subtitle}
                    </Text>
                  </View>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: act.statusBg }]}>
                  <Text style={[styles.statusBadgeText, { color: act.statusColor }]}>
                    {act.statusLabel}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </FadeInSection>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  welcomeBlock: {
    marginTop: 2,
    marginBottom: 4,
  },
  welcomeSub: {
    fontSize: 15,
    fontWeight: '500',
  },
  welcomeName: {
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 2,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  gradePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  gradePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  metaDivider: {
    width: 1,
    height: 14,
  },
  academicYearText: {
    fontSize: 13,
    fontWeight: '500',
  },
  continueCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  continueInner: {
    padding: spacing.lg,
  },
  continueIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  continueEyebrow: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  continueTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginTop: 2,
  },
  continueMeta: {
    fontSize: 13,
    marginTop: 3,
  },
  continueBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  progressPctText: {
    fontSize: 14,
    fontWeight: '700',
  },
  circleArrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickCard: {
    width: '48.4%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  quickIconBox: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  quickTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  quickTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  quickSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  activityIconBox: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  activityTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  activityDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  activityDate: {
    fontSize: 12,
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    flexShrink: 0,
  },
  statusBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});
