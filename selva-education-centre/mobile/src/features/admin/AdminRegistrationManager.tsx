import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppBadge, AppButton, AppCard, AppInput, StateNotice } from '../../components/ui/Primitives';
import { adminUsersApi } from '../../api/endpoints';

type RegTab = 'ALL' | 'PENDING' | 'STUDENTS' | 'TEACHERS' | 'APPROVED' | 'REJECTED' | 'BLOCKED';

const REG_TABS: Array<{ key: RegTab; label: string }> = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'ALL', label: 'All' },
  { key: 'STUDENTS', label: 'Students' },
  { key: 'TEACHERS', label: 'Teachers' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'BLOCKED', label: 'Blocked' },
];

export const AdminRegistrationsPanel: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { palette } = useTheme();
  const [tab, setTab] = useState<RegTab>('PENDING');
  const [search, setSearch] = useState('');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-registrations', tab, search.trim()],
    queryFn: () =>
      adminUsersApi.listRegistrations({
        tab,
        q: search.trim() || undefined,
      }),
  });

  const items: any[] = data?.items ?? [];
  const counts: Record<string, number> = data?.counts ?? {};

  return (
    <View style={{ gap: spacing.sm }}>
      <AppInput
        label="Search Registrations"
        value={search}
        onChangeText={setSearch}
        placeholder="Name, username, email..."
        autoCapitalize="none"
      />

      <View style={styles.chipRow}>
        {REG_TABS.map((t) => {
          const active = tab === t.key;
          const cnt = counts[t.key];
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? palette.accent : palette.surface,
                  borderColor: active ? palette.accent : palette.border,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  { color: active ? palette.accentText : palette.textPrimary, fontWeight: '600' },
                ]}
              >
                {t.label}
                {typeof cnt === 'number' ? ` (${cnt})` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {isLoading ? (
        <StateNotice title="Loading registration applications..." />
      ) : items.length === 0 ? (
        <StateNotice title="No registration applications in this category." actionLabel="Refresh" onAction={refetch} />
      ) : (
        items.map((app: any) => (
          <AppCard
            key={app.id}
            glass
            onPress={() => navigation.navigate('AdminApplicationDetail', { applicationId: app.id })}
          >
            <View style={styles.rowBetween}>
              <Text style={[typography.h3, { color: palette.textPrimary, flex: 1 }]}>
                {app.user?.fullName || 'Applicant'}
              </Text>
              <AppBadge label={app.role} inverted />
            </View>
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 2 }]}>
              @{app.user?.username}
              {app.user?.email ? ` · ${app.user.email}` : ''}
            </Text>
            <View style={[styles.chipRow, { marginTop: 8 }]}>
              <AppBadge label={String(app.status || '').replace(/_/g, ' ')} />
              {app.role === 'TEACHER' ? (
                <AppBadge label={app.user?.emailVerified ? 'EMAIL VERIFIED' : 'EMAIL UNVERIFIED'} />
              ) : null}
              {app.resubmissionCount > 0 ? (
                <AppBadge label={`Resubmitted ${app.resubmissionCount}/${app.maxResubmissions}`} />
              ) : null}
            </View>
            <Text style={[typography.caption, { color: palette.accent, marginTop: 6, fontWeight: '600' }]}>
              Tap to review details & approve/reject →
            </Text>
          </AppCard>
        ))
      )}
    </View>
  );
};

export const AdminChangeRequestsPanel: React.FC = () => {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [comments, setComments] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: requests, isLoading, refetch } = useQuery({
    queryKey: ['admin-change-requests'],
    queryFn: () => adminUsersApi.listChangeRequests(),
  });

  const decideMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      adminUsersApi.decideChangeRequest(id, {
        decision,
        reviewComment: comments[id]?.trim() || undefined,
      }),
    onSuccess: () => {
      setFeedback('Change request decision recorded.');
      qc.invalidateQueries({ queryKey: ['admin-change-requests'] });
    },
    onError: (e: any) =>
      setFeedback(e?.response?.data?.error?.message || 'Unable to process request.'),
  });

  return (
    <View style={{ gap: spacing.sm }}>
      {feedback ? (
        <Text style={[typography.caption, { color: palette.accent, fontWeight: '600' }]}>{feedback}</Text>
      ) : null}
      {isLoading ? (
        <StateNotice title="Loading change requests..." />
      ) : !requests?.length ? (
        <StateNotice title="No grade/subject change requests." actionLabel="Refresh" onAction={refetch} />
      ) : (
        requests.map((req: any) => (
          <AppCard key={req.id} glass>
            <View style={styles.rowBetween}>
              <Text style={[typography.h3, { color: palette.textPrimary, flex: 1 }]}>
                {req.user?.fullName || 'User'}
              </Text>
              <AppBadge label={req.status} inverted={req.status === 'PENDING'} />
            </View>
            <Text style={[typography.caption, { color: palette.textSecondary }]}>
              {req.user?.role} · {String(req.requestType || '').replace(/_/g, ' ')}
            </Text>
            <Text style={[typography.body, { color: palette.textPrimary, marginTop: 6 }]}>
              {req.reason}
            </Text>
            {req.status === 'PENDING' ? (
              <View style={{ marginTop: spacing.sm }}>
                <AppInput
                  label="Admin Comment (optional)"
                  value={comments[req.id] || ''}
                  onChangeText={(v) => setComments((c) => ({ ...c, [req.id]: v }))}
                />
                <View style={styles.btnRow}>
                  <AppButton
                    title="Approve"
                    onPress={() => decideMut.mutate({ id: req.id, decision: 'APPROVED' })}
                    loading={decideMut.isPending}
                    style={{ flex: 1 }}
                  />
                  <AppButton
                    title="Reject"
                    variant="outline"
                    onPress={() => decideMut.mutate({ id: req.id, decision: 'REJECTED' })}
                    loading={decideMut.isPending}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            ) : req.reviewComment ? (
              <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 6 }]}>
                Admin Note: {req.reviewComment}
              </Text>
            ) : null}
          </AppCard>
        ))
      )}
    </View>
  );
};

export const AdminBlockedEmailsPanel: React.FC = () => {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: blocks, isLoading } = useQuery({
    queryKey: ['admin-blocked-emails'],
    queryFn: () => adminUsersApi.listBlockedEmails(false),
  });

  const blockMut = useMutation({
    mutationFn: () => adminUsersApi.blockEmail({ email: email.trim(), reason: reason.trim() }),
    onSuccess: () => {
      setEmail('');
      setReason('');
      setFeedback({ ok: true, text: 'Email blocked successfully.' });
      qc.invalidateQueries({ queryKey: ['admin-blocked-emails'] });
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Failed to block email.' }),
  });

  const unblockMut = useMutation({
    mutationFn: (id: string) => adminUsersApi.unblockEmail(id, 'Unblocked by administrator'),
    onSuccess: () => {
      setFeedback({ ok: true, text: 'Email unblocked (block history preserved).' });
      qc.invalidateQueries({ queryKey: ['admin-blocked-emails'] });
    },
    onError: (e: any) =>
      setFeedback({ ok: false, text: e?.response?.data?.error?.message || 'Failed to unblock.' }),
  });

  return (
    <View style={{ gap: spacing.sm }}>
      <AppCard glass>
        <Text style={[typography.h3, { color: palette.textPrimary, marginBottom: spacing.xs }]}>
          Block Email Address
        </Text>
        <AppInput
          label="Email Address"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="user@example.com"
        />
        <AppInput
          label="Reason"
          value={reason}
          onChangeText={setReason}
          placeholder="Duplicate spam / policy violation"
        />
        {feedback ? (
          <Text
            style={[
              typography.caption,
              { color: feedback.ok ? palette.success : palette.danger, marginBottom: spacing.xs },
            ]}
          >
            {feedback.text}
          </Text>
        ) : null}
        <AppButton
          title="Block Email"
          onPress={() => {
            if (!email.trim() || !reason.trim()) {
              setFeedback({ ok: false, text: 'Enter both email address and reason.' });
              return;
            }
            blockMut.mutate();
          }}
          loading={blockMut.isPending}
        />
      </AppCard>

      {isLoading ? (
        <StateNotice title="Loading blocked emails..." />
      ) : !blocks?.length ? (
        <StateNotice title="No blocked email records." />
      ) : (
        blocks.map((b: any) => (
          <AppCard key={b.id}>
            <View style={styles.rowBetween}>
              <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700', flex: 1 }]}>
                {b.emailNormalized}
              </Text>
              <AppBadge label={b.isActive ? 'BLOCKED' : 'UNBLOCKED'} inverted={b.isActive} />
            </View>
            <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
              Reason: {b.reason}
            </Text>
            {b.isActive ? (
              <AppButton
                title="Unblock Email"
                variant="outline"
                onPress={() => unblockMut.mutate(b.id)}
                loading={unblockMut.isPending}
                style={{ marginTop: spacing.sm }}
              />
            ) : null}
          </AppCard>
        ))
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.pill, borderWidth: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  btnRow: { flexDirection: 'row', gap: 8 },
});
