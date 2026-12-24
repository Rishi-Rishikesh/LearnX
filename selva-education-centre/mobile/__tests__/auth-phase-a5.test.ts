import { adminUsersApi, profileApi } from '../src/api/endpoints';
import { resolveNotificationNavigationTarget } from '../src/utils/notificationDeepLink';
import { apiClient } from '../src/api/client';

jest.mock('../src/api/client', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedClient = apiClient as jest.Mocked<typeof apiClient>;

describe('Phase A5 — Admin Registration Management, Profile Change Requests & Deep Links', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('resolveNotificationNavigationTarget', () => {
    it('routes RegistrationApplication notifications to AdminApplicationDetail with applicationId', () => {
      const target = resolveNotificationNavigationTarget({
        referenceType: 'RegistrationApplication',
        referenceId: 'app-123',
        type: 'REGISTRATION',
      });
      expect(target).toEqual({
        screen: 'AdminApplicationDetail',
        params: { applicationId: 'app-123' },
        actionLabel: 'View Application',
      });
    });

    it('routes ProfileChangeRequest notifications to AdminUsers requests tab', () => {
      const target = resolveNotificationNavigationTarget({
        referenceType: 'ProfileChangeRequest',
        referenceId: 'req-456',
        type: 'APPROVAL',
      });
      expect(target).toEqual({
        screen: 'AdminUsers',
        params: { initialTab: 'requests' },
        actionLabel: 'Review Change Request',
      });
    });

    it('routes UserAccountChange / ACCOUNT_UPDATE notifications to Profile', () => {
      expect(
        resolveNotificationNavigationTarget({
          referenceType: 'UserAccountChange',
          referenceId: 'user-7',
          type: 'ACCOUNT_UPDATE',
        }),
      ).toEqual({
        screen: 'Profile',
        actionLabel: 'View Changes',
      });
    });
  });

  describe('adminUsersApi contracts', () => {
    it('calls listRegistrations, approveRegistration, rejectRegistration, and email blocking endpoints', async () => {
      mockedClient.get.mockResolvedValue({ data: { data: { items: [], counts: {} } } } as any);
      mockedClient.post.mockResolvedValue({ data: { data: { ok: true } } } as any);
      mockedClient.patch.mockResolvedValue({ data: { data: { status: 'SUSPENDED' } } } as any);

      await adminUsersApi.listRegistrations({ category: 'PENDING', role: 'STUDENT', q: 'kaviya' });
      expect(mockedClient.get).toHaveBeenCalledWith('/users/registrations', {
        params: { category: 'PENDING', role: 'STUDENT', q: 'kaviya' },
      });

      await adminUsersApi.approveRegistration('app-1', 'Verified');
      expect(mockedClient.post).toHaveBeenCalledWith('/users/registrations/app-1/approve', {
        comment: 'Verified',
      });

      await adminUsersApi.requestCorrection('app-2', {
        reason: 'Please fix school name',
        fieldsToCorrect: ['schoolName'],
      });
      expect(mockedClient.post).toHaveBeenCalledWith('/users/registrations/app-2/reject', {
        reason: 'Please fix school name',
        fieldsToCorrect: ['schoolName'],
        actionType: 'REQUEST_CORRECTION',
      });

      await adminUsersApi.rejectRegistration('app-2', {
        reason: 'Incomplete school details',
        fieldsToCorrect: ['schoolName'],
      });
      expect(mockedClient.post).toHaveBeenCalledWith('/users/registrations/app-2/reject', {
        reason: 'Incomplete school details',
        fieldsToCorrect: ['schoolName'],
      });

      await adminUsersApi.blockEmail({ email: 'spam@example.com', reason: 'Duplicate' });
      expect(mockedClient.post).toHaveBeenCalledWith('/users/email-blocks', {
        email: 'spam@example.com',
        reason: 'Duplicate',
      });

      await adminUsersApi.unblockEmail('blk-1', 'Resolved');
      expect(mockedClient.post).toHaveBeenCalledWith('/users/email-blocks/blk-1/unblock', {
        reason: 'Resolved',
      });

      await adminUsersApi.changeUserAccountStatus('user-9', { status: 'SUSPENDED', reason: 'Policy' });
      expect(mockedClient.patch).toHaveBeenCalledWith('/users/user-9/account-status', {
        status: 'SUSPENDED',
        reason: 'Policy',
      });
    });
  });

  describe('profileApi change requests', () => {
    it('submits and lists formal grade/subject change requests', async () => {
      mockedClient.post.mockResolvedValue({ data: { data: { id: 'cr-1', status: 'PENDING' } } } as any);
      mockedClient.get.mockResolvedValue({ data: { data: [{ id: 'cr-1', status: 'PENDING' }] } } as any);

      await profileApi.submitChangeRequest({
        requestType: 'SUBJECT_CHANGE',
        requestedData: { summary: 'Add Chemistry' },
        reason: 'Enrolled in Chemistry class',
      });
      expect(mockedClient.post).toHaveBeenCalledWith('/profile/me/change-requests', {
        requestType: 'SUBJECT_CHANGE',
        requestedData: { summary: 'Add Chemistry' },
        reason: 'Enrolled in Chemistry class',
      });

      await profileApi.listChangeRequests();
      expect(mockedClient.get).toHaveBeenCalledWith('/profile/me/change-requests');
    });
  });
});
