import { NextFunction, Request, Response } from 'express';
import { UserAccountStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/apiResponse';
import { verifyAccessToken, verifyApplicationToken } from '../utils/jwt';

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
    }

    const token = authHeader.slice(7).trim();
    let payload: { sub: string };
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new AppError(401, 'TOKEN_EXPIRED', 'Invalid or expired access token');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        student: {
          select: {
            id: true,
            gradeId: true,
            studentSubjects: {
              where: { isActive: true },
              select: { gradeId: true, subjectId: true },
            },
          },
        },
        teacher: {
          select: {
            id: true,
            teacherAssignments: {
              select: { gradeId: true, subjectId: true },
            },
          },
        },
        administrator: { select: { id: true } },
      },
    });

    const nonActiveStatus =
      user?.accountStatus !== undefined &&
      user?.accountStatus !== null &&
      user.accountStatus !== UserAccountStatus.ACTIVE;

    if (!user || !user.isActive || nonActiveStatus) {
      throw new AppError(401, 'UNAUTHORIZED', 'User account is not active or no longer exists');
    }

    const studentSubjects = user.student?.studentSubjects;
    const studentSubjectIds = Array.isArray(studentSubjects)
      ? studentSubjects.filter((ss) => ss.gradeId === user.student?.gradeId).map((ss) => ss.subjectId)
      : undefined;

    const teacherAssignments = Array.isArray(user.teacher?.teacherAssignments)
      ? user.teacher!.teacherAssignments.map((ta) => ({ gradeId: ta.gradeId, subjectId: ta.subjectId }))
      : undefined;

    req.user = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      preferredLanguage: user.preferredLanguage,
      studentId: user.student?.id,
      studentGradeId: user.student?.gradeId,
      studentSubjectIds,
      teacherId: user.teacher?.id,
      teacherAssignments,
      adminId: user.administrator?.id,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authenticateApplicationToken(req: Request, _res: Response, next: NextFunction): void {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Application status token is required');
    }
    const token = authHeader.slice(7).trim();
    try {
      req.applicationAuth = verifyApplicationToken(token);
      next();
    } catch {
      throw new AppError(401, 'TOKEN_EXPIRED', 'Invalid or expired application token');
    }
  } catch (err) {
    next(err);
  }
}
