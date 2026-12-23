# Selva Education Centre — Role-Based Access Control (RBAC) Matrix

## 1. Core Authorization Principles
1. **Default Deny:** Every `/api/v1/*` route (except `/auth/login`, `/auth/refresh`, `/auth/forgot-password`, `/health`) requires a valid JWT access token.
2. **Server-Derived Identity:** `userId` and `role` are always read from the verified JWT + active DB user status (`isActive = true`), never from request parameters.
3. **Resource-Level Ownership & Scoping:**
   - **STUDENT:** Can read only `APPROVED` learning materials for their enrolled `gradeId`; can read/submit only their own assignments, exam attempts, results, attendance, fees, bookmarks, notifications, and support tickets.
   - **TEACHER:** Can manage content, assignments, exams, grading, attendance, and class announcements **only** for `(gradeId, subjectId)` pairs in `teacher_assignments`. Cannot approve own content for institution-wide publish when approval is required, and cannot access fee records, audit logs, or admin user management.
   - **ADMIN:** Full institutional management permissions across users, grades/subjects, content approval, timetables, fees, academic calendar, announcements, reports, audit logs, and settings. Sensitive actions write an `AuditLog` entry.

---

## 2. Module Permission Matrix

Legend: `C` = Create · `R` = Read · `U` = Update · `D` = Delete · `A` = Approve/Reject · `G` = Grade/Mark · `—` = Denied (`403 Forbidden`)

| # | Module | Student | Teacher | Administrator | Resource Scoping Rule |
|---|---|---|---|---|---|
| 1 | Authentication & Own Profile | R, U (own pwd/profile) | R, U (own pwd/profile) | R, U (own pwd/profile) | Cannot alter own `role` |
| 2 | Student Registration & Mgmt | R (own) | R (assigned grades) | C, R, U, D (deactivate) | Teacher sees only enrolled students in assigned classes |
| 3 | Teacher Management | — | R (own) | C, R, U, D (deactivate) | Admin assigns classes/subjects |
| 4 | Student Learning Dashboard | R (own) | — | R (student preview/stats) | Aggregated for authenticated student |
| 5 | Mathematics Learning Module | R (approved, enrolled grade) | C, R, U, D (own/assigned) | C, R, U, D, A | Grades 1–11 + A/L Combined Math |
| 6 | Science Learning Module | R (approved, enrolled grade) | C, R, U, D (own/assigned) | C, R, U, D, A | Grades 6–11 |
| 7 | Educational Content Mgmt | R (approved) | C, R, U, D (assigned) | C, R, U, D, A | Teacher edits own `DRAFT`/`PENDING`/`REJECTED` items |
| 8 | PDF & Material Downloads | R / Download (approved) | C, R, D (assigned) | C, R, U, D | Authenticated streaming/signed URL |
| 9 | Video Lesson Management | R (approved) | C, R, U, D (assigned) | C, R, U, D | Enforces grade enrollment |
| 10 | Homework & Assignments | R, Submit (enrolled) | C, R, U, D, G (assigned) | R, U, D | Student sees/edits only own submission before lock |
| 11 | Examination & Quiz System | R, Attempt (enrolled) | C, R, U, D, G (assigned) | R, U, D | Questions/answers hidden until attempt allowed / configured |
| 12 | Automatic MCQ Evaluation | — (triggered on submit) | R (exam stats) | R (exam stats) | Executed server-side only |
| 13 | Student Results & Analytics | R (own; leaderboard if enabled) | R (assigned classes) | R (all) | Distinguishes `AUTO_MARKED` vs `TEACHER_MARKED` |
| 14 | Attendance Management | R (own) | C, R, U (assigned classes) | C, R, U, D (override) | Admin overrides logged to `AuditLog` |
| 15 | Timetable Management | R (own grade) | R (own schedule) | C, R, U, D | Changes trigger notifications |
| 16 | Fee Management | R (own fee status) | — | C, R, U, D | Display/tracking only; Admin edits logged |
| 17 | Academic Calendar | R | R | C, R, U, D | Institution-wide visibility |
| 18 | Content Approval Workflow | — | R (own submissions), Submit | R, A (Approve/Reject) | Admin approval logged to `AuditLog` |
| 19 | Notification System | R, U (mark read, FCM token) | R, U (mark read, FCM token) | C (broadcast), R, U | Scoped to `recipientUserId` |
| 20 | Announcement Management | R (institution + own grade) | C, R, U, D (assigned grades) | C, R, U, D (all) | Teacher cannot send institution-wide notices |
| 21 | Bookmarks & Saved Materials | C, R, D (own) | — | — | Strictly `studentId = req.user.studentId` |
| 22 | Help & Support | C, R (own tickets), R (FAQs) | C, R (own tickets), R (FAQs) | R, U (respond/close tickets), C/U/D (FAQs) | Bilingual EN/TA FAQs |
| 23 | Audit Logs | — | — | R | Immutable (append-only service) |
| 24 | Student Progress Monitoring | R (own) | R (assigned students) | R (all) | Aggregated per topic/subject/attendance |
| 25 | Monthly Academic Reports | — | R (assigned classes summary) | R, Generate/Export (all) | Month + Grade + Subject filters |
| 26 | Application Settings | R, U (own UI/motion prefs) | R, U (own UI/motion prefs) | R, U (own + institution settings) | Institution info & workflow toggles Admin-only |
| 27 | English & Tamil Language | R, U (own preference) | R, U (own preference) | R, U (own + bilingual content) | Applied across API & mobile UI |
