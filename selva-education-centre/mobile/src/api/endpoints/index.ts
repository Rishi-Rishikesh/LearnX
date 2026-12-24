import { apiClient } from '../client';
import {
  Assignment,
  Examination,
  Grade,
  LearningMaterial,
  LearningModule,
  MaterialCategory,
  NotificationItem,
  NotificationPriority,
  RegistrationApplicationStatusResponse,
  RegistrationOptionsResponse,
  Subject,
  Topic,
  UnifiedAssessmentsResponse,
  UnreadCountResponse,
} from '../../types/domain';

export const registrationApi = {
  getOptions: () =>
    apiClient
      .get<{ data: RegistrationOptionsResponse }>('/auth/registration-options')
      .then((r) => r.data.data),
  checkUsername: (username: string) =>
    apiClient
      .get<{ data: { username: string; available: boolean; reason?: string } }>(
        '/auth/check-username',
        { params: { username } },
      )
      .then((r) => r.data.data),
  registerStudent: (payload: Record<string, unknown>) =>
    apiClient.post('/auth/register/student', payload).then((r) => r.data.data),
  registerTeacher: (payload: Record<string, unknown>) =>
    apiClient.post('/auth/register/teacher', payload).then((r) => r.data.data),
  verifyEmail: (applicationToken: string, otp: string) =>
    apiClient
      .post(
        '/auth/verify-email',
        { otp },
        { headers: { Authorization: `Bearer ${applicationToken}` } },
      )
      .then((r) => r.data.data),
  resendVerification: (applicationToken: string) =>
    apiClient
      .post(
        '/auth/resend-verification',
        {},
        { headers: { Authorization: `Bearer ${applicationToken}` } },
      )
      .then((r) => r.data.data),
  getApplicationStatus: (applicationToken: string) =>
    apiClient
      .get<{ data: RegistrationApplicationStatusResponse }>('/auth/application/status', {
        headers: { Authorization: `Bearer ${applicationToken}` },
      })
      .then((r) => r.data.data),
  resubmitApplication: (applicationToken: string, payload: Record<string, unknown>) =>
    apiClient
      .put('/auth/application/resubmit', payload, {
        headers: { Authorization: `Bearer ${applicationToken}` },
      })
      .then((r) => r.data.data),
  uploadPhoto: (
    applicationToken: string,
    file: { uri: string; name: string; mimeType: string },
  ) => {
    const formData = new FormData();
    formData.append('image', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    } as any);
    return apiClient
      .post('/auth/application/photo', formData, {
        headers: {
          Authorization: `Bearer ${applicationToken}`,
          'Content-Type': 'multipart/form-data',
        },
      })
      .then((r) => r.data.data);
  },
};

export const profileApi = {
  getMe: () => apiClient.get('/profile/me').then((r) => r.data.data),
  updateMe: (payload: {
    fullName?: string;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
    guardianName?: string | null;
    guardianPhone?: string | null;
    qualification?: string | null;
  }) => apiClient.patch('/profile/me', payload).then((r) => r.data.data),
  uploadAvatar: (file: { uri: string; name: string; mimeType: string }, onProgress?: (pct: number) => void) => {
    const formData = new FormData();
    formData.append('image', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    } as any);
    return apiClient
      .post('/profile/me/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => {
          if (onProgress && e.total) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        },
      })
      .then((r) => r.data.data);
  },
  removeAvatar: () => apiClient.delete('/profile/me/avatar').then((r) => r.data.data),
  listChangeRequests: () => apiClient.get('/profile/me/change-requests').then((r) => r.data.data),
  submitChangeRequest: (payload: {
    requestType:
      | 'GRADE_CHANGE'
      | 'SUBJECT_CHANGE'
      | 'CLASS_ASSIGNMENT_CHANGE'
      | 'PERSONAL_DETAIL_CORRECTION'
      | 'OTHER';
    requestedData: Record<string, unknown>;
    reason: string;
  }) => apiClient.post('/profile/me/change-requests', payload).then((r) => r.data.data),
};

export const academicsApi = {
  getGrades: () => apiClient.get<{ data: Grade[] }>('/academics/grades').then((r) => r.data.data),
  getSubjects: (gradeId?: string) =>
    apiClient
      .get<{ data: Subject[] }>('/academics/subjects', { params: gradeId ? { gradeId } : undefined })
      .then((r) => r.data.data),
  getModules: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient.get<{ data: LearningModule[] }>('/academics/modules', { params }).then((r) => r.data.data),
  getLearningTree: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient
      .get<{
        data: Array<{
          subject: Subject;
          grade: Grade;
          modules: Array<LearningModule & { topics: Array<Topic & { materials: LearningMaterial[] }>; materials: LearningMaterial[] }>;
          ungroupedTopics: Array<Topic & { materials: LearningMaterial[] }>;
          ungroupedMaterials: LearningMaterial[];
        }>;
      }>('/academics/learning-tree', { params })
      .then((r) => r.data.data),
  getTopics: (params?: { gradeId?: string; subjectId?: string; moduleId?: string }) =>
    apiClient.get<{ data: Topic[] }>('/academics/topics', { params }).then((r) => r.data.data),
  createTopic: (payload: { gradeId: string; subjectId: string; moduleId?: string; titleEn: string; titleTa: string; sortOrder?: number }) =>
    apiClient.post('/academics/topics', payload).then((r) => r.data.data),
};

export const studentApi = {
  getDashboard: () => apiClient.get('/student/dashboard').then((r) => r.data.data),
  getProgress: (studentId?: string) =>
    apiClient.get(studentId ? `/progress/student/${studentId}` : '/progress/student').then((r) => r.data.data),
};

export const contentApi = {
  list: (params?: {
    subjectId?: string;
    gradeId?: string;
    moduleId?: string;
    topicId?: string;
    unitId?: string;
    chapterId?: string;
    lessonId?: string;
    publisherId?: string;
    fromDate?: string;
    toDate?: string;
    includeArchived?: boolean;
    mine?: boolean;
    category?: MaterialCategory;
    q?: string;
    approvalStatus?: string;
  }) => apiClient.get<{ data: LearningMaterial[] }>('/content', { params }).then((r) => r.data.data),
  search: (params: { q: string; gradeId?: string; subjectId?: string }) =>
    apiClient.get<{ data: { subjects?: Subject[]; modules?: LearningModule[]; topics?: Topic[]; materials: LearningMaterial[] } }>(
      '/content/search',
      { params },
    ).then((r) => r.data.data),
  getById: (id: string) => apiClient.get<{ data: LearningMaterial }>(`/content/${id}`).then((r) => r.data.data),
  create: (payload: Record<string, unknown>) => apiClient.post('/content', payload).then((r) => r.data.data),
  update: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/content/${id}`, payload).then((r) => r.data.data),
  archive: (id: string) => apiClient.patch(`/content/${id}/archive`).then((r) => r.data.data),
  recordView: (id: string, markCompleted?: boolean) =>
    apiClient
      .post(`/content/${id}/view`, markCompleted !== undefined ? { markCompleted } : {})
      .then((r) => r.data.data),
  setPublish: (id: string, isPublished: boolean) =>
    apiClient.patch(`/content/${id}/publish`, { isPublished }).then((r) => r.data.data),
  attachFile: (
    id: string,
    payload: {
      storedObjectId?: string;
      objectId?: string;
      titleEn?: string;
      titleTa?: string;
      durationSeconds?: number;
    },
  ) =>
    apiClient
      .post(`/content/${id}/files/attach`, {
        storedObjectId: payload.storedObjectId ?? payload.objectId,
        ...(payload.titleEn !== undefined ? { titleEn: payload.titleEn } : {}),
        ...(payload.titleTa !== undefined ? { titleTa: payload.titleTa } : {}),
        ...(payload.durationSeconds !== undefined ? { durationSeconds: payload.durationSeconds } : {}),
      })
      .then((r) => r.data.data),
  uploadImage: (
    id: string,
    file: { uri: string; name: string; mimeType: string },
    onProgress?: (pct: number) => void,
  ) => {
    const formData = new FormData();
    formData.append('image', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    } as any);
    return apiClient
      .post(`/content/${id}/images`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => {
          if (onProgress && e.total) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        },
      })
      .then((r) => r.data.data);
  },
  getFileDownloadUrl: (materialId: string, fileId: string) =>
    apiClient
      .get<{
        data: {
          url?: string;
          downloadUrl?: string;
          expiresInSeconds?: number;
          fileName?: string;
          originalName?: string;
          mimeType?: string;
        };
      }>(`/content/${materialId}/files/${fileId}/download`, { params: { mode: 'json' } })
      .then((r) => r.data.data),
  submitApproval: (id: string) => apiClient.post(`/content/${id}/submit-approval`).then((r) => r.data.data),
  listPendingApprovals: () => apiClient.get('/content/approvals/pending').then((r) => r.data.data),
  decideApproval: (contentId: string, decision: 'APPROVE' | 'REJECT', rejectionReason?: string) =>
    apiClient.post(`/content/approvals/${contentId}/decision`, { decision, rejectionReason }).then((r) => r.data.data),
  listBookmarks: () => apiClient.get('/content/bookmarks/list').then((r) => r.data.data),
  addBookmark: (contentId: string) => apiClient.post(`/content/bookmarks/${contentId}`).then((r) => r.data.data),
  removeBookmark: (contentId: string) => apiClient.delete(`/content/bookmarks/${contentId}`).then((r) => r.data.data),
};

export const filesApi = {
  initUpload: (payload: {
    scope: 'MATERIAL' | 'ASSIGNMENT_ATTACHMENT' | 'ASSIGNMENT_SUBMISSION' | 'EXAM_DOCUMENT';
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    gradeId?: string | null;
    subjectId?: string | null;
    forceMultipart?: boolean;
  }) => apiClient.post('/files/upload-init', payload).then((r) => r.data.data),
  getPartUrls: (sessionId: string, partNumbers: number[]) =>
    apiClient.post(`/files/multipart/${sessionId}/part-url`, { partNumbers }).then((r) => r.data.data),
  getMultipartStatus: (sessionId: string) =>
    apiClient.get(`/files/multipart/${sessionId}/status`).then((r) => r.data.data),
  completeMultipart: (sessionId: string, parts: Array<{ partNumber: number; etag: string }>) =>
    apiClient.post(`/files/multipart/${sessionId}/complete`, { parts }).then((r) => r.data.data),
  abortMultipart: (sessionId: string) =>
    apiClient.delete(`/files/multipart/${sessionId}/abort`).then((r) => r.data.data),
  getSignedUrl: (objectId: string) =>
    apiClient.get<{ data: { url: string; expiresInSeconds?: number; fileName?: string; mimeType?: string } }>(
      `/files/${objectId}/signed-url`,
    ).then((r) => r.data.data),
  getMetadata: (objectId: string) => apiClient.get(`/files/${objectId}`).then((r) => r.data.data),
  deleteFile: (objectId: string) => apiClient.delete(`/files/${objectId}`).then((r) => r.data.data),
};

export const assessmentsApi = {
  list: (params?: {
    kind?: 'MCQ_QUIZ' | 'ASSIGNMENT' | 'EXAM' | 'QUESTION_PAPER';
    categoryGroup?: 'ASSIGNMENTS' | 'EXAMINATIONS' | 'MCQ_TESTS' | 'QUESTION_PAPERS';
    gradeId?: string;
    subjectId?: string;
    moduleId?: string;
  }) => apiClient.get<{ data: UnifiedAssessmentsResponse }>('/assessments', { params }).then((r) => r.data.data),
  getPolicies: () =>
    apiClient
      .get<{
        data: {
          examinations: Array<{ categoryKey: string; policyMode: string; source: 'db' | 'default' }>;
          assignments: Array<{ categoryKey: string; policyMode: string; source: 'db' | 'default' }>;
          lessons: Array<{ categoryKey: string; policyMode: string; source: 'db' | 'default' }>;
        };
      }>('/assessments/policies')
      .then((r) => r.data.data),
  updatePolicy: (payload: {
    entityType: 'EXAMINATION' | 'ASSIGNMENT' | 'LESSON';
    categoryKey: string;
    policyMode: 'DIRECT_PUBLISH' | 'OPTIONAL_APPROVAL' | 'MANDATORY_ADMIN_APPROVAL';
  }) => apiClient.put('/assessments/policies', payload).then((r) => r.data.data),
  createPaper: (payload: Record<string, unknown>) =>
    apiClient.post('/assessments/papers', payload).then((r) => r.data.data),
  getTeacherMine: (status?: string) =>
    apiClient.get('/assessments/teacher/mine', { params: status ? { status } : undefined }).then((r) => r.data.data),
  submitForApproval: (entityType: 'EXAMINATION' | 'ASSIGNMENT', id: string, comment?: string) =>
    apiClient.post(`/assessments/${entityType}/${id}/submit-approval`, comment ? { comment } : {}).then((r) => r.data.data),
  publish: (entityType: 'EXAMINATION' | 'ASSIGNMENT', id: string) =>
    apiClient.post(`/assessments/${entityType}/${id}/publish`).then((r) => r.data.data),
  extractQuestions: (entityType: 'EXAMINATION' | 'ASSIGNMENT', id: string, payload?: { rawText?: string; saveToBank?: boolean }) =>
    apiClient.post(`/assessments/${entityType}/${id}/extract-questions`, payload ?? {}).then((r) => r.data.data),
  getAdminOverview: (params?: {
    gradeId?: string;
    subjectId?: string;
    teacherId?: string;
    category?: string;
    status?: string;
  }) => apiClient.get('/assessments/admin/overview', { params }).then((r) => r.data.data),
  decideApproval: (
    entityType: 'EXAMINATION' | 'ASSIGNMENT',
    id: string,
    payload: { decision: 'APPROVE' | 'REJECT' | 'REQUEST_REVISION' | 'CLOSE' | 'ARCHIVE'; comment?: string; autoPublish?: boolean },
  ) => apiClient.post(`/assessments/admin/${entityType}/${id}/decision`, payload).then((r) => r.data.data),
  getHistory: (entityType: 'EXAMINATION' | 'ASSIGNMENT', id: string) =>
    apiClient.get(`/assessments/${entityType}/${id}/history`).then((r) => r.data.data),
  getAttachmentUrl: (entityType: 'EXAMINATION' | 'ASSIGNMENT', id: string, disposition: 'inline' | 'attachment' = 'attachment') =>
    apiClient
      .get<{ data: { objectId: string; fileName: string; mimeType: string; sizeBytes: number | string; url: string; expiresInSeconds: number } }>(
        `/assessments/${entityType}/${id}/attachment`,
        { params: { disposition } },
      )
      .then((r) => r.data.data),
};

export const assignmentsApi = {
  list: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient.get<{ data: Assignment[] }>('/assignments', { params }).then((r) => r.data.data),
  create: (payload: Record<string, unknown>) => apiClient.post('/assignments', payload).then((r) => r.data.data),
  submitText: (id: string, answerText: string, fileObjectId?: string) =>
    apiClient.post(`/assignments/${id}/submit`, { answerText, ...(fileObjectId ? { fileObjectId } : {}) }).then((r) => r.data.data),
  getSubmissionFileUrl: (submissionId: string) =>
    apiClient.get<{ data: { url: string; expiresIn?: number } }>(`/assignments/submissions/${submissionId}/file`).then((r) => r.data.data),
  listSubmissions: (id: string) => apiClient.get(`/assignments/${id}/submissions`).then((r) => r.data.data),
  gradeSubmission: (submissionId: string, marks: number, feedback?: string) =>
    apiClient.patch(`/assignments/submissions/${submissionId}/grade`, { marks, feedback }).then((r) => r.data.data),
  uploadReferenceImage: (
    assignmentId: string,
    file: { uri: string; name: string; mimeType: string },
  ) => {
    const formData = new FormData();
    formData.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as any);
    return apiClient
      .post(`/assignments/${assignmentId}/reference-images`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data.data);
  },
  attachStoredObject: (assignmentId: string, storedObjectId: string, sortOrder = 0) =>
    apiClient.post(`/assignments/${assignmentId}/attachments`, { storedObjectId, sortOrder }).then((r) => r.data.data),
  deleteAttachment: (assignmentId: string, attachmentId: string) =>
    apiClient.delete(`/assignments/${assignmentId}/attachments/${attachmentId}`).then((r) => r.data.data),
  getParts: (assignmentId: string) =>
    apiClient.get(`/assignments/${assignmentId}/parts`).then((r) => r.data.data),
  createPart: (assignmentId: string, payload: Record<string, unknown>) =>
    apiClient.post(`/assignments/${assignmentId}/parts`, payload).then((r) => r.data.data),
  updatePart: (assignmentId: string, partId: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/assignments/${assignmentId}/parts/${partId}`, payload).then((r) => r.data.data),
  deletePart: (assignmentId: string, partId: string) =>
    apiClient.delete(`/assignments/${assignmentId}/parts/${partId}`).then((r) => r.data.data),
  uploadPartPhotos: (
    assignmentId: string,
    partId: string,
    files: Array<{ uri: string; name: string; mimeType: string }>,
    onProgress?: (pct: number) => void,
  ) => {
    const formData = new FormData();
    for (const f of files) {
      formData.append('files', { uri: f.uri, name: f.name, type: f.mimeType } as any);
    }
    return apiClient
      .post(`/assignments/${assignmentId}/parts/${partId}/photos`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => {
          if (onProgress && e.total) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        },
      })
      .then((r) => r.data.data);
  },
  submitPart: (
    assignmentId: string,
    partId: string,
    payload: {
      mode: 'DRAFT' | 'SUBMIT';
      answerText?: string;
      photoUrls?: string[];
      fileObjectIds?: string[];
    },
  ) => apiClient.post(`/assignments/${assignmentId}/parts/${partId}/submit`, payload).then((r) => r.data.data),
  gradePartSubmission: (
    partSubmissionId: string,
    payload: { status: 'ACCEPTED' | 'GRADED' | 'NEEDS_CORRECTION'; marks?: number; feedback?: string },
  ) => apiClient.patch(`/assignments/part-submissions/${partSubmissionId}/grade`, payload).then((r) => r.data.data),
  grantExtension: (
    assignmentId: string,
    payload: { studentId: string; revisedDueDate: string; reason: string },
  ) => apiClient.post(`/assignments/${assignmentId}/extensions`, payload).then((r) => r.data.data),
  listExtensions: (assignmentId: string) =>
    apiClient.get(`/assignments/${assignmentId}/extensions`).then((r) => r.data.data),
  getAnalytics: (assignmentId: string, status?: string) =>
    apiClient
      .get(`/assignments/${assignmentId}/analytics`, { params: status ? { status } : undefined })
      .then((r) => r.data.data),
};

export const examsApi = {
  list: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient.get<{ data: Examination[] }>('/exams', { params }).then((r) => r.data.data),
  listQuizzes: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient.get<{ data: Examination[] }>('/exams/quizzes', { params }).then((r) => r.data.data),
  publishResults: (examId: string, resultsPublished: boolean) =>
    apiClient.patch(`/exams/${examId}/publish-results`, { resultsPublished }).then((r) => r.data.data),
  start: (examId: string) => apiClient.post(`/exams/${examId}/start`).then((r) => r.data.data),
  saveAnswers: (attemptId: string, answers: Array<{ questionId: string; selectedOption?: string; shortAnswerText?: string }>) =>
    apiClient.patch(`/exams/attempts/${attemptId}/answers`, { answers }).then((r) => r.data.data),
  submit: (attemptId: string, answers?: Array<{ questionId: string; selectedOption?: string; shortAnswerText?: string }>) =>
    apiClient.post(`/exams/attempts/${attemptId}/submit`, answers ? { answers } : undefined).then((r) => r.data.data),
  getResult: (attemptId: string) => apiClient.get(`/exams/attempts/${attemptId}/result`).then((r) => r.data.data),
  getLeaderboard: (examId: string) => apiClient.get(`/exams/${examId}/leaderboard`).then((r) => r.data.data),
  getMyHistory: () => apiClient.get('/exams/results/my-history').then((r) => r.data.data),
  listQuestions: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient.get('/exams/questions', { params }).then((r) => r.data.data),
  createQuestion: (payload: Record<string, unknown>) => apiClient.post('/exams/questions', payload).then((r) => r.data.data),
  createExam: (payload: Record<string, unknown>) => apiClient.post('/exams', payload).then((r) => r.data.data),
  listExamAttempts: (examId: string) => apiClient.get(`/exams/${examId}/attempts`).then((r) => r.data.data),
  manualGrade: (attemptId: string, grades: Array<{ questionId: string; marksAwarded: number; teacherFeedback?: string }>) =>
    apiClient.patch(`/exams/attempts/${attemptId}/manual-grade`, { grades }).then((r) => r.data.data),
  uploadQuestionDiagram: (
    questionId: string,
    file: { uri: string; name: string; mimeType: string },
    onProgress?: (pct: number) => void,
  ) => {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    } as any);
    return apiClient
      .post(`/exams/questions/${questionId}/diagram`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => {
          if (onProgress && e.total) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        },
      })
      .then((r) => r.data.data);
  },
  getPreview: (examId: string) => apiClient.get(`/exams/${examId}/preview`).then((r) => r.data.data),
  requestExtension: (examId: string, payload: { reason: string; requestedMinutes: number }) =>
    apiClient.post(`/exams/${examId}/extension-requests`, payload).then((r) => r.data.data),
  listExtensionRequests: (examId: string) =>
    apiClient.get(`/exams/${examId}/extension-requests`).then((r) => r.data.data),
  decideExtensionRequest: (
    requestId: string,
    payload: { decision: 'APPROVE' | 'REJECT'; approvedMinutes?: number; comment?: string },
  ) => apiClient.patch(`/exams/extension-requests/${requestId}`, payload).then((r) => r.data.data),
  getAnalytics: (examId: string) => apiClient.get(`/exams/${examId}/analytics`).then((r) => r.data.data),
};

export const lessonsApi = {
  getHierarchy: (params?: { gradeId?: string; subjectId?: string; includeArchived?: boolean }) =>
    apiClient.get('/lessons/hierarchy', { params }).then((r) => r.data.data),
  createSyllabus: (payload: Record<string, unknown>) =>
    apiClient.post('/lessons/syllabi', payload).then((r) => r.data.data),
  updateSyllabus: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/lessons/syllabi/${id}`, payload).then((r) => r.data.data),
  createUnit: (payload: Record<string, unknown>) =>
    apiClient.post('/lessons/units', payload).then((r) => r.data.data),
  updateUnit: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/lessons/units/${id}`, payload).then((r) => r.data.data),
  createChapter: (payload: Record<string, unknown>) =>
    apiClient.post('/lessons/chapters', payload).then((r) => r.data.data),
  updateChapter: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/lessons/chapters/${id}`, payload).then((r) => r.data.data),
  list: (params?: {
    gradeId?: string;
    subjectId?: string;
    syllabusId?: string;
    unitId?: string;
    chapterId?: string;
    status?: string;
    q?: string;
  }) => apiClient.get('/lessons', { params }).then((r) => r.data.data),
  getById: (id: string) => apiClient.get(`/lessons/${id}`).then((r) => r.data.data),
  create: (payload: Record<string, unknown>) => apiClient.post('/lessons', payload).then((r) => r.data.data),
  update: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/lessons/${id}`, payload).then((r) => r.data.data),
  submitReview: (id: string, comment?: string) =>
    apiClient.post(`/lessons/${id}/submit-review`, comment ? { comment } : {}).then((r) => r.data.data),
  decide: (
    id: string,
    payload: { decision: 'APPROVE' | 'REQUEST_CHANGES' | 'PUBLISH' | 'ARCHIVE'; comment?: string; autoPublish?: boolean },
  ) => apiClient.post(`/lessons/${id}/decision`, payload).then((r) => r.data.data),
  getHistory: (id: string) => apiClient.get(`/lessons/${id}/history`).then((r) => r.data.data),
  createSection: (lessonId: string, payload: Record<string, unknown>) =>
    apiClient.post(`/lessons/${lessonId}/sections`, payload).then((r) => r.data.data),
  updateSection: (lessonId: string, sectionId: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/lessons/${lessonId}/sections/${sectionId}`, payload).then((r) => r.data.data),
  deleteSection: (lessonId: string, sectionId: string) =>
    apiClient.delete(`/lessons/${lessonId}/sections/${sectionId}`).then((r) => r.data.data),
  uploadSectionDiagram: (lessonId: string, sectionId: string, file: { uri: string; name: string; mimeType: string }) => {
    const formData = new FormData();
    formData.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as any);
    return apiClient
      .post(`/lessons/${lessonId}/sections/${sectionId}/diagram`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data.data);
  },
  attachResource: (lessonId: string, payload: Record<string, unknown>) =>
    apiClient.post(`/lessons/${lessonId}/resources`, payload).then((r) => r.data.data),
  uploadResourceImage: (lessonId: string, file: { uri: string; name: string; mimeType: string }) => {
    const formData = new FormData();
    formData.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as any);
    return apiClient
      .post(`/lessons/${lessonId}/resources/image`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data.data);
  },
  deleteResource: (lessonId: string, resourceId: string) =>
    apiClient.delete(`/lessons/${lessonId}/resources/${resourceId}`).then((r) => r.data.data),
  updateProgress: (
    lessonId: string,
    payload: {
      lastSectionId?: string | null;
      completedSectionIds?: string[];
      practiceCompleted?: boolean;
      markCompleted?: boolean;
    },
  ) => apiClient.post(`/lessons/${lessonId}/progress`, payload).then((r) => r.data.data),
  addBookmark: (lessonId: string) => apiClient.post(`/lessons/${lessonId}/bookmark`).then((r) => r.data.data),
  removeBookmark: (lessonId: string) => apiClient.delete(`/lessons/${lessonId}/bookmark`).then((r) => r.data.data),
  listBookmarks: () => apiClient.get('/lessons/bookmarks/mine').then((r) => r.data.data),
  getRecommendations: () => apiClient.get('/lessons/recommendations/mine').then((r) => r.data.data),
  getPerformanceAnalytics: (params?: {
    gradeId?: string;
    subjectId?: string;
    unitId?: string;
    chapterId?: string;
    lessonId?: string;
  }) => apiClient.get('/lessons/analytics/performance', { params }).then((r) => r.data.data),
};

export const operationsApi = {
  getAttendance: (params?: { gradeId?: string; date?: string }) =>
    apiClient.get('/attendance', { params }).then((r) => r.data.data),
  saveBulkAttendance: (payload: { gradeId: string; date: string; records: Array<{ studentId: string; status: string; remarks?: string }> }) =>
    apiClient.post('/attendance/bulk', payload).then((r) => r.data.data),
  getTimetable: (gradeId?: string) => apiClient.get('/timetable', { params: { gradeId } }).then((r) => r.data.data),
  createTimetable: (payload: Record<string, unknown>) => apiClient.post('/timetable', payload).then((r) => r.data.data),
  updateTimetable: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/timetable/${id}`, payload).then((r) => r.data.data),
  cancelTimetable: (id: string, payload: { cancelReason: string; cancelledDate?: string }) =>
    apiClient.post(`/timetable/${id}/cancel`, payload).then((r) => r.data.data),
  getFees: (studentId?: string) => apiClient.get('/fees', { params: { studentId } }).then((r) => r.data.data),
  createFee: (payload: Record<string, unknown>) => apiClient.post('/fees', payload).then((r) => r.data.data),
  updateFee: (id: string, payload: Record<string, unknown>) => apiClient.patch(`/fees/${id}`, payload).then((r) => r.data.data),
  getCalendar: () => apiClient.get('/calendar').then((r) => r.data.data),
  createCalendarEvent: (payload: Record<string, unknown>) => apiClient.post('/calendar', payload).then((r) => r.data.data),
  getAnnouncements: () => apiClient.get('/announcements').then((r) => r.data.data),
  createAnnouncement: (payload: Record<string, unknown>) => apiClient.post('/announcements', payload).then((r) => r.data.data),
  getNotifications: (params?: { unreadOnly?: boolean; priority?: NotificationPriority }) =>
    apiClient.get<{ data: NotificationItem[] }>('/notifications', { params }).then((r) => r.data.data),
  getUnreadCount: () =>
    apiClient.get<{ data: UnreadCountResponse }>('/notifications/unread-count').then((r) => r.data.data),
  markNotificationRead: (id: string) => apiClient.patch(`/notifications/${id}/read`).then((r) => r.data.data),
  markAllNotificationsRead: () => apiClient.patch('/notifications/read-all').then((r) => r.data.data),
  deleteNotification: (id: string) => apiClient.delete(`/notifications/${id}`).then((r) => r.data.data),
  registerDeviceToken: (token: string, meta?: { tokenType?: 'EXPO' | 'FCM'; platform?: string; deviceName?: string }) =>
    apiClient.post('/notifications/device-token', { token, ...meta }).then((r) => r.data.data),
  removeDeviceToken: (token: string) =>
    apiClient.delete('/notifications/device-token', { data: { token } }).then((r) => r.data.data),
  broadcastNotification: (payload: Record<string, unknown>) => apiClient.post('/notifications/broadcast', payload).then((r) => r.data.data),
  getMonthlyReport: (params?: { year?: number; month?: number; gradeId?: string }) =>
    apiClient.get('/reports/monthly', { params }).then((r) => r.data.data),
  getDetailedMonthlyReport: (params?: { year?: number; month?: number; gradeId?: string; subjectId?: string; fromDate?: string; toDate?: string }) =>
    apiClient.get('/reports/monthly-detailed', { params }).then((r) => r.data.data),
  getStudentAcademicReport: (studentId?: string, params?: { year?: number; month?: number; subjectId?: string }) =>
    apiClient.get(studentId ? `/reports/student/${studentId}` : '/reports/student', { params }).then((r) => r.data.data),
  updateStudentStatus: (id: string, payload: { isActive?: boolean; accountStatus?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' }) =>
    apiClient.patch(`/users/students/${id}/status`, payload).then((r) => r.data.data),
  promoteStudents: (payload: { studentIds: string[]; toGradeId: string; academicYearId?: string; notes?: string }) =>
    apiClient.post('/users/students/promote', payload).then((r) => r.data.data),
  getStudentSubjects: (studentId: string) =>
    apiClient.get(`/users/students/${studentId}/subjects`).then((r) => r.data.data),
  setStudentSubjects: (studentId: string, subjectIds: string[]) =>
    apiClient.put(`/users/students/${studentId}/subjects`, { subjectIds }).then((r) => r.data.data),
  createSubject: (payload: { code: string; nameEn: string; nameTa: string; descriptionEn?: string; descriptionTa?: string; icon?: string }) =>
    apiClient.post('/academics/subjects', payload).then((r) => r.data.data),
  getFaqs: () => apiClient.get('/support/faqs').then((r) => r.data.data),
  getTickets: () => apiClient.get('/support/tickets').then((r) => r.data.data),
  createTicket: (payload: { subject: string; message: string }) => apiClient.post('/support/tickets', payload).then((r) => r.data.data),
  replyTicket: (id: string, payload: { status: string; adminReply?: string }) =>
    apiClient.patch(`/support/tickets/${id}`, payload).then((r) => r.data.data),
  getAuditLogs: (page = 1) => apiClient.get('/audit-logs', { params: { page } }).then((r) => r.data),
  getInstitutionSettings: () => apiClient.get('/settings/institution').then((r) => r.data.data),
  updateInstitutionSettings: (payload: Record<string, unknown>) =>
    apiClient.patch('/settings/institution', payload).then((r) => r.data.data),
  updateUserLanguage: (preferredLanguage: 'EN' | 'TA') =>
    apiClient.patch('/settings/preferences', { preferredLanguage }).then((r) => r.data.data),
  listStudents: (params?: {
    gradeId?: string;
    subjectId?: string;
    accountStatus?: string;
    academicYearId?: string;
    q?: string;
  }) => apiClient.get('/users/students', { params }).then((r) => r.data.data),
  getStudentById: (id: string) => apiClient.get(`/users/students/${id}`).then((r) => r.data.data),
  createStudent: (payload: Record<string, unknown>) => apiClient.post('/users/students', payload).then((r) => r.data.data),
  updateStudent: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/users/students/${id}`, payload).then((r) => r.data.data),
  listTeachers: (params?: {
    gradeId?: string;
    subjectId?: string;
    employmentStatus?: string;
    accountStatus?: string;
    q?: string;
  }) => apiClient.get('/users/teachers', { params }).then((r) => r.data.data),
  getTeacherById: (id: string) => apiClient.get(`/users/teachers/${id}`).then((r) => r.data.data),
  createTeacher: (payload: Record<string, unknown>) => apiClient.post('/users/teachers', payload).then((r) => r.data.data),
  updateTeacher: (id: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/users/teachers/${id}`, payload).then((r) => r.data.data),
  assignTeacher: (teacherId: string, assignments: Array<{ gradeId: string; subjectId: string }>) =>
    apiClient.put(`/users/teachers/${teacherId}/assignments`, { assignments }).then((r) => r.data.data),
};

export const adminUsersApi = {
  listRegistrations: (params?: {
    category?: 'ALL' | 'STUDENTS' | 'TEACHERS' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED';
    tab?: 'ALL' | 'STUDENTS' | 'TEACHERS' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED';
    role?: 'STUDENT' | 'TEACHER';
    q?: string;
    gradeId?: string;
    subjectId?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const query = params
      ? {
          ...params,
          category: params.category ?? params.tab,
        }
      : undefined;
    return apiClient.get('/users/registrations', { params: query }).then((r) => r.data.data);
  },
  getRegistrationDetail: (applicationId: string) =>
    apiClient.get(`/users/registrations/${applicationId}`).then((r) => r.data.data),
  approveRegistration: (applicationId: string, comment?: string) =>
    apiClient.post(`/users/registrations/${applicationId}/approve`, { comment }).then((r) => r.data.data),
  rejectRegistration: (
    applicationId: string,
    payload: { reason: string; fieldsToCorrect?: string[]; actionType?: 'REJECT' | 'REQUEST_CORRECTION' },
  ) => apiClient.post(`/users/registrations/${applicationId}/reject`, payload).then((r) => r.data.data),
  requestCorrection: (applicationId: string, payload: { reason: string; fieldsToCorrect?: string[] }) =>
    apiClient
      .post(`/users/registrations/${applicationId}/reject`, {
        ...payload,
        actionType: 'REQUEST_CORRECTION',
      })
      .then((r) => r.data.data),
  listBlockedEmails: (activeOnly?: boolean) =>
    apiClient
      .get('/users/email-blocks', { params: activeOnly != null ? { activeOnly } : undefined })
      .then((r) => r.data.data),
  blockEmail: (payload: { email: string; reason: string }) =>
    apiClient.post('/users/email-blocks', payload).then((r) => r.data.data),
  unblockEmail: (id: string, reason?: string) =>
    apiClient.post(`/users/email-blocks/${id}/unblock`, { reason }).then((r) => r.data.data),
  changeUserAccountStatus: (
    userId: string,
    payload: { status: 'ACTIVE' | 'INACTIVE' | 'DEACTIVATED' | 'SUSPENDED' | 'BLOCKED'; reason?: string },
  ) => apiClient.patch(`/users/${userId}/account-status`, payload).then((r) => r.data.data),
  listChangeRequests: (status?: string) =>
    apiClient
      .get('/users/change-requests', { params: status ? { status } : undefined })
      .then((r) => r.data.data),
  decideChangeRequest: (
    id: string,
    payload: { decision: 'APPROVED' | 'REJECTED'; reviewComment?: string },
  ) => apiClient.post(`/users/change-requests/${id}/decision`, payload).then((r) => r.data.data),
  getUserAuditHistory: (userId: string) =>
    apiClient.get(`/users/${userId}/audit-history`).then((r) => r.data.data),
};
