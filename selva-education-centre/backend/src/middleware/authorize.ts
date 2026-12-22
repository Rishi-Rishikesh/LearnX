import { NextFunction, Request, Response } from 'express';
import { UserRole } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/apiResponse';

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
    }
    next();
  };
}

/**
 * Verifies a teacher is assigned to the given gradeId & subjectId.
 * Admins bypass this check.
 */
export async function assertTeacherAssigned(
  user: NonNullable<Request['user']>,
  gradeId: string,
  subjectId: string,
): Promise<void> {
  if (user.role === UserRole.ADMIN) return;
  if (user.role !== UserRole.TEACHER || !user.teacherId) {
    throw new AppError(403, 'FORBIDDEN', 'Teacher permissions required');
  }
  const assignment = await prisma.teacherAssignment.findUnique({
    where: {
      teacherId_gradeId_subjectId: {
        teacherId: user.teacherId,
        gradeId,
        subjectId,
      },
    },
  });
  if (!assignment) {
    throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this grade and subject');
  }
}

/**
 * Verifies a teacher is assigned to at least one subject in the given gradeId.
 * Used for grade-level operations such as attendance.
 */
export async function assertTeacherAssignedToGrade(
  user: NonNullable<Request['user']>,
  gradeId: string,
): Promise<void> {
  if (user.role === UserRole.ADMIN) return;
  if (user.role !== UserRole.TEACHER || !user.teacherId) {
    throw new AppError(403, 'FORBIDDEN', 'Teacher permissions required');
  }
  const count = await prisma.teacherAssignment.count({
    where: { teacherId: user.teacherId, gradeId },
  });
  if (count === 0) {
    throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this class/grade');
  }
}
