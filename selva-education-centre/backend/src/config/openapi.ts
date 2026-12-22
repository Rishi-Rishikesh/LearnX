import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

extendZodWithOpenApi(z);

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();

  const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'JWT access token returned by POST /api/v1/auth/login',
  });

  const PaginationMetaSchema = registry.register(
    'PaginationMeta',
    z.object({
      page: z.number().int().min(1),
      limit: z.number().int().min(1),
      total: z.number().int().min(0),
      totalPages: z.number().int().min(0),
    }),
  );

  const ErrorEnvelopeSchema = registry.register(
    'ApiErrorResponse',
    z.object({
      success: z.literal(false),
      error: z.object({
        code: z.string(),
        message: z.string(),
        details: z.unknown().optional(),
        requestId: z.string().optional(),
      }),
    }),
  );

  const SuccessEnvelopeSchema = z.object({
    success: z.literal(true),
    data: z.unknown(),
    meta: PaginationMetaSchema.optional(),
  });

  const errorResponses = {
    400: { description: 'Validation error', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    403: { description: 'Forbidden', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    404: { description: 'Not found', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    409: { description: 'Conflict', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    413: { description: 'Payload too large', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    422: { description: 'Unprocessable entity', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    429: { description: 'Rate limit exceeded', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    500: { description: 'Internal server error', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
  };

  const paginationQuery = z.object({
    page: z.string().optional().openapi({ example: '1', description: 'Page number (1-indexed)' }),
    limit: z.string().optional().openapi({ example: '20', description: 'Items per page' }),
  });

  const ok = (description = 'Success') => ({
    200: { description, content: { 'application/json': { schema: SuccessEnvelopeSchema } } },
    ...errorResponses,
  });

  const created = (description = 'Created') => ({
    201: { description, content: { 'application/json': { schema: SuccessEnvelopeSchema } } },
    ...errorResponses,
  });

  const secure = [{ [bearerAuth.name]: [] }];

  // Health
  registry.registerPath({
    method: 'get',
    path: '/api/v1/health',
    tags: ['Health'],
    summary: 'Liveness check',
    responses: {
      200: { description: 'Service is running', content: { 'application/json': { schema: SuccessEnvelopeSchema } } },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/health/ready',
    tags: ['Health'],
    summary: 'Readiness check (verifies MySQL connection)',
    responses: {
      200: { description: 'Service and DB are ready', content: { 'application/json': { schema: SuccessEnvelopeSchema } } },
      503: { description: 'Database unavailable', content: { 'application/json': { schema: ErrorEnvelopeSchema } } },
    },
  });

  // Auth
  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/login',
    tags: ['Auth'],
    summary: 'Login with username/email and password',
    request: {
      body: {
        content: {
          'application/json': {
            schema: z.object({
              identifier: z.string().min(1),
              password: z.string().min(1),
              deviceInfo: z.string().optional(),
            }),
          },
        },
      },
    },
    responses: ok('Tokens and user profile'),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/refresh',
    tags: ['Auth'],
    summary: 'Rotate refresh token and issue new access token',
    responses: ok('Refreshed tokens'),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout',
    tags: ['Auth'],
    summary: 'Revoke refresh token',
    security: secure,
    responses: ok('Logged out'),
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/me',
    tags: ['Auth'],
    summary: 'Get authenticated user profile',
    security: secure,
    responses: ok(),
  });

  // Users
  registry.registerPath({
    method: 'get',
    path: '/api/v1/users/students',
    tags: ['Users'],
    summary: 'List students (Admin / Teacher)',
    security: secure,
    request: { query: paginationQuery },
    responses: ok(),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/users/students',
    tags: ['Users'],
    summary: 'Register a student (Admin)',
    security: secure,
    responses: created(),
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/users/teachers',
    tags: ['Users'],
    summary: 'List teachers (Admin)',
    security: secure,
    request: { query: paginationQuery },
    responses: ok(),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/users/teachers',
    tags: ['Users'],
    summary: 'Create a teacher (Admin)',
    security: secure,
    responses: created(),
  });

  // Academics
  registry.registerPath({
    method: 'get',
    path: '/api/v1/academics/grades',
    tags: ['Academics'],
    summary: 'List grades',
    security: secure,
    responses: ok(),
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/academics/subjects',
    tags: ['Academics'],
    summary: 'List subjects',
    security: secure,
    responses: ok(),
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/academics/topics',
    tags: ['Academics'],
    summary: 'List topics',
    security: secure,
    responses: ok(),
  });

  // Content
  registry.registerPath({
    method: 'get',
    path: '/api/v1/content',
    tags: ['Content'],
    summary: 'List learning materials',
    security: secure,
    request: { query: paginationQuery },
    responses: ok(),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/content',
    tags: ['Content'],
    summary: 'Create learning material (Teacher / Admin)',
    security: secure,
    responses: created(),
  });

  // Assignments
  registry.registerPath({
    method: 'get',
    path: '/api/v1/assignments',
    tags: ['Assignments'],
    summary: 'List assignments',
    security: secure,
    request: { query: paginationQuery },
    responses: ok(),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/assignments',
    tags: ['Assignments'],
    summary: 'Create assignment (Teacher / Admin)',
    security: secure,
    responses: created(),
  });

  // Exams & Question Bank
  registry.registerPath({
    method: 'get',
    path: '/api/v1/exams/questions',
    tags: ['Exams'],
    summary: 'List question bank entries',
    security: secure,
    request: { query: paginationQuery },
    responses: ok(),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/exams/questions',
    tags: ['Exams'],
    summary: 'Create a question manually (Teacher / Admin)',
    security: secure,
    responses: created(),
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/exams',
    tags: ['Exams'],
    summary: 'List examinations',
    security: secure,
    request: { query: paginationQuery },
    responses: ok(),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/exams',
    tags: ['Exams'],
    summary: 'Create an examination (Teacher / Admin)',
    security: secure,
    responses: created(),
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/exams/{id}/start',
    tags: ['Exams'],
    summary: 'Start an examination attempt (Student)',
    security: secure,
    responses: created(),
  });

  // Operations modules
  const opsEndpoints: Array<{ method: 'get' | 'post' | 'put' | 'patch' | 'delete'; path: string; tag: string; summary: string }> = [
    { method: 'get', path: '/api/v1/student/dashboard', tag: 'Reports', summary: 'Student dashboard summary' },
    { method: 'get', path: '/api/v1/progress/student/{studentId}', tag: 'Reports', summary: 'Student progress summary' },
    { method: 'get', path: '/api/v1/attendance', tag: 'Attendance', summary: 'List attendance records' },
    { method: 'post', path: '/api/v1/attendance/bulk', tag: 'Attendance', summary: 'Record bulk attendance' },
    { method: 'get', path: '/api/v1/timetable', tag: 'Timetable', summary: 'List timetable entries' },
    { method: 'post', path: '/api/v1/timetable', tag: 'Timetable', summary: 'Create timetable entry (Admin)' },
    { method: 'patch', path: '/api/v1/timetable/{id}', tag: 'Timetable', summary: 'Update/reschedule timetable entry with clash check (Admin)' },
    { method: 'post', path: '/api/v1/timetable/{id}/cancel', tag: 'Timetable', summary: 'Cancel timetable entry and notify registered students & teacher (Admin)' },
    { method: 'delete', path: '/api/v1/timetable/{id}', tag: 'Timetable', summary: 'Deactivate timetable entry (Admin)' },
    { method: 'get', path: '/api/v1/fees', tag: 'Fees', summary: 'List fee records' },
    { method: 'post', path: '/api/v1/fees', tag: 'Fees', summary: 'Create fee record (Admin)' },
    { method: 'patch', path: '/api/v1/fees/{id}', tag: 'Fees', summary: 'Update fee record (Admin)' },
    { method: 'get', path: '/api/v1/calendar', tag: 'Calendar', summary: 'List calendar events' },
    { method: 'post', path: '/api/v1/calendar', tag: 'Calendar', summary: 'Create calendar event (Admin)' },
    { method: 'delete', path: '/api/v1/calendar/{id}', tag: 'Calendar', summary: 'Delete calendar event (Admin)' },
    { method: 'get', path: '/api/v1/announcements', tag: 'Announcements', summary: 'List announcements' },
    { method: 'post', path: '/api/v1/announcements', tag: 'Announcements', summary: 'Create announcement' },
    { method: 'post', path: '/api/v1/notifications/device-token', tag: 'Notifications', summary: 'Register Expo or FCM device push token' },
    { method: 'delete', path: '/api/v1/notifications/device-token', tag: 'Notifications', summary: 'Unregister device push token' },
    { method: 'get', path: '/api/v1/notifications', tag: 'Notifications', summary: 'List user notifications with priority colour metadata' },
    { method: 'get', path: '/api/v1/notifications/unread-count', tag: 'Notifications', summary: 'Unread notification count with priority breakdown' },
    { method: 'patch', path: '/api/v1/notifications/{id}/read', tag: 'Notifications', summary: 'Mark notification as read' },
    { method: 'patch', path: '/api/v1/notifications/read-all', tag: 'Notifications', summary: 'Mark all notifications as read' },
    { method: 'delete', path: '/api/v1/notifications/{id}', tag: 'Notifications', summary: 'Delete a notification' },
    { method: 'post', path: '/api/v1/notifications/broadcast', tag: 'Notifications', summary: 'Broadcast prioritized notification (Admin / assigned Teacher)' },
    { method: 'get', path: '/api/v1/reports/monthly', tag: 'Reports', summary: 'Monthly academic report' },
    { method: 'get', path: '/api/v1/support/faqs', tag: 'Support', summary: 'List published FAQs' },
    { method: 'get', path: '/api/v1/support/tickets', tag: 'Support', summary: 'List support tickets' },
    { method: 'post', path: '/api/v1/support/tickets', tag: 'Support', summary: 'Create support ticket' },
    { method: 'patch', path: '/api/v1/support/tickets/{id}', tag: 'Support', summary: 'Reply/update support ticket (Admin)' },
    { method: 'get', path: '/api/v1/audit-logs', tag: 'Audit', summary: 'List audit logs (Admin)' },
    { method: 'get', path: '/api/v1/settings/institution', tag: 'Settings', summary: 'Get institution settings' },
    { method: 'patch', path: '/api/v1/settings/institution', tag: 'Settings', summary: 'Update institution settings (Admin)' },
    { method: 'patch', path: '/api/v1/settings/preferences', tag: 'Settings', summary: 'Update user language preference' },
    { method: 'get', path: '/api/v1/settings/notification-preferences', tag: 'Settings', summary: 'Get notification preferences' },
    { method: 'patch', path: '/api/v1/settings/notification-preferences', tag: 'Settings', summary: 'Update notification preferences' },
    { method: 'get', path: '/api/v1/academics/years', tag: 'Academics', summary: 'List academic years and terms' },
    { method: 'post', path: '/api/v1/academics/years', tag: 'Academics', summary: 'Create academic year (Admin)' },
    { method: 'post', path: '/api/v1/academics/years/{yearId}/terms', tag: 'Academics', summary: 'Create academic term (Admin)' },
    { method: 'get', path: '/api/v1/fees/categories', tag: 'Fees', summary: 'List fee categories' },
    { method: 'post', path: '/api/v1/fees/categories', tag: 'Fees', summary: 'Create fee category (Admin)' },
    { method: 'post', path: '/api/v1/fees/{id}/payments', tag: 'Fees', summary: 'Record offline fee payment (Admin)' },
    { method: 'get', path: '/api/v1/fees/{id}/receipt', tag: 'Fees', summary: 'Get fee receipt and balance' },
    { method: 'get', path: '/api/v1/reports/fees/monthly', tag: 'Reports', summary: 'Monthly fee collection report (Admin)' },
    { method: 'get', path: '/api/v1/users/students/{id}/subjects', tag: 'Users', summary: 'List registered subjects for a student' },
    { method: 'put', path: '/api/v1/users/students/{id}/subjects', tag: 'Users', summary: 'Replace registered subjects for a student (Admin)' },
    { method: 'put', path: '/api/v1/academics/grades/{gradeId}/subjects', tag: 'Academics', summary: 'Assign offered subjects to a grade (Admin)' },
    { method: 'get', path: '/api/v1/academics/modules', tag: 'Academics', summary: 'List learning modules scoped by role/subject registration' },
    { method: 'post', path: '/api/v1/academics/modules', tag: 'Academics', summary: 'Create learning module (Teacher / Admin)' },
    { method: 'patch', path: '/api/v1/academics/modules/{id}', tag: 'Academics', summary: 'Update learning module (Teacher / Admin)' },
    { method: 'delete', path: '/api/v1/academics/modules/{id}', tag: 'Academics', summary: 'Deactivate learning module (Teacher / Admin)' },
    { method: 'get', path: '/api/v1/academics/learning-tree', tag: 'Academics', summary: 'Nested Subject -> Grade -> Module -> Topic -> Material tree' },
    { method: 'get', path: '/api/v1/content/search', tag: 'Content', summary: 'Cross-hierarchy search across subjects, modules, topics & materials' },
    { method: 'patch', path: '/api/v1/content/{id}/publish', tag: 'Content', summary: 'Publish or unpublish an approved learning material' },
    { method: 'post', path: '/api/v1/files/upload-init', tag: 'Files', summary: 'Initiate single or multipart upload (Cloudflare R2 or local)' },
    { method: 'post', path: '/api/v1/files/multipart/{sessionId}/part-url', tag: 'Files', summary: 'Presign batch of multipart upload part URLs' },
    { method: 'get', path: '/api/v1/files/multipart/{sessionId}/status', tag: 'Files', summary: 'Check multipart upload status and uploaded parts' },
    { method: 'post', path: '/api/v1/files/multipart/{sessionId}/complete', tag: 'Files', summary: 'Complete multipart upload and persist StoredObject metadata' },
    { method: 'delete', path: '/api/v1/files/multipart/{sessionId}/abort', tag: 'Files', summary: 'Abort an in-progress multipart upload' },
    { method: 'post', path: '/api/v1/files/multipart/cleanup-expired', tag: 'Files', summary: 'Abort expired incomplete multipart uploads (Admin)' },
    { method: 'get', path: '/api/v1/files/{objectId}/signed-url', tag: 'Files', summary: 'Issue short-lived authorized download URL' },
    { method: 'post', path: '/api/v1/content/{id}/files/attach', tag: 'Content', summary: 'Attach an uploaded StoredObject to a learning material' },
    { method: 'get', path: '/api/v1/assessments', tag: 'Assessments', summary: 'Unified student/teacher/admin feed combining MCQ quizzes, assignments & exams' },
    { method: 'get', path: '/api/v1/exams/quizzes', tag: 'Exams', summary: 'List published MCQ quizzes (PRACTICE_TEST)' },
    { method: 'patch', path: '/api/v1/exams/questions/{id}', tag: 'Exams', summary: 'Update a question bank entry (Teacher / Admin)' },
    { method: 'delete', path: '/api/v1/exams/questions/{id}', tag: 'Exams', summary: 'Deactivate a question bank entry (Teacher / Admin)' },
    { method: 'patch', path: '/api/v1/exams/{id}/publish-results', tag: 'Exams', summary: 'Publish or hold examination results (Teacher / Admin)' },
    { method: 'patch', path: '/api/v1/assignments/{id}', tag: 'Assignments', summary: 'Update assignment details or publish status (Teacher / Admin)' },
    { method: 'delete', path: '/api/v1/assignments/{id}', tag: 'Assignments', summary: 'Delete assignment without submissions (Teacher / Admin)' },
    { method: 'patch', path: '/api/v1/assignments/{id}/attachment', tag: 'Assignments', summary: 'Attach/replace StoredObject attachment on an assignment' },
    { method: 'get', path: '/api/v1/assignments/{id}/attachment', tag: 'Assignments', summary: 'Download or get signed URL for assignment attachment' },
  ];

  for (const ep of opsEndpoints) {
    registry.registerPath({
      method: ep.method,
      path: ep.path,
      tags: [ep.tag],
      summary: ep.summary,
      security: secure,
      responses: ep.method === 'post' ? created() : ok(),
    });
  }

  const generator = new OpenApiGeneratorV3(registry.definitions);
  return generator.generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Selva Education Centre API',
      version: '1.0.0',
      description: 'REST API documentation for the Selva Education Centre Android application.',
    },
    servers: [{ url: '/', description: 'Current server' }],
    tags: [
      { name: 'Health' },
      { name: 'Auth' },
      { name: 'Users' },
      { name: 'Academics' },
      { name: 'Content' },
      { name: 'Files', description: 'Cloudflare R2 large-file uploads, multipart sessions & signed downloads' },
      { name: 'Assessments', description: 'Unified feed combining MCQ quizzes, assignments & examinations' },
      { name: 'Assignments' },
      { name: 'Exams' },
      { name: 'Imports', description: 'Document import and non-AI MCQ extraction (upcoming Phase 5)' },
      { name: 'Attendance' },
      { name: 'Timetable' },
      { name: 'Fees' },
      { name: 'Calendar' },
      { name: 'Announcements' },
      { name: 'Notifications' },
      { name: 'Reports' },
      { name: 'Support' },
      { name: 'Audit' },
      { name: 'Settings' },
    ],
  });
}
