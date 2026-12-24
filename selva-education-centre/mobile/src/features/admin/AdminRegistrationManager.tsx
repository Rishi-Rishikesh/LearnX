import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import {
  AppBadge,
  AppButton,
  AppCard,
  AppInput,
  SkeletonCard,
  StateNotice,
} from '../../components/ui/Primitives';
import { UserAvatar } from '../../components/ui/UserAvatar';
import { AppIcon } from '../../components/icons/NavIcons';
import { adminUsersApi } from '../../api/endpoints';

type RegCategory = 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED' | 'ALL';
type RoleFilter = 'ALL' | 'STUDENT' | 'TEACHER';
type DateRangeFilter = 'ANY' | 'TODAY' | '7D' | '30D';

const CATEGORY_TABS: Array<{ key: RegCategory; label: string; countKey: string }> = [
  { key: 'PENDING', label: 'Pending', countKey: 'pending' },
  { key: 'APPROVED', label: 'Approved', countKey: 'approved' },
  { key: 'REJECTED', label: 'Rejected', countKey: 'rejected' },
  { key: 'BLOCKED', label: 'Blocked', countKey: 'blocked' },
  { key: 'ALL', label: 'All Applications', countKey: 'all' },
];

function computeFromDate(range: DateRangeFilter): string | undefined {
  if (range === 'ANY') return undefined;
  const now = new Date();
  if (range === 'TODAY') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return start.toISOString();
  }
  const days = range === '7D' ? 7 : 30;
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

function getStatusVisual(
  status: string,
  palette: ReturnType<typeof useTheme>['palette'],
): { label: string; color: string; bg: string } {
  switch (status) {
    case 'APPROVED':
      return { label: 'Approved', color: palette.success, bg: palette.successBg };
    case 'PENDING_ADMIN_APPROVAL':
      return { label: 'Pending Review', color: palette.warning, bg: palette.warningBg };
    case 'PENDING_EMAIL_VERIFICATION':
      return { label: 'Awaiting Email OTP', color: palette.info, bg: palette.infoBg };
    case 'LOCKED_MAX_RESUBMISSIONS':
      return { label: 'Locked (Max 3)', color: palette.danger, bg: palette.dangerBg };
    case 'REJECTED':
      return { label: 'Rejected', color: palette.danger, bg: palette.dangerBg };
    case 'BLOCKED':
      return { label: 'Blocked', color: palette.danger, bg: palette.dangerBg };
    default:
      return { label: status.replace(/_/g, ' '), color: palette.textSecondary, bg: palette.surfaceMuted };
  }
}

export const AdminRegistrationsPanel: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { palette } = useTheme();
  const [category, setCategory] = useState<RegCategory>('PENDING');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('ANY');
  const [search, setSearch] = useState('');

  const fromDate = useMemo(() => computeFromDate(dateRange), [dateRange]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-registrations', category, roleFilter, dateRange, search.trim()],
    queryFn: () =>
      adminUsersApi.listRegistrations({
        category,
        role: roleFilter === 'ALL' ? undefined : roleFilter,
        q: search.trim() || undefined,
        fromDate,
      }),
  });

  const items: any[] = data?.items ?? [];
  const counts: Record<string, number> = data?.counts ?? {};
  const pendingCount = counts.pending ?? 0;

  return (
    <View style={{ gap: spacing.sm }}>
      {/* Prominent Pending Applications Banner */}
      {pendingCount > 0 && category !== 'PENDING' ? (
        <Pressable
          onPress={() => setCategory('PENDING')}
          style={[
            styles.pendingBanner,
            { backgroundColor: palette.accentSoft, borderColor: palette.accent },
          ]}
        >
          <View style={[styles.pendingDot, { backgroundColor: palette.accent }]} />
          <Text style={[typography.caption, { color: palette.textPrimary, fontWeight: '700', flex: 1 }]}>
            {pendingCount} pending application{pendingCount === 1 ? '' : 's'} awaiting Admin review
          </Text>
          <Text style={[typography.caption, { color: palette.accentBright, fontWeight: '700' }]}>
            Review ›
          </Text>
        </Pressable>
      ) : null}

      {/* Search Bar */}
      <AppInput
        leftIcon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Search name, email, username, or YYYY-MM-DD..."
        autoCapitalize="none"
      />

      {/* 5 Separate Status Category Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollChips}>
        {CATEGORY_TABS.map((t) => {
          const active = category === t.key;
          const cnt = counts[t.countKey];
          return (
            <Pressable
              key={t.key}
              onPress={() => setCategory(t.key)}
              style={[
                styles.catTab,
                {
                  backgroundColor: active ? palette.accent : palette.surface,
                  borderColor: active ? palette.accent : palette.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.catTabText,
                  { color: active ? palette.accentText : palette.textPrimary },
                ]}
              >
                {t.label}
              </Text>
              {typeof cnt === 'number' ? (
                <View
                  style={[
                    styles.catCountPill,
                    {
                      backgroundColor: active ? 'rgba(255,255,255,0.22)' : palette.surfaceElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.catCountText,
                      { color: active ? palette.accentText : palette.textSecondary },
                    ]}
                  >
                    {cnt}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Role Filter + Registration Date Filter */}
      <View style={styles.filterGroup}>
        <View style={styles.chipRow}>
          {(
            [
              { key: 'ALL', label: 'All Roles' },
              { key: 'STUDENT', label: 'Students' },
              { key: 'TEACHER', label: 'Teachers' },
            ] as const
          ).map((r) => {
            const active = roleFilter === r.key;
            return (
              <Pressable
                key={r.key}
                onPress={() => setRoleFilter(r.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? palette.accentSoft : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? palette.accentBright : palette.textSecondary },
                  ]}
                >
                  {r.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollChips}>
          {(
            [
              { key: 'ANY', label: 'Any Date' },
              { key: 'TODAY', label: 'Today' },
              { key: '7D', label: 'Last 7 Days' },
              { key: '30D', label: 'Last 30 Days' },
            ] as const
          ).map((d) => {
            const active = dateRange === d.key;
            return (
              <Pressable
                key={d.key}
                onPress={() => setDateRange(d.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? palette.surfaceElevated : palette.surface,
                    borderColor: active ? palette.accentBright : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? palette.textPrimary : palette.textMuted },
                  ]}
                >
                  {d.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Application Cards List */}
      {isLoading ? (
        <View style={{ gap: spacing.sm }}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      ) : isError ? (
        <StateNotice
          title="Unable to load registration applications."
          actionLabel="Retry"
          onAction={refetch}
          isError
        />
      ) : items.length === 0 ? (
        <StateNotice
          title="No applications match the current filters."
          actionLabel="Refresh"
          onAction={refetch}
        />
      ) : (
        items.map((app: any) => {
          const isPending =
            app.status === 'PENDING_ADMIN_APPROVAL' || app.status === 'PENDING_EMAIL_VERIFICATION';
          const statusVis = getStatusVisual(String(app.status || ''), palette);
          const regDate = app.submittedAt ? String(app.submittedAt).slice(0, 10) : '—';
          const resubCount = app.resubmissionCount ?? 0;
          const maxResub = app.maxResubmissions ?? 3;
          const isTeacherVerified = Boolean(app.user?.emailVerifiedAt);

          return (
            <Pressable
              key={app.id}
              onPress={() => navigation.navigate('AdminApplicationDetail', { applicationId: app.id })}
              style={({ pressed }) => [
                styles.appCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: isPending ? palette.accent : palette.border,
                  opacity: pressed ? 0.88 : 1,
                },
              ]}
            >
              <View style={styles.cardTopRow}>
                <UserAvatar
                  uri={app.user?.profileImageUrl}
                  role={app.role || 'STUDENT'}
                  size={46}
                  borderColor={isPending ? palette.accent : palette.border}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.nameRoleRow}>
                    <Text style={[styles.applicantName, { color: palette.textPrimary }]} numberOfLines={1}>
                      {app.user?.fullName || 'Applicant'}
                    </Text>
                    <View
                      style={[
                        styles.roleBadge,
                        { backgroundColor: app.role === 'TEACHER' ? palette.infoBg : palette.accentSoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.roleBadgeText,
                          { color: app.role === 'TEACHER' ? palette.info : palette.accentBright },
                        ]}
                      >
                        {app.role === 'TEACHER' ? 'Teacher' : 'Student'}
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.subLine, { color: palette.textSecondary }]} numberOfLines={1}>
                    @{app.user?.username}
                    {app.user?.email ? ` · ${app.user.email}` : ''}
                  </Text>
                  <Text style={[styles.dateLine, { color: palette.textMuted }]}>
                    Submitted: {regDate}
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={palette.textMuted} />
              </View>

              <View style={[styles.cardFooter, { borderTopColor: palette.divider }]}>
                <View style={[styles.statusPill, { backgroundColor: statusVis.bg }]}>
                  <Text style={[styles.statusPillText, { color: statusVis.color }]}>
                    {statusVis.label}
                  </Text>
                </View>

                {app.role === 'TEACHER' ? (
                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: isTeacherVerified ? palette.successBg : palette.warningBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        { color: isTeacherVerified ? palette.success : palette.warning },
                      ]}
                    >
                      {isTeacherVerified ? 'Email Verified' : 'Email Unverified'}
                    </Text>
                  </View>
                ) : null}

                <View style={[styles.resubPill, { backgroundColor: palette.surfaceElevated }]}>
                  <Text
                    style={[
                      styles.resubText,
                      { color: resubCount >= maxResub ? palette.danger : palette.textSecondary },
                    ]}
                  >
                    Resubmissions: {resubCount}/{maxResub}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        })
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
        <Text style={[typography.caption, { color: palette.accentBright, fontWeight: '600' }]}>
          {feedback}
        </Text>
      ) : null}
      {isLoading ? (
        <SkeletonCard />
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
        <SkeletonCard />
      ) : !blocks?.length ? (
        <StateNotice title="No blocked email records." />
      ) : (
        blocks.map((b: any) => {
          const activeBlock = Boolean(b.isBlocked ?? b.isActive);
          return (
            <AppCard key={b.id}>
              <View style={styles.rowBetween}>
                <Text style={[typography.bodyMedium, { color: palette.textPrimary, fontWeight: '700', flex: 1 }]}>
                  {b.emailNormalized || b.email}
                </Text>
                <AppBadge label={activeBlock ? 'BLOCKED' : 'UNBLOCKED'} inverted={activeBlock} />
              </View>
              <Text style={[typography.caption, { color: palette.textSecondary, marginTop: 4 }]}>
                Reason: {b.reason}
              </Text>
              {activeBlock ? (
                <AppButton
                  title="Unblock Email"
                  variant="outline"
                  onPress={() => unblockMut.mutate(b.id)}
                  loading={unblockMut.isPending}
                  style={{ marginTop: spacing.sm }}
                />
              ) : null}
            </AppCard>
          );
        })
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  pendingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  scrollChips: {
    gap: 8,
    paddingVertical: 2,
  },
  catTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  catTabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  catCountPill: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catCountText: {
    fontSize: 11,
    fontWeight: '800',
  },
  filterGroup: {
    gap: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  appCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  nameRoleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  applicantName: {
    fontSize: 15.5,
    fontWeight: '700',
    flex: 1,
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  subLine: {
    fontSize: 12.5,
    marginTop: 2,
  },
  dateLine: {
    fontSize: 11.5,
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  resubPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
    marginLeft: 'auto',
  },
  resubText: {
    fontSize: 11,
    fontWeight: '600',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
});
