import { AppLanguage, UserRole } from '@prisma/client';
import type { ApplicationTokenPayload } from '../utils/jwt';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      applicationAuth?: ApplicationTokenPayload;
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
