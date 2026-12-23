import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { operationsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';
import { NotificationPriority } from '../../types/domain';
import { resolveNotificationNavigationTarget } from '../../utils/notificationDeepLink';

export const NotificationsScreen: React.FC<{ navigation?: any }> = ({ navigation }) => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const priorityColors: Record<NotificationPriority, string> = {
    MEDIUM: palette.info,
    IMPORTANT: palette.warning,
    HIGHEST: palette.danger,
  };
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();
  const [priorityFilter, setPriorityFilter] = useState<NotificationPriority | undefined>(undefined);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['notifications', priorityFilter],
    queryFn: () => operationsApi.getNotifications(priorityFilter ? { priority: priorityFilter } : undefined),
  });

  const { data: unread } = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: operationsApi.getUnreadCount,
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['notifications-unread'] });
    qc.invalidateQueries({ queryKey: ['student-dashboard'] });
  };

  const markAll = useMutation({
    mutationFn: operationsApi.markAllNotificationsRead,
    onSuccess: invalidateAll,
  });

  const markOne = useMutation({
    mutationFn: operationsApi.markNotificationRead,
    onSuccess: invalidateAll,
  });

  const removeOne = useMutation({
    mutationFn: operationsApi.deleteNotification,
    onSuccess: invalidateAll,
  });

  return (
    <ScreenContainer>
      <View style={styles.headerBlock}>
        <View style={styles.rowBetween}>
          <Text
            style={[typography.h1, { color: palette.textPrimary, flex: 1, flexShrink: 1 }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {t('student.notifications')}
          </Text>
          <Pressable
            onPress={() => markAll.mutate()}
            disabled={markAll.isPending || (unread != null && unread.unreadCount === 0)}
            accessibilityRole="button"
            accessibilityLabel="Mark all notifications as read"
            style={({ pressed }) => [
              styles.markAllBtn,
              {
                borderColor: palette.accent,
                backgroundColor: pressed ? palette.accentSoft : palette.surfaceGlass,
                opacity: markAll.isPending || (unread != null && unread.unreadCount === 0) ? 0.55 : 1,
              },
            ]}
          >
            <Text style={[typography.caption, { color: palette.accent, fontWeight: '700' }]} numberOfLines={1}>
              {markAll.isPending ? '...' : 'Mark All Read'}
            </Text>
          </Pressable>
        </View>
        {unread ? (
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
            {unread.unreadCount} unread ·{' '}
            <Text style={{ color: priorityColors.HIGHEST, fontWeight: '700' }}>
              {unread.byPriority.HIGHEST} Highest
            </Text>{' '}
            ·{' '}
            <Text style={{ color: priorityColors.IMPORTANT, fontWeight: '700' }}>
              {unread.byPriority.IMPORTANT} Important
            </Text>{' '}
            ·{' '}
            <Text style={{ color: priorityColors.MEDIUM, fontWeight: '700' }}>
              {unread.byPriority.MEDIUM} Medium
            </Text>
          </Text>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {([undefined, 'HIGHEST', 'IMPORTANT', 'MEDIUM'] as Array<NotificationPriority | undefined>).map((key) => {
          const active = priorityFilter === key;
          const color = key ? priorityColors[key] : palette.accent;
          return (
            <Pressable
              key={key ?? 'ALL'}
              onPress={() => setPriorityFilter(key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? color : palette.surface,
                  borderColor: key ? color : palette.border,
                },
              ]}
            >
              <Text style={[typography.caption, { color: active ? '#FFFFFF' : palette.textPrimary, fontWeight: '600' }]}>
                {key ?? t('common.all')}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}

      {data?.map((n) => {
        const pColor = n.priorityColor || priorityColors[n.priority] || priorityColors.MEDIUM;
        const navTarget = resolveNotificationNavigationTarget({
          referenceType: n.referenceType,
          referenceId: n.referenceId,
          type: n.type,
        });
        return (
          <AppCard
            glass
            key={n.id}
            onPress={() => !n.isRead && markOne.mutate(n.id)}
            style={{ borderLeftWidth: 4, borderLeftColor: pColor, opacity: n.isRead ? 0.78 : 1 }}
          >
            <View style={[styles.rowBetween, { marginBottom: 6 }]}>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap', flex: 1, flexShrink: 1 }}>
                <View style={[styles.priorityPill, { backgroundColor: pColor }]}>
                  <Text style={styles.priorityPillText}>{n.priorityLabel || n.priority}</Text>
                </View>
                <AppBadge label={n.type} inverted={!n.isRead} />
              </View>
              <Text style={[typography.caption, { color: palette.textSecondary, flexShrink: 0 }]}>{n.createdAt.slice(0, 10)}</Text>
            </View>
            <Text style={[typography.h3, { color: palette.textPrimary }]}>{pickLocalized(lang, n.titleEn, n.titleTa)}</Text>
            <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>{pickLocalized(lang, n.bodyEn, n.bodyTa)}</Text>
            {navTarget ? (
              <Pressable
                onPress={() => {
                  if (!n.isRead) markOne.mutate(n.id);
                  navigation?.navigate(navTarget.screen, navTarget.params);
                }}
                style={[styles.deepLinkBtn, { borderColor: palette.accent, backgroundColor: palette.accentSoft }]}
              >
                <Text style={[typography.caption, { color: palette.accent, fontWeight: '700' }]}>
                  {navTarget.actionLabel} →
                </Text>
              </Pressable>
            ) : null}
            <View style={[styles.rowBetween, { marginTop: spacing.xs }]}>
              <Text style={[typography.caption, { color: n.isRead ? palette.textSecondary : palette.accent }]}>
                {n.isRead ? 'Read' : 'Tap to mark read'}
              </Text>
              <Pressable onPress={() => removeOne.mutate(n.id)} hitSlop={8}>
                <Text style={[typography.caption, { color: palette.danger, fontWeight: '600' }]}>
                  {t('common.delete')}
                </Text>
              </Pressable>
            </View>
          </AppCard>
        );
      })}
    </ScreenContainer>
  );
};

export const CalendarScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['calendar'], queryFn: operationsApi.getCalendar });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.calendar')}</Text>
      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}
      {data?.map((ev: any) => (
        <AppCard key={ev.id}>
          <AppBadge label={ev.eventType} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 8 }]}>
            {pickLocalized(lang, ev.titleEn, ev.titleTa)}
          </Text>
          <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
            {ev.startDate.slice(0, 10)} → {ev.endDate.slice(0, 10)}
          </Text>
          {ev.descriptionEn ? (
            <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]}>
              {pickLocalized(lang, ev.descriptionEn, ev.descriptionTa)}
            </Text>
          ) : null}
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

export const HelpSupportScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const { data: faqs } = useQuery({ queryKey: ['faqs'], queryFn: operationsApi.getFaqs });
  const { data: tickets } = useQuery({ queryKey: ['tickets'], queryFn: operationsApi.getTickets });

  const submitTicket = useMutation({
    mutationFn: () => operationsApi.createTicket({ subject, message }),
    onSuccess: () => {
      setSubject('');
      setMessage('');
      qc.invalidateQueries({ queryKey: ['tickets'] });
    },
  });

  return (
    <ScreenContainer>
      <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.help')}</Text>

      <Text style={[typography.h2, { color: palette.textPrimary }]}>FAQs</Text>
      {faqs?.map((faq: any) => (
        <AppCard key={faq.id}>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{pickLocalized(lang, faq.questionEn, faq.questionTa)}</Text>
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 6 }]}>
            {pickLocalized(lang, faq.answerEn, faq.answerTa)}
          </Text>
        </AppCard>
      ))}

      <AppCard>
        <Text style={[typography.h2, { color: palette.textPrimary, marginBottom: 10 }]}>Submit Support Request</Text>
        <AppInput label="Subject" value={subject} onChangeText={setSubject} />
        <AppInput label="Message" value={message} onChangeText={setMessage} multiline />
        <AppButton title={t('common.submit')} onPress={() => submitTicket.mutate()} loading={submitTicket.isPending} />
      </AppCard>

      {tickets?.map((tk: any) => (
        <AppCard key={tk.id}>
          <AppBadge label={tk.status} />
          <Text style={[typography.h3, { color: palette.textPrimary, marginTop: 6 }]}>{tk.subject}</Text>
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>{tk.message}</Text>
          {tk.adminReply ? (
            <Text style={[typography.bodyMedium, { color: palette.success, marginTop: 8 }]}>Reply: {tk.adminReply}</Text>
          ) : null}
        </AppCard>
      ))}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  headerBlock: { gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  markAllBtn: {
    flexShrink: 0,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: { gap: 8, paddingVertical: 4 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  priorityPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  priorityPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  deepLinkBtn: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
});
