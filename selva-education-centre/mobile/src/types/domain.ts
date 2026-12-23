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

export type UserAccountStatus =
  | 'PENDING_EMAIL_VERIFICATION'
  | 'PENDING_ADMIN_APPROVAL'
  | 'ACTIVE'
  | 'REJECTED'
  | 'INACTIVE'
  | 'DEACTIVATED'
  | 'SUSPENDED'
  | 'BLOCKED';

export type EducationLevelGroup = 'PRIMARY' | 'SECONDARY_OL' | 'ADVANCED_AL';

export interface SiblingEntry {
  fullName: string;
  gradeId?: string | null;
  gradeName?: string | null;
  subjects?: string[];
  relationship: string;
}

export interface RegistrationGradeOption extends Grade {
  educationLevel: EducationLevelGroup;
  subjects: Subject[];
}

export interface RegistrationOptionsResponse {
  grades: RegistrationGradeOption[];
  subjects: Subject[];
  academicYears: Array<{
    id: string;
    name: string;
    isCurrent: boolean;
    startDate?: string;
    endDate?: string;
  }>;
  institutionContact: {
    institutionNameEn: string;
    institutionNameTa: string;
    contactEmail?: string | null;
    contactPhone?: string | null;
    addressEn?: string | null;
    addressTa?: string | null;
  };
}

export interface RegistrationApplicationStatusResponse {
  applicationId: string;
  role: UserRole;
  accountStatus: UserAccountStatus;
  applicationStatus: string;
  emailVerified: boolean;
  submittedAt: string;
  lastResubmittedAt?: string | null;
  reviewedAt?: string | null;
  resubmissionCount: number;
  maxResubmissions: number;
  remainingResubmissions: number;
  isLockedAfterMax: boolean;
  rejectionReason?: string | null;
  fieldsToCorrect: string[];
  applicant: {
    id: string;
    username: string;
    email?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    fullName: string;
    gender?: string | null;
    cityTown?: string | null;
    phone?: string | null;
    profileImageUrl?: string | null;
    student?: any;
    teacher?: any;
  };
  history: Array<{
    id: string;
    eventType: string;
    resubmissionNumber: number;
    reason?: string | null;
    fieldsToCorrectJson?: string[] | null;
    createdAt: string;
  }>;
  supportContact: {
    institutionNameEn: string;
    institutionNameTa: string;
    contactEmail?: string | null;
    contactPhone?: string | null;
  };
}
export interface UserProfile {
  id: string;
  username: string;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName: string;
  gender?: string | null;
  cityTown?: string | null;
  phone?: string | null;
  profileImageUrl?: string | null;
  role: UserRole;
  preferredLanguage: AppLanguage;
  accountStatus?: UserAccountStatus;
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
  | 'VIDEO_LESSON'
  | 'LESSON'
  | 'IMPORTANT_NOTES'
  | 'OTHER';

export type MaterialResourceFormat = 'VIDEO' | 'FILE' | 'WRITTEN';
export type MaterialLinkScope = 'LESSON' | 'CHAPTER' | 'TOPIC' | 'UNIT';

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
  unitId?: string | null;
  chapterId?: string | null;
  lessonId?: string | null;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  bodyEn?: string | null;
  bodyTa?: string | null;
  category: MaterialCategory;
  customCategoryName?: string | null;
  resourceFormat?: MaterialResourceFormat | null;
  marks?: number | string | null;
  language: 'EN' | 'TA' | 'BOTH';
  approvalStatus: ApprovalStatus;
  isPublished?: boolean;
  isActive?: boolean;
  archivedAt?: string | null;
  publishedByUserId?: string | null;
  rejectionReason?: string | null;
  grade?: Grade;
  subject?: Subject;
  module?: LearningModule | null;
  topic?: Topic | null;
  unit?: { id: string; titleEn: string; titleTa: string } | null;
  chapter?: { id: string; titleEn: string; titleTa: string } | null;
  lesson?: { id: string; titleEn: string; titleTa: string } | null;
  createdBy?: { id: string; fullName: string; role?: UserRole } | null;
  files?: MaterialFile[];
  bookmarks?: Array<{ id: string }>;
  views?: Array<{ id: string; viewCount: number; lastViewedAt: string; completedAt?: string | null }>;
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

export type LessonDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type LessonPublishStatus =
  | 'DRAFT'
  | 'SUBMITTED_FOR_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'ARCHIVED';
export type LessonSectionType =
  | 'INTRODUCTION'
  | 'OBJECTIVES'
  | 'EXPLANATION'
  | 'DEFINITION'
  | 'FORMULA'
  | 'WORKED_EXAMPLE'
  | 'STEP_SOLUTION'
  | 'DIAGRAM'
  | 'EXPERIMENT'
  | 'OBSERVATION'
  | 'APPLICATION'
  | 'SUMMARY'
  | 'PRACTICE';
export type AssessmentCoverageType =
  | 'SINGLE_LESSON'
  | 'MULTI_LESSON'
  | 'CHAPTER'
  | 'UNIT'
  | 'SUBJECT_WIDE';
export type AssessmentVisibilityScope = 'LESSON_ONLY' | 'GLOBAL_ONLY' | 'BOTH';

export interface LessonSectionItem {
  id: string;
  lessonId: string;
  sectionType: LessonSectionType;
  title: string;
  content: string;
  mathOrScienceMetaJson?: Record<string, unknown> | null;
  diagramUrl?: string | null;
  diagramPublicId?: string | null;
  sortOrder: number;
  isPractice: boolean;
}

export interface LessonResourceItem {
  id: string;
  lessonId: string;
  storageProvider: 'b2' | 'cloudinary' | 'external' | string;
  storedObjectId?: string | null;
  cloudinaryUrl?: string | null;
  externalUrl?: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes?: number | null;
  resourceType: string;
  sortOrder: number;
}

export interface StudentRecommendationItem {
  type: 'INCOMPLETE_LESSON' | 'INCOMPLETE_PRACTICE' | 'PENDING_ASSIGNMENT' | 'REVISION_RECOMMENDED';
  titleEn: string;
  titleTa: string;
  reason: string;
  targetType: 'LESSON' | 'ASSIGNMENT';
  targetId: string;
  subjectName?: string;
}

export interface LessonDetailResponse {
  id: string;
  gradeId: string;
  subjectId: string;
  syllabusId: string;
  unitId: string;
  chapterId: string;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  objectivesJson?: string[] | null;
  outcomesJson?: string[] | null;
  prerequisitesText?: string | null;
  estimatedMinutes: number;
  difficulty: LessonDifficulty;
  status: LessonPublishStatus;
  isPublished: boolean;
  version: number;
  grade?: Grade;
  subject?: Subject;
  unit?: { id: string; titleEn: string; titleTa: string };
  chapter?: { id: string; titleEn: string; titleTa: string };
  sections: LessonSectionItem[];
  resources: LessonResourceItem[];
  prevLesson?: { id: string; titleEn: string; titleTa: string } | null;
  nextLesson?: { id: string; titleEn: string; titleTa: string } | null;
  studentProgress?: {
    id: string;
    lastSectionId?: string | null;
    completedSectionIdsJson?: string[] | null;
    practiceCompleted: boolean;
    completedAt?: string | null;
  } | null;
  isBookmarked: boolean;
  relatedMaterials?: Array<LearningMaterial & { linkScope?: MaterialLinkScope }>;
  relatedAssessments?: {
    assignments: Array<{
      id: string;
      titleEn: string;
      titleTa: string;
      coverageType: AssessmentCoverageType;
      workCategory: string;
      isGraded: boolean;
      maxMarks: number | null;
      dueDate: string;
      submissionStatus?: string | null;
      marks?: number | null;
      feedback?: string | null;
      availabilityStatus: string;
    }>;
    examinations: Array<{
      id: string;
      titleEn: string;
      titleTa: string;
      examType: string;
      coverageType: AssessmentCoverageType;
      durationMinutes: number;
      totalMarks: number;
      startTime: string;
      endTime: string;
      resultsPublished: boolean;
      attemptStatus?: string | null;
      totalMarksObtained?: number | null;
      percentage?: number | null;
      availabilityStatus: string;
    }>;
  };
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
