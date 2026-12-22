export type UserRole = 'STUDENT' | 'TEACHER' | 'ADMIN';
export type AppLanguage = 'EN' | 'TA';
export type ThemeMode = 'white' | 'black' | 'orange' | 'teal' | 'light' | 'dark' | 'system';
export type AnimationIntensity = 'low' | 'medium' | 'high';

export interface Grade {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  levelOrder: number;
}

export interface Subject {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
}

export interface LearningModule {
  id: string;
  gradeId: string;
  subjectId: string;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  sortOrder: number;
  topics?: Topic[];
}

export interface Topic {
  id: string;
  gradeId: string;
  subjectId: string;
  moduleId?: string | null;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  sortOrder: number;
}

export interface UserProfile {
  id: string;
  username: string;
  email?: string | null;
  fullName: string;
  phone?: string | null;
  profileImageUrl?: string | null;
  role: UserRole;
  preferredLanguage: AppLanguage;
  accountStatus?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  isActive: boolean;
  student?: {
    id: string;
    admissionNumber: string;
    gradeId: string;
    address?: string | null;
    guardianName?: string | null;
    guardianPhone?: string | null;
    enrolledAt?: string;
    grade: Grade;
    registeredSubjects?: Subject[];
  } | null;
  teacher?: {
    id: string;
    employeeNumber: string;
    qualification?: string | null;
    assignedSubjects?: Subject[];
    assignedClasses?: Grade[];
    teacherAssignments: Array<{
      id: string;
      grade: Grade;
      subject: Subject;
    }>;
  } | null;
  administrator?: {
    id: string;
    designation: string;
  } | null;
}

export type MaterialCategory =
  | 'TOPIC_LESSON'
  | 'NOTES'
  | 'FORMULA'
  | 'QUICK_MATH'
  | 'MENTAL_MATH'
  | 'IQ'
  | 'MATH_TRICK'
  | 'STEP_SOLUTION'
  | 'PRACTICE'
  | 'DIAGRAM'
  | 'PRACTICAL'
  | 'MODEL_PAPER'
  | 'VIDEO_LESSON';

export type ApprovalStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';

export type MaterialFileType =
  | 'PDF'
  | 'DOCUMENT'
  | 'PRESENTATION'
  | 'IMAGE'
  | 'VIDEO_FILE'
  | 'VIDEO_LINK';

export interface MaterialFile {
  id: string;
  fileType: MaterialFileType;
  titleEn: string;
  titleTa?: string | null;
  storageKey?: string | null;
  originalName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | string | null;
  externalUrl?: string | null;
}

export interface LearningMaterial {
  id: string;
  gradeId: string;
  subjectId: string;
  moduleId?: string | null;
  topicId?: string | null;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  bodyEn?: string | null;
  bodyTa?: string | null;
  category: MaterialCategory;
  language: 'EN' | 'TA' | 'BOTH';
  approvalStatus: ApprovalStatus;
  isPublished?: boolean;
  rejectionReason?: string | null;
  grade?: Grade;
  subject?: Subject;
  module?: LearningModule | null;
  topic?: Topic | null;
  files?: MaterialFile[];
  bookmarks?: Array<{ id: string }>;
  createdAt: string;
}

export type AssessmentKind = 'MCQ_QUIZ' | 'ASSIGNMENT' | 'EXAM' | 'QUESTION_PAPER';
export type StudentCategoryGroup = 'ASSIGNMENTS' | 'EXAMINATIONS' | 'MCQ_TESTS' | 'QUESTION_PAPERS';
export type AssessmentStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'REVISION_REQUIRED'
  | 'PUBLISHED'
  | 'CLOSED'
  | 'ARCHIVED';
export type AssessmentCategory =
  | 'ASSIGNMENT'
  | 'EXAMINATION'
  | 'MCQ_TEST'
  | 'SHORT_ANSWER'
  | 'STRUCTURED'
  | 'ESSAY'
  | 'MODEL_PAPER'
  | 'PRACTICE_PAPER'
  | 'WORD_PAPER'
  | 'PDF_PAPER';

export interface UnifiedAssessmentItem {
  id: string;
  entityType?: 'EXAMINATION' | 'ASSIGNMENT';
  kind: AssessmentKind;
  category?: AssessmentCategory;
  categoryGroup?: StudentCategoryGroup;
  examType?: string;
  approvalStatus?: AssessmentStatus;
  version?: number;
  reviewComment?: string | null;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  grade?: Grade;
  subject?: Subject;
  module?: { id: string; titleEn: string; titleTa: string } | null;
  topic?: { id: string; titleEn: string; titleTa: string } | null;
  dueDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  durationMinutes?: number | null;
  totalMarks?: number | string | null;
  passMarks?: number | string | null;
  isPublished?: boolean;
  resultsPublished?: boolean;
  answerReviewPolicy?: string;
  questionCount?: number | null;
  hasAttachment?: boolean;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
  status: string;
  latestAttempt?: {
    id: string;
    attemptNumber: number;
    status: string;
    autoMarks?: number | string | null;
    manualMarks?: number | string | null;
    totalMarks?: number | string | null;
    percentage?: number | string | null;
    passed?: boolean | null;
    submittedAt?: string | null;
  } | null;
  submission?: {
    id: string;
    status: string;
    marks?: number | string | null;
    submittedAt?: string | null;
    feedback?: string | null;
  } | null;
}

export interface UnifiedAssessmentsResponse {
  summary: {
    mcqQuizzesCount: number;
    assignmentsCount: number;
    examsCount: number;
    questionPapersCount?: number;
    pendingCount: number;
  };
  items: UnifiedAssessmentItem[];
}

export type TimetableStatus = 'SCHEDULED' | 'RESCHEDULED' | 'CANCELLED';
export type NotificationPriority = 'MEDIUM' | 'IMPORTANT' | 'HIGHEST';

export interface NotificationItem {
  id: string;
  type: string;
  priority: NotificationPriority;
  priorityColor?: string;
  priorityLabel?: string;
  titleEn: string;
  titleTa: string;
  bodyEn: string;
  bodyTa: string;
  isRead: boolean;
  createdAt: string;
  referenceType?: string | null;
  referenceId?: string | null;
}

export interface UnreadCountResponse {
  unreadCount: number;
  byPriority: {
    MEDIUM: number;
    IMPORTANT: number;
    HIGHEST: number;
  };
}

export type AssignmentWorkCategory =
  | 'HOMEWORK'
  | 'WRITTEN_WORK'
  | 'WORKSHEET'
  | 'PRACTICAL'
  | 'PROJECT'
  | 'RESEARCH'
  | 'CUSTOM';

export type PartSubmissionStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'NEEDS_CORRECTION'
  | 'ACCEPTED'
  | 'GRADED';

export interface Assignment {
  id: string;
  gradeId: string;
  subjectId: string;
  titleEn: string;
  titleTa: string;
  instructionsEn: string;
  instructionsTa: string;
  workCategory?: AssignmentWorkCategory;
  customCategory?: string | null;
  isGraded?: boolean;
  allowLateSubmission?: boolean;
  allowResubmission?: boolean;
  maxResubmissions?: number;
  progressiveSubmission?: boolean;
  approvalStatus?: AssessmentStatus;
  maxMarks: string | number;
  dueDate: string;
  grade?: Grade;
  subject?: Subject;
  submissions?: Array<{
    id: string;
    answerText?: string | null;
    status: 'SUBMITTED' | 'GRADED' | 'LATE';
    marks?: string | number | null;
    feedback?: string | null;
    submittedAt: string;
  }>;
}

export type ResultReleaseMode = 'IMMEDIATE' | 'DELAYED' | 'SCHEDULED_AT' | 'AFTER_ADMIN_APPROVAL';
export type ExamPolicyCategory = 'WEEKLY' | 'MOCK' | 'PRACTICE' | 'MONTHLY' | 'TERM' | 'FINAL' | 'MODEL' | 'CUSTOM';
export type ApprovalPolicyMode = 'DIRECT_PUBLISH' | 'OPTIONAL_APPROVAL' | 'MANDATORY_ADMIN_APPROVAL';

export interface ExamQuestionItem {
  id: string;
  questionType: 'MCQ' | 'SHORT_ANSWER' | 'STRUCTURED' | 'ESSAY';
  promptEn: string;
  promptTa: string;
  diagramUrl?: string | null;
  optionsJson?: Array<{ key: string; textEn: string; textTa: string }> | null;
  subQuestionsJson?: Array<{
    label: string;
    promptEn?: string;
    promptTa?: string;
    text?: string;
    marks?: number | null;
  }> | null;
  marks: string | number;
  topic?: { id: string; titleEn: string; titleTa: string } | null;
}

export interface Examination {
  id: string;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  instructions?: string | null;
  examType: string;
  category?: AssessmentCategory;
  customCategory?: string | null;
  defaultMarkPerQuestion?: string | number | null;
  resultReleaseMode?: ResultReleaseMode;
  resultReleaseDelayMinutes?: number | null;
  resultReleaseAt?: string | null;
  approvalStatus?: AssessmentStatus;
  durationMinutes: number;
  totalMarks: string | number;
  passMarks: string | number;
  startTime: string;
  endTime: string;
  maxAttempts: number;
  showInstantResults: boolean;
  showExplanations: boolean;
  showLeaderboard: boolean;
  grade?: Grade;
  subject?: Subject;
  _count?: { examQuestions: number; attempts: number };
  attempts?: Array<{
    id: string;
    attemptNumber: number;
    status: 'IN_PROGRESS' | 'SUBMITTED' | 'PENDING_MANUAL_GRADING' | 'GRADED';
    autoMarks: string | number;
    manualMarks: string | number;
    totalMarks: string | number;
    percentage: string | number;
    passed?: boolean | null;
    submittedAt?: string | null;
  }>;
}
