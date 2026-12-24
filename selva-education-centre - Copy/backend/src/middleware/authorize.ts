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
 * Returns active registered subjectIds for a student's current grade.
 */
export async function getStudentRegisteredSubjectIds(user: NonNullable<Request['user']>): Promise<string[]> {
  if (Array.isArray(user.studentSubjectIds)) {
    return user.studentSubjectIds;
  }
  if (!user.studentId || !user.studentGradeId) {
    return [];
  }
  if (typeof prisma.studentSubject?.findMany !== 'function') {
    return [];
  }
  const rows = await prisma.studentSubject.findMany({
    where: {
      studentId: user.studentId,
      gradeId: user.studentGradeId,
      isActive: true,
    },
    select: { subjectId: true },
  });
  return rows.map((r) => r.subjectId);
}

/**
 * Verifies a student belongs to gradeId and is actively registered for subjectId.
 */
export async function assertStudentRegisteredForSubject(
  user: NonNullable<Request['user']>,
  gradeId: string,
  subjectId: string,
): Promise<void> {
  if (user.role !== UserRole.STUDENT || !user.studentId || user.studentGradeId !== gradeId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this grade');
  }
  const registeredSubjectIds = await getStudentRegisteredSubjectIds(user);
  if (!registeredSubjectIds.includes(subjectId)) {
    throw new AppError(403, 'FORBIDDEN', 'You are not registered for this subject');
  }
}

/**
 * Returns assigned (gradeId, subjectId) pairs for a teacher.
 */
export async function getTeacherAssignedPairs(
  user: NonNullable<Request['user']>,
): Promise<Array<{ gradeId: string; subjectId: string }>> {
  if (Array.isArray(user.teacherAssignments)) {
    return user.teacherAssignments;
  }
  if (!user.teacherId || typeof prisma.teacherAssignment?.findMany !== 'function') {
    return [];
  }
  const rows = await prisma.teacherAssignment.findMany({
    where: { teacherId: user.teacherId },
    select: { gradeId: true, subjectId: true },
  });
  return rows.map((r) => ({ gradeId: r.gradeId, subjectId: r.subjectId }));
}

/**
 * Returns distinct gradeIds assigned to a teacher.
 */
export async function getTeacherAssignedGradeIds(user: NonNullable<Request['user']>): Promise<string[]> {
  const pairs = await getTeacherAssignedPairs(user);
  return [...new Set(pairs.map((p) => p.gradeId))];
}

/**
 * Verifies a subject is offered in a grade via grade_subjects.
 */
export async function assertGradeHasSubject(gradeId: string, subjectId: string): Promise<void> {
  const mapping = await prisma.gradeSubject.findUnique({
    where: { gradeId_subjectId: { gradeId, subjectId } },
  });
  if (!mapping) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Selected subject is not offered in the specified grade');
  }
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
