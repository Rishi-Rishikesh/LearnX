# Selva Education Centre — System Architecture Specification (Phase 1)

## 1. High-Level Three-Tier Architecture

Selva Education Centre uses a strict single-tenant, three-tier client–server architecture serving **Students**, **Teachers**, and **Administrators** inside **one unified Android application**.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                   CLIENT TIER — Android (React Native + TS)             │
│  ┌─────────────────────┬──────────────────────┬───────────────────────┐ │
│  │  Student Workspace  │  Teacher Workspace   │   Admin Workspace     │ │
│  └─────────────────────┴──────────────────────┴───────────────────────┘ │
│  Core Layers: React Navigation · Zustand · TanStack Query · Axios ·     │
│  Keychain (Tokens) · MMKV (Prefs) · Reanimated (Motion) · i18next (EN/TA)│
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ HTTPS REST API (/api/v1) + JWT
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                APPLICATION TIER — Node.js + Express + TS                │
│  Security & Cross-Cutting: Helmet · CORS · Rate Limiter · Zod Validator │
│  Authenticate (JWT) · Authorize (RBAC + Resource Ownership) · Audit Log │
│  Domain Modules (Auth, Users, Academics, Content, Exams, Ops, Reports)  │
│  Services: Prisma Client · Storage Adapter · FCM Push · Winston Logger  │
└──────────────┬──────────────────────────┬──────────────────┬────────────┘
               │ Prisma (SQL)             │ Local / R2 / S3  │ HTTPS
               ▼                          ▼                  ▼
┌───────────────────────────┐  ┌──────────────────┐  ┌───────────────────┐
│   DATA TIER — MySQL 8.0   │  │   File Storage   │  │ Firebase Cloud    │
│   Normalized 3NF Schema   │  │ (PDFs, Diagrams, │  │ Messaging (FCM)   │
│   FKs, Indexes, Txns      │  │  Assignments)    │  │ + YouTube Unlisted│
└───────────────────────────┘  └──────────────────┘  └───────────────────┘
```

---

## 2. Folder Structures

### 2.1 Repository Layout (`selva-education-centre/`)
```
selva-education-centre/
├── docs/                           # Phase 0–3 architecture, DB, UI/UX & QA docs
│   ├── project-tracker.md
│   ├── architecture.md
│   ├── rbac-matrix.md
│   └── api-spec.md
├── backend/                        # Node.js + Express + TypeScript + Prisma API
└── mobile/                         # React Native (TypeScript) Android App
```

### 2.2 Backend Folder Structure (`backend/`)
```
backend/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                     # Grades 1–11 + A/L Combined Math, Math & Science, initial Admin
├── src/
│   ├── app.ts                      # Express app wiring (middleware, routes, error handler)
│   ├── server.ts                   # HTTP server startup & graceful shutdown
│   ├── config/
│   │   ├── env.ts                  # Zod-validated environment variables (fail-fast)
│   │   ├── logger.ts               # Winston structured logger
│   │   ├── firebase.ts             # Optional FCM admin initialization
│   │   └── storage.ts              # Local disk / S3-R2 storage abstraction
│   ├── middleware/
│   │   ├── authenticate.ts         # Verify JWT access token -> req.user
│   │   ├── authorize.ts            # Role guard + resource ownership helpers
│   │   ├── validate.ts             # Zod request body/query/params validation
│   │   ├── upload.ts               # Multer + magic-byte MIME & size verification
│   │   ├── rateLimit.ts            # Auth & API rate limiters
│   │   └── errorHandler.ts         # Centralized AppError -> standard JSON envelope
│   ├── utils/
│   │   ├── apiResponse.ts          # Standardized success/paginated response helpers
│   │   ├── pagination.ts
│   │   ├── password.ts             # Argon2id / bcrypt hashing & verification
│   │   └── jwt.ts                  # Access & refresh token signing/verification
│   ├── modules/
│   │   ├── auth/                   # Login, refresh, logout, password change/reset
│   │   ├── users/                  # Students, Teachers, Admins management
│   │   ├── academics/              # Grades, Subjects, Topics, Enrollments, TeacherAssignments
│   │   ├── content/                # Math & Science lessons, materials, files, approvals, bookmarks
│   │   ├── assignments/            # Homework CRUD, submissions, teacher marking
│   │   ├── exams/                  # Question bank, exams, timed attempts, auto/manual grading, analytics
│   │   ├── attendance/             # Class attendance marking, overrides, summaries
│   │   ├── timetable/              # Weekly schedules & updates
│   │   ├── fees/                   # Fee records & statuses (display/manage only)
│   │   ├── calendar/               # Academic calendar events
│   │   ├── announcements/          # Institution & class announcements
│   │   ├── notifications/          # FCM device tokens & in-app notification feed
│   │   ├── reports/                # Student progress & monthly academic reports
│   │   ├── support/                # Bilingual FAQs & support tickets
│   │   ├── audit/                  # Audit log queries
│   │   └── settings/               # Institution profile & app config
│   └── types/
│       └── express.d.ts            # Typed req.user extension
├── tests/
│   ├── unit/
│   └── integration/
├── .env.example
├── package.json
└── tsconfig.json
```

### 2.3 Mobile App Folder Structure (`mobile/`)
```
mobile/
├── android/                        # Native Android Gradle project & FCM google-services.json
├── src/
│   ├── app/
│   │   ├── App.tsx                 # Root providers (QueryClient, Theme, Motion, i18n, Navigation)
│   │   └── navigation/
│   │       ├── RootNavigator.tsx   # AuthGate -> AuthStack | StudentTabs | TeacherTabs | AdminTabs
│   │       ├── AuthNavigator.tsx
│   │       ├── StudentNavigator.tsx
│   │       ├── TeacherNavigator.tsx
│   │       └── AdminNavigator.tsx
│   ├── api/
│   │   ├── client.ts               # Axios instance, JWT attach, single-flight 401 refresh
│   │   └── endpoints/              # Typed API modules mirroring backend modules
│   ├── store/
│   │   ├── authStore.ts            # Zustand: user session, role, hydration status
│   │   ├── preferencesStore.ts     # Zustand + MMKV: themeMode, animatedBg, intensity, reduceMotion, lang
│   │   └── examDraftStore.ts       # Zustand + MMKV: offline-resilient active exam answers
│   ├── theme/
│   │   ├── tokens.ts               # White & Black palette, spacing, radii, typography (EN/TA)
│   │   ├── ThemeContext.tsx        # Light / Dark / System resolution
│   │   └── MotionContext.tsx       # AnimatedBg + Intensity (Low/Med/High) + OS/App Reduce Motion
│   ├── i18n/
│   │   ├── index.ts                # i18next setup (en, ta)
│   │   ├── en.json
│   │   └── ta.json
│   ├── components/
│   │   ├── ui/                     # Button, Card, Input, Badge, Modal, EmptyState, ErrorState, Skeleton
│   │   ├── motion/                 # AnimatedBackground (monochrome geometric/subtle), FadeInView
│   │   ├── media/                  # PdfViewerScreen, OfflineDownloadButton, VideoLessonPlayer
│   │   └── charts/                 # Accessible monochrome score & attendance bars/charts
│   ├── features/
│   │   ├── auth/
│   │   ├── student/                # Dashboard, Math, Science, Assignments, Exams, Results, Progress, etc.
│   │   ├── teacher/                # Classes, Content Upload, Assignment/Exam Builders, Marking, Attendance
│   │   ├── admin/                  # User Mgmt, Registrations, Approvals, Timetable, Fees, Reports, Audit
│   │   └── shared/                 # Profile, Settings, Help & Support, Notifications, Calendar
│   ├── utils/
│   │   ├── secureStorage.ts        # Keychain wrapper for tokens
│   │   ├── fileManager.ts          # Offline PDF download & cleanup
│   │   └── formatters.ts           # Bilingual date/number/grade formatting
│   └── types/
├── __tests__/
├── package.json
└── tsconfig.json
```

---

## 3. Authentication & Security Architecture

### 3.1 Token Lifecycle & Storage
- **Password Hashing:** `bcrypt` (cost factor `12`) or `argon2id`. Passwords are never logged or returned in any response.
- **Access Token (JWT):** Short-lived (`15m` default, configurable via env), signed with HS256/RS256 using `JWT_ACCESS_SECRET`. Claims: `{ sub: userId, role, tokenVersion }`.
- **Refresh Token:** Cryptographically random opaque token (`32 bytes`), stored **hashed (SHA-256)** in MySQL `refresh_tokens` with `expiresAt` (`30d`), `deviceInfo`, and `revokedAt`.
- **Rotation & Reuse Detection:** Every `/auth/refresh` call invalidates the presented refresh token and issues a new pair inside a DB transaction. Presenting an already-revoked token revokes all active tokens for that user (mitigating token theft).
- **Mobile Storage:** Tokens stored exclusively in **Android Keystore-backed `react-native-keychain`**. Non-sensitive preferences (theme, language, motion) reside in `MMKV`.
- **Single-Flight Refresh Interceptor:** When parallel mobile requests receive `401 TOKEN_EXPIRED`, `api/client.ts` queues concurrent requests behind one `/auth/refresh` promise; if refresh fails, tokens are cleared and user is returned to Login.

### 3.2 Upload & Download Security
- Uploaded files are checked via **file extension allowlist + magic-byte signature (`file-type`) + max file size** (`PDF <= 25 MB`, `Image <= 5 MB`).
- Files are stored with UUID filenames outside any executable web root.
- **Authenticated Downloads:** Students/Teachers/Admins request `GET /api/v1/content/:id/download` or `/assignments/submissions/:id/file`; the backend verifies RBAC + enrollment/approval before streaming or issuing a short-lived signed URL.

---

## 4. Core System Data Flows

### 4.1 Content Upload → Admin Approval → Student Offline Access
1. **Teacher** uploads lesson metadata (EN/TA titles, grade, subject, topic, Math/Science category) + PDF/image/video link → stored with `approvalStatus = PENDING` (or `DRAFT`).
2. Backend notifies **Administrators** via in-app notification + FCM.
3. **Administrator** reviews material in Approval Queue → `APPROVE` (sets `approvedBy`, `approvedAt`, logs `AuditLog`, notifies Teacher + enrolled Students) or `REJECT` (stores `rejectionReason`, notifies Teacher).
4. **Student** browses Grade → Subject → Topic → downloads PDF via `react-native-blob-util` into app-private storage for offline reading and can toggle Bookmark.

### 4.2 Timed Online Examination & Hybrid Grading Flow
1. **Teacher** creates Exam (`durationMinutes`, `startTime`, `endTime`, `showInstantResults`, `showExplanations`, attached MCQ + Short-Answer questions).
2. **Student** starts exam (`POST /exams/:id/start`) → Backend validates enrollment, schedule window, and attempt limit; creates `ExamAttempt` (`status = IN_PROGRESS`, `startedAt`, server-computed `expiresAt`).
3. **During Exam:** Mobile shows countdown synced to server `expiresAt`; answers are saved locally in `MMKV` immediately and synced incrementally (`PATCH /exams/attempts/:attemptId/answers`).
4. **Submission / Timeout (`POST /exams/attempts/:attemptId/submit`):**
   - Inside a Prisma `$transaction`: locks attempt, rejects double-submit, auto-grades all **MCQ** items against `Question.correctOption`, sums `autoMarks`, sets `autoGradedAt`.
   - If exam contains **only MCQs**, `status = GRADED` immediately (and instant results/explanations are returned if configured).
   - If exam also contains **Short-Answer** questions, `status = PENDING_MANUAL_GRADING`; Student sees auto-marked MCQ score clearly labeled `"Auto-graded (MCQ)"` and `"Pending teacher marking (Short Answer)"`.
5. **Teacher Manual Grading:** Teacher reviews short-answer responses, enters `manualMarks` + feedback → Backend recalculates `totalMarks`, marks `status = GRADED`, updates topic analytics & leaderboard, and notifies Student.

### 4.3 Bilingual (EN / TA) & Theme / Motion Flow
- Mobile `PreferencesStore` persists `language` (`en` | `ta`), `themeMode` (`light` | `dark` | `system`), `animatedBackground` (`boolean`), `animationIntensity` (`low` | `medium` | `high`), and `reduceMotion` (`boolean`).
- `Axios` attaches `Accept-Language: en|ta` to every request; bilingual DB entities return localized labels + fallback, and FCM push payloads send language-appropriate messages based on user preference.
- `MotionContext` combines `AccessibilityInfo.isReduceMotionEnabled()` with user `reduceMotion` and `animatedBackground` settings so animations degrade cleanly to zero-motion states without affecting readability or usability.
