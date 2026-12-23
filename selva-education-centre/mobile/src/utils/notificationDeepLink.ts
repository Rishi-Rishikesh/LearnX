export interface NotificationNavTarget {
  screen: string;
  params?: Record<string, unknown>;
  actionLabel: string;
}

export function resolveNotificationNavigationTarget(input: {
  referenceType?: string | null;
  referenceId?: string | null;
  type?: string | null;
}): NotificationNavTarget | null {
  const refType = input.referenceType?.trim();
  const refId = input.referenceId?.trim();
  const notifType = input.type?.trim();

  if (refType === 'LearningMaterial' && refId) {
    return {
      screen: 'MaterialDetail',
      params: { materialId: refId },
      actionLabel: 'View Learning Material',
    };
  }
  if (refType === 'Lesson' && refId) {
    return {
      screen: 'LessonDetail',
      params: { lessonId: refId },
      actionLabel: 'Open Lesson',
    };
  }
  if (refType === 'Examination' || notifType === 'EXAM') {
    return {
      screen: 'Exams',
      actionLabel: 'View Exams',
    };
  }
  if (refType === 'Assignment' || notifType === 'ASSIGNMENT') {
    return {
      screen: 'Assignments',
      actionLabel: 'View Assignments',
    };
  }
  if (refType === 'TimetableEntry' || notifType === 'TIMETABLE') {
    return {
      screen: 'Timetable',
      actionLabel: 'View Timetable',
    };
  }
  if (refType === 'RegistrationApplication' && refId) {
    return {
      screen: 'AdminApplicationDetail',
      params: { applicationId: refId },
      actionLabel: 'View Application',
    };
  }
  if (refType === 'ProfileChangeRequest') {
    return {
      screen: 'AdminUsers',
      params: { initialTab: 'requests' },
      actionLabel: 'Review Change Request',
    };
  }
  if (refType === 'UserAccountChange' || notifType === 'ACCOUNT_UPDATE') {
    return {
      screen: 'Profile',
      actionLabel: 'View Changes',
    };
  }
  return null;
}
