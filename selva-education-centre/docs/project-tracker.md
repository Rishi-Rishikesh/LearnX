# Selva Education Centre — Project Tracker & Decision Log

**Last Updated:** 2026-12-18  
**Current Phase:** Phase 4 & 5 — Backend & Android Mobile Implementation  
**Overall Status:** IN PROGRESS  

---

## 1. Project Progress Summary

| Phase | Name | Status | Progress |
|---|---|---|---|
| Phase 0 | Requirement Analysis & Project Planning | COMPLETED | 2 / 2 tasks |
| Phase 1 | System Architecture | COMPLETED | 4 / 4 tasks |
| Phase 2 | Database Design (Prisma 31-table 3NF MySQL schema & seed) | COMPLETED | 3 / 3 tasks |
| Phase 3 | UI/UX Design (White/Black tokens, MotionContext, EN/TA i18n) | COMPLETED | 3 / 3 tasks |
| Phase 4 | Backend Development (Express + TS + Prisma + Tests) | IN PROGRESS | Code implemented; running install, Prisma generate & test suite |
| Phase 5 | Android Application Development (React Native TS) | IN PROGRESS | Core, Auth, Student, Teacher, Admin & Android Gradle files implemented; pending `npm install` & Android build |
| Phase 6 | Integration | NOT STARTED | 0 / 2 tasks |
| Phase 7 | Testing & Quality Assurance | NOT STARTED | 0 / 3 tasks |
| Phase 8 | Deployment & Google Play Store Release | NOT STARTED | 0 / 3 tasks |

---

## 2. Decision Log

| ID | Date | Topic | Decision / Recommended Default | Status | Notes |
|---|---|---|---|---|---|
| DEC-001 | 2026-12-18 | Visual Foundation | White-and-black monochrome foundation with Light/Dark/System modes + Motion/Animated Background controls (`OFF`, `Low`/`Medium`/`High`, `Reduce Motion`). | ADOPTED | Implemented in `mobile/src/theme/`. |
| DEC-002 | 2026-12-18 | Project Workspace Root | All Selva Education Centre docs and source live inside `selva-education-centre/`. | ADOPTED | Zero LearnX branding anywhere in app or codebase. |
| DEC-003 | 2026-12-18 | Mobile State & Data Layer | **Zustand** + **TanStack Query** + **Axios** + `react-native-keychain` + `react-native-mmkv`. | ADOPTED | Implemented in `mobile/src/store/` and `mobile/src/api/`. |
| DEC-004 | 2026-12-18 | Student Onboarding | Admin-provisioned student registration. | ADOPTED | Implemented in `/users/students` & `AdminUsersScreen`. |
| DEC-005 | 2026-12-18 | Video Hosting | Hybrid support: external video links (YouTube) + file attachments. | ADOPTED | Implemented in `content.routes.ts` & `VideoLessonScreen`. |
| DEC-006 | 2026-12-18 | File Storage | Local disk adapter in `backend/src/config/storage.ts` (S3/R2-ready interface). | ADOPTED | Magic-byte verified via `file-type`. |
| DEC-007 | 2026-12-18 | Password Reset | Admin-assisted password reset via support ticket + Admin reset endpoint. | ADOPTED | Implemented in `auth.routes.ts` & `users.routes.ts`. |
| DEC-008 | 2026-12-18 | Minimum Android SDK | Android 8.0 (`API 26`), Target SDK `35`. | ADOPTED | Configured in `mobile/android/build.gradle`. |
