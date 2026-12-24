import request from 'supertest';
import {
  ApprovalStatus,
  MaterialCategory,
  NotificationPriority,
  NotificationType,
  UserRole,
} from '@prisma/client';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/utils/jwt';
import { prisma } from '../../src/config/prisma';
import { buildMaterialPublishedNotification } from '../../src/modules/content/materialNotification.service';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn(), findMany: jest.fn() },
    student: { findMany: jest.fn() },
    gradeSubject: { findUnique: jest.fn() },
    teacherAssignment: { findUnique: jest.fn(), findMany: jest.fn() },
    institutionSetting: { findUnique: jest.fn() },
    learningMaterial: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    notificationPreference: { findMany: jest.fn() },
    notification: { createMany: jest.fn(), findFirst: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('Phase 5 — Rich Material Publication Notifications & Deduplication', () => {
  const app = createApp();
  const adminToken = signAccessToken({ sub: 'adm-1', role: UserRole.ADMIN });
  const teacherToken = signAccessToken({ sub: 'tch-1', role: UserRole.TEACHER });

  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    (prisma.notificationPreference.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.notification.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.student.findMany as jest.Mock).mockResolvedValue([{ userId: 'stu-user-1' }]);
    (prisma.institutionSetting.findUnique as jest.Mock).mockResolvedValue({ requireContentApproval: true });
    (prisma.gradeSubject.findUnique as jest.Mock).mockResolvedValue({ gradeId: 'grade-10', subjectId: 'sub-math' });
  });

  const mockAdmin = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'adm-1',
      username: 'admin.selva',
      fullName: 'Selva Principal',
      role: UserRole.ADMIN,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: null,
      administrator: { id: 'a-1' },
    });
  };

  const mockTeacher = () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValue({
      id: 'tch-1',
      username: 'teacher.kumar',
      fullName: 'Mr. Kumar',
      role: UserRole.TEACHER,
      preferredLanguage: 'EN',
      isActive: true,
      student: null,
      teacher: { id: 't-1', teacherAssignments: [{ gradeId: 'grade-10', subjectId: 'sub-math' }] },
      administrator: null,
    });
    (prisma.teacherAssignment.findUnique as jest.Mock).mockResolvedValue({
      teacherId: 't-1',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
    });
  };

  it('builds rich bilingual notification with publisher, title, category, grade/subject, unit/topic, and truncated description', () => {
    const longDesc =
      'Comprehensive step-by-step guide covering quadratic equations, factoring methods, completing the square, discriminant rules, and worked past paper exercises for students.';
    const built = buildMaterialPublishedNotification(
      {
        id: 'mat-1',
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        titleEn: 'Quadratic Equations Pack',
        titleTa: 'இருபடிச் சமன்பாடுகள் தொகுப்பு',
        descriptionEn: longDesc,
        descriptionTa: longDesc,
        category: MaterialCategory.OTHER,
        customCategoryName: 'Revision Guide',
        grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
        subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
        unit: { titleEn: 'Unit 06 – Algebra', titleTa: 'அலகு 06 – அட்சரகணிதம்' },
        topic: { titleEn: 'Discriminant', titleTa: 'வேற்றுமைகாட்டி' },
      },
      'Mr. Kumar',
    );

    expect(built.titleEn).toBe('New Revision Guide: Quadratic Equations Pack');
    expect(built.titleTa).toBe('புதிய Revision Guide: இருபடிச் சமன்பாடுகள் தொகுப்பு');
    expect(built.bodyEn).toContain('Published by Mr. Kumar');
    expect(built.bodyEn).toContain('Grade 10 · Mathematics · Unit 06 – Algebra · Discriminant');
    expect(built.bodyEn).toContain('Category: Revision Guide');
    expect(built.bodyEn).toContain('...');
    expect(built.bodyTa).toContain('வெளியிட்டவர்: Mr. Kumar');
    expect(built.bodyTa).toContain('தரம் 10 · கணிதம் · அலகு 06 – அட்சரகணிதம் · வேற்றுமைகாட்டி');
  });

  it('POST /content as admin sends rich notification to registered students when published, and ZERO notifications for drafts', async () => {
    mockAdmin();
    (prisma.learningMaterial.create as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'mat-pub-1',
      ...data,
      files: [],
      grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      unit: { titleEn: 'Unit 03', titleTa: 'அலகு 03' },
      module: null,
      topic: null,
    }));

    const draftRes = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Draft Notes',
        description: 'Work in progress',
        category: MaterialCategory.IMPORTANT_NOTES,
        isPublished: false,
        submitForApproval: false,
      });
    expect(draftRes.status).toBe(201);
    expect(prisma.notification.createMany).not.toHaveBeenCalled();

    const pubRes = await request(app)
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gradeId: 'grade-10',
        subjectId: 'sub-math',
        title: 'Unit 03 Important Notes',
        description: 'All formulas and worked examples for Unit 03.',
        category: MaterialCategory.IMPORTANT_NOTES,
        isPublished: true,
        submitForApproval: true,
      });
    expect(pubRes.status).toBe(201);
    expect(prisma.notification.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            recipientUserId: 'stu-user-1',
            type: NotificationType.MATERIAL,
            priority: NotificationPriority.MEDIUM,
            referenceType: 'LearningMaterial',
            referenceId: 'mat-pub-1',
            titleEn: 'New Important Notes: Unit 03 Important Notes',
            bodyEn: expect.stringContaining('Published by Selva Principal'),
          }),
        ],
      }),
    );
  });

  it('prevents notifications on approving unpublished material and prevents duplicates on re-publish', async () => {
    // 1. Admin approves unpublished material (isPublished: false) -> notifies author (APPROVAL) only, NOT students (MATERIAL)
    mockAdmin();
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-draft-approved',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      createdByUserId: 'tch-1',
      titleEn: 'Geometry Practical',
      titleTa: 'வடிவியல் செய்முறை',
      descriptionEn: 'Triangle constructions',
      descriptionTa: 'முக்கோண வரைவுகள்',
      category: MaterialCategory.PRACTICAL,
      isPublished: false,
      publishedAt: null,
      approvalStatus: ApprovalStatus.PENDING,
      grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      unit: null,
      module: null,
      topic: null,
      createdBy: { fullName: 'Mr. Kumar' },
    });
    (prisma.learningMaterial.update as jest.Mock).mockResolvedValue({
      id: 'mat-draft-approved',
      approvalStatus: ApprovalStatus.APPROVED,
    });

    const approveRes = await request(app)
      .post('/api/v1/content/approvals/mat-draft-approved/decision')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVE' });
    expect(approveRes.status).toBe(200);
    expect(prisma.student.findMany).not.toHaveBeenCalled();

    // 2. Teacher publishes for the FIRST time -> notifies students once
    mockTeacher();
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-draft-approved',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      createdByUserId: 'tch-1',
      titleEn: 'Geometry Practical',
      titleTa: 'வடிவியல் செய்முறை',
      descriptionEn: 'Triangle constructions',
      descriptionTa: 'முக்கோண வரைவுகள்',
      category: MaterialCategory.PRACTICAL,
      isActive: true,
      isPublished: false,
      publishedAt: null,
      approvalStatus: ApprovalStatus.APPROVED,
      grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      unit: null,
      module: null,
      topic: null,
    });
    (prisma.learningMaterial.update as jest.Mock).mockResolvedValue({
      id: 'mat-draft-approved',
      isPublished: true,
      files: [],
    });

    const firstPub = await request(app)
      .patch('/api/v1/content/mat-draft-approved/publish')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ isPublished: true });
    expect(firstPub.status).toBe(200);
    expect(prisma.student.findMany).toHaveBeenCalledTimes(1);

    // 3. Re-publish after unpublish (publishedAt already set) -> ZERO duplicate notification
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    mockTeacher();
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-draft-approved',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      createdByUserId: 'tch-1',
      titleEn: 'Geometry Practical',
      titleTa: 'வடிவியல் செய்முறை',
      category: MaterialCategory.PRACTICAL,
      isActive: true,
      isPublished: false,
      publishedAt: new Date('2026-12-23T01:00:00Z'),
      approvalStatus: ApprovalStatus.APPROVED,
      grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      unit: null,
      module: null,
      topic: null,
    });

    const rePub = await request(app)
      .patch('/api/v1/content/mat-draft-approved/publish')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ isPublished: true });
    expect(rePub.status).toBe(200);
    expect(prisma.notification.createMany).not.toHaveBeenCalled();

    // 4. Dedup guard via prisma.notification.findFirst even if publishedAt was null
    jest.clearAllMocks();
    (prisma.auditLog.create as jest.Mock).mockResolvedValue({});
    mockTeacher();
    (prisma.notification.findFirst as jest.Mock).mockResolvedValue({ id: 'existing-notif-1' });
    (prisma.learningMaterial.findUnique as jest.Mock).mockResolvedValue({
      id: 'mat-draft-approved',
      gradeId: 'grade-10',
      subjectId: 'sub-math',
      createdByUserId: 'tch-1',
      titleEn: 'Geometry Practical',
      titleTa: 'வடிவியல் செய்முறை',
      category: MaterialCategory.PRACTICAL,
      isActive: true,
      isPublished: false,
      publishedAt: null,
      approvalStatus: ApprovalStatus.APPROVED,
      grade: { nameEn: 'Grade 10', nameTa: 'தரம் 10' },
      subject: { nameEn: 'Mathematics', nameTa: 'கணிதம்' },
      unit: null,
      module: null,
      topic: null,
    });

    const dupPub = await request(app)
      .patch('/api/v1/content/mat-draft-approved/publish')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ isPublished: true });
    expect(dupPub.status).toBe(200);
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });
});
