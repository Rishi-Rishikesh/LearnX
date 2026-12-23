jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

const mockRemove = jest.fn();
let capturedListener: ((resp: any) => void) | null = null;
const mockGetLastResponse = jest.fn();
const mockSetNotificationHandler = jest.fn();

jest.mock('expo-notifications', () => ({
  setNotificationHandler: mockSetNotificationHandler,
  addNotificationResponseReceivedListener: jest.fn((cb: (resp: any) => void) => {
    capturedListener = cb;
    return { remove: mockRemove };
  }),
  getLastNotificationResponseAsync: () => mockGetLastResponse(),
}));

import { resolveNotificationNavigationTarget } from '../src/utils/notificationDeepLink';
import {
  __resetLastHandledNotificationForTests,
  subscribeToNotificationTaps,
} from '../src/utils/pushNotifications';

describe('Phase 5 — Notification Deep Links & Push Tap Handler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedListener = null;
    __resetLastHandledNotificationForTests();
    mockGetLastResponse.mockResolvedValue(null);
  });

  it('resolves navigation targets for learning materials, lessons, exams, assignments, timetable, and unknown types', () => {
    expect(
      resolveNotificationNavigationTarget({
        referenceType: 'LearningMaterial',
        referenceId: 'mat-42',
        type: 'MATERIAL',
      }),
    ).toEqual({
      screen: 'MaterialDetail',
      params: { materialId: 'mat-42' },
      actionLabel: 'View Learning Material',
    });

    expect(
      resolveNotificationNavigationTarget({
        referenceType: 'Lesson',
        referenceId: 'les-7',
      }),
    ).toEqual({
      screen: 'LessonDetail',
      params: { lessonId: 'les-7' },
      actionLabel: 'Open Lesson',
    });

    expect(resolveNotificationNavigationTarget({ referenceType: 'Examination' })).toEqual({
      screen: 'Exams',
      actionLabel: 'View Exams',
    });

    expect(resolveNotificationNavigationTarget({ type: 'ASSIGNMENT' })).toEqual({
      screen: 'Assignments',
      actionLabel: 'View Assignments',
    });

    expect(resolveNotificationNavigationTarget({ referenceType: 'TimetableEntry' })).toEqual({
      screen: 'Timetable',
      actionLabel: 'View Timetable',
    });

    expect(resolveNotificationNavigationTarget({ referenceType: 'LearningMaterial' })).toBeNull();
    expect(resolveNotificationNavigationTarget({ type: 'GENERAL' })).toBeNull();
  });

  it('handles live and cold-start notification taps without firing duplicates for the same notification id', async () => {
    const onTarget = jest.fn();
    const response = {
      notification: {
        request: {
          identifier: 'notif-100',
          content: {
            data: {
              type: 'MATERIAL',
              referenceType: 'LearningMaterial',
              referenceId: 'mat-100',
            },
          },
        },
      },
    };
    mockGetLastResponse.mockResolvedValue(response);

    const unsubscribe = subscribeToNotificationTaps(onTarget);
    await Promise.resolve();
    await Promise.resolve();

    expect(onTarget).toHaveBeenCalledTimes(1);
    expect(onTarget).toHaveBeenCalledWith({
      screen: 'MaterialDetail',
      params: { materialId: 'mat-100' },
      actionLabel: 'View Learning Material',
    });

    // Re-emitting the exact same notification identifier must be ignored
    capturedListener?.(response);
    expect(onTarget).toHaveBeenCalledTimes(1);

    // A new notification identifier navigates cleanly
    capturedListener?.({
      notification: {
        request: {
          identifier: 'notif-101',
          content: {
            data: {
              type: 'MATERIAL',
              referenceType: 'LearningMaterial',
              referenceId: 'mat-101',
            },
          },
        },
      },
    });
    expect(onTarget).toHaveBeenCalledTimes(2);

    unsubscribe();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it('configures notification handler with shouldShowBanner/shouldShowList and without deprecated shouldShowAlert', async () => {
    let isolatedSub: typeof subscribeToNotificationTaps | null = null;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      isolatedSub = require('../src/utils/pushNotifications').subscribeToNotificationTaps;
    });
    isolatedSub!(jest.fn())();
    expect(mockSetNotificationHandler).toHaveBeenCalledTimes(1);
    const handlerConfig = mockSetNotificationHandler.mock.calls[0][0];
    const behavior = await handlerConfig.handleNotification();
    expect(behavior).toEqual({
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    });
    expect(behavior).not.toHaveProperty('shouldShowAlert');
  });
});
