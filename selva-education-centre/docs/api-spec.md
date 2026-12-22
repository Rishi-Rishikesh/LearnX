# Selva Education Centre — REST API Specification (Phase 1)

**Base URL:** `/api/v1`  
**Content-Type:** `application/json` (or `multipart/form-data` for file uploads)  
**Required Headers:**
- `Authorization: Bearer <accessToken>` (protected endpoints)
- `Accept-Language: en | ta` (defaults to `en`)

---

## 1. Standard Response Envelope & Error Codes

### Success Response
```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 120,
    "totalPages": 6
  }
}
```

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "Human-readable localized message",
    "details": []
  }
}
```

| HTTP Status | Error Code | Usage |
|---|---|---|
| `400` | `VALIDATION_ERROR` | Zod schema validation failed |
| `401` | `UNAUTHORIZED` / `TOKEN_EXPIRED` | Missing, invalid, or expired JWT |
| `403` | `FORBIDDEN` | Role or resource-ownership check failed |
| `404` | `NOT_FOUND` | Resource does not exist or not visible to role |
| `409` | `CONFLICT` | Duplicate email/enrollment or double exam submit |
| `413` | `PAYLOAD_TOO_LARGE` | File exceeds size limit |
| `422` | `UNPROCESSABLE_ENTITY` | Invalid state transition (e.g., grading unsubmitted exam) |
| `429` | `RATE_LIMITED` | Too many login or API requests |
| `500` | `INTERNAL_ERROR` | Unexpected server failure (details masked in prod) |

---

## 2. Endpoint Catalog (All 27 Modules)

### Auth & Profile
- `POST /auth/login` — Authenticate with username/email + password; returns access + refresh tokens & user profile
- `POST /auth/refresh` — Rotate refresh token & issue new access/refresh pair
- `POST /auth/logout` — Revoke current refresh token & deregister FCM token (optional)
- `POST /auth/change-password` — Authenticated password change
- `POST /auth/forgot-password` — Request admin reset ticket or SMTP OTP (if enabled)
- `GET /auth/me` — Current user profile, role, assigned/enrolled grades & preferences

### Users & Registration (Admin / Self-Read)
- `GET /users/students` · `POST /users/students` · `GET /users/students/:id` · `PATCH /users/students/:id` · `PATCH /users/students/:id/status`
- `POST /users/students/:id/reset-password` — Admin issues temporary password (logged to AuditLog)
- `GET /users/teachers` · `POST /users/teachers` · `GET /users/teachers/:id` · `PATCH /users/teachers/:id` · `PATCH /users/teachers/:id/status`
- `PUT /users/teachers/:id/assignments` — Assign teacher to `(gradeId, subjectId)` pairs

### Academic Structure
- `GET /academics/grades` · `POST /academics/grades` · `PATCH /academics/grades/:id`
- `GET /academics/subjects` · `POST /academics/subjects` · `PATCH /academics/subjects/:id`
- `GET /academics/topics?gradeId=&subjectId=` · `POST /academics/topics` · `PATCH /academics/topics/:id` · `DELETE /academics/topics/:id`

### Student Dashboard & Progress
- `GET /student/dashboard` — Profile, grade, Math/Science summary cards, pending assignments, upcoming exams, recent scores, unread count
- `GET /student/progress` · `GET /progress/students/:studentId` — Topic mastery, assignment completion, exam averages, attendance %

### Learning Content (Mathematics & Science), Files, Approvals & Bookmarks
- `GET /content?subjectId=&gradeId=&topicId=&category=&lang=&q=` — Filterable Math (`TOPIC_LESSON`, `NOTES`, `FORMULA`, `QUICK_MATH`, `MENTAL_MATH`, `IQ`, `MATH_TRICK`, `STEP_SOLUTION`, `PRACTICE`) & Science (`TOPIC_LESSON`, `NOTES`, `DIAGRAM`, `VIDEO`, `PRACTICAL`, `MODEL_PAPER`)
- `GET /content/:id` — Full bilingual lesson metadata, files, video links & bookmark status
- `POST /content` — Teacher/Admin create learning material
- `PATCH /content/:id` — Edit material (resets to `DRAFT`/`PENDING` if edited by Teacher after rejection/approval)
- `DELETE /content/:id`
- `POST /content/:id/files` — Upload PDF / scientific diagram image / video file (`multipart/form-data`)
- `DELETE /content/:id/files/:fileId`
- `GET /content/:id/files/:fileId/download` — Authenticated PDF/diagram stream or signed download URL
- `POST /content/:id/submit-approval` — Teacher submits draft for Admin approval
- `GET /approvals/pending` — Admin content approval queue
- `POST /approvals/:contentId/decision` — Admin `APPROVE` or `REJECT` with reason (writes `AuditLog` + notifies)
- `GET /bookmarks` · `POST /bookmarks/:contentId` · `DELETE /bookmarks/:contentId`

### Homework & Assignments
- `GET /assignments?gradeId=&subjectId=`
- `GET /assignments/:id`
- `POST /assignments` · `PATCH /assignments/:id` · `DELETE /assignments/:id`
- `POST /assignments/:id/files` — Upload instruction PDF/image
- `POST /assignments/:id/submit` — Student submits text/file answer
- `GET /assignments/:id/submissions` — Teacher/Admin view all submissions for assignment
- `PATCH /assignments/submissions/:submissionId/grade` — Teacher enters marks + feedback

### Examinations, Question Bank, Auto-MCQ & Results
- `GET /questions?gradeId=&subjectId=&topicId=&type=` · `POST /questions` · `PATCH /questions/:id` · `DELETE /questions/:id`
- `GET /exams?gradeId=&subjectId=` · `GET /exams/:id` · `POST /exams` · `PATCH /exams/:id` · `DELETE /exams/:id`
- `POST /exams/:id/start` — Student starts timed attempt (server creates `expiresAt` & returns sanitized questions without answers)
- `PATCH /exams/attempts/:attemptId/answers` — Incremental answer autosave
- `POST /exams/attempts/:attemptId/submit` — Transaction-safe submit + immediate server-side MCQ auto-grading
- `GET /exams/attempts/:attemptId/result` — Score breakdown (`autoMarks`, `manualMarks`, topic-wise marks, explanations if enabled)
- `GET /exams/:id/attempts` — Teacher/Admin list student attempts needing manual marking or completed
- `PATCH /exams/attempts/:attemptId/manual-grade` — Teacher grades short-answer items & finalizes result
- `GET /exams/:id/leaderboard` — Ranked scores (if enabled by exam/institution config)
- `GET /results/my-history` — Student exam history & performance trends

### Attendance, Timetable, Fees & Academic Calendar
- `GET /attendance?gradeId=&date=&studentId=` · `POST /attendance/bulk` — Teacher marks class attendance; Admin can override (`AuditLog`)
- `GET /attendance/summary` — Student monthly/term percentage
- `GET /timetable?gradeId=` · `POST /timetable` · `PATCH /timetable/:id` · `DELETE /timetable/:id`
- `GET /fees?studentId=` · `POST /fees` · `PATCH /fees/:id` — Admin creates/updates fee records; Student reads own
- `GET /calendar?month=&year=` · `POST /calendar` · `PATCH /calendar/:id` · `DELETE /calendar/:id`

### Announcements, Notifications, Reports, Help & Audit
- `GET /announcements` · `POST /announcements` · `PATCH /announcements/:id` · `DELETE /announcements/:id`
- `POST /notifications/device-token` — Register/refresh Android FCM token
- `GET /notifications` · `PATCH /notifications/:id/read` · `PATCH /notifications/read-all`
- `POST /notifications/broadcast` — Admin custom notification broadcast
- `GET /reports/monthly?month=&year=&gradeId=&subjectId=` — Monthly academic report (attendance, exam averages, assignments, fee summary)
- `GET /support/faqs` · `POST /support/faqs` · `PATCH /support/faqs/:id`
- `GET /support/tickets` · `POST /support/tickets` · `PATCH /support/tickets/:id`
- `GET /audit-logs?action=&actorId=&from=&to=` — Admin only
- `GET /settings/institution` · `PATCH /settings/institution` — Institution details, approval toggle, language defaults
- `PATCH /settings/preferences` — User sync of language (`en`/`ta`) & notification preferences
- `GET /health` — Server + MySQL health check
