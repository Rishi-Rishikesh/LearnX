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

export interface Topic {
  id: string;
  gradeId: string;
  subjectId: string;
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
  role: UserRole;
  preferredLanguage: AppLanguage;
  isActive: boolean;
  student?: {
    id: string;
    admissionNumber: string;
    gradeId: string;
    grade: Grade;
  } | null;
  teacher?: {
    id: string;
    employeeNumber: string;
    qualification?: string | null;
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

export interface MaterialFile {
  id: string;
  fileType: 'PDF' | 'IMAGE' | 'VIDEO_FILE' | 'VIDEO_LINK';
  titleEn: string;
  titleTa?: string | null;
  storageKey?: string | null;
  originalName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  externalUrl?: string | null;
}

export interface LearningMaterial {
  id: string;
  gradeId: string;
  subjectId: string;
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
  rejectionReason?: string | null;
  grade?: Grade;
  subject?: Subject;
  topic?: Topic | null;
  files?: MaterialFile[];
  bookmarks?: Array<{ id: string }>;
  createdAt: string;
}

export interface Assignment {
  id: string;
  gradeId: string;
  subjectId: string;
  titleEn: string;
  titleTa: string;
  instructionsEn: string;
  instructionsTa: string;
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

export interface ExamQuestionItem {
  id: string;
  questionType: 'MCQ' | 'SHORT_ANSWER';
  promptEn: string;
  promptTa: string;
  optionsJson?: Array<{ key: string; textEn: string; textTa: string }> | null;
  marks: string | number;
  topic?: { id: string; titleEn: string; titleTa: string } | null;
}

export interface Examination {
  id: string;
  titleEn: string;
  titleTa: string;
  descriptionEn?: string | null;
  descriptionTa?: string | null;
  examType: string;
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
