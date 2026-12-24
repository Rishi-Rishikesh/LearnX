import { Router, Request, Response, NextFunction } from 'express';
import { UserRole } from '@prisma/client';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import { authenticate } from '../../middleware/authenticate';
import {
  assertTeacherAssignedToGrade,
  authorizeRoles,
  getTeacherAssignedPairs,
} from '../../middleware/authorize';
import {
  buildAdminMonthlyReport,
  buildStudentAcademicReport,
  computeDateRange,
} from './reports.service';

const router = Router();
router.use(authenticate);

function parseRangeQuery(query: Request['query']) {
  return computeDateRange({
    year: query.year ? Number(query.year) : undefined,
    month: query.month ? Number(query.month) : undefined,
    fromDate: typeof query.fromDate === 'string' ? query.fromDate : undefined,
    toDate: typeof query.toDate === 'string' ? query.toDate : undefined,
  });
}

// 1) Student Academic Performance Report (Students: own only; Teachers: assigned; Admin: any)
router.get('/student/:studentId?', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const targetStudentId =
      req.user!.role === UserRole.STUDENT
        ? req.user!.studentId!
        : String(req.params.studentId || '');
    if (!targetStudentId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'studentId is required');
    }

    const range = parseRangeQuery(req.query);
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const report = await buildStudentAcademicReport({
      studentId: targetStudentId,
      ...range,
      subjectId,
    });

    if (req.user!.role === UserRole.TEACHER) {
      await assertTeacherAssignedToGrade(req.user!, report.student.grade.id);
    }

    sendSuccess(res, report);
  } catch (err) {
    next(err);
  }
});

// 2) Expanded Admin / Teacher Monthly Academic Report
router.get(
  '/monthly-detailed',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const range = parseRangeQuery(req.query);
      const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
      const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;

      let teacherPairs: Array<{ gradeId: string; subjectId: string }> | undefined;
      if (req.user!.role === UserRole.TEACHER) {
        teacherPairs = await getTeacherAssignedPairs(req.user!);
        if (gradeId) {
          await assertTeacherAssignedToGrade(req.user!, gradeId);
        }
      }

      const report = await buildAdminMonthlyReport({
        ...range,
        gradeId,
        subjectId,
        teacherPairs,
      });

      sendSuccess(res, report);
    } catch (err) {
      next(err);
    }
  },
);

// 3) PDF & Excel Export Endpoint (?format=pdf|xlsx)
router.get(
  '/export',
  authorizeRoles(UserRole.ADMIN, UserRole.TEACHER),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const format = String(req.query.format || 'pdf').toLowerCase();
      if (format !== 'pdf' && format !== 'xlsx') {
        throw new AppError(400, 'VALIDATION_ERROR', 'format must be "pdf" or "xlsx"');
      }

      const range = parseRangeQuery(req.query);
      const gradeId = typeof req.query.gradeId === 'string' ? req.query.gradeId : undefined;
      const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;

      let teacherPairs: Array<{ gradeId: string; subjectId: string }> | undefined;
      if (req.user!.role === UserRole.TEACHER) {
        teacherPairs = await getTeacherAssignedPairs(req.user!);
        if (gradeId) {
          await assertTeacherAssignedToGrade(req.user!, gradeId);
        }
      }

      const report = await buildAdminMonthlyReport({
        ...range,
        gradeId,
        subjectId,
        teacherPairs,
      });

      const periodLabel = `${range.start.toISOString().slice(0, 10)}_to_${range.end.toISOString().slice(0, 10)}`;

      if (format === 'xlsx') {
        const ExcelJS = (await import('exceljs')).default;
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Monthly Report');

        sheet.columns = [
          { header: 'Metric', key: 'metric', width: 38 },
          { header: 'Value', key: 'value', width: 24 },
        ];
        sheet.addRow({ metric: 'Institution', value: 'Selva Education Centre' });
        sheet.addRow({ metric: 'Period', value: periodLabel });
        sheet.addRow({ metric: 'Calculation Method', value: report.calculationMethod });
        sheet.addRow({ metric: 'Total Students', value: report.students.total });
        sheet.addRow({ metric: 'Active Students', value: report.students.active });
        sheet.addRow({ metric: 'Inactive Students', value: report.students.inactive });
        sheet.addRow({ metric: 'Suspended Students', value: report.students.suspended });
        sheet.addRow({ metric: 'Active Teachers', value: report.activeTeachers });
        sheet.addRow({ metric: 'Learning Materials Uploaded', value: report.materialsUploaded });
        sheet.addRow({ metric: 'Assessments Created', value: report.assessments.totalCreated });
        sheet.addRow({ metric: 'Pending Approval', value: report.assessments.approvalCounts.PENDING_APPROVAL });
        sheet.addRow({ metric: 'Approved', value: report.assessments.approvalCounts.APPROVED });
        sheet.addRow({ metric: 'Rejected', value: report.assessments.approvalCounts.REJECTED });
        sheet.addRow({ metric: 'Published', value: report.assessments.approvalCounts.PUBLISHED });
        sheet.addRow({ metric: 'Completed Attempts', value: report.assessments.completedAttempts });
        sheet.addRow({ metric: 'Average Performance (%)', value: report.performance.averagePercentage });
        sheet.addRow({ metric: 'Previous Period (%)', value: report.performance.previousAveragePercentage });
        sheet.addRow({ metric: 'Trend Delta (%)', value: report.performance.trendDelta });
        sheet.addRow({ metric: 'Attendance Rate (%)', value: report.attendance.rate });

        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        res.setHeader('Content-Disposition', `attachment; filename="selva-report-${periodLabel}.xlsx"`);
        await workbook.xlsx.write(res);
        res.end();
        return;
      }

      const PDFDocument = (await import('pdfkit')).default;
      const doc = new PDFDocument({ margin: 48 });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="selva-report-${periodLabel}.pdf"`);
      doc.pipe(res);

      doc.fontSize(20).fillColor('#00695C').text('Selva Education Centre');
      doc.fontSize(13).fillColor('#172321').text(`Monthly Academic Report (${periodLabel})`);
      doc.moveDown(0.5);
      doc.fontSize(9).fillColor('#637370').text(`Method: ${report.calculationMethod}`);
      doc.moveDown(1);

      const rows: Array<[string, string | number]> = [
        ['Total Registered Students', report.students.total],
        ['Active Students', report.students.active],
        ['Inactive Students', report.students.inactive],
        ['Suspended Students', report.students.suspended],
        ['Active Teachers', report.activeTeachers],
        ['Learning Materials Uploaded', report.materialsUploaded],
        ['Assessments Created', report.assessments.totalCreated],
        ['Pending Approval', report.assessments.approvalCounts.PENDING_APPROVAL],
        ['Approved', report.assessments.approvalCounts.APPROVED],
        ['Rejected', report.assessments.approvalCounts.REJECTED],
        ['Published', report.assessments.approvalCounts.PUBLISHED],
        ['Completed Attempts', report.assessments.completedAttempts],
        ['Average Performance (%)', `${report.performance.averagePercentage}%`],
        ['Previous Period (%)', `${report.performance.previousAveragePercentage}%`],
        ['Trend Delta (%)', `${report.performance.trendDelta}%`],
        ['Attendance Rate (%)', `${report.attendance.rate}%`],
      ];

      doc.fontSize(11).fillColor('#172321');
      for (const [label, value] of rows) {
        doc.text(`${label}:  ${value}`);
        doc.moveDown(0.25);
      }

      doc.moveDown(0.8);
      doc.fontSize(12).fillColor('#00695C').text('Enrolments by Grade');
      doc.fontSize(10).fillColor('#172321');
      for (const g of report.students.byGrade) {
        doc.text(`• ${g.nameEn} (${g.code}): ${g.count} students`);
      }

      doc.end();
    } catch (err) {
      next(err);
    }
  },
);

export default router;
