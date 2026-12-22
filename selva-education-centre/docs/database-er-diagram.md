# Selva Education Centre — Database Design & ER Overview (Phase 2)

**Engine:** MySQL 8.0 · **ORM:** Prisma (`backend/prisma/schema.prisma`) · **Tables:** 31 normalized relational tables (`3NF`)

## Core Entity Relationships

```
users (PK: id, role: STUDENT | TEACHER | ADMIN)
├─ refresh_tokens (FK: userId)
├─ device_tokens (FK: userId)
├─ administrators (FK: userId)
├─ teachers (FK: userId)
│  ├─ teacher_assignments (FK: teacherId, gradeId, subjectId)
│  ├─ assignments (FK: teacherId, gradeId, subjectId, topicId)
│  ├─ questions (FK: createdByTeacherId, gradeId, subjectId, topicId)
│  ├─ examinations (FK: createdByTeacherId, gradeId, subjectId)
│  │  └─ exam_questions (FK: examinationId, questionId)
│  └─ timetable_entries (FK: teacherId, gradeId, subjectId)
└─ students (FK: userId, gradeId)
   ├─ bookmarks (FK: studentId, materialId)
   ├─ assignment_submissions (FK: assignmentId, studentId, gradedByTeacherId)
   ├─ exam_attempts (FK: examinationId, studentId, gradedByTeacherId)
   │  └─ student_answers (FK: attemptId, questionId, markingMode: AUTO_MARKED | TEACHER_MARKED)
   ├─ attendance_records (FK: studentId, gradeId, markedByUserId, overriddenByAdminId)
   └─ fee_records (FK: studentId, recordedByAdminId)

grades (Grade 1–11 + GCE A/L Combined Mathematics)
├─ grade_subjects (FK: gradeId, subjectId)  [Math: G1–11+AL, Science: G6–11]
├─ topics (FK: gradeId, subjectId)
├─ learning_materials (FK: gradeId, subjectId, topicId, createdByUserId, approvedByUserId)
│  └─ material_files (FK: materialId, fileType: PDF | IMAGE | VIDEO_FILE | VIDEO_LINK)
├─ calendar_events (FK: gradeId nullable)
└─ announcements (FK: gradeId nullable, authorUserId)

System & Operations:
├─ notifications (FK: recipientUserId)
├─ support_faqs
├─ support_tickets (FK: userId, repliedByAdminId)
├─ audit_logs (FK: actorUserId)
└─ institution_settings (singleton)
```

## Backup & Recovery Strategy
- **Logical Backups:** Automated daily `mysqldump --single-transaction --routines --triggers` compressed & encrypted off-server, retaining 7 daily, 4 weekly, and 6 monthly snapshots.
- **File Storage Backups:** Sync `backend/uploads/` (or R2/S3 bucket versioning) daily alongside DB snapshots so `MaterialFile.storageKey` references stay consistent.
- **Migrations:** Versioned Prisma migrations in `backend/prisma/migrations/`, applied via `npx prisma migrate deploy` inside CI/CD before traffic cutover.
