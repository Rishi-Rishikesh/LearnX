import { PrismaClient, UserRole, AppLanguage, MaterialCategory, ContentLanguage, ApprovalStatus, QuestionType, Difficulty, ExamType } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const defaultPassword = process.env.SEED_DEFAULT_PASSWORD || 'Selva@2026!';
  const passwordHash = await bcrypt.hash(defaultPassword, 12);

  // 1. Institution settings
  await prisma.institutionSetting.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      institutionNameEn: 'Selva Education Centre',
      institutionNameTa: 'செல்வா கல்வி நிலையம்',
      contactEmail: 'info@selvaeducation.lk',
      contactPhone: '+94 11 000 0000',
      addressEn: 'Selva Education Centre Campus, Sri Lanka',
      addressTa: 'செல்வா கல்வி நிலையம், இலங்கை',
      requireContentApproval: true,
      defaultLanguage: AppLanguage.EN,
    },
  });

  // 2. Grades 1-11 + GCE A/L Combined Mathematics
  const gradesData = [
    ...Array.from({ length: 11 }, (_, idx) => {
      const n = idx + 1;
      return {
        code: `GRADE_${n}`,
        nameEn: `Grade ${n}`,
        nameTa: `தரம் ${n}`,
        levelOrder: n,
      };
    }),
    {
      code: 'AL_COMBINED_MATH',
      nameEn: 'GCE A/L Combined Mathematics',
      nameTa: 'க.பொ.த உயர்தரம் இணைந்த கணிதம்',
      levelOrder: 12,
    },
  ];

  const grades: Record<string, string> = {};
  for (const g of gradesData) {
    const rec = await prisma.grade.upsert({
      where: { code: g.code },
      update: { nameEn: g.nameEn, nameTa: g.nameTa, levelOrder: g.levelOrder },
      create: g,
    });
    grades[g.code] = rec.id;
  }

  // 3. Subjects: Mathematics & Science
  const mathSubject = await prisma.subject.upsert({
    where: { code: 'MATH' },
    update: {},
    create: {
      code: 'MATH',
      nameEn: 'Mathematics',
      nameTa: 'கணிதம்',
      descriptionEn: 'Grades 1–11 Mathematics & GCE A/L Combined Mathematics',
      descriptionTa: 'தரம் 1–11 கணிதம் மற்றும் க.பொ.த உயர்தரம் இணைந்த கணிதம்',
    },
  });

  const scienceSubject = await prisma.subject.upsert({
    where: { code: 'SCIENCE' },
    update: {},
    create: {
      code: 'SCIENCE',
      nameEn: 'Science',
      nameTa: 'விஞ்ஞானம்',
      descriptionEn: 'Grades 6–11 Science curriculum, practicals, diagrams & exams',
      descriptionTa: 'தரம் 6–11 விஞ்ஞானப் பாடத்திட்டம், செயற்பாடுகள் மற்றும் பரீட்சைகள்',
    },
  });

  // 4. Grade-Subject mappings (Math: G1..G11 + A/L; Science: G6..G11)
  for (let n = 1; n <= 11; n++) {
    await prisma.gradeSubject.upsert({
      where: { gradeId_subjectId: { gradeId: grades[`GRADE_${n}`], subjectId: mathSubject.id } },
      update: {},
      create: { gradeId: grades[`GRADE_${n}`], subjectId: mathSubject.id },
    });
  }
  await prisma.gradeSubject.upsert({
    where: { gradeId_subjectId: { gradeId: grades['AL_COMBINED_MATH'], subjectId: mathSubject.id } },
    update: {},
    create: { gradeId: grades['AL_COMBINED_MATH'], subjectId: mathSubject.id },
  });
  for (let n = 6; n <= 11; n++) {
    await prisma.gradeSubject.upsert({
      where: { gradeId_subjectId: { gradeId: grades[`GRADE_${n}`], subjectId: scienceSubject.id } },
      update: {},
      create: { gradeId: grades[`GRADE_${n}`], subjectId: scienceSubject.id },
    });
  }

  // 5. Initial Users (Admin, Teacher, Student)
  const adminUser = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      email: 'admin@selvaeducation.lk',
      passwordHash,
      fullName: 'Selva Administrator',
      role: UserRole.ADMIN,
      preferredLanguage: AppLanguage.EN,
      administrator: {
        create: { designation: 'Principal Administrator' },
      },
    },
  });

  const teacherUser = await prisma.user.upsert({
    where: { username: 'teacher.selva' },
    update: {},
    create: {
      username: 'teacher.selva',
      email: 'teacher@selvaeducation.lk',
      passwordHash,
      fullName: 'K. Selvakumar',
      role: UserRole.TEACHER,
      preferredLanguage: AppLanguage.EN,
      teacher: {
        create: {
          employeeNumber: 'TCH-001',
          qualification: 'B.Sc. in Mathematics & Science Education',
          bioEn: 'Senior Mathematics & Science Educator',
          bioTa: 'சிரேஷ்ட கணிதம் மற்றும் விஞ்ஞான ஆசிரியர்',
        },
      },
    },
    include: { teacher: true },
  });

  const teacherProfile = await prisma.teacher.findUniqueOrThrow({ where: { userId: teacherUser.id } });

  await prisma.teacherAssignment.upsert({
    where: {
      teacherId_gradeId_subjectId: {
        teacherId: teacherProfile.id,
        gradeId: grades['GRADE_10'],
        subjectId: mathSubject.id,
      },
    },
    update: {},
    create: {
      teacherId: teacherProfile.id,
      gradeId: grades['GRADE_10'],
      subjectId: mathSubject.id,
    },
  });

  await prisma.teacherAssignment.upsert({
    where: {
      teacherId_gradeId_subjectId: {
        teacherId: teacherProfile.id,
        gradeId: grades['GRADE_10'],
        subjectId: scienceSubject.id,
      },
    },
    update: {},
    create: {
      teacherId: teacherProfile.id,
      gradeId: grades['GRADE_10'],
      subjectId: scienceSubject.id,
    },
  });

  const arunUser = await prisma.user.upsert({
    where: { username: 'student.arun' },
    update: {},
    create: {
      username: 'student.arun',
      email: 'arun@selvaeducation.lk',
      passwordHash,
      fullName: 'Arun Prakash',
      role: UserRole.STUDENT,
      preferredLanguage: AppLanguage.EN,
      student: {
        create: {
          admissionNumber: 'SEC-2026-001',
          gradeId: grades['GRADE_10'],
          guardianName: 'Prakash R.',
          guardianPhone: '+94 77 000 0001',
        },
      },
    },
  });

  const arunStudent = await prisma.student.findUniqueOrThrow({ where: { userId: arunUser.id } });
  for (const subjectId of [mathSubject.id, scienceSubject.id]) {
    await prisma.studentSubject.upsert({
      where: {
        studentId_gradeId_subjectId: {
          studentId: arunStudent.id,
          gradeId: grades['GRADE_10'],
          subjectId,
        },
      },
      update: { isActive: true },
      create: {
        studentId: arunStudent.id,
        gradeId: grades['GRADE_10'],
        subjectId,
        isActive: true,
        registeredByUserId: adminUser.id,
      },
    });
  }

  // Second sample student registered ONLY for Grade 10 Mathematics (demonstrates dynamic subject isolation)
  const kavinUser = await prisma.user.upsert({
    where: { username: 'student.kavin' },
    update: {},
    create: {
      username: 'student.kavin',
      email: 'kavin@selvaeducation.lk',
      passwordHash,
      fullName: 'Kavin Raj',
      role: UserRole.STUDENT,
      preferredLanguage: AppLanguage.EN,
      student: {
        create: {
          admissionNumber: 'SEC-2026-002',
          gradeId: grades['GRADE_10'],
          guardianName: 'Raj K.',
          guardianPhone: '+94 77 000 0002',
        },
      },
    },
  });

  const kavinStudent = await prisma.student.findUniqueOrThrow({ where: { userId: kavinUser.id } });
  await prisma.studentSubject.upsert({
    where: {
      studentId_gradeId_subjectId: {
        studentId: kavinStudent.id,
        gradeId: grades['GRADE_10'],
        subjectId: mathSubject.id,
      },
    },
    update: { isActive: true },
    create: {
      studentId: kavinStudent.id,
      gradeId: grades['GRADE_10'],
      subjectId: mathSubject.id,
      isActive: true,
      registeredByUserId: adminUser.id,
    },
  });

  // 6. Sample bilingual Modules, Topics, Materials & Exam for Grade 10
  const existingTopics = await prisma.topic.count({ where: { gradeId: grades['GRADE_10'] } });
  if (existingTopics === 0) {
    const mathModule = await prisma.learningModule.create({
      data: {
        gradeId: grades['GRADE_10'],
        subjectId: mathSubject.id,
        titleEn: 'Module 1 — Algebra Foundations',
        titleTa: 'தொகுதி 1 — அட்சரகணித அடிப்படைகள்',
        descriptionEn: 'Core quadratic equations, graphs, and problem solving.',
        descriptionTa: 'இருபடிச் சமன்பாடுகள், வரைபுகள் மற்றும் பிரசினத் தீர்வுகள்.',
        sortOrder: 1,
        createdByUserId: teacherUser.id,
      },
    });

    const scienceModule = await prisma.learningModule.create({
      data: {
        gradeId: grades['GRADE_10'],
        subjectId: scienceSubject.id,
        titleEn: 'Module 1 — Biology & Biochemistry',
        titleTa: 'தொகுதி 1 — உயிரியல் மற்றும் உயிர் இரசாயனம்',
        descriptionEn: 'Chemical basis of life and laboratory identification tests.',
        descriptionTa: 'உயிரின் இரசாயன அடிப்படை மற்றும் ஆய்வுகூட சோதனைகள்.',
        sortOrder: 1,
        createdByUserId: teacherUser.id,
      },
    });

    const algebraTopic = await prisma.topic.create({
      data: {
        gradeId: grades['GRADE_10'],
        subjectId: mathSubject.id,
        moduleId: mathModule.id,
        titleEn: 'Quadratic Equations & Graphs',
        titleTa: 'இருபடிச் சமன்பாடுகளும் வரைபுகளும்',
        descriptionEn: 'Factorization, completing the square, and formula methods.',
        descriptionTa: 'காரணிப்படுத்தல், வர்க்கப்பூர்த்தி மற்றும் சூத்திர முறைகள்.',
        sortOrder: 1,
      },
    });

    const cellTopic = await prisma.topic.create({
      data: {
        gradeId: grades['GRADE_10'],
        subjectId: scienceSubject.id,
        moduleId: scienceModule.id,
        titleEn: 'Chemical Basis of Life',
        titleTa: 'உயிரின் இரசாயன அடிப்படை',
        descriptionEn: 'Carbohydrates, proteins, lipids, and nucleic acids.',
        descriptionTa: 'காபோவைதரேற்று, புரதம், இலிப்பிட்டு மற்றும் கரு அமிலங்கள்.',
        sortOrder: 1,
      },
    });

    await prisma.learningMaterial.createMany({
      data: [
        {
          gradeId: grades['GRADE_10'],
          subjectId: mathSubject.id,
          moduleId: mathModule.id,
          topicId: algebraTopic.id,
          createdByUserId: teacherUser.id,
          titleEn: 'Quadratic Formula & Quick Tricks',
          titleTa: 'இருபடிச் சூத்திரம் மற்றும் விரைவு நுட்பங்கள்',
          descriptionEn: 'Essential formulas, step-by-step worked examples, and mental math shortcuts.',
          descriptionTa: 'முக்கிய சூத்திரங்கள், படிப்படியான தீர்வுகள் மற்றும் விரைவு கணித நுட்பங்கள்.',
          bodyEn: 'For ax² + bx + c = 0, x = (-b ± √(b² - 4ac)) / (2a). Check discriminant Δ = b² - 4ac.',
          bodyTa: 'ax² + bx + c = 0 என்பதற்கு x = (-b ± √(b² - 4ac)) / (2a). Δ = b² - 4ac மதிப்பை ஆராய்க.',
          category: MaterialCategory.FORMULA,
          language: ContentLanguage.BOTH,
          approvalStatus: ApprovalStatus.APPROVED,
          approvedByUserId: adminUser.id,
          approvedAt: new Date(),
          publishedAt: new Date(),
          isPublished: true,
        },
        {
          gradeId: grades['GRADE_10'],
          subjectId: scienceSubject.id,
          moduleId: scienceModule.id,
          topicId: cellTopic.id,
          createdByUserId: teacherUser.id,
          titleEn: 'Biomolecules Summary Notes',
          titleTa: 'உயிரியல் மூலக்கூறுகள் சுருக்கக் குறிப்புகள்',
          descriptionEn: 'Functions and laboratory tests for carbohydrates, proteins, and lipids.',
          descriptionTa: 'காபோவைதரேற்று, புரதம் மற்றும் இலிப்பிட்டுகளுக்கான ஆய்வுகூட சோதனைகள்.',
          bodyEn: 'Benedict test detects reducing sugars; Biuret test detects proteins (violet colour).',
          bodyTa: 'பெனடிக்ட் சோதனை தாழ்த்தும் வெல்லங்களையும் பயூரெட் சோதனை புரதங்களையும் இனங்காணும்.',
          category: MaterialCategory.NOTES,
          language: ContentLanguage.BOTH,
          approvalStatus: ApprovalStatus.APPROVED,
          approvedByUserId: adminUser.id,
          approvedAt: new Date(),
          publishedAt: new Date(),
          isPublished: true,
        },
      ],
    });

    const q1 = await prisma.question.create({
      data: {
        gradeId: grades['GRADE_10'],
        subjectId: mathSubject.id,
        topicId: algebraTopic.id,
        createdByTeacherId: teacherProfile.id,
        questionType: QuestionType.MCQ,
        promptEn: 'What are the roots of x² - 5x + 6 = 0?',
        promptTa: 'x² - 5x + 6 = 0 என்ற சமன்பாட்டின் மூலங்கள் யாவை?',
        optionsJson: [
          { key: 'A', textEn: '2 and 3', textTa: '2 மற்றும் 3' },
          { key: 'B', textEn: '-2 and -3', textTa: '-2 மற்றும் -3' },
          { key: 'C', textEn: '1 and 6', textTa: '1 மற்றும் 6' },
          { key: 'D', textEn: '-1 and 6', textTa: '-1 மற்றும் 6' },
        ],
        correctOption: 'A',
        explanationEn: '(x - 2)(x - 3) = 0, so x = 2 or x = 3.',
        explanationTa: '(x - 2)(x - 3) = 0, எனவே x = 2 அல்லது x = 3.',
        marks: 2,
        difficulty: Difficulty.EASY,
      },
    });

    const q2 = await prisma.question.create({
      data: {
        gradeId: grades['GRADE_10'],
        subjectId: mathSubject.id,
        topicId: algebraTopic.id,
        createdByTeacherId: teacherProfile.id,
        questionType: QuestionType.SHORT_ANSWER,
        promptEn: 'Show the steps to solve x² + 4x + 4 = 0 by factorization.',
        promptTa: 'காரணிப்படுத்தல் மூலம் x² + 4x + 4 = 0 ஐத் தீர்க்கும் படிகளை எழுதுக.',
        sampleAnswerEn: '(x + 2)² = 0 => x = -2',
        sampleAnswerTa: '(x + 2)² = 0 => x = -2',
        marks: 3,
        difficulty: Difficulty.MEDIUM,
      },
    });

    const exam = await prisma.examination.create({
      data: {
        gradeId: grades['GRADE_10'],
        subjectId: mathSubject.id,
        createdByTeacherId: teacherProfile.id,
        titleEn: 'Grade 10 Algebra Quick Assessment',
        titleTa: 'தரம் 10 அட்சரகணித விரைவுப் பரீட்சை',
        descriptionEn: 'Includes auto-marked MCQ and teacher-marked short-answer question.',
        descriptionTa: 'தானியங்கி பல்தேர்வு மற்றும் ஆசிரியர் திருத்தும் சுருக்க வினாக்கள்.',
        examType: ExamType.UNIT_EXAM,
        durationMinutes: 20,
        totalMarks: 5,
        passMarks: 2.5,
        startTime: new Date(Date.now() - 3600_000),
        endTime: new Date(Date.now() + 30 * 24 * 3600_000),
        maxAttempts: 2,
        showInstantResults: true,
        showExplanations: true,
        showLeaderboard: true,
        isPublished: true,
      },
    });

    await prisma.examQuestion.createMany({
      data: [
        { examinationId: exam.id, questionId: q1.id, sortOrder: 1 },
        { examinationId: exam.id, questionId: q2.id, sortOrder: 2 },
      ],
    });
  }

  // 7. Bilingual Support FAQs
  const faqCount = await prisma.supportFaq.count();
  if (faqCount === 0) {
    await prisma.supportFaq.createMany({
      data: [
        {
          questionEn: 'How do I switch between English and Tamil?',
          questionTa: 'ஆங்கிலம் மற்றும் தமிழ் மொழிகளுக்கு இடையே எவ்வாறு மாறுவது?',
          answerEn: 'Open Settings from your navigation menu and select English or Tamil under Language.',
          answerTa: 'அமைப்புகள் (Settings) பகுதிக்குச் சென்று மொழி (Language) என்பதன் கீழ் தமிழ் அல்லது ஆங்கிலத்தைத் தேர்ந்தெடுக்கவும்.',
          sortOrder: 1,
        },
        {
          questionEn: 'How do I download PDFs for offline study?',
          questionTa: 'இணையம் இல்லாமல் படிக்க PDF கோப்புகளை எவ்வாறு பதிவிறக்குவது?',
          answerEn: 'Open any Mathematics or Science material and tap Download PDF to save it securely inside the app.',
          answerTa: 'கணிதம் அல்லது விஞ்ஞானப் பாடங்களில் உள்ள PDF பதிவிறக்க பொத்தானை அழுத்தவும்.',
          sortOrder: 2,
        },
      ],
    });
  }

  console.log('Selva Education Centre database seeded successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
