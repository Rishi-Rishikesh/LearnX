import type PDFKit from 'pdfkit';

async function loadPdfDocument() {
  const mod = await import('pdfkit');
  return mod.default;
}

export interface StudentPdfRow {
  fullName: string;
  admissionNumber: string;
  username: string;
  gradeName: string;
  subjects: string[];
  accountStatus: string;
  email?: string | null;
  phone?: string | null;
  schoolName?: string | null;
  dateOfBirth?: string | null;
  address?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  academicYear?: string | null;
  registeredAt?: string | null;
}

export interface TeacherPdfRow {
  fullName: string;
  employeeNumber: string;
  username: string;
  subjects: string[];
  grades: string[];
  accountStatus: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  teacherType?: string | null;
  schoolName?: string | null;
  employmentStatus?: string | null;
  teachingExperience?: string | null;
  qualification?: string | null;
  registeredAt?: string | null;
}

function drawHeader(doc: PDFKit.PDFDocument, title: string, subtitle: string) {
  doc.rect(0, 0, doc.page.width, 72).fill('#151923');
  doc.rect(0, 68, doc.page.width, 4).fill('#DC3545');
  doc
    .fillColor('#F1F3F5')
    .font('Helvetica-Bold')
    .fontSize(17)
    .text('Selva Education Centre', 40, 18);
  doc
    .fillColor('#9AA4B2')
    .font('Helvetica')
    .fontSize(10)
    .text('Mathematics & Science · Official Academy Directory Report', 40, 40);

  doc
    .fillColor('#151923')
    .font('Helvetica-Bold')
    .fontSize(14)
    .text(title, 40, 88);
  doc
    .fillColor('#475569')
    .font('Helvetica')
    .fontSize(9.5)
    .text(`${subtitle}  |  Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, 40, 108);

  doc.moveTo(40, 126).lineTo(doc.page.width - 40, 126).strokeColor('#CBD5E1').lineWidth(0.8).stroke();
  doc.y = 136;
}

function drawFooterPageNumbers(doc: PDFKit.PDFDocument) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - 32;
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#64748B')
      .text(
        `Selva Education Centre — Confidential Academy Record (No Passwords Included)   ·   Page ${i + 1} of ${range.count}`,
        40,
        y,
        { width: doc.page.width - 80, align: 'center' },
      );
  }
}

export async function generateStudentDirectoryPdf(
  rows: StudentPdfRow[],
  filterSummary: string,
): Promise<Buffer> {
  const PDFDocument = await loadPdfDocument();
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    drawHeader(doc, `Student Directory Report (${rows.length})`, filterSummary || 'All Students');

    const cols = [
      { label: 'Student Name', x: 40, w: 120 },
      { label: 'Adm. No', x: 164, w: 72 },
      { label: 'Username', x: 240, w: 80 },
      { label: 'Grade', x: 324, w: 62 },
      { label: 'Subjects', x: 390, w: 105 },
      { label: 'Status', x: 499, w: 56 },
    ];

    const drawTableHeader = () => {
      const y = doc.y;
      doc.rect(40, y, doc.page.width - 80, 22).fill('#222A38');
      doc.fillColor('#F1F3F5').font('Helvetica-Bold').fontSize(8.5);
      for (const c of cols) {
        doc.text(c.label, c.x + 3, y + 6, { width: c.w - 4, lineBreak: false });
      }
      doc.y = y + 26;
    };

    drawTableHeader();

    if (rows.length === 0) {
      doc.fillColor('#475569').font('Helvetica').fontSize(10).text('No students match the selected filters.', 40, doc.y + 10);
    } else {
      rows.forEach((row, idx) => {
        if (doc.y > doc.page.height - 76) {
          doc.addPage();
          drawTableHeader();
        }
        const y = doc.y;
        const subjectsText = row.subjects.length > 0 ? row.subjects.join(', ') : '—';
        const rowH = Math.max(22, Math.ceil(subjectsText.length / 22) * 12 + 8);
        if (idx % 2 === 1) {
          doc.rect(40, y - 2, doc.page.width - 80, rowH).fill('#F8FAFC');
        }
        doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5);
        doc.text(row.fullName, cols[0].x + 3, y + 3, { width: cols[0].w - 4 });
        doc.text(row.admissionNumber || '—', cols[1].x + 3, y + 3, { width: cols[1].w - 4 });
        doc.text(row.username || '—', cols[2].x + 3, y + 3, { width: cols[2].w - 4 });
        doc.text(row.gradeName || '—', cols[3].x + 3, y + 3, { width: cols[3].w - 4 });
        doc.text(subjectsText, cols[4].x + 3, y + 3, { width: cols[4].w - 4 });
        doc
          .fillColor(row.accountStatus === 'ACTIVE' ? '#15803D' : '#DC3545')
          .font('Helvetica-Bold')
          .text(row.accountStatus, cols[5].x + 3, y + 3, { width: cols[5].w - 4 });
        doc.y = y + rowH + 2;
      });
    }

    drawFooterPageNumbers(doc);
    doc.end();
  });
}

export async function generateTeacherDirectoryPdf(
  rows: TeacherPdfRow[],
  filterSummary: string,
): Promise<Buffer> {
  const PDFDocument = await loadPdfDocument();
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    drawHeader(doc, `Teacher Directory Report (${rows.length})`, filterSummary || 'All Teachers');

    const cols = [
      { label: 'Teacher Name', x: 40, w: 120 },
      { label: 'Teacher ID', x: 164, w: 74 },
      { label: 'Subjects', x: 242, w: 125 },
      { label: 'Assigned Grades', x: 371, w: 120 },
      { label: 'Status', x: 495, w: 60 },
    ];

    const drawTableHeader = () => {
      const y = doc.y;
      doc.rect(40, y, doc.page.width - 80, 22).fill('#222A38');
      doc.fillColor('#F1F3F5').font('Helvetica-Bold').fontSize(8.5);
      for (const c of cols) {
        doc.text(c.label, c.x + 3, y + 6, { width: c.w - 4, lineBreak: false });
      }
      doc.y = y + 26;
    };

    drawTableHeader();

    if (rows.length === 0) {
      doc.fillColor('#475569').font('Helvetica').fontSize(10).text('No teachers match the selected filters.', 40, doc.y + 10);
    } else {
      rows.forEach((row, idx) => {
        if (doc.y > doc.page.height - 76) {
          doc.addPage();
          drawTableHeader();
        }
        const y = doc.y;
        const subjectsText = row.subjects.length > 0 ? row.subjects.join(', ') : '—';
        const gradesText = row.grades.length > 0 ? row.grades.join(', ') : '—';
        const rowH = Math.max(22, Math.ceil(Math.max(subjectsText.length, gradesText.length) / 22) * 12 + 8);
        if (idx % 2 === 1) {
          doc.rect(40, y - 2, doc.page.width - 80, rowH).fill('#F8FAFC');
        }
        doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5);
        doc.text(row.fullName, cols[0].x + 3, y + 3, { width: cols[0].w - 4 });
        doc.text(row.employeeNumber || '—', cols[1].x + 3, y + 3, { width: cols[1].w - 4 });
        doc.text(subjectsText, cols[2].x + 3, y + 3, { width: cols[2].w - 4 });
        doc.text(gradesText, cols[3].x + 3, y + 3, { width: cols[3].w - 4 });
        doc
          .fillColor(row.accountStatus === 'ACTIVE' ? '#15803D' : '#DC3545')
          .font('Helvetica-Bold')
          .text(row.accountStatus, cols[4].x + 3, y + 3, { width: cols[4].w - 4 });
        doc.y = y + rowH + 2;
      });
    }

    drawFooterPageNumbers(doc);
    doc.end();
  });
}

export async function generateIndividualProfilePdf(
  role: 'STUDENT' | 'TEACHER',
  profile: StudentPdfRow | TeacherPdfRow,
): Promise<Buffer> {
  const PDFDocument = await loadPdfDocument();
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    drawHeader(
      doc,
      `${role === 'STUDENT' ? 'Student' : 'Teacher'} Profile Report — ${profile.fullName}`,
      `Username: @${profile.username}  |  Status: ${profile.accountStatus}`,
    );

    const writeSection = (heading: string, rows: Array<[string, string | null | undefined]>) => {
      doc.moveDown(0.5);
      doc.fillColor('#DC3545').font('Helvetica-Bold').fontSize(11).text(heading, 40);
      doc.moveDown(0.3);
      for (const [k, v] of rows) {
        doc
          .fillColor('#475569')
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(`${k}: `, 46, doc.y, { continued: true })
          .fillColor('#0F172A')
          .font('Helvetica')
          .text(v || '—');
        doc.moveDown(0.2);
      }
    };

    if (role === 'STUDENT') {
      const s = profile as StudentPdfRow;
      writeSection('Personal Information', [
        ['Full Name', s.fullName],
        ['Date of Birth', s.dateOfBirth],
        ['Email', s.email],
        ['Phone', s.phone],
        ['Address', s.address],
      ]);
      writeSection('Academic Information', [
        ['Admission Number', s.admissionNumber],
        ['School', s.schoolName],
        ['Grade', s.gradeName],
        ['Academic Year', s.academicYear],
        ['Enrolled Subjects', s.subjects.length ? s.subjects.join(', ') : 'None'],
      ]);
      writeSection('Guardian & Emergency Contact', [
        ['Parent / Guardian', s.guardianName],
        ['Guardian Phone', s.guardianPhone],
        ['Emergency Contact', s.emergencyContactName],
        ['Emergency Phone', s.emergencyContactPhone],
      ]);
      writeSection('Account Information', [
        ['Username', `@${s.username}`],
        ['Account Status', s.accountStatus],
        ['Registered At', s.registeredAt],
      ]);
    } else {
      const t = profile as TeacherPdfRow;
      writeSection('Personal Information', [
        ['Full Name', t.fullName],
        ['Email', t.email],
        ['Phone', t.phone],
        ['Address', t.address],
      ]);
      writeSection('Professional Information', [
        ['Teacher ID', t.employeeNumber],
        ['Teacher Type', t.teacherType],
        ['School', t.schoolName],
        ['Employment Status', t.employmentStatus],
        ['Teaching Experience', t.teachingExperience],
        ['Qualifications', t.qualification],
        ['Teaching Subjects', t.subjects.length ? t.subjects.join(', ') : 'None'],
        ['Assigned Grades', t.grades.length ? t.grades.join(', ') : 'None'],
      ]);
      writeSection('Account Information', [
        ['Username', `@${t.username}`],
        ['Account Status', t.accountStatus],
        ['Registered At', t.registeredAt],
      ]);
    }

    drawFooterPageNumbers(doc);
    doc.end();
  });
}
