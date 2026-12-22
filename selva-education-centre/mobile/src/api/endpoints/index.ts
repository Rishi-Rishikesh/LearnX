import { apiClient } from '../client';
import {
  Assignment,
  Examination,
  Grade,
  LearningMaterial,
  MaterialCategory,
  Subject,
  Topic,
} from '../../types/domain';

export const academicsApi = {
  getGrades: () => apiClient.get<{ data: Grade[] }>('/academics/grades').then((r) => r.data.data),
  getSubjects: () => apiClient.get<{ data: Subject[] }>('/academics/subjects').then((r) => r.data.data),
  getTopics: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient.get<{ data: Topic[] }>('/academics/topics', { params }).then((r) => r.data.data),
  createTopic: (payload: { gradeId: string; subjectId: string; titleEn: string; titleTa: string; sortOrder?: number }) =>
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
    topicId?: string;
    category?: MaterialCategory;
    q?: string;
    approvalStatus?: string;
  }) => apiClient.get<{ data: LearningMaterial[] }>('/content', { params }).then((r) => r.data.data),
  getById: (id: string) => apiClient.get<{ data: LearningMaterial }>(`/content/${id}`).then((r) => r.data.data),
  create: (payload: Record<string, unknown>) => apiClient.post('/content', payload).then((r) => r.data.data),
  submitApproval: (id: string) => apiClient.post(`/content/${id}/submit-approval`).then((r) => r.data.data),
  listPendingApprovals: () => apiClient.get('/content/approvals/pending').then((r) => r.data.data),
  decideApproval: (contentId: string, decision: 'APPROVE' | 'REJECT', rejectionReason?: string) =>
    apiClient.post(`/content/approvals/${contentId}/decision`, { decision, rejectionReason }).then((r) => r.data.data),
  listBookmarks: () => apiClient.get('/content/bookmarks/list').then((r) => r.data.data),
  addBookmark: (contentId: string) => apiClient.post(`/content/bookmarks/${contentId}`).then((r) => r.data.data),
  removeBookmark: (contentId: string) => apiClient.delete(`/content/bookmarks/${contentId}`).then((r) => r.data.data),
};

export const assignmentsApi = {
  list: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient.get<{ data: Assignment[] }>('/assignments', { params }).then((r) => r.data.data),
  create: (payload: Record<string, unknown>) => apiClient.post('/assignments', payload).then((r) => r.data.data),
  submitText: (id: string, answerText: string) =>
    apiClient.post(`/assignments/${id}/submit`, { answerText }).then((r) => r.data.data),
  listSubmissions: (id: string) => apiClient.get(`/assignments/${id}/submissions`).then((r) => r.data.data),
  gradeSubmission: (submissionId: string, marks: number, feedback?: string) =>
    apiClient.patch(`/assignments/submissions/${submissionId}/grade`, { marks, feedback }).then((r) => r.data.data),
};

export const examsApi = {
  list: (params?: { gradeId?: string; subjectId?: string }) =>
    apiClient.get<{ data: Examination[] }>('/exams', { params }).then((r) => r.data.data),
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
};

export const operationsApi = {
  getAttendance: (params?: { gradeId?: string; date?: string }) =>
    apiClient.get('/attendance', { params }).then((r) => r.data.data),
  saveBulkAttendance: (payload: { gradeId: string; date: string; records: Array<{ studentId: string; status: string; remarks?: string }> }) =>
    apiClient.post('/attendance/bulk', payload).then((r) => r.data.data),
  getTimetable: (gradeId?: string) => apiClient.get('/timetable', { params: { gradeId } }).then((r) => r.data.data),
  createTimetable: (payload: Record<string, unknown>) => apiClient.post('/timetable', payload).then((r) => r.data.data),
  getFees: (studentId?: string) => apiClient.get('/fees', { params: { studentId } }).then((r) => r.data.data),
  createFee: (payload: Record<string, unknown>) => apiClient.post('/fees', payload).then((r) => r.data.data),
  updateFee: (id: string, payload: Record<string, unknown>) => apiClient.patch(`/fees/${id}`, payload).then((r) => r.data.data),
  getCalendar: () => apiClient.get('/calendar').then((r) => r.data.data),
  createCalendarEvent: (payload: Record<string, unknown>) => apiClient.post('/calendar', payload).then((r) => r.data.data),
  getAnnouncements: () => apiClient.get('/announcements').then((r) => r.data.data),
  createAnnouncement: (payload: Record<string, unknown>) => apiClient.post('/announcements', payload).then((r) => r.data.data),
  getNotifications: () => apiClient.get('/notifications').then((r) => r.data.data),
  markNotificationRead: (id: string) => apiClient.patch(`/notifications/${id}/read`).then((r) => r.data.data),
  markAllNotificationsRead: () => apiClient.patch('/notifications/read-all').then((r) => r.data.data),
  registerDeviceToken: (fcmToken: string) => apiClient.post('/notifications/device-token', { fcmToken }).then((r) => r.data.data),
  broadcastNotification: (payload: Record<string, unknown>) => apiClient.post('/notifications/broadcast', payload).then((r) => r.data.data),
  getMonthlyReport: (params?: { year?: number; month?: number; gradeId?: string }) =>
    apiClient.get('/reports/monthly', { params }).then((r) => r.data.data),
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
  listStudents: (params?: { gradeId?: string; q?: string }) =>
    apiClient.get('/users/students', { params }).then((r) => r.data.data),
  createStudent: (payload: Record<string, unknown>) => apiClient.post('/users/students', payload).then((r) => r.data.data),
  listTeachers: () => apiClient.get('/users/teachers').then((r) => r.data.data),
  createTeacher: (payload: Record<string, unknown>) => apiClient.post('/users/teachers', payload).then((r) => r.data.data),
  assignTeacher: (teacherId: string, assignments: Array<{ gradeId: string; subjectId: string }>) =>
    apiClient.put(`/users/teachers/${teacherId}/assignments`, { assignments }).then((r) => r.data.data),
};
