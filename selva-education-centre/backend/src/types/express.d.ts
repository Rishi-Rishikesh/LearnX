import { AppLanguage, UserRole } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: {
        id: string;
        username: string;
        fullName: string;
        role: UserRole;
        preferredLanguage: AppLanguage;
        studentId?: string;
        studentGradeId?: string;
        studentSubjectIds?: string[];
        teacherId?: string;
        teacherAssignments?: Array<{ gradeId: string; subjectId: string }>;
        adminId?: string;
      };
    }
  }
}

export {};
