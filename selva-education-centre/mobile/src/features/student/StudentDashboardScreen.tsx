import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { useMotion } from '../../theme/MotionContext';
import { radii, ResolvedThemeName, spacing, SubjectCardTheme, typography } from '../../theme/tokens';
import {
  ActionGridTile,
  AnimatedProgressBar,
  AppBadge,
  AppCard,
  BrandHeader,
  FadeInSection,
  ScreenContainer,
  SegmentedTabs,
  SkeletonCard,
  StateNotice,
} from '../../components/ui/Primitives';
import { AppIcon, AppIconName } from '../../components/icons/NavIcons';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { useAuthStore } from '../../store/authStore';
import { studentApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const SubjectHeroCard: React.FC<{
  title: string;
  subtitle: string;
  tag: string;
  heroTheme: SubjectCardTheme;
  themeKey: ResolvedThemeName;
  icon: React.ReactNode;
  variant: 'math' | 'science';
  onPress: () => void;
}> = ({ title, subtitle, tag, heroTheme, themeKey, icon, variant, onPress }) => {
  const { isReduceMotionActive } = useMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const gradId = `heroGrad-${variant}-${themeKey}`;
  const spotId = `heroSpot-${variant}-${themeKey}`;

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => {
        if (!isReduceMotionActive) scale.value = withSpring(0.965, { damping: 18, stiffness: 320 });
      }}
      onPressOut={() => {
        if (!isReduceMotionActive) scale.value = withSpring(1, { damping: 18, stiffness: 320 });
      }}
      style={[
        styles.subjectCard,
        {
          borderColor: heroTheme.borderColor,
          backgroundColor: heroTheme.gradMid,
        },
        animatedStyle,
      ]}
    >
      {/* Multi-stop linear gradient + radial spotlight + geometric micro-mesh */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 180 164" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={heroTheme.gradStart} stopOpacity="1" />
              <Stop offset="0.52" stopColor={heroTheme.gradMid} stopOpacity="1" />
              <Stop offset="1" stopColor={heroTheme.gradEnd} stopOpacity="1" />
            </LinearGradient>
            <RadialGradient id={spotId} cx="85%" cy="18%" r="68%">
              <Stop offset="0" stopColor={heroTheme.spotlight} stopOpacity={heroTheme.spotlightOpacity} />
              <Stop offset="1" stopColor={heroTheme.spotlight} stopOpacity="0" />
            </RadialGradient>
          </Defs>

          <Rect x="0" y="0" width="180" height="164" fill={`url(#${gradId})`} />
          <Rect x="0" y="0" width="180" height="164" fill={`url(#${spotId})`} />

          {variant === 'math' ? (
            <>
              {/* Coordinate crosshairs & harmonic sine wave */}
              <Path d="M126 0 V164 M0 112 H180" stroke={heroTheme.meshStroke} strokeWidth="0.75" strokeDasharray="3 4" />
              <Path
                d="M-10 124 C 35 88, 85 154, 140 112 C 165 92, 180 102, 195 96"
                stroke={heroTheme.meshStroke}
                strokeWidth="1.2"
                fill="none"
              />
              {/* Golden-ratio compass arc */}
              <Path
                d="M 118 0 A 62 62 0 0 0 180 62"
                stroke={heroTheme.meshStroke}
                strokeWidth="1"
                fill="none"
              />
            </>
          ) : (
            <>
              {/* Dual tilted atomic orbital ellipses + electron nodes */}
              <Ellipse
                cx="146"
                cy="38"
                rx="34"
                ry="13"
                rotation="-28"
                origin="146, 38"
                stroke={heroTheme.meshStroke}
                strokeWidth="1"
                fill="none"
              />
              <Ellipse
                cx="146"
                cy="38"
                rx="34"
                ry="13"
                rotation="32"
                origin="146, 38"
                stroke={heroTheme.meshStroke}
                strokeWidth="1"
                fill="none"
              />
              <Circle cx="146" cy="38" r="2.6" fill={heroTheme.meshStroke} />
              <Circle cx="172" cy="24" r="2.2" fill={heroTheme.meshStroke} />
              <Circle cx="122" cy="52" r="2.2" fill={heroTheme.meshStroke} />
              <Path d="M0 132 H180" stroke={heroTheme.meshStroke} strokeWidth="0.75" strokeDasharray="2 4" />
            </>
          )}
        </Svg>
      </View>

      {/* Top 1px inner specular highlight hairline */}
      <View
        pointerEvents="none"
        style={[styles.subjectSpecular, { backgroundColor: heroTheme.specularColor }]}
      />

      {/* Top Row: frosted icon squircle + micro-tag pill */}
      <View style={styles.subjectTopRow}>
        <View
          style={[
            styles.subjectIconWrap,
            { backgroundColor: heroTheme.iconBg, borderColor: heroTheme.iconBorder },
          ]}
        >
          {icon}
        </View>
        <View style={[styles.subjectTag, { backgroundColor: heroTheme.tagBg }]}>
          <Text style={[styles.subjectTagText, { color: heroTheme.tagText }]}>{tag}</Text>
        </View>
      </View>

      {/* Title & Subtitle */}
      <View style={{ marginTop: spacing.xs }}>
        <Text style={[typography.h3, { color: heroTheme.textColor, fontWeight: '800' }]} numberOfLines={1}>
          {title}
        </Text>
        <Text
          style={[typography.caption, { color: heroTheme.subtextColor, marginTop: 2 }]}
          numberOfLines={2}
        >
          {subtitle}
        </Text>
      </View>

      {/* Bottom Row: Explore micro-label + circular CTA button */}
      <View style={styles.subjectFooter}>
        <Text style={[styles.exploreLabel, { color: heroTheme.subtextColor }]}>Explore</Text>
        <View style={[styles.subjectGoBtn, { backgroundColor: heroTheme.ctaBg }]}>
          <AppIcon name="chevron-right" color={heroTheme.ctaIcon} size={15} strokeWidth={2.6} />
        </View>
      </View>
    </AnimatedPressable>
  );
};

export const StudentDashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const authUser = useAuthStore((s) => s.user);
  const [activeBottomTab, setActiveBottomTab] = useState<'exam' | 'announcements'>('exam');

  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: studentApi.getDashboard,
  });

  if (isLoading) {
    return (
      <ScreenContainer>
        <BrandHeader subtitle="Mathematics & Science" />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </ScreenContainer>
    );
  }
  if (isError || !data) {
    return (
      <ScreenContainer>
        <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError />
      </ScreenContainer>
    );
  }

  const firstExam = data.upcomingExams?.[0];
  const progressPct = data.recentResults?.length ? Math.min(100, Math.round(data.recentResults[0]?.percentage ?? 60)) : 60;
  const annCount = data.recentAnnouncements?.length ?? 0;

  const quickLinks: Array<{ label: string; route: string; icon: AppIconName }> = [
    { label: t('student.attendance'), route: 'Attendance', icon: 'check-circle' },
    { label: t('student.fees'), route: 'Fees', icon: 'wallet' },
    { label: t('student.calendar'), route: 'Calendar', icon: 'calendar' },
    { label: t('student.help'), route: 'HelpSupport', icon: 'help' },
  ];

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => {
            refetch();
          }}
          tintColor={palette.activeNavTint}
        />
      }
    >
      <BrandHeader
        subtitle="Mathematics & Science"
        rightElement={
          <View style={styles.headerActions}>
            <AppCard glass onPress={() => navigation.navigate('NotificationsTab')} style={styles.bellBtn}>
              <AppIcon name="bell" size={19} color={palette.textPrimary} strokeWidth={2} />
              {(data.unreadNotificationsCount ?? 0) > 0 ? (
                <View style={[styles.bellDot, { backgroundColor: palette.accent, borderColor: palette.surface }]} />
              ) : null}
            </AppCard>
            <AppCard glass onPress={() => navigation.navigate('Settings')} style={styles.bellBtn}>
              <UserAvatar uri={authUser?.profileImageUrl} role={authUser?.role ?? 'STUDENT'} size={40} />
            </AppCard>
          </View>
        }
      />

      <FadeInSection delay={0}>
        <View style={styles.greetingBlock}>
          <Text style={[typography.body, { color: palette.textSecondary }]}>Welcome back,</Text>
          <Text style={[typography.display, { color: palette.textPrimary }]}>
            {data.student?.user?.fullName} 👋
          </Text>
          <View style={{ marginTop: 6 }}>
            <AppBadge
              label={pickLocalized(lang, data.student?.grade?.nameEn, data.student?.grade?.nameTa) || 'Grade 10'}
              inverted
            />
          </View>
        </View>
      </FadeInSection>

      {/* Dynamic Registered Subjects (Spotlight Bento Hero Cards) */}
      <FadeInSection delay={60}>
        {data.subjects && data.subjects.length > 0 ? (
          <View style={styles.subjectRow}>
            {data.subjects.map((sub: any, idx: number) => {
              const code = String(sub.code || '').toUpperCase();
              const isMath = code.startsWith('MATH');
              const isScience = code.startsWith('SCI');
              const variant: 'math' | 'science' = isScience ? 'science' : isMath ? 'math' : idx % 2 === 1 ? 'science' : 'math';
              const heroTheme = variant === 'science' ? palette.scienceHero : palette.mathHero;
              const tag = isMath ? 'G1–11 • A/L' : isScience ? 'G6–11 • LAB' : code.slice(0, 6);
              const subtitle =
                pickLocalized(lang, sub.descriptionEn, sub.descriptionTa) ||
                (isMath
                  ? 'Grades 1 – 11 & GCE A/L'
                  : isScience
                    ? 'Grades 6 – 11 Curriculum & Practical'
                    : pickLocalized(lang, data.student?.grade?.nameEn, data.student?.grade?.nameTa) || 'Registered Subject');

              return (
                <View key={sub.id} style={data.subjects.length === 1 ? { flex: 1 } : styles.subjectHalfWrap}>
                  <SubjectHeroCard
                    title={pickLocalized(lang, sub.nameEn, sub.nameTa)}
                    subtitle={subtitle}
                    tag={tag}
                    heroTheme={heroTheme}
                    themeKey={palette.name}
                    variant={variant}
                    icon={
                      isMath ? (
                        <Svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M5 7h14M9.5 7v9.5c0 .8-.4 1.5-1 1.8M14.8 7v8.2a2.2 2.2 0 0 0 2.2 2.2c.6 0 1.1-.2 1.5-.6"
                            stroke={heroTheme.iconColor}
                            strokeWidth="2.1"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                      ) : isScience ? (
                        <Svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                          <Path
                            d="M9 3H15M10 3V8.5L5.5 17.2C4.8 18.5 5.7 20 7.2 20H16.8C18.3 20 19.2 18.5 18.5 17.2L14 8.5V3"
                            stroke={heroTheme.iconColor}
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                      ) : (
                        <AppIcon name="learn" size={20} color={heroTheme.iconColor} strokeWidth={2.1} />
                      )
                    }
                    onPress={() => navigation.navigate('LearnTab', { initialSubjectCode: sub.code })}
                  />
                </View>
              );
            })}
          </View>
        ) : (
          <AppCard glass>
            <Text style={[typography.body, { color: palette.textSecondary, textAlign: 'center' }]}>
              No subjects registered yet. Contact Selva Education Centre admin.
            </Text>
          </AppCard>
        )}
      </FadeInSection>

      {/* 3x2 Quick Action Tile Grid with Lucide-style vector icons */}
      <FadeInSection delay={120}>
        <View style={styles.gridRow}>
          <ActionGridTile label={t('student.timetable')} iconName="calendar" onPress={() => navigation.navigate('TimetableTab')} />
          <ActionGridTile label={t('student.bookmarks')} iconName="bookmark" onPress={() => navigation.navigate('Bookmarks')} />
          <ActionGridTile label="Videos" iconName="video" onPress={() => navigation.navigate('LearnTab')} />
          <ActionGridTile
            label={t('student.assignments')}
            iconName="assignments"
            onPress={() => navigation.navigate('AssessmentsTab', { initialFilter: 'ASSIGNMENT' })}
          />
          <ActionGridTile
            label={t('nav.exams')}
            iconName="exams"
            onPress={() => navigation.navigate('AssessmentsTab', { initialFilter: 'EXAM' })}
          />
          <ActionGridTile label={t('student.recentResults')} iconName="trophy" onPress={() => navigation.navigate('Progress')} />
        </View>
      </FadeInSection>

      {/* Continue Learning Progress Card */}
      <FadeInSection delay={180}>
        <AppCard glass glow onPress={() => navigation.navigate('LearnTab')} style={styles.continueCard}>
          <View style={styles.continueTop}>
            <View style={[styles.curveThumb, { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke }]}>
              <Svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <Path
                  d="M4 18C6.5 18 7.5 7 12 7C16.5 7 17.5 18 20 18"
                  stroke={palette.accent}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <Path d="M3 14H21" stroke={palette.textSecondary} strokeWidth="1.2" strokeDasharray="2 2" />
              </Svg>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[typography.h3, { color: palette.textPrimary, fontWeight: '700' }]}>
                Continue Learning
              </Text>
              <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]} numberOfLines={1}>
                {firstExam
                  ? pickLocalized(lang, firstExam.titleEn, firstExam.titleTa)
                  : data.subjects?.[0]
                    ? pickLocalized(lang, data.subjects[0].nameEn, data.subjects[0].nameTa)
                    : 'Mathematics & Science'}
              </Text>
              <View style={styles.progressRow}>
                <View style={{ flex: 1 }}>
                  <AnimatedProgressBar progress={progressPct} />
                </View>
                <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700' }]}>
                  {progressPct}%
                </Text>
              </View>
            </View>
            <View style={[styles.circleGo, { backgroundColor: palette.accent }]}>
              <AppIcon name="chevron-right" size={18} color={palette.accentText} strokeWidth={2.5} />
            </View>
          </View>
        </AppCard>
      </FadeInSection>

      {/* Upcoming Exam & Announcements Sliding Segmented Tabs */}
      <FadeInSection delay={220}>
        <SegmentedTabs
          options={[
            { key: 'exam', label: 'Upcoming Exam' },
            { key: 'announcements', label: t('student.announcements'), badgeCount: annCount },
          ]}
          activeKey={activeBottomTab}
          onSelect={(key) => setActiveBottomTab(key as 'exam' | 'announcements')}
          style={{ marginBottom: spacing.sm }}
        />

        {activeBottomTab === 'exam' ? (
          firstExam ? (
            <AppCard glass onPress={() => navigation.navigate('AssessmentsTab', { initialFilter: 'EXAM' })} style={styles.examRowCard}>
              <View style={[styles.examIconBox, { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke }]}>
                <AppIcon name="calendar" size={19} color={palette.accent} strokeWidth={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700' }]}>
                  {pickLocalized(lang, firstExam.titleEn, firstExam.titleTa)}
                </Text>
                <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
                  {firstExam.durationMinutes} min · {firstExam.totalMarks} marks
                </Text>
              </View>
              <AppIcon name="chevron-right" size={18} color={palette.textSecondary} strokeWidth={2.2} />
            </AppCard>
          ) : (
            <AppCard glass>
              <Text style={[typography.caption, { color: palette.textSecondary, textAlign: 'center' }]}>
                No upcoming exams in the next 7 days.
              </Text>
            </AppCard>
          )
        ) : data.recentAnnouncements?.length ? (
          <View style={{ gap: spacing.sm }}>
            {data.recentAnnouncements.map((ann: any) => (
              <AppCard glass key={ann.id}>
                <AppBadge label={ann.scope} inverted={ann.isPinned} />
                <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>
                  {pickLocalized(lang, ann.titleEn, ann.titleTa)}
                </Text>
                <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>
                  {pickLocalized(lang, ann.bodyEn, ann.bodyTa)}
                </Text>
              </AppCard>
            ))}
          </View>
        ) : (
          <AppCard glass>
            <Text style={[typography.caption, { color: palette.textSecondary, textAlign: 'center' }]}>
              {t('common.noData')}
            </Text>
          </AppCard>
        )}
      </FadeInSection>

      {/* Quick Academic Links (2x2 glass grid) */}
      <FadeInSection delay={260}>
        <View style={styles.gridRow}>
          {quickLinks.map((item) => (
            <AppCard glass key={item.route} onPress={() => navigation.navigate(item.route)} style={styles.miniShortcut}>
              <View style={[styles.miniIconWrap, { backgroundColor: palette.accentSoft, borderColor: palette.motionStroke }]}>
                <AppIcon name={item.icon} size={16} color={palette.accent} strokeWidth={2} />
              </View>
              <Text
                style={[typography.caption, { color: palette.textPrimary, fontWeight: '600', flex: 1 }]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <AppIcon name="chevron-right" size={14} color={palette.textSecondary} strokeWidth={2.2} />
            </AppCard>
          ))}
        </View>
      </FadeInSection>
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  bellBtn: {
    width: 42,
    height: 42,
    padding: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 1.5,
  },
  greetingBlock: {
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  subjectRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  subjectHalfWrap: {
    flexBasis: '47%',
    flexGrow: 1,
  },
  subjectCard: {
    flex: 1,
    borderRadius: radii.xl - 2,
    borderWidth: 1.2,
    padding: spacing.md,
    minHeight: 164,
    justifyContent: 'space-between',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  subjectSpecular: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 1,
  },
  subjectTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  subjectIconWrap: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subjectTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  subjectTagText: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  subjectFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  exploreLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  subjectGoBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  continueCard: {
    padding: spacing.md,
  },
  continueTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  curveThumb: {
    width: 54,
    height: 54,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleGo: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 6,
  },
  examRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
  },
  examIconBox: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniShortcut: {
    flexBasis: '47%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
  },
  miniIconWrap: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
