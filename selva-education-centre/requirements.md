# Requirements Document

## Introduction

The **Selva Education Centre** is a comprehensive Educational and Learning Management System Android mobile application designed to serve three user roles: Students, Teachers, and Administrators. This requirements document specifies all functional and non-functional requirements for the system.

### Project Purpose

To deliver a single, unified Android application that enables:
- **Students** to access educational content (Mathematics and Science), complete assignments, take examinations, track progress, and manage academic activities
- **Teachers** to create and upload educational content, manage assignments and examinations, grade student work, and monitor performance
- **Administrators** to manage the entire institution including users, academic structure, content approval, and academic operations

### Target Audience

- School students (Grades 1-11, GCE A/L)
- Teachers and educators
- Administrators and institutional management

### Geographic and Language Context

- Primary location: Sri Lanka
- Languages: English and Tamil (bilingual support)
- Subjects: Mathematics (Grades 1-11 + A/L) and Science (Grades 6-11)

### Project Scope

**In Scope:**
- Single Android mobile application
- Three user roles with role-based access control
- Mathematics and Science learning modules
- Assignment and examination system with auto-grading
- Attendance and timetable management
- Fee management (display only)
- Notifications and announcements
- Three color themes (Black & White, Teal Wave, Warm Orange)
- Light/Dark display modes
- English and Tamil bilingual support

**Out of Scope (Explicitly NOT Required):**
- Multi-tenant SaaS platform or LearnX branding
- Separate web administration dashboard
- Parent mobile application
- Payment gateway integration
- Live video streaming/classes
- AI-powered features
- WhatsApp integration
- Multi-institution management

---

## Requirements

### FUNCTIONAL REQUIREMENTS

#### 1. AUTHENTICATION & AUTHORIZATION (REQ-001 to REQ-002)

**REQ-001: User Role System**
- **Priority**: Must Have
- **Category**: Authentication & Authorization
- **Description**: System supports three distinct roles within ONE application:
  - **Student**: Access learning content, assignments, exams, progress tracking
  - **Teacher**: Create content, manage assignments/exams, grade work, track class performance
  - **Administrator**: Manage users, academic structure, content approval, institution settings
- **Acceptance Criteria**:
  - Each user has exactly one role
  - Role determines accessible screens and features
  - Navigation adapts based on role
  - Only administrators can assign/change roles
  - Users cannot access features outside their permissions
- **User Stories**:
  - US-001.1: As a student, I want my dashboard so I can view courses and progress
  - US-001.2: As a teacher, I want to manage assigned classes and students
  - US-001.3: As an admin, I want full institutional management access

**REQ-002: Authentication System**
- **Priority**: Must Have
- **Description**: Secure JWT-based authentication with password management
- **Acceptance Criteria**:
  - Login with username/email and password
  - Passwords hashed with bcrypt (salt rounds ≥ 10)
  - JWT access tokens (1 hour expiration)
  - Refresh tokens (30 days expiration)
  - Secure token storage on device (encrypted)
  - Password reset via verification
  - Session persistence
  - Failed login attempts logged
- **User Stories**:
  - US-002.1: As a user, I want to log in securely
  - US-002.2: As a user, I want to reset forgotten passwords
  - US-002.3: As a user, I want persistent sessions

---

#### 2. STUDENT MODULE (REQ-003 to REQ-014)

**REQ-003: Student Dashboard**
- **Priority**: Must Have
- **Description**: Personalized student dashboard with academic overview
- **Acceptance Criteria**:
  - Display student profile, grade, picture
  - Subject cards (Mathematics, Science)
  - Pending assignments count
  - Upcoming exams (next 7 days)
  - Recent results (last 5 activities)
  - Unread announcements badge
  - Load time < 2 seconds
  - Pull-to-refresh support

**REQ-004: Mathematics Learning Module**
- **Priority**: Must Have
- **Description**: Mathematics content for Grades 1-11 and GCE A/L
- **Coverage**:
  - Topic-wise lessons
  - Formula collections
  - Quick Mathematics tips
  - Mental Mathematics
  - IQ questions
  - Mathematical tricks
  - Step-by-step solutions
  - Practice questions
  - Online tests
- **Acceptance Criteria**:
  - Content organized by grade and topic
  - Downloadable PDFs (offline access)
  - Streamable/downloadable videos
  - Content in selected language (EN/TA)
  - Bookmarkable lessons

**REQ-005: Science Learning Module**
- **Priority**: Must Have
- **Description**: Science content for Grades 6-11
- **Coverage**:
  - Topic-wise lessons
  - Scientific diagrams
  - Practical activities
  - MCQ questions
  - Short-answer questions
  - Model papers
  - Online examinations
- **Acceptance Criteria**:
  - Content organized by grade and topic
  - Downloadable PDFs
  - Streamable/downloadable videos
  - Content in selected language
  - Bookmarkable lessons

**REQ-006: Assignment System (Student View)**
- **Priority**: Must Have
- **Description**: Students view, download, and submit assignments
- **Acceptance Criteria**:
  - View all assignments with status (Not Started, In Progress, Submitted, Graded)
  - Download assignment instructions/files
  - Submit assignments (PDF, images, max 10MB)
  - View grades and feedback
  - Overdue assignments highlighted
  - Notifications for new assignments

**REQ-007: Examination System (Student View)**
- **Priority**: Must Have
- **Description**: Students take timed online examinations with auto-grading
- **Acceptance Criteria**:
  - View available exams with details
  - Start exams only during scheduled window
  - Countdown timer during exam
  - MCQ questions (4 options A-D)
  - Navigate between questions, mark for review
  - Warning before submit
  - Auto-submit on time expiration
  - MCQ auto-graded immediately
  - View results (score, percentage, correct answers if enabled)
  - Cannot retake unless allowed by teacher

**REQ-008: Student Results and Progress**
- **Priority**: Must Have
- **Description**: Track results and performance analytics
- **Acceptance Criteria**:
  - View all exam results with scores and trends
  - Subject-wise performance breakdown (Math, Science)
  - Topic-wise performance analysis
  - Assignment completion rate
  - Attendance percentage
  - Optional leaderboard

**REQ-009: Student Attendance View**
- **Priority**: Must Have
- **Description**: Students view their attendance records
- **Acceptance Criteria**:
  - Calendar view of attendance
  - Present (green), Absent (red), Leave (yellow)
  - Attendance percentage
  - Filter by subject and date range

**REQ-010: Student Timetable View**
- **Priority**: Must Have
- **Description**: Students view their class schedule
- **Acceptance Criteria**:
  - Grid view (days × time slots)
  - Shows subject, teacher, room/location
  - Current class highlighted
  - Updates if changed by admin
  - Notifications for changes

**REQ-011: Student Notifications and Announcements**
- **Priority**: Must Have
- **Description**: Push notifications and in-app announcement center
- **Acceptance Criteria**:
  - Push notifications for: assignments, exams, deadlines, results, announcements, timetable changes
  - In-app notification center with unread badge
  - Announcement list (title, date, author, category)
  - Mark as read, filter by category
  - Announcements support images/attachments

**REQ-012: Student Bookmarks**
- **Priority**: Should Have
- **Description**: Bookmark learning materials for quick access
- **Acceptance Criteria**:
  - Bookmark button on content pages
  - Bookmarks page organized by subject
  - Remove bookmarks
  - Recently bookmarked shown first

**REQ-013: Student Fee Information**
- **Priority**: Should Have
- **Description**: View fee details and payment history (display only)
- **Acceptance Criteria**:
  - Display fee amount, due date, status
  - Payment history with dates
  - Breakdown by category
  - Overdue fees highlighted
  - No payment processing

**REQ-014: Student Academic Calendar**
- **Priority**: Should Have
- **Description**: View academic calendar with important dates
- **Acceptance Criteria**:
  - Month/list view
  - Events: name, date, type (holiday/exam/event)
  - Color-coded by type
  - View event details
  - Upcoming events highlighted on dashboard

---

#### 3. TEACHER MODULE (REQ-015 to REQ-021)

**REQ-015: Teacher Dashboard**
- **Priority**: Must Have
- **Description**: Dashboard showing teaching responsibilities
- **Acceptance Criteria**:
  - Display teacher profile
  - List assigned classes with student count
  - Recent activity (uploaded content, graded work)
  - Quick action buttons (Upload, Create Assignment, Create Exam)
  - Pending grading tasks
  - Load time < 2 seconds

**REQ-016: Content Upload and Management (Teacher)**
- **Priority**: Must Have
- **Description**: Upload and manage educational materials
- **Acceptance Criteria**:
  - Upload PDFs (max 20MB)
  - Upload videos (max 100MB) or paste video links (YouTube/Vimeo)
  - Upload form: Title, Description, Subject, Grade, Topic
  - Mark as Draft, Published, or Submit for Approval
  - Edit metadata, delete unpublished content
  - Upload progress indicator
  - EN/TA language tagging
  - Requires admin approval before student access (configurable)

**REQ-017: Assignment Creation and Management (Teacher)**
- **Priority**: Must Have
- **Description**: Create assignments and grade submissions
- **Acceptance Criteria**:
  - Assignment form: Title, Description, Subject, Grade, Due Date, Total Marks
  - Attach instruction files
  - Assign to specific classes/students
  - View submission status
  - Review/download submissions
  - Assign marks and write feedback
  - Student notifications when graded
  - Extend deadlines

**REQ-018: Examination Creation and Management (Teacher)**
- **Priority**: Must Have
- **Description**: Create exams and manage question banks
- **Acceptance Criteria**:
  - Exam form: Title, Subject, Grade, Duration, Total Marks, Schedule
  - Create MCQ questions (4 options + correct answer)
  - Add questions from bank
  - Set result visibility (immediate or delayed)
  - Set answer display (show or hide)
  - Auto-grade MCQs
  - View exam attempts/scores
  - Export results as CSV
  - View analytics (avg, highest, lowest, topic-wise)

**REQ-019: Attendance Marking (Teacher)**
- **Priority**: Must Have
- **Description**: Mark class attendance
- **Acceptance Criteria**:
  - Mark Present/Absent/Leave
  - Mark for today or past 7 days
  - Bulk mark all present
  - Edit within 24 hours
  - Attendance reports (student-wise, date-wise)
  - Filter by date range

**REQ-020: Student Performance Monitoring (Teacher)**
- **Priority**: Must Have
- **Description**: View class performance analytics
- **Acceptance Criteria**:
  - Student list: name, avg score, assignment completion %, attendance %
  - Individual student detailed report
  - Topic-wise class performance
  - Identify weak/strong students

**REQ-021: Teacher Announcements**
- **Priority**: Must Have
- **Description**: Publish announcements to classes
- **Acceptance Criteria**:
  - Announcement form: Title, Message, Target class
  - Attach files/images
  - Mark as urgent
  - Student push notifications
  - Edit/delete own announcements

---

#### 4. ADMINISTRATOR MODULE (REQ-022 to REQ-033)

**REQ-022: Administrator Dashboard**
- **Priority**: Must Have
- **Description**: Institutional overview dashboard
- **Acceptance Criteria**:
  - Display: Total students, teachers, classes
  - Recent activity (new registrations, pending approvals)
  - Quick action buttons
  - Pending content approvals count
  - System alerts

**REQ-023: Student Registration and Management**
- **Priority**: Must Have
- **Description**: Register and manage student accounts
- **Acceptance Criteria**:
  - Registration form: Name, DOB, Gender, Grade, Email, Phone, Guardian
  - Auto-generate username and temporary password
  - Edit student info
  - Deactivate/activate accounts
  - Reset passwords
  - Search and filter
  - Bulk import via CSV

**REQ-024: Teacher Management**
- **Priority**: Must Have
- **Description**: Add and manage teacher accounts
- **Acceptance Criteria**:
  - Registration form: Name, Email, Phone, Subjects
  - Auto-generate username and temporary password
  - Edit teacher info
  - Deactivate/activate accounts
  - Reset passwords
  - Search and filter

**REQ-025: Academic Structure Management**
- **Priority**: Must Have
- **Description**: Manage grades, subjects, topics, teacher assignments
- **Acceptance Criteria**:
  - Create/edit/delete grades (1-11, A/L)
  - Create/edit/delete subjects (Math, Science)
  - Create/edit/delete topics
  - Assign teachers to classes
  - Multiple teachers per class (different subjects)

**REQ-026: Content Approval Workflow**
- **Priority**: Must Have
- **Description**: Review and approve educational content
- **Acceptance Criteria**:
  - Approval queue with pending content
  - Preview PDFs/videos
  - Approve/reject with reason
  - Teacher notifications
  - Approved content visible to students
  - Rejected content returned to teacher
  - Auto-approval configuration for trusted teachers

**REQ-027: Timetable Management**
- **Priority**: Must Have
- **Description**: Create and manage class timetables
- **Acceptance Criteria**:
  - Create timetable per class (Day, Time, Subject, Teacher, Room)
  - Copy from previous term
  - Student/teacher notifications on changes
  - Conflict detection (same teacher/room conflicts)

**REQ-028: Fee Management**
- **Priority**: Must Have
- **Description**: Manage student fee records
- **Acceptance Criteria**:
  - Add fee records (Student, Amount, Category, Due Date, Status)
  - Categories: Tuition, Exam, Materials, Other
  - Mark fees as paid
  - Fee reports (collected, pending, overdue)
  - Export reports

**REQ-029: Academic Calendar Management**
- **Priority**: Should Have
- **Description**: Manage academic calendar events
- **Acceptance Criteria**:
  - Add calendar events (Holiday, Exam, Event, Meeting)
  - Events visible to all users
  - Edit/delete events

**REQ-030: Notification Management**
- **Priority**: Must Have
- **Description**: Send announcements to users
- **Acceptance Criteria**:
  - Create announcements
  - Target: All Users, All Students, All Teachers, Grade, Class
  - Include images/attachments
  - Schedule for future
  - Mark as urgent (priority notification)

**REQ-031: Audit Logs**
- **Priority**: Should Have
- **Description**: Track important system activities
- **Acceptance Criteria**:
  - Log: User registrations, Content approvals, Account changes
  - Entry: Timestamp, User, Action, Details
  - Filter by date, user, action
  - Export logs

**REQ-032: Monthly Reports**
- **Priority**: Should Have
- **Description**: Generate monthly academic reports
- **Acceptance Criteria**:
  - Include: Enrollment, Attendance, Exam performance, Content uploaded, Active users
  - Filter by month/grade
  - Export as PDF

**REQ-033: Application Settings**
- **Priority**: Must Have
- **Description**: Configure application settings
- **Acceptance Criteria**:
  - Institution details (name, logo, contact)
  - Content approval settings
  - Notification type configuration
  - Academic year settings

---

#### 5. UI/UX & THEME SYSTEM (REQ-034 to REQ-038)

**REQ-034: Multi-Theme Color System**
- **Priority**: Must Have
- **Description**: Three distinct color theme presets
- **Theme 1 - Black & White (Classic Professional)**:
  - Light Mode: Pure white background, pure black text, grey accents
  - Dark Mode: Pure black background, white text, grey surfaces
  - Character: Elegant, minimal, high contrast
- **Theme 2 - Teal Wave (Default - Modern Educational)**:
  - Light Mode: White background, teal primary (#14B8A6), teal-tinted surfaces
  - Dark Mode: Slate background, teal accents, elevated surfaces
  - Character: Fresh, modern, trustworthy
  - Special: Animated wave background (optional)
- **Theme 3 - Warm Orange (Energetic & Welcoming)**:
  - Light Mode: White/cream background, orange primary (#FB923C), blue-grey secondary
  - Dark Mode: Slate background, warm orange accents, warm overlays
  - Character: Vibrant, welcoming, energetic
  - Special: Rounded corners (12px), warm shadows
- **Acceptance Criteria**:
  - Centralized design token system (no hardcoded colors)
  - Theme persistence in user preferences
  - Theme changes apply immediately
  - All screens/components use theme tokens
  - Both themes work in light and dark modes

**REQ-035: Display Mode Settings**
- **Priority**: Must Have
- **Description**: Choose between light, dark, or device settings
- **Acceptance Criteria**:
  - Options: Light Mode, Dark Mode, Follow Device Settings
  - Default: Follow Device Settings
  - Independent of color theme selection
  - Change applies immediately
  - Preference persists

**REQ-036: Animation Settings**
- **Priority**: Must Have
- **Description**: Control animations and motion effects
- **Acceptance Criteria**:
  - Animated Background: ON/OFF (Teal Wave only)
  - Animation Intensity: Low, Medium (default), High
  - Reduce Motion: ON/OFF (respects Android system preference)
  - Low: 150ms transitions, minimal waves
  - Medium: 250ms transitions, standard waves
  - High: 350ms transitions, enhanced waves
  - Settings persist and apply immediately

**REQ-037: Accessibility Requirements**
- **Priority**: Must Have
- **Description**: WCAG AA compliance and inclusive design
- **Acceptance Criteria**:
  - Text contrast ≥ 4.5:1 (normal), 3:1 (large text)
  - Font size options: Small, Medium (default), Large
  - Touch targets ≥ 44x44 dp
  - TalkBack screen reader support
  - Accessibility labels for elements
  - Proper form labels and error messages
  - Image alt text

**REQ-038: Responsive Layout**
- **Priority**: Must Have
- **Description**: Adapt to different screen sizes
- **Acceptance Criteria**:
  - Support 4.5" - 7" screens
  - Portrait and landscape orientation
  - Responsive layouts (not just scaled)
  - Text/images scale appropriately
  - Navigation accessible in all orientations

---

#### 6. BILINGUAL SUPPORT (REQ-039)

**REQ-039: English and Tamil Language Support**
- **Priority**: Must Have
- **Description**: Full bilingual support with seamless switching
- **Acceptance Criteria**:
  - Languages: English, Tamil
  - Default: English (or device language if Tamil)
  - All UI elements translated (navigation, buttons, labels, messages)
  - Error messages and notifications in selected language
  - Language selection in Settings
  - Change applies immediately
  - User preference persists
  - Content tagged by language
  - Users see content in selected language (if available)
  - Fonts: Inter (English), Noto Sans Tamil (Tamil)

---

#### 7. CONTENT MANAGEMENT (REQ-040 to REQ-042)

**REQ-040: File Upload System**
- **Priority**: Must Have
- **Description**: Secure file uploads with validation
- **Acceptance Criteria**:
  - Supported types: PDF, JPG, PNG, MP4, WebM
  - Limits: PDFs 20MB, Images 5MB, Videos 100MB
  - File validation (client and server)
  - Upload progress indicator
  - Secure storage (not public URLs)
  - File naming: timestamp_userId_originalName
  - Virus/malware basic validation

**REQ-041: File Download and Viewing**
- **Priority**: Must Have
- **Description**: Download and view files securely
- **Acceptance Criteria**:
  - In-app PDF viewer
  - In-app video player
  - Download to device (offline access)
  - Downloaded files in app-specific directory
  - Download progress indicator
  - Offline playback
  - File access requires authentication

**REQ-042: Video Hosting Strategy**
- **Priority**: Must Have
- **Description**: Support external and uploaded videos
- **Acceptance Criteria**:
  - Support YouTube/Vimeo embedded links
  - Support direct video upload (MP4, WebM, max 100MB)
  - Video player: Play, Pause, Seek, Fullscreen, Speed
  - Thumbnail generation
  - Video duration displayed

---

#### 8. NOTIFICATION SYSTEM (REQ-043)

**REQ-043: Push Notification System**
- **Priority**: Must Have
- **Description**: Firebase Cloud Messaging notifications
- **Notification Types**:
  - New assignment
  - New examination
  - Assignment deadline (1 day before)
  - Exam reminder (1 day before)
  - New announcement
  - Timetable change
  - Results published
  - Content approved/rejected (teachers)
  - Fee due reminder
- **Acceptance Criteria**:
  - Firebase Cloud Messaging (FCM)
  - Notifications in device tray
  - Tap opens relevant screen
  - In-app notification center
  - Unread badge count
  - User preferences for notification types
  - Notifications in selected language
  - Enable/disable by type in settings

---

### NON-FUNCTIONAL REQUIREMENTS

#### 9. TECHNICAL REQUIREMENTS (REQ-044 to REQ-049)

**REQ-044: Technology Stack**
- **Priority**: Must Have
- **Frontend (Android)**:
  - React Native 0.72+
  - TypeScript 5.0+
  - React Navigation 6.x
  - State management: Redux Toolkit or Zustand
  - API client: Axios
  - i18n: react-i18next
  - Push notifications: @react-native-firebase/messaging
- **Backend (API)**:
  - Node.js 18+ LTS
  - Express.js 4.x
  - TypeScript 5.0+
  - JWT: jsonwebtoken
  - Password hashing: bcrypt
  - Input validation: Zod or Joi
  - File upload: Multer
  - Rate limiting: express-rate-limit
  - Logging: Winston
- **Database**:
  - MySQL 8.0+
  - Prisma ORM 5.x
  - Database migrations
- **Services**:
  - Firebase Cloud Messaging (FCM)
  - File storage: Local or S3-compatible

**REQ-045: Security Requirements**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - Passwords: bcrypt with ≥10 salt rounds
  - JWT tokens: access 1h, refresh 30d
  - Secure token storage (encrypted)
  - HTTPS required
  - Input validation (client and server)
  - SQL injection prevention (Prisma)
  - XSS prevention (sanitization)
  - File upload validation
  - Role-based API authorization
  - Rate limiting on auth
  - Environment variables for secrets
  - Sensitive data not logged

**REQ-046: Performance Requirements**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - App launch: < 3 seconds (cold start)
  - API response: < 2 seconds (95th percentile)
  - Screen navigation: < 300ms
  - Dashboard load: < 2 seconds
  - Progressive image loading
  - List pagination (50+ items)
  - Optimized database queries
  - Gzip compression on API
  - App bundle: < 50MB
  - Memory: < 150MB average

**REQ-047: Offline Capability**
- **Priority**: Should Have
- **Description**: Offline access to downloaded content
- **Acceptance Criteria**:
  - Downloaded PDFs offline
  - Downloaded videos offline
  - Cached user profile
  - Offline indicator
  - Network-required actions show message
  - Data syncs when connected

**REQ-048: Error Handling and Logging**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - User-friendly error messages
  - Network errors with retry option
  - Specific validation error messages
  - Generic message for unexpected errors (+ error ID)
  - Backend logs errors with stack traces
  - Logs: timestamp, user ID, endpoint, error
  - Critical errors trigger alerts
  - Log rotation and archival

**REQ-049: Data Backup and Recovery**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - Automated daily backups
  - Retention: 30 days
  - Backups in separate location
  - Recovery procedure documented
  - Monthly restore verification

---

#### 10. PLATFORM REQUIREMENTS (REQ-050 to REQ-051)

**REQ-050: Android Compatibility**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - Minimum: Android 9.0 (API 28)
  - Target: Android 13 (API 33)
  - Screen sizes: 4.5" - 7"
  - Densities: mdpi, hdpi, xhdpi, xxhdpi, xxxhdpi
  - Permissions: Storage, Notifications, Camera
  - Runtime permission handling
  - Back button handling

**REQ-051: Google Play Store Requirements**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - App bundle format (AAB)
  - Release signing with keystore
  - Privacy policy document
  - App icons (48x48 to 512x512)
  - Feature graphic (1024x500)
  - Screenshots (2-8)
  - Description (EN, TA)
  - Content rating completed
  - Data safety section completed
  - Target API level compliant

---

#### 11. GENERAL NON-FUNCTIONAL ATTRIBUTES

**REQ-052: Usability**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - Clear, intuitive navigation
  - Maximum 3 taps to any feature
  - Consistent UI patterns
  - Loading states
  - Empty states with helpful messages
  - Success/error feedback
  - Help text for complex features

**REQ-053: Reliability**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - App crash rate < 1% of sessions
  - API uptime 99.5%
  - Graceful network degradation
  - Data integrity (no loss)
  - Transaction rollback on failures

**REQ-054: Scalability**
- **Priority**: Should Have
- **Acceptance Criteria**:
  - Support 500 concurrent users
  - Support 5,000 total users
  - Support 100,000 database records
  - Query performance maintained
  - Consistent API response time

**REQ-055: Maintainability**
- **Priority**: Must Have
- **Acceptance Criteria**:
  - TypeScript best practices
  - Modular architecture
  - Reusable components
  - Clear naming conventions
  - Code comments for complex logic
  - README with setup
  - API documentation (Swagger)

---

## Assumptions and Constraints

### Assumptions
1. Users have internet connectivity for most features
2. Devices have minimum 2GB RAM, Android 9.0+
3. Users have basic smartphone literacy
4. Teachers/admins create content; system doesn't generate it
5. English and Tamil are sufficient
6. Fee management is display-only
7. External video links preferred over self-hosting
8. Single institution (Selva Education Centre)

### Constraints
1. Android only (no iOS, no web)
2. Free/open-source solutions preferred
3. Single developer (AI-assisted)
4. 3-4 month timeline
5. Limited storage budget
6. Users may have limited data
7. Must comply with Play Store policies
8. Must comply with data privacy regulations

---

## Success Criteria

Success is achieved when:

1. **Functional Completeness**:
   - All 27 functional modules implemented
   - Three user roles operational
   - Math (Grades 1-11, A/L) and Science (Grades 6-11) accessible

2. **UI/UX Quality**:
   - Three color themes functional
   - Light/Dark modes seamless
   - Animation settings respected
   - Full EN/TA bilingual support

3. **Technical Performance**:
   - Launch < 3 seconds
   - API responses < 2 seconds
   - Zero critical bugs
   - Security requirements met

4. **Deployment**:
   - Published on Play Store
   - Approved and live
   - Target 4.0+ rating

5. **User Adoption**:
   - Students access content and complete activities
   - Teachers manage content and assessments
   - Admins oversee institution effectively

---

## Glossary

| Term | Definition |
|------|-----------|
| A/L | Advanced Level (GCE examinations in Sri Lanka) |
| MCQ | Multiple Choice Question |
| JWT | JSON Web Token (authentication) |
| FCM | Firebase Cloud Messaging (push notifications) |
| Prisma | TypeScript ORM for database |
| React Native | Framework for native mobile apps |
| TalkBack | Android screen reader |
| WCAG | Web Content Accessibility Guidelines |
| EN/TA | English/Tamil languages |
| REQ | Requirement identifier |

---

**End of Requirements Document**
