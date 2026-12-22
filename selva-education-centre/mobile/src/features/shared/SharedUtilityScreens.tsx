import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeContext';
import { typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, ScreenContainer, StateNotice } from '../../components/ui/Primitives';
import { operationsApi } from '../../api/endpoints';
import { usePreferencesStore } from '../../store/preferencesStore';
import { pickLocalized } from '../../i18n';

export const NotificationsScreen: React.FC = () => {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const lang = usePreferencesStore((s) => s.language);
  const qc = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['notifications'],
    queryFn: operationsApi.getNotifications,
  });

  const markAll = useMutation({
    mutationFn: operationsApi.markAllNotificationsRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markOne = useMutation({
    mutationFn: operationsApi.markNotificationRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <ScreenContainer>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[typography.h1, { color: palette.textPrimary }]}>{t('student.notifications')}</Text>
        <AppButton title="Mark All Read" onPress={() => markAll.mutate()} variant="outline" />
      </View>

      {isLoading ? <StateNotice title={t('common.loading')} /> : null}
      {isError ? <StateNotice title={t('common.errorGeneric')} actionLabel={t('common.retry')} onAction={refetch} isError /> : null}
      {data && data.length === 0 ? <StateNotice title={t('common.noData')} /> : null}

      {data?.map((n: any) => (
        <AppCard key={n.id} onPress={() => !n.isRead && markOne.mutate(n.id)}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <AppBadge label={n.type} inverted={!n.isRead} />
            <Text style={[typography.caption, { color: palette.textSecondary }]}>{n.createdAt.slice(0, 10)}</Text>
          </View>
          <Text style={[typography.h3, { color: palette.textPrimary }]}>{pickLocalized(lang, n.titleEn, n.titleTa)}</Text>
          <Text style={[typography.body, { color: palette.textSecondary, marginTop: 4 }]}>{pickLocalized(lang, n.bodyEn, n.bodyTa)}</Text>
        </AppCard>
      ))}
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
