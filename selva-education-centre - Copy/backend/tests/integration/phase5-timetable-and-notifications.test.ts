import request from 'supertest';
import {
  AnnouncementScope,
  DayOfWeek,
  DeviceTokenType,
  NotificationPriority,
  TimetableStatus,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    student: { findMany: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findMany: jest.fn() },
    timetableEntry: { findUnique: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    announcement: { create: jest.fn(), findMany: jest.fn() },
    deviceToken: { upsert: jest.fn(), deleteMany: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn(), findMany: jest.fn(), count: jest.fn(), deleteMany: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 5 — Timetable Updates/Cancellations & Priority Notifications', () => {
  const app = createApp();

  const adminToken = signAccessToken({ sub: 'adm-1', role: UserRole.ADMIN });
  const teacherToken = signAccessToken({ sub: 'tch-user-1', role: UserRole.TEACHER });
  const studentToken = signAccessToken({ sub: 'stu-user-1', role: UserRole.STUDENT });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.student.findMany as jest.Mock).mockResolvedValue([{ userId: 'stu-user-1' }]);
  });

  const mockAdmin = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-1',
      username: 'admin',
      fullName: 'Selva Admin',
      role: UserRole.ADMIN,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: null,
      administrator: { id: 'adm-prof' },
    });
  };

  const mockTeacher = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-user-1',
      username: 'teacher.selva',
      fullName: 'K. Selvakumar',
      role: UserRole.TEACHER,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: { id: 'tch-1', teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
      administrator: null,
    });
  };

  const mockStudent = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'stu-user-1',
      username: 'student.arun',
      fullName: 'Arun Prakash',
      role: UserRole.STUDENT,
      preferredLanguage: 'EN',
      isActive: true,
      student: {
        id: 'stu-1',
        gradeId: 'grade-10',
        studentSubjects: [{ gradeId: 'grade-10', subjectId: 'sub-math' }],
      },
      teacher: null,
      administrator: null,
    });
  };

  it('PATCH /timetable/:id excludes self from conflict check and notifies registered students & teacher with IMPORTANT priority on reschedule', async () => {
    mockAdmin();
    (prisma.timetableEntry.findUnique as jest.Mock).mockResolvedValue({
      id: 'tt-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      teacherId: 'tch-1',
      dayOfWeek: DayOfWeek.MONDAY,
      startTime: '09:00',
      endTime: '10:00',
      status: TimetableStatus.SCHEDULED,
      isActive: true,
    });
    (prisma.timetableEntry.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.timetableEntry.update as jest.Mock).mockResolvedValue({
      id: 'tt-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      dayOfWeek: DayOfWeek.MONDAY,
      startTime: '10:00',
      endTime: '11:00',
      status: TimetableStatus.RESCHEDULED,
      grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      teacher: { userId: 'tch-user-1' },
    });

    const res = await request(app)
      .patch('/api/v1/timetable/tt-1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ startTime: '10:00', endTime: '11:00', status: TimetableStatus.RESCHEDULED });

    expect(res.status).toBe(200);
    expect(prisma.timetableEntry.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { not: 'tt-1' } }),
      }),
    );
    expect(prisma.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ priority: NotificationPriority.IMPORTANT }),
        ]),
      }),
    );
  });

  it('POST /timetable/:id/cancel sends HIGHEST priority notification and logs TIMETABLE_CANCELLED', async () => {
    mockAdmin();
    (prisma.timetableEntry.findUnique as jest.Mock).mockResolvedValue({
      id: 'tt-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      isActive: true,
    });
    (prisma.timetableEntry.update as jest.Mock).mockResolvedValue({
      id: 'tt-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      dayOfWeek: DayOfWeek.TUESDAY,
      startTime: '14:00',
      endTime: '15:30',
      status: TimetableStatus.CANCELLED,
      grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      teacher: { userId: 'tch-user-1' },
    });

    const res = await request(app)
      .post('/api/v1/timetable/tt-1/cancel')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ cancelReason: 'Public holiday', cancelledDate: '2026-12-25' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe(TimetableStatus.CANCELLED);
    expect(prisma.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ priority: NotificationPriority.HIGHEST }),
        ]),
      }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'TIMETABLE_CANCELLED', entityId: 'tt-1' }),
      }),
    );
  });

  it('POST /announcements allows TEACHER to publish SUBJECT announcement for assigned subject only', async () => {
    mockTeacher();
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.announcement.create as jest.Mock).mockResolvedValue({
      id: 'ann-1',
      scope: AnnouncementScope.SUBJECT,
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      titleEn: 'Bring Geometry Box',
      titleTa: 'வடிவியல் பெட்டி கொண்டுவரவும்',
      bodyEn: 'Required for tomorrow class',
      bodyTa: 'நாளைய வகுப்பிற்கு தேவை',
    });

    const res = await request(app)
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        titleEn: 'Bring Geometry Box',
        titleTa: 'வடிவியல் பெட்டி கொண்டுவரவும்',
        bodyEn: 'Required for tomorrow class',
        bodyTa: 'நாளைய வகுப்பிற்கு தேவை',
        scope: AnnouncementScope.SUBJECT,
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        priority: NotificationPriority.IMPORTANT,
      });

    expect(res.status).toBe(201);
    expect(prisma.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({
            subjectId: 'sub-math',
            priority: NotificationPriority.IMPORTANT,
          }),
        ]),
      }),
    );
  });

  it('registers Expo push tokens, returns priorityColor metadata, and reports unread counts by priority', async () => {
    mockStudent();
    (prisma.deviceToken.upsert as jest.Mock).mockImplementation(async ({ create }) => ({ id: 'dt-1', ...create }));

    const tokenRes = await request(app)
      .post('/api/v1/notifications/device-token')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ token: 'ExponentPushToken[abc123def456]', deviceName: 'Pixel 8' });

    expect(tokenRes.status).toBe(201);
    expect(tokenRes.body.data.tokenType).toBe(DeviceTokenType.EXPO);

    (prisma.notification.findMany as jest.Mock).mockResolvedValue([
      { id: 'n1', priority: NotificationPriority.MEDIUM, isRead: false },
      { id: 'n2', priority: NotificationPriority.IMPORTANT, isRead: false },
      { id: 'n3', priority: NotificationPriority.HIGHEST, isRead: false },
    ]);

    const listRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data[0].priorityColor).toBe('#2563EB'); // Blue
    expect(listRes.body.data[1].priorityColor).toBe('#F97316'); // Orange
    expect(listRes.body.data[2].priorityColor).toBe('#DC2626'); // Red

    (prisma.notification.count as jest.Mock)
      .mockResolvedValueOnce(2) // MEDIUM
      .mockResolvedValueOnce(1) // IMPORTANT
      .mockResolvedValueOnce(3); // HIGHEST

    const countRes = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(countRes.status).toBe(200);
    expect(countRes.body.data).toEqual({
      unreadCount: 6,
      byPriority: { MEDIUM: 2, IMPORTANT: 1, HIGHEST: 3 },
    });

    (prisma.notification.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });
    const delRes = await request(app)
      .delete('/api/v1/notifications/n1')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(delRes.status).toBe(200);
    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { id: 'n1', recipientUserId: 'stu-user-1' },
    });
  });

  it('POST /timetable auto-assigns logged-in teacher, enforces endTime > startTime, and blocks unassigned subjects', async () => {
    mockTeacher();
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.timetableEntry.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.timetableEntry.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'tt-new',
      ...data,
      grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      teacher: { userId: 'tch-user-1', user: { fullName: 'K. Selvakumar' } },
    }));

    // End time before start time -> 400
    const badTime = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        dayOfWeek: DayOfWeek.WEDNESDAY,
        startTime: '11:00',
        endTime: '10:00',
      });
    expect(badTime.status).toBe(400);

    // Valid creation without teacherId -> auto-assigns tch-1
    const ok = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        dayOfWeek: DayOfWeek.WEDNESDAY,
        startTime: '09:00',
        endTime: '10:00',
        room: 'Hall A',
      });
    expect(ok.status).toBe(201);
    expect(prisma.timetableEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          teacherId: 'tch-1',
          gradeId: 'grade-10',
          subjectId: 'sub-math',
        }),
      }),
    );

    // Unassigned subject -> 403
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue(null);
    const forbidden = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-science',
        dayOfWeek: DayOfWeek.THURSDAY,
        startTime: '09:00',
        endTime: '10:00',
      });
    expect(forbidden.status).toBe(403);
  });

  it('POST /timetable detects teacher and class overlaps and returns 409 SCHEDULE_CONFLICT', async () => {
    mockTeacher();
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
    (prisma.timetableEntry.findFirst as jest.Mock).mockResolvedValue({
      id: 'tt-existing',
      teacherId: 'tch-1',
      gradeId: 'grade-10',
      startTime: '09:00',
      endTime: '10:30',
    });

    const clash = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: '10:00',
        endTime: '11:00',
      });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('SCHEDULE_CONFLICT');
  });
});
