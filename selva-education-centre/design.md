# Design Document

## System Design and Architecture

### Document Information
- **Project**: Selva Education Centre
- **Document Type**: System Design Specification
- **Version**: 1.0
- **Status**: Draft

---

## 1. System Architecture Overview

### 1.1 High-Level Architecture

The Selva Education Centre application follows a **three-tier client-server architecture**:

\\\
┌─────────────────────────────────────────────────────────────┐
│                    CLIENT TIER (Android)                     │
│                     React Native App                          │
│  ┌──────────────┬──────────────┬──────────────┐             │
│  │   Student    │   Teacher    │  Administrator│             │
│  │   Interface  │  Interface   │   Interface   │             │
│  └──────────────┴──────────────┴──────────────┘             │
│              ↓ (REST API + JWT)                              │
├─────────────────────────────────────────────────────────────┤
│                   APPLICATION TIER (Server)                  │
│                  Node.js + Express.js                        │
│  ┌──────────────┬──────────────┬──────────────┐             │
│  │ Authentication │  Business Logic │ File Management       │
│  │    & Auth      │   & Services    │                        │
│  └──────────────┴──────────────┴──────────────┘             │
│              ↓ (SQL Queries)                                 │
├─────────────────────────────────────────────────────────────┤
│                    DATA TIER (Database)                      │
│                    MySQL 8.0 Database                        │
│         ┌────────────────────────────────────┐              │
│         │  27 Relational Database Tables     │              │
│         │  with Constraints & Indexes        │              │
│         └────────────────────────────────────┘              │
└─────────────────────────────────────────────────────────────┘

EXTERNAL SERVICES:
├─ Firebase Cloud Messaging (Push Notifications)
├─ File Storage (Local or S3-Compatible)
└─ YouTube/Vimeo (External Video Links)
\\\

### 1.2 Architecture Components

#### CLIENT TIER (React Native Android)
- **React Navigation**: Tab and stack-based navigation per role
- **State Management**: Redux Toolkit for global state
- **API Client**: Axios with interceptors for JWT handling
- **Local Storage**: Encrypted token storage + user preferences
- **Components**: Reusable component library with theme support
- **i18n**: Language support (English/Tamil)
- **Theme System**: Three color themes + light/dark modes

#### APPLICATION TIER (Node.js + Express)
- **API Layer**: RESTful endpoints with proper HTTP methods
- **Authentication Layer**: JWT token generation and verification
- **Authorization Layer**: Role-based access control middleware
- **Business Logic Layer**: Service classes for domain logic
- **File Management Layer**: Upload, storage, download handling
- **Notification Layer**: Firebase FCM integration
- **Error Handling**: Centralized error handling middleware
- **Logging**: Structured logging with Winston

#### DATA TIER (MySQL + Prisma)
- **Relational Database**: 27 tables with proper relationships
- **ORM**: Prisma for type-safe database access
- **Migrations**: Version-controlled schema changes
- **Constraints**: Foreign keys and data integrity
- **Indexing**: Performance optimization on frequently queried columns

---

## 2. Database Design

### 2.1 Database Schema Overview

#### **Core User Tables** (4 tables)
1. **users** - Base user authentication
2. **students** - Student-specific data
3. **teachers** - Teacher-specific data
4. **administrators** - Administrator-specific data

#### **Academic Structure Tables** (5 tables)
5. **grades** - Classes/Grades (Grade 1-11, A/L)
6. **subjects** - Mathematics, Science
7. **topics** - Topics within subjects
8. **teacher_assignments** - Teacher to Class mapping
9. **student_enrollments** - Student to Class mapping

#### **Learning Content Tables** (4 tables)
10. **learning_materials** - Content metadata
11. **material_files** - PDF and video file records
12. **material_topics** - Material to Topic mapping
13. **material_approvals** - Content approval workflow

#### **Assignment Tables** (4 tables)
14. **assignments** - Assignment metadata
15. **assignment_files** - Assignment instructions
16. **assignment_submissions** - Student submissions
17. **submission_files** - Submitted files

#### **Examination Tables** (6 tables)
18. **examinations** - Exam metadata
19. **questions** - Question bank
20. **exam_questions** - Exam to Question mapping
21. **exam_attempts** - Student exam sessions
22. **student_answers** - Individual student answers
23. **exam_results** - Calculated results

#### **Management Tables** (5 tables)
24. **attendance_records** - Attendance data
25. **timetable_entries** - Class schedule
26. **fees** - Student fee records
27. **calendar_events** - Academic calendar

#### **System Tables** (4 tables)
28. **announcements** - System announcements
29. **notifications** - Push notifications sent
30. **bookmarks** - Student bookmarks
31. **audit_logs** - System activity logs

#### **Configuration Tables** (1 table)
32. **application_settings** - Institution settings

**Total: 32 tables**

### 2.2 Entity Relationship Diagram (Simplified)

\\\
users (PK: id)
├─ students (FK: userId)
│  ├─ student_enrollments (FK: studentId → grades)
│  ├─ assignment_submissions (FK: studentId)
│  ├─ exam_attempts (FK: studentId)
│  ├─ attendance_records (FK: studentId)
│  ├─ bookmarks (FK: studentId)
│  └─ fees (FK: studentId)
│
├─ teachers (FK: userId)
│  ├─ teacher_assignments (FK: teacherId → grades)
│  ├─ assignments (FK: teacherId)
│  ├─ examinations (FK: teacherId)
│  ├─ learning_materials (FK: teacherId)
│  └─ announcements (FK: teacherId)
│
└─ administrators (FK: userId)
   └─ audit_logs (FK: adminId)

grades (PK: id)
├─ subjects (M:N via grade_subjects)
├─ teacher_assignments (1:M)
├─ student_enrollments (1:M)
└─ timetable_entries (1:M)

subjects (PK: id)
└─ topics (1:M)
   └─ learning_materials (1:M)
   └─ questions (1:M)

learning_materials (PK: id)
├─ material_files (1:M)
├─ material_topics (M:N via topics)
├─ material_approvals (1:M)
└─ bookmarks (1:M)

examinations (PK: id)
├─ exam_questions (M:N via questions)
└─ exam_attempts (1:M)
   └─ student_answers (1:M)
   └─ exam_results (1:M)

assignments (PK: id)
├─ assignment_files (1:M)
└─ assignment_submissions (1:M)
\\\

### 2.3 Core Tables Schema (Prisma Models)

\\\prisma
// User Models
model User {
  id                String    @id @default(cuid())
  email             String    @unique
  username          String    @unique
  passwordHash      String
  role              Role      // STUDENT, TEACHER, ADMIN
  firstName         String
  lastName          String
  profilePicture    String?
  phoneNumber       String?
  isActive          Boolean   @default(true)
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  
  student           Student?
  teacher           Teacher?
  administrator     Administrator?
  auditLogs         AuditLog[]
}

enum Role {
  STUDENT
  TEACHER
  ADMINISTRATOR
}

model Student {
  id                String    @id @default(cuid())
  userId            String    @unique
  user              User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  dateOfBirth       DateTime
  gender            String
  guardianName      String
  guardianPhone     String
  enrollments       StudentEnrollment[]
  submissions       AssignmentSubmission[]
  examAttempts      ExamAttempt[]
  attendances       AttendanceRecord[]
  bookmarks         Bookmark[]
  fees              Fee[]
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model Teacher {
  id                String    @id @default(cuid())
  userId            String    @unique
  user              User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  qualifications    String
  assignments       TeacherAssignment[]
  content           LearningMaterial[]
  createdAssignments Assignment[]
  createdExams      Examination[]
  announcements     Announcement[]
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model Administrator {
  id                String    @id @default(cuid())
  userId            String    @unique
  user              User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  department        String?
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

// Academic Structure
model Grade {
  id                String    @id @default(cuid())
  name              String    @unique // "Grade 1", "Grade 11", "A/L"
  level             Int
  subjects          GradeSubject[]
  teacherAssignments TeacherAssignment[]
  enrollments       StudentEnrollment[]
  assignments       Assignment[]
  examinations      Examination[]
  timetables        TimetableEntry[]
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model Subject {
  id                String    @id @default(cuid())
  name              String    // "Mathematics", "Science"
  code              String    @unique
  gradeSubjects     GradeSubject[]
  topics            Topic[]
  materials         LearningMaterial[]
  assignments       Assignment[]
  examinations      Examination[]
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model Topic {
  id                String    @id @default(cuid())
  name              String
  subjectId         String
  subject           Subject   @relation(fields: [subjectId], references: [id], onDelete: Cascade)
  materials         MaterialTopic[]
  questions         Question[]
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  
  @@unique([subjectId, name])
}

model GradeSubject {
  id                String    @id @default(cuid())
  gradeId           String
  grade             Grade     @relation(fields: [gradeId], references: [id], onDelete: Cascade)
  subjectId         String
  subject           Subject   @relation(fields: [subjectId], references: [id], onDelete: Cascade)
  createdAt         DateTime  @default(now())
  
  @@unique([gradeId, subjectId])
}

model TeacherAssignment {
  id                String    @id @default(cuid())
  teacherId         String
  teacher           Teacher   @relation(fields: [teacherId], references: [id], onDelete: Cascade)
  gradeId           String
  grade             Grade     @relation(fields: [gradeId], references: [id], onDelete: Cascade)
  subjectId         String
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  
  @@unique([teacherId, gradeId])
}

model StudentEnrollment {
  id                String    @id @default(cuid())
  studentId         String
  student           Student   @relation(fields: [studentId], references: [id], onDelete: Cascade)
  gradeId           String
  grade             Grade     @relation(fields: [gradeId], references: [id], onDelete: Cascade)
  enrolledAt        DateTime  @default(now())
  status            String    @default("active") // active, inactive
  
  @@unique([studentId, gradeId])
}

// Learning Content
model LearningMaterial {
  id                String    @id @default(cuid())
  title             String
  description       String?
  teacherId         String
  teacher           Teacher   @relation(fields: [teacherId], references: [id], onDelete: Cascade)
  gradeId           String
  subjectId         String
  subject           Subject   @relation(fields: [subjectId], references: [id])
  materialType      String    // "note", "video", "assignment", "reference"
  language          String    @default("en") // "en", "ta"
  files             MaterialFile[]
  topics            MaterialTopic[]
  approvals         MaterialApproval[]
  bookmarks         Bookmark[]
  status            String    @default("draft") // draft, pending_approval, approved, rejected
  rejectionReason   String?
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  publishedAt       DateTime?
}

model MaterialFile {
  id                String    @id @default(cuid())
  materialId        String
  material          LearningMaterial @relation(fields: [materialId], references: [id], onDelete: Cascade)
  fileName          String
  fileType          String    // "pdf", "video", "image"
  fileSize          Int       // in bytes
  filePath          String    // storage location
  externalUrl       String?   // for YouTube/Vimeo links
  uploadedAt        DateTime  @default(now())
}

model MaterialTopic {
  id                String    @id @default(cuid())
  materialId        String
  material          LearningMaterial @relation(fields: [materialId], references: [id], onDelete: Cascade)
  topicId           String
  topic             Topic     @relation(fields: [topicId], references: [id], onDelete: Cascade)
  
  @@unique([materialId, topicId])
}

model MaterialApproval {
  id                String    @id @default(cuid())
  materialId        String
  material          LearningMaterial @relation(fields: [materialId], references: [id], onDelete: Cascade)
  status            String    // "pending", "approved", "rejected"
  comments          String?
  reviewedAt        DateTime?
  createdAt         DateTime  @default(now())
}

// Assignments
model Assignment {
  id                String    @id @default(cuid())
  title             String
  description       String?
  teacherId         String
  teacher           Teacher   @relation(fields: [teacherId], references: [id], onDelete: Cascade)
  gradeId           String
  grade             Grade     @relation(fields: [gradeId], references: [id])
  subjectId         String
  subject           Subject   @relation(fields: [subjectId], references: [id])
  dueDate           DateTime
  totalMarks        Int
  files             AssignmentFile[]
  submissions       AssignmentSubmission[]
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model AssignmentFile {
  id                String    @id @default(cuid())
  assignmentId      String
  assignment        Assignment @relation(fields: [assignmentId], references: [id], onDelete: Cascade)
  fileName          String
  filePath          String
  uploadedAt        DateTime  @default(now())
}

model AssignmentSubmission {
  id                String    @id @default(cuid())
  assignmentId      String
  assignment        Assignment @relation(fields: [assignmentId], references: [id], onDelete: Cascade)
  studentId         String
  student           Student   @relation(fields: [studentId], references: [id], onDelete: Cascade)
  files             SubmissionFile[]
  marksObtained     Int?
  feedback          String?
  submittedAt       DateTime  @default(now())
  gradedAt          DateTime?
  
  @@unique([assignmentId, studentId])
}

model SubmissionFile {
  id                String    @id @default(cuid())
  submissionId      String
  submission        AssignmentSubmission @relation(fields: [submissionId], references: [id], onDelete: Cascade)
  fileName          String
  filePath          String
  uploadedAt        DateTime  @default(now())
}

// Examinations
model Examination {
  id                String    @id @default(cuid())
  title             String
  description       String?
  teacherId         String
  teacher           Teacher   @relation(fields: [teacherId], references: [id], onDelete: Cascade)
  gradeId           String
  grade             Grade     @relation(fields: [gradeId], references: [id])
  subjectId         String
  subject           Subject   @relation(fields: [subjectId], references: [id])
  durationMinutes   Int
  totalMarks        Int
  startDateTime     DateTime
  endDateTime       DateTime
  showResultsImmediately Boolean @default(true)
  showCorrectAnswers Boolean @default(true)
  questions         ExamQuestion[]
  attempts          ExamAttempt[]
  results           ExamResult[]
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model Question {
  id                String    @id @default(cuid())
  topicId           String
  topic             Topic     @relation(fields: [topicId], references: [id], onDelete: Cascade)
  questionText      String
  questionType      String    @default("mcq") // "mcq", "short_answer", "essay"
  optionA           String?
  optionB           String?
  optionC           String?
  optionD           String?
  correctAnswer     String    // "A", "B", "C", "D" for MCQ
  explanation       String?
  marks             Int       @default(1)
  examQuestions     ExamQuestion[]
  studentAnswers    StudentAnswer[]
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model ExamQuestion {
  id                String    @id @default(cuid())
  examId            String
  exam              Examination @relation(fields: [examId], references: [id], onDelete: Cascade)
  questionId        String
  question          Question  @relation(fields: [questionId], references: [id], onDelete: Cascade)
  sequenceNumber    Int       // question order in exam
  
  @@unique([examId, questionId])
}

model ExamAttempt {
  id                String    @id @default(cuid())
  examId            String
  exam              Examination @relation(fields: [examId], references: [id], onDelete: Cascade)
  studentId         String
  student           Student   @relation(fields: [studentId], references: [id], onDelete: Cascade)
  startedAt         DateTime  @default(now())
  submittedAt       DateTime?
  answers           StudentAnswer[]
  result            ExamResult?
  status            String    @default("in_progress") // "in_progress", "submitted"
  
  @@unique([examId, studentId])
}

model StudentAnswer {
  id                String    @id @default(cuid())
  attemptId         String
  attempt           ExamAttempt @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  questionId        String
  question          Question  @relation(fields: [questionId], references: [id], onDelete: Cascade)
  studentAnswer     String    // "A", "B", "C", "D" or text for other types
  isCorrect         Boolean?
  marksObtained     Int?
  answeredAt        DateTime  @default(now())
}

model ExamResult {
  id                String    @id @default(cuid())
  examId            String
  exam              Examination @relation(fields: [examId], references: [id], onDelete: Cascade)
  attemptId         String
  attempt           ExamAttempt @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  studentId         String
  marksObtained     Int
  totalMarks        Int
  percentage        Float
  grade             String?   // "A", "B", "C", etc.
  resultPublishedAt DateTime?
  createdAt         DateTime  @default(now())
  
  @@unique([examId, studentId])
}

// Management
model AttendanceRecord {
  id                String    @id @default(cuid())
  studentId         String
  student           Student   @relation(fields: [studentId], references: [id], onDelete: Cascade)
  attendanceDate    DateTime
  status            String    // "present", "absent", "leave"
  remarksId         String?
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  
  @@unique([studentId, attendanceDate])
}

model TimetableEntry {
  id                String    @id @default(cuid())
  gradeId           String
  grade             Grade     @relation(fields: [gradeId], references: [id], onDelete: Cascade)
  dayOfWeek         Int       // 0-6 (Mon-Sun)
  startTime         String    // "09:00"
  endTime           String    // "10:00"
  subject           String
  room              String?
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model Fee {
  id                String    @id @default(cuid())
  studentId         String
  student           Student   @relation(fields: [studentId], references: [id], onDelete: Cascade)
  amount            Float
  category          String    // "tuition", "exam", "materials", "other"
  dueDate           DateTime
  paidDate          DateTime?
  status            String    @default("pending") // "pending", "paid", "overdue"
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model CalendarEvent {
  id                String    @id @default(cuid())
  title             String
  description       String?
  eventDate         DateTime
  eventType         String    // "holiday", "exam", "event", "meeting"
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

// System
model Announcement {
  id                String    @id @default(cuid())
  title             String
  content           String
  teacherId         String
  teacher           Teacher   @relation(fields: [teacherId], references: [id], onDelete: Cascade)
  targetAudience    String    // "all", "students", "teachers", "grade_X"
  priority          String    @default("normal") // "normal", "urgent"
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
}

model Notification {
  id                String    @id @default(cuid())
  userId            String
  title             String
  message           String
  notificationType  String    // "assignment", "exam", "result", "announcement", etc.
  relatedEntityId   String?   // ID of related resource (exam, assignment, etc.)
  isRead            Boolean   @default(false)
  sentAt            DateTime  @default(now())
  readAt            DateTime?
}

model Bookmark {
  id                String    @id @default(cuid())
  studentId         String
  student           Student   @relation(fields: [studentId], references: [id], onDelete: Cascade)
  materialId        String
  material          LearningMaterial @relation(fields: [materialId], references: [id], onDelete: Cascade)
  bookmarkedAt      DateTime  @default(now())
  
  @@unique([studentId, materialId])
}

model AuditLog {
  id                String    @id @default(cuid())
  userId            String
  user              User      @relation(fields: [userId], references: [id], onDelete: SetNull)
  action            String
  entity            String
  entityId          String
  details           String?
  timestamp         DateTime  @default(now())
}

model ApplicationSettings {
  id                String    @id @default(cuid())
  institutionName   String    @default("Selva Education Centre")
  institutionLogo   String?
  contactEmail      String?
  contactPhone      String?
  academicYear      String    @default("2024")
  contentApprovalRequired Boolean @default(true)
  updatedAt         DateTime  @updatedAt
}
\\\

---

## 3. API Architecture

### 3.1 API Endpoints Overview

#### Authentication Endpoints (5)
- POST /api/auth/login
- POST /api/auth/logout
- POST /api/auth/refresh-token
- POST /api/auth/forgot-password
- POST /api/auth/reset-password

#### User Management Endpoints (8)
- GET /api/users/profile
- PUT /api/users/profile
- GET /api/students
- POST /api/students (admin)
- PUT /api/students/:id (admin)
- DELETE /api/students/:id (admin)
- GET /api/teachers
- POST /api/teachers (admin)

#### Academic Structure Endpoints (12)
- GET /api/grades
- POST /api/grades (admin)
- PUT /api/grades/:id (admin)
- GET /api/subjects
- GET /api/subjects/:id/topics
- POST /api/topics (admin)
- GET /api/teacher-assignments
- POST /api/teacher-assignments (admin)
- PUT /api/teacher-assignments/:id (admin)
- GET /api/student-enrollments
- POST /api/student-enrollments (admin)

#### Learning Content Endpoints (14)
- GET /api/materials (search, filter)
- GET /api/materials/:id
- POST /api/materials (teacher)
- PUT /api/materials/:id (teacher)
- DELETE /api/materials/:id (teacher)
- POST /api/materials/:id/upload
- GET /api/materials/:id/download
- GET /api/materials/:id/approve (admin)
- POST /api/materials/:id/approve (admin)
- POST /api/materials/:id/reject (admin)
- GET /api/bookmarks (student)
- POST /api/bookmarks (student)
- DELETE /api/bookmarks/:id (student)

#### Assignment Endpoints (10)
- GET /api/assignments
- GET /api/assignments/:id
- POST /api/assignments (teacher)
- PUT /api/assignments/:id (teacher)
- DELETE /api/assignments/:id (teacher)
- POST /api/assignments/:id/submit (student)
- GET /api/assignments/:id/submissions (teacher)
- POST /api/assignments/:id/grade (teacher)
- GET /api/assignments/:studentId/my-assignments (student)

#### Examination Endpoints (12)
- GET /api/exams
- GET /api/exams/:id
- POST /api/exams (teacher)
- PUT /api/exams/:id (teacher)
- DELETE /api/exams/:id (teacher)
- POST /api/exams/:id/start (student)
- POST /api/exams/:id/submit-answer (student)
- POST /api/exams/:id/finish (student)
- GET /api/exams/:id/results (student/teacher)
- GET /api/exams/:id/leaderboard (teacher)
- POST /api/questions (teacher)
- PUT /api/questions/:id (teacher)

#### Attendance Endpoints (6)
- POST /api/attendance/mark (teacher)
- GET /api/attendance/class/:classId (teacher)
- GET /api/attendance/student/:studentId (student/teacher)
- GET /api/attendance/reports (admin)
- PUT /api/attendance/:id (teacher)

#### Timetable Endpoints (5)
- GET /api/timetable
- POST /api/timetable (admin)
- PUT /api/timetable/:id (admin)
- DELETE /api/timetable/:id (admin)
- GET /api/timetable/class/:gradeId

#### Fee Endpoints (5)
- GET /api/fees
- POST /api/fees (admin)
- PUT /api/fees/:id (admin)
- GET /api/fees/student/:studentId (student)
- GET /api/fees/reports (admin)

#### Notification Endpoints (5)
- GET /api/notifications
- POST /api/notifications/send (admin)
- PUT /api/notifications/:id/read (user)
- DELETE /api/notifications/:id (user)
- GET /api/notifications/unread-count

#### Announcement Endpoints (5)
- GET /api/announcements
- POST /api/announcements (teacher/admin)
- GET /api/announcements/:id
- PUT /api/announcements/:id (creator/admin)
- DELETE /api/announcements/:id (creator/admin)

#### Academic Calendar Endpoints (4)
- GET /api/calendar
- POST /api/calendar (admin)
- PUT /api/calendar/:id (admin)
- DELETE /api/calendar/:id (admin)

#### Reports Endpoints (3)
- GET /api/reports/monthly (admin)
- GET /api/reports/performance/:studentId (teacher/admin)
- GET /api/audit-logs (admin)

#### System Endpoints (3)
- GET /api/settings (all)
- PUT /api/settings (admin)
- GET /api/health (health check)

**Total: ~95 API endpoints**

### 3.2 API Request/Response Structure

\\\	ypescript
// Request Structure
interface ApiRequest {
  method: "GET" | "POST" | "PUT" | "DELETE"
  headers: {
    "Authorization": "Bearer {token}"
    "Content-Type": "application/json"
    "Accept-Language": "en" | "ta"
  }
  body: RequestPayload // varies by endpoint
}

// Success Response
interface ApiResponse<T> {
  success: true
  data: T
  meta?: {
    page?: number
    limit?: number
    total?: number
  }
}

// Error Response
interface ErrorResponse {
  success: false
  error: {
    code: string
    message: string
    details?: Record<string, string>
  }
}

// Pagination
interface PaginatedResponse<T> {
  success: true
  data: T[]
  meta: {
    page: number
    limit: number
    total: number
    pages: number
  }
}
\\\

### 3.3 Authentication Flow

\\\
CLIENT                                    SERVER
  |                                          |
  |---(1) POST /auth/login------------------->|
  |     { email, password }                   |
  |                                          |
  |<--(2) JWT tokens (access + refresh)------|
  |     { accessToken, refreshToken }        |
  |                                          |
  |---(3) Store tokens (encrypted)-----------|
  |     (react-native-encrypted-storage)     |
  |                                          |
  |---(4) API request with Bearer token----->|
  |     GET /api/profile                     |
  |     Header: Authorization: Bearer token  |
  |                                          |
  |     If token expired:                    |
  |---(5) POST /auth/refresh-token---------->|
  |     { refreshToken }                     |
  |                                          |
  |<--(6) New access token------------------|
  |                                          |
  |---(7) Retry original request------------>|
  |                                          |
  |<--(8) Protected resource----------------|
\\\

### 3.4 Authorization Matrix

\\\
Resource/Action          | Student | Teacher | Administrator
---------------------------|---------|---------|---------------
View Own Profile           |    ✓    |    ✓    |       ✓
View Other Profiles        |    ✗    |    ✓    |       ✓
Create Learning Material   |    ✗    |    ✓    |       ✓
Approve Content            |    ✗    |    ✗    |       ✓
Create Assignment          |    ✗    |    ✓    |       ✓
Submit Assignment          |    ✓    |    ✗    |       ✗
Grade Assignment           |    ✗    |    ✓    |       ✓
Create Examination         |    ✗    |    ✓    |       ✓
Take Examination           |    ✓    |    ✗    |       ✗
Mark Attendance            |    ✗    |    ✓    |       ✓
Manage Users               |    ✗    |    ✗    |       ✓
Manage Academic Structure  |    ✗    |    ✗    |       ✓
View Reports               |    ✗    |    ✓    |       ✓
Manage Settings            |    ✗    |    ✗    |       ✓
\\\

---

## 4. Frontend Architecture (React Native)

### 4.1 Folder Structure

\\\
selva-education-centre-app/
├── android/                    # Android native code
├── ios/                        # iOS native code (future)
├── src/
│   ├── api/
│   │   ├── client.ts           # Axios configuration
│   │   ├── auth.ts             # Auth endpoints
│   │   ├── students.ts         # Student endpoints
│   │   ├── teachers.ts         # Teacher endpoints
│   │   ├── content.ts          # Content endpoints
│   │   ├── exams.ts            # Exam endpoints
│   │   └── utils.ts            # API utilities
│   │
│   ├── screens/
│   │   ├── auth/
│   │   │   ├── LoginScreen.tsx
│   │   │   ├── ForgotPasswordScreen.tsx
│   │   │   └── SplashScreen.tsx
│   │   │
│   │   ├── student/
│   │   │   ├── StudentDashboard.tsx
│   │   │   ├── MathematicsScreen.tsx
│   │   │   ├── ScienceScreen.tsx
│   │   │   ├── AssignmentsScreen.tsx
│   │   │   ├── ExamsScreen.tsx
│   │   │   ├── ExamTakingScreen.tsx
│   │   │   ├── ResultsScreen.tsx
│   │   │   ├── ProgressScreen.tsx
│   │   │   ├── AttendanceScreen.tsx
│   │   │   ├── TimetableScreen.tsx
│   │   │   ├── AnnouncementsScreen.tsx
│   │   │   └── BookmarksScreen.tsx
│   │   │
│   │   ├── teacher/
│   │   │   ├── TeacherDashboard.tsx
│   │   │   ├── ClassesScreen.tsx
│   │   │   ├── ContentUploadScreen.tsx
│   │   │   ├── AssignmentCreationScreen.tsx
│   │   │   ├── ExamCreationScreen.tsx
│   │   │   ├── AttendanceMarkingScreen.tsx
│   │   │   ├── GradingScreen.tsx
│   │   │   └── PerformanceScreen.tsx
│   │   │
│   │   ├── admin/
│   │   │   ├── AdminDashboard.tsx
│   │   │   ├── StudentManagementScreen.tsx
│   │   │   ├── TeacherManagementScreen.tsx
│   │   │   ├── ContentApprovalScreen.tsx
│   │   │   ├── TimetableManagementScreen.tsx
│   │   │   ├── FeeManagementScreen.tsx
│   │   │   └── ReportsScreen.tsx
│   │   │
│   │   └── shared/
│   │       ├── SettingsScreen.tsx
│   │       ├── ProfileScreen.tsx
│   │       └── HelpScreen.tsx
│   │
│   ├── components/
│   │   ├── buttons/
│   │   │   ├── PrimaryButton.tsx
│   │   │   ├── SecondaryButton.tsx
│   │   │   └── IconButton.tsx
│   │   │
│   │   ├── cards/
│   │   │   ├── CourseCard.tsx
│   │   │   ├── AssignmentCard.tsx
│   │   │   ├── ExamCard.tsx
│   │   │   └── AnnouncementCard.tsx
│   │   │
│   │   ├── inputs/
│   │   │   ├── TextField.tsx
│   │   │   ├── PasswordField.tsx
│   │   │   ├── Dropdown.tsx
│   │   │   └── DatePicker.tsx
│   │   │
│   │   ├── loaders/
│   │   │   ├── SkeletonLoader.tsx
│   │   │   ├── Spinner.tsx
│   │   │   └── ProgressBar.tsx
│   │   │
│   │   ├── modals/
│   │   │   ├── ConfirmModal.tsx
│   │   │   ├── SuccessModal.tsx
│   │   │   └── ErrorModal.tsx
│   │   │
│   │   └── common/
│   │       ├── Header.tsx
│   │       ├── TabBar.tsx
│   │       └── EmptyState.tsx
│   │
│   ├── navigation/
│   │   ├── StudentNavigator.tsx
│   │   ├── TeacherNavigator.tsx
│   │   ├── AdminNavigator.tsx
│   │   ├── AuthNavigator.tsx
│   │   └── RootNavigator.tsx
│   │
│   ├── redux/
│   │   ├── store.ts
│   │   ├── slices/
│   │   │   ├── authSlice.ts
│   │   │   ├── userSlice.ts
│   │   │   ├── contentSlice.ts
│   │   │   ├── examsSlice.ts
│   │   │   └── notificationSlice.ts
│   │   └── middleware/
│   │       └── authMiddleware.ts
│   │
│   ├── theme/
│   │   ├── index.ts
│   │   ├── themes/
│   │   │   ├── blackAndWhite.ts
│   │   │   ├── tealWave.ts
│   │   │   └── warmOrange.ts
│   │   ├── tokens/
│   │   │   ├── colors.ts
│   │   │   ├── typography.ts
│   │   │   ├── spacing.ts
│   │   │   └── shadows.ts
│   │   └── ThemeContext.tsx
│   │
│   ├── i18n/
│   │   ├── index.ts
│   │   ├── en.json
│   │   └── ta.json
│   │
│   ├── utils/
│   │   ├── storage.ts         # Secure token storage
│   │   ├── validation.ts      # Form validation
│   │   ├── formatting.ts      # Date, currency formatting
│   │   ├── constants.ts       # App constants
│   │   └── errors.ts          # Error handling
│   │
│   ├── types/
│   │   ├── auth.ts
│   │   ├── user.ts
│   │   ├── content.ts
│   │   ├── exam.ts
│   │   └── api.ts
│   │
│   ├── hooks/
│   │   ├── useAuth.ts
│   │   ├── useTheme.ts
│   │   ├── useLanguage.ts
│   │   ├── useApi.ts
│   │   └── useOffline.ts
│   │
│   ├── services/
│   │   ├── authService.ts
│   │   ├── storageService.ts
│   │   ├── notificationService.ts
│   │   └── fileService.ts
│   │
│   └── App.tsx               # Root component
│
├── app.json                  # React Native config
├── package.json
├── tsconfig.json
└── README.md
\\\

### 4.2 Navigation Structure

\\\
Root Navigator
├── Auth Stack (before login)
│   ├── Splash Screen
│   ├── Login Screen
│   └── Forgot Password Screen
│
├── Student Stack (after login)
│   ├── Student Tab Navigator
│   │   ├── Home Tab
│   │   │   ├── Dashboard
│   │   │   └── Subject Details (Math/Science)
│   │   ├── Learn Tab
│   │   │   ├── Mathematics
│   │   │   │   ├── Grade Selection
│   │   │   │   ├── Topic List
│   │   │   │   └── Lesson Detail (PDF/Video viewer)
│   │   │   └── Science
│   │   │       ├── Grade Selection
│   │   │       ├── Topic List
│   │   │       └── Lesson Detail
│   │   ├── Exams Tab
│   │   │   ├── Available Exams
│   │   │   ├── Exam Instructions
│   │   │   ├── Exam Taking Screen
│   │   │   └── Results
│   │   ├── Progress Tab
│   │   │   ├── Results History
│   │   │   ├── Performance Analytics
│   │   │   └── Progress Charts
│   │   └── More Tab
│   │       ├── Profile
│   │       ├── Assignments
│   │       ├── Announcements
│   │       ├── Attendance
│   │       ├── Timetable
│   │       ├── Bookmarks
│   │       ├── Fees
│   │       ├── Calendar
│   │       ├── Settings
│   │       └── Help
│   │
│   └── Modal Stacks
│       ├── PDF Viewer Modal
│       ├── Video Player Modal
│       └── Settings Modal
│
├── Teacher Stack (after login)
│   ├── Teacher Tab Navigator
│   │   ├── Home Tab
│   │   │   ├── Dashboard
│   │   │   └── Recent Activity
│   │   ├── Classes Tab
│   │   │   ├── Assigned Classes
│   │   │   ├── Class Details
│   │   │   └── Student List
│   │   ├── Content Tab
│   │   │   ├── Upload Material
│   │   │   ├── Manage Materials
│   │   │   └── Create Assignment
│   │   ├── Assess Tab
│   │   │   ├── Create Exam
│   │   │   ├── View Exams
│   │   │   ├── Grading Queue
│   │   │   └── Results
│   │   └── More Tab
│   │       ├── Attendance Marking
│   │       ├── Performance Monitoring
│   │       ├── Announcements
│   │       ├── Profile
│   │       ├── Settings
│   │       └── Help
│   │
│   └── Modal Stacks
│       ├── Content Upload Modal
│       └── Exam Creation Modal
│
└── Admin Stack (after login)
    ├── Drawer Navigator
    │   ├── Dashboard (Home)
    │   ├── Users
    │   ├── Academic
    │   ├── Reports
    │   └── Settings
    │
    ├── Dashboard (default)
    │   └── Dashboard Overview
    │
    ├── Users
    │   ├── Student Management
    │   │   ├── Student List
    │   │   ├── Register Student
    │   │   └── Edit Student
    │   ├── Teacher Management
    │   │   ├── Teacher List
    │   │   ├── Add Teacher
    │   │   └── Edit Teacher
    │   └── Teacher Assignments
    │       └── Assign Teachers to Classes
    │
    ├── Academic
    │   ├── Grades Management
    │   ├── Subject Management
    │   ├── Topics Management
    │   ├── Timetable Management
    │   ├── Calendar Management
    │   └── Content Approval Queue
    │       └── Approve/Reject Content
    │
    ├── Reports
    │   ├── Monthly Reports
    │   ├── Performance Reports
    │   ├── Attendance Reports
    │   └── Audit Logs
    │
    ├── Settings
    │   ├── Institution Settings
    │   ├── Notification Settings
    │   ├── Fee Configuration
    │   ├── User Profile
    │   └── App Settings
    │
    └── Modal Stacks
        ├── Create/Edit Modals
        └── Approval Modals
\\\

### 4.3 State Management (Redux)

\\\	ypescript
// Store structure
store: {
  auth: {
    user: User | null
    accessToken: string | null
    refreshToken: string | null
    isLoading: boolean
    error: string | null
  }
  
  user: {
    profile: UserProfile | null
    preferences: UserPreferences
    isLoading: boolean
  }
  
  content: {
    materials: LearningMaterial[]
    selectedMaterial: LearningMaterial | null
    isLoading: boolean
    filters: ContentFilters
    pagination: PaginationState
  }
  
  exams: {
    exams: Examination[]
    currentAttempt: ExamAttempt | null
    results: ExamResult[]
    isLoading: boolean
  }
  
  notifications: {
    notifications: Notification[]
    unreadCount: number
    isLoading: boolean
  }
  
  theme: {
    colorTheme: "blackAndWhite" | "tealWave" | "warmOrange"
    displayMode: "light" | "dark" | "system"
    animatedBackground: boolean
    animationIntensity: "low" | "medium" | "high"
    reduceMotion: boolean
  }
  
  language: {
    currentLanguage: "en" | "ta"
    isLoading: boolean
  }
}
\\\

---

## 5. Backend Architecture (Node.js + Express)

### 5.1 Folder Structure

\\\
selva-education-centre-api/
├── src/
│   ├── config/
│   │   ├── database.ts         # Prisma config
│   │   ├── jwt.ts              # JWT configuration
│   │   ├── firebase.ts         # Firebase config
│   │   └── env.ts              # Environment variables
│   │
│   ├── middleware/
│   │   ├── auth.ts             # JWT verification
│   │   ├── authorize.ts        # Role-based authorization
│   │   ├── errorHandler.ts     # Centralized error handling
│   │   ├── validator.ts        # Request validation
│   │   ├── logger.ts           # Request/response logging
│   │   └── rateLimiter.ts      # Rate limiting
│   │
│   ├── controllers/
│   │   ├── authController.ts
│   │   ├── userController.ts
│   │   ├── gradeController.ts
│   │   ├── subjectController.ts
│   │   ├── contentController.ts
│   │   ├── assignmentController.ts
│   │   ├── examController.ts
│   │   ├── attendanceController.ts
│   │   ├── timetableController.ts
│   │   ├── feeController.ts
│   │   ├── notificationController.ts
│   │   ├── announcementController.ts
│   │   ├── reportController.ts
│   │   └── settingsController.ts
│   │
│   ├── services/
│   │   ├── authService.ts
│   │   ├── userService.ts
│   │   ├── contentService.ts
│   │   ├── examService.ts
│   │   ├── attendanceService.ts
│   │   ├── notificationService.ts
│   │   ├── fileService.ts
│   │   ├── reportService.ts
│   │   └── auditService.ts
│   │
│   ├── routes/
│   │   ├── auth.ts
│   │   ├── users.ts
│   │   ├── academic.ts
│   │   ├── content.ts
│   │   ├── assignments.ts
│   │   ├── exams.ts
│   │   ├── attendance.ts
│   │   ├── timetable.ts
│   │   ├── fees.ts
│   │   ├── notifications.ts
│   │   ├── announcements.ts
│   │   ├── reports.ts
│   │   ├── settings.ts
│   │   └── index.ts
│   │
│   ├── schemas/
│   │   ├── auth.ts
│   │   ├── user.ts
│   │   ├── content.ts
│   │   ├── exam.ts
│   │   └── common.ts
│   │
│   ├── types/
│   │   ├── auth.ts
│   │   ├── user.ts
│   │   ├── common.ts
│   │   └── errors.ts
│   │
│   ├── utils/
│   │   ├── jwt.ts
│   │   ├── password.ts
│   │   ├── validators.ts
│   │   ├── errors.ts
│   │   ├── logger.ts
│   │   └── constants.ts
│   │
│   ├── prisma/
│   │   ├── schema.prisma       # Database schema
│   │   └── migrations/         # Migration files
│   │
│   └── app.ts                  # Express app setup
│
├── .env                        # Environment variables
├── .env.example
├── package.json
├── tsconfig.json
├── Dockerfile
└── README.md
\\\

### 5.2 Request/Response Flow

\\\
Client Request
    ↓
Request Received
    ↓
Logger Middleware (log request)
    ↓
CORS & Security Middleware
    ↓
Request Validator (Zod/Joi)
    ↓
Authentication Middleware (verify JWT)
    ↓
Authorization Middleware (check role)
    ↓
Route Handler/Controller
    ↓
Service Layer (business logic)
    ↓
Prisma ORM (database query)
    ↓
Database (MySQL)
    ↓
Response Processing
    ↓
Logger Middleware (log response)
    ↓
Error Handler (if error) OR Response Formatter
    ↓
Send JSON Response to Client
\\\

### 5.3 Error Handling Strategy

\\\	ypescript
// Standardized error response
{
  success: false,
  error: {
    code: "AUTH_INVALID_CREDENTIALS",
    message: "Invalid email or password",
    statusCode: 401,
    details: {
      field: "email",
      issue: "not_found"
    }
  }
}

// Error codes
- AUTH_INVALID_CREDENTIALS (401)
- AUTH_TOKEN_EXPIRED (401)
- AUTH_TOKEN_INVALID (401)
- AUTH_UNAUTHORIZED (403)
- VALIDATION_ERROR (400)
- RESOURCE_NOT_FOUND (404)
- RESOURCE_ALREADY_EXISTS (409)
- SERVER_ERROR (500)
- SERVICE_UNAVAILABLE (503)
\\\

---

## 6. Theme and UI System Design

### 6.1 Design Token System

\\\	ypescript
// Theme 1: Black & White
const blackAndWhiteTheme = {
  colors: {
    // Light Mode
    light: {
      primary: "#000000",
      primaryVariant: "#1F1F1F",
      secondary: "#757575",
      background: "#FFFFFF",
      surface: "#F5F5F5",
      surfaceVariant: "#E0E0E0",
      textPrimary: "#000000",
      textSecondary: "#616161",
      border: "#E0E0E0",
      success: "#2E7D32",
      warning: "#F57C00",
      error: "#C62828",
      disabled: "#BDBDBD",
      overlay: "rgba(0, 0, 0, 0.5)",
    },
    // Dark Mode
    dark: {
      primary: "#FFFFFF",
      primaryVariant: "#E0E0E0",
      secondary: "#9E9E9E",
      background: "#000000",
      surface: "#1F1F1F",
      surfaceVariant: "#2C2C2C",
      textPrimary: "#FFFFFF",
      textSecondary: "#BDBDBD",
      border: "#424242",
      success: "#66BB6A",
      warning: "#FFA726",
      error: "#EF5350",
      disabled: "#616161",
      overlay: "rgba(0, 0, 0, 0.7)",
    }
  },
  typography: {
    h1: { size: 32, weight: "bold", lineHeight: 40 },
    h2: { size: 28, weight: "bold", lineHeight: 36 },
    h3: { size: 24, weight: "semibold", lineHeight: 32 },
    body1: { size: 16, weight: "regular", lineHeight: 24 },
    body2: { size: 14, weight: "regular", lineHeight: 20 },
    button: { size: 16, weight: "semibold", lineHeight: 24 },
    caption: { size: 12, weight: "regular", lineHeight: 16 },
  },
  spacing: { xs: 4, sm: 8, md: 12, base: 16, lg: 24, xl: 32 },
  radius: { sm: 4, base: 8, md: 12, lg: 16, full: 9999 },
  shadows: {
    sm: "0px 1px 2px rgba(0, 0, 0, 0.05)",
    base: "0px 2px 4px rgba(0, 0, 0, 0.08)",
    md: "0px 4px 8px rgba(0, 0, 0, 0.12)",
    lg: "0px 8px 16px rgba(0, 0, 0, 0.16)",
  }
}

// Theme 2: Teal Wave (default)
const tealWaveTheme = {
  colors: {
    light: {
      primary: "#14B8A6",
      primaryVariant: "#0D9488",
      primaryLight: "#5EEAD4",
      secondary: "#06B6D4",
      background: "#FFFFFF",
      surface: "#F0FDFA",
      surfaceVariant: "#CCFBF1",
      textPrimary: "#0F172A",
      textSecondary: "#475569",
      border: "#CBD5E1",
      success: "#10B981",
      warning: "#F59E0B",
      error: "#EF4444",
      waveBackground: "linear-gradient(135deg, #E0F2F1 0%, #E0F7FA 100%)",
    },
    dark: {
      primary: "#2DD4BF",
      primaryVariant: "#14B8A6",
      primaryLight: "#5EEAD4",
      secondary: "#22D3EE",
      background: "#0F172A",
      surface: "#1E293B",
      surfaceVariant: "#334155",
      textPrimary: "#F1F5F9",
      textSecondary: "#CBD5E1",
      border: "#475569",
      success: "#34D399",
      warning: "#FBBF24",
      error: "#F87171",
      waveBackground: "linear-gradient(135deg, #1E293B 0%, #0F172A 100%)",
    }
  },
  animation: {
    wave: {
      low: { speed: 0.3, amplitude: 0.5 },
      medium: { speed: 0.6, amplitude: 1.0 },
      high: { speed: 1.0, amplitude: 1.5 },
    }
  }
}

// Theme 3: Warm Orange
const warmOrangeTheme = {
  colors: {
    light: {
      primary: "#FB923C",
      primaryVariant: "#F97316",
      primaryLight: "#FDBA74",
      secondary: "#1E3A8A",
      secondaryVariant: "#1E40AF",
      background: "#FFFFFF",
      surface: "#FFF7ED",
      surfaceVariant: "#FFEDD5",
      textPrimary: "#1E293B",
      textSecondary: "#64748B",
      border: "#E2E8F0",
      success: "#22C55E",
      warning: "#EAB308",
      error: "#DC2626",
      creamAccent: "#FEF3C7",
    },
    dark: {
      primary: "#FB923C",
      primaryVariant: "#FDBA74",
      primaryLight: "#FED7AA",
      secondary: "#3B82F6",
      secondaryVariant: "#60A5FA",
      background: "#1E293B",
      surface: "#334155",
      surfaceVariant: "#475569",
      textPrimary: "#F8FAFC",
      textSecondary: "#CBD5E1",
      border: "#64748B",
      success: "#4ADE80",
      warning: "#FACC15",
      error: "#F87171",
      warmOverlay: "rgba(251, 146, 60, 0.05)",
    }
  },
  radius: { sm: 4, base: 8, md: 12, lg: 16, full: 9999 }, // More rounded
  shadows: {
    sm: "0px 1px 3px rgba(251, 146, 60, 0.1)",
    base: "0px 2px 6px rgba(251, 146, 60, 0.15)",
    md: "0px 4px 10px rgba(251, 146, 60, 0.2)",
  }
}
\\\

### 6.2 Component Library

**Button Component**
- Variants: primary, secondary, outline, text
- Sizes: small, medium, large
- States: default, loading, disabled, focus
- Supports theme switching

**Card Component**
- Flexible content
- Optional shadow
- Customizable padding
- Theme-aware borders

**Input Component**
- Text, password, email, number types
- Label, placeholder, error message
- Icon support
- Theme-aware styling

**Modal Component**
- Overlay, title, content, actions
- Smooth animations (respects reduce motion)
- Keyboard dismissal
- Customizable buttons

---

## 7. Security Architecture

### 7.1 Authentication & Authorization

\\\
1. Password Security
   - Bcrypt hashing (salt rounds: 10+)
   - Never store plain passwords
   - Secure password reset flow

2. Token Management
   - JWT access tokens (1 hour)
   - Refresh tokens (30 days)
   - Secure token rotation on refresh
   - Token blacklisting for logout

3. Token Storage (Mobile)
   - react-native-encrypted-storage
   - Device-specific encryption
   - Auto-clear on logout

4. HTTPS
   - Required for all API calls
   - SSL/TLS certificates
   - Certificate pinning (optional)

5. API Authorization
   - Role-based access control (RBAC)
   - Middleware-based permission checking
   - Per-endpoint authorization rules
\\\

### 7.2 Data Protection

\\\
1. Database
   - Parameterized queries (Prisma)
   - SQL injection prevention
   - Foreign key constraints
   - Data integrity checks

2. File Upload
   - File type validation
   - File size limits
   - Virus scanning (basic)
   - Sanitized file names
   - Secure storage paths

3. Input Validation
   - Client-side validation (UX)
   - Server-side validation (security)
   - Schema validation (Zod/Joi)
   - Sanitization of special characters

4. Sensitive Data
   - Don't log passwords/tokens
   - Encrypt sensitive fields
   - Minimal data retention
   - Secure deletion on account removal
\\\

---

## 8. Performance Optimization

### 8.1 Frontend Optimization

\\\
1. Bundle Size
   - Code splitting by route
   - Lazy loading components
   - Tree shaking unused code
   - Image optimization (WebP, responsive sizes)

2. Rendering
   - Memoization (React.memo)
   - Prevent unnecessary re-renders
   - Virtual list for long lists
   - Debounce search/filters

3. API Calls
   - Request caching
   - Pagination for large lists
   - Progressive loading
   - Offline data persistence

4. Memory
   - Cleanup subscriptions
   - Remove event listeners
   - Garbage collection awareness
   - Avoid memory leaks
\\\

### 8.2 Backend Optimization

\\\
1. Database
   - Indexes on frequently queried columns
   - Query optimization (joins, projections)
   - Connection pooling
   - Prepared statements

2. API
   - Response compression (gzip)
   - Pagination (limit 20-50 items)
   - Partial response (field selection)
   - Caching (Redis, in-memory)

3. File Operations
   - Streaming for large files
   - Async processing
   - Queue for background jobs
   - CDN for static files

4. Infrastructure
   - Load balancing
   - Auto-scaling
   - Database replication
   - Monitoring and alerting
\\\

---

## 9. Deployment Architecture

### 9.1 Backend Deployment

\\\
Development → Staging → Production

Environment Variables:
- Database URL
- JWT secrets
- Firebase config
- File storage credentials
- API base URL

Deployment Options:
1. Heroku (easiest)
2. AWS (Elastic Beanstalk)
3. Google Cloud (App Engine)
4. DigitalOcean (App Platform)
5. Self-hosted VPS

Database:
- Managed MySQL (AWS RDS, Google Cloud SQL)
- Daily automated backups
- Read replicas for scaling
\\\

### 9.2 Mobile App Deployment

\\\
Android Release Build:
1. Generate signing key
2. Build AAB (Android App Bundle)
3. Sign with release keystore
4. Test release build
5. Upload to Play Store Console

Play Store Requirements:
- Target API level 33+
- Privacy policy
- Content rating
- Data safety section
- Screenshots and descriptions
- Feature graphic
- Icon assets
\\\

---

## 10. Monitoring and Logging

### 10.1 Backend Logging

\\\	ypescript
// Winston logger configuration
{
  level: "info",
  format: "json",
  transports: [
    new File({ filename: "error.log", level: "error" }),
    new File({ filename: "combined.log" }),
    new Console({ format: colorize() })
  ]
}

// Log levels: error, warn, info, http, debug
// Log events: API requests, errors, database operations, auth attempts
\\\

### 10.2 Monitoring Metrics

\\\
Backend:
- Request response time
- Error rate
- API endpoint latency
- Database query performance
- Server CPU/memory usage
- API uptime

Mobile:
- App crash rate
- Session duration
- Feature usage
- Performance metrics
- Error tracking
\\\

---

## 11. Data Flow Diagrams

### 11.1 Student Learning Flow

\\\
1. Student opens app
   ↓
2. Authenticated via JWT
   ↓
3. Views Dashboard
   → Fetches: student profile, pending assignments, upcoming exams
   ↓
4. Selects Mathematics
   → Fetches: grades for student
   ↓
5. Selects Grade 10
   → Fetches: topics for Grade 10 Math
   ↓
6. Selects Topic (e.g., Algebra)
   → Fetches: materials for that topic
   ↓
7. Views PDF Lesson
   → Downloads material from storage
   ↓
8. Takes Practice Exam
   → Submits answers
   → Backend validates answers (auto-grade MCQs)
   → Returns results
   ↓
9. Views Result
   → Displays score, correct answers, analytics
\\\

### 11.2 Teacher Exam Creation Flow

\\\
1. Teacher opens app
   ↓
2. Navigates to Create Exam
   ↓
3. Fills exam form (title, duration, marks, schedule)
   ↓
4. Adds questions (create or from bank)
   ↓
5. Publishes exam
   ↓
6. Backend sends notifications to students
   ↓
7. Students take exam during scheduled time
   ↓
8. Exam auto-grades MCQs
   ↓
9. Teacher views results and analytics
\\\

---

## Design Document End

This design document provides the complete technical architecture for implementing the Selva Education Centre application. It serves as the blueprint for backend and frontend development.

**Next Phase**: Create tasks.md with detailed, executable development tasks broken down by component and feature.
