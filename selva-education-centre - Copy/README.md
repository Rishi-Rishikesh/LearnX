# Selva Education Centre — Android Application & Backend API

Unified **Expo React Native (TypeScript)** Android mobile application and **Node.js + Express + TypeScript + Prisma + MySQL** backend for **Selva Education Centre** (Mathematics & Science Learning, with dynamic subject support), serving **Students**, **Teachers**, and **Academy Admins** in **English** and **Tamil (தமிழ்)**.

> **Full Documentation:**
> - Markdown Guide: `docs/APPLICATION_DOCUMENTATION.md`
> - Downloadable PDF: `docs/Selva_Education_Centre_Documentation.pdf`
> - Interactive API Docs (when backend is running in dev): `http://localhost:4000/api/v1/docs`

---

## Key Highlights

- **Single Android App for All 3 Roles:** Role-specific dashboards, bottom navigation, pinned top brand bar, and slide-over role-based navigation drawer after authentication.
- **Premium Charcoal & Crimson Theme:** Centralized design tokens (`#151923` background, `#222A38` cards, `#293244` elevated surfaces, `#DC3545` selective crimson accents, `#F1F3F5` / `#9AA4B2` typography) with English & Tamil bilingual support.
- **Strict Registration & Admin Approval Workflow:**
  - 4-step **Student** registration (Personal, Academic, Parent/Guardian + mandatory Emergency Contact, Account) → Pending Admin Approval.
  - 3-step **Teacher** registration (Personal, Professional, Account) → Mandatory 6-digit hashed Email OTP → Pending Admin Approval.
  - Maximum **3 resubmissions** on rejection before locking; Admin **email blocking/unblocking** with immutable history; immediate session revocation on Suspend/Deactivate/Block.
- **Complete Admin User Management (`Admin → Users`):**
  - **Directory:** Separate **Students** & **Teachers** tabs with live search, combinable filters (Grade, Subject, Account Status, Employment Status), dedicated Individual User Profile screens (Edit with audit & user notification, Suspend/Deactivate/Reactivate, Account History), and **PDF Export** (filtered/all directory & individual profile reports — never includes passwords or secrets).
  - **Applications:** 5 status tabs (`Pending`, `Approved`, `Rejected`, `Blocked`, `All Applications`), role & date filters, and dedicated Review screen (**Approve**, **Request Correction**, **Reject**).
  - **Create Account:** Direct Admin creation of immediately `ACTIVE` Student & Teacher accounts.
- **Dynamic Academics & Structured Learning:**
  - `Grade → Subject → Syllabus → Unit → Chapter → Lesson → Topic → Learning Materials`.
  - Students only access their assigned grade and dynamically registered subjects (enforced on backend APIs).
- **Hybrid Cloud Storage & In-App Media Viewers:**
  - **Backblaze B2 (Private Bucket):** Large PDFs, DOC/DOCX, PPT/PPTX, and videos with presigned single & multipart uploads and temporary signed downloads.
  - **Cloudinary:** Role-folder profile avatars, lesson/exam diagrams, and student handwritten assignment photos.
  - **In-App Viewing:** PDFs and images display **Eye** (in-app PDF.js / Image viewer) and **Download** (save/share to phone) icon buttons; Word/PowerPoint files display **Download**.
  - *(Cloudflare R2 is supported behind `R2_ENABLED=false` and deferred until enabled.)*
- **Unified Assessments (`Assess` Tab):**
  - Combines **Assignments** (part-based, photo/file submissions, extensions, grading) and **Examinations** (PDF/DOCX question import, MCQ/Short-Answer/Structured/Essay builder, Student Preview, category-based Mandatory Admin Approval, timed runner, auto/manual grading, PDF/XLSX reports).
- **Operations & Notifications:**
  - Timetable with teacher & class clash detection, bulk attendance, fee records, academic calendar, monthly/student reports, support tickets, audit logs, and deep-linked push/in-app notifications.

---

## Project Structure

```text
selva-education-centre/
├── docs/          # End-to-end documentation (Markdown + downloadable PDF)
├── backend/       # Express + TypeScript + Prisma + MySQL REST API (/api/v1)
└── mobile/        # Expo React Native (TypeScript) Android application
```

---

## Environment Setup (Important)

Copy `backend/.env.example` to `backend/.env` and configure your own values (never commit `.env` or secrets):

- **Database & Server:** `DATABASE_URL`, `PORT`, `NODE_ENV`, `CORS_ORIGIN`
- **Auth & JWT:** `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `APPLICATION_TOKEN_EXPIRES_IN`
- **Backblaze B2:** `STORAGE_DRIVER=b2`, `B2_BUCKET_NAME`, `B2_ENDPOINT`, `B2_REGION`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, `B2_MAX_FILE_SIZE_MB`, `B2_MULTIPART_THRESHOLD_MB`, `B2_SIGNED_URL_TTL_SECONDS`
- **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **SMTP (Optional for Live Teacher OTP Emails):** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` *(logs OTPs to the backend dev console when `SMTP_HOST` is omitted)*
- **Cloudflare R2 (Optional / Deferred):** `R2_ENABLED=false` by default

---

## Quick Start

### 1. Backend (`backend/`)
```powershell
cd backend
Copy-Item .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```
The API listens on `http://0.0.0.0:4000/api/v1` (health check: `GET /api/v1/health/ready`).

### 2. Mobile (`mobile/` — Expo Go on Android)
```powershell
cd mobile
npm install --legacy-peer-deps
npx expo start
```
1. Install **Expo Go** on your Android device.
2. Connect your PC and Android phone to the **same Wi-Fi network** and scan the QR code.
3. On the Login screen, tap **Server Connection Settings** and set your PC's LAN IP (e.g. `http://<YOUR_PC_LAN_IP>:4000/api/v1`).

---

## Verification & Testing

```powershell
# Backend (Prisma + TypeScript + Build + Jest)
cd backend
npx prisma validate
npm run typecheck
npm run build
npm test -- --runInBand

# Mobile (TypeScript + Jest)
cd mobile
npm run typecheck
npm test -- --runInBand
```

---

## Security & Operational Notes

- Never commit `.env` files, database credentials, JWT secrets, or storage keys.
- All file downloads are backend-authorised; Backblaze B2 buckets remain private.
- All role permissions, student subject visibility, approval workflows, and account status checks are enforced on the backend APIs (never frontend-only).
- Always run `npx prisma migrate deploy` (safe, additive) after pulling schema updates; stop `npm run dev` before running `npx prisma generate` on Windows to avoid Prisma query-engine DLL locks.
