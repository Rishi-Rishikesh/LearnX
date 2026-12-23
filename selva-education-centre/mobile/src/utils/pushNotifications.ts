import { Platform } from 'react-native';
import Constants from 'expo-constants';
import type * as NotificationsTypes from 'expo-notifications';
import { operationsApi } from '../api/endpoints';
import {
  NotificationNavTarget,
  resolveNotificationNavigationTarget,
} from './notificationDeepLink';

let registeredPushToken: string | null = null;
let lastHandledNotificationId: string | null = null;
let cachedNotificationsModule: typeof NotificationsTypes | null | undefined;
let notificationHandlerConfigured = false;

function isRunningInExpoGo(): boolean {
  return (
    (Constants.executionEnvironment as string | undefined) === 'storeClient' ||
    (Constants.appOwnership as string | null | undefined) === 'expo'
  );
}

function getNotificationsModule(): typeof NotificationsTypes | null {
  if (isRunningInExpoGo()) return null;
  if (cachedNotificationsModule !== undefined) return cachedNotificationsModule;

  try {
    // Lazy-require so Expo Go never loads expo-notifications and emits SDK 53+ remote-push warnings.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-notifications') as typeof NotificationsTypes;
    if (!notificationHandlerConfigured && typeof mod.setNotificationHandler === 'function') {
      mod.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: true,
          shouldSetBadge: true,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
      notificationHandlerConfigured = true;
    }
    cachedNotificationsModule = mod;
    return mod;
  } catch {
    cachedNotificationsModule = null;
    return null;
  }
}

export async function registerExpoPushToken(): Promise<string | null> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return null;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('selva-default', {
        name: 'Selva Education Centre',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#009688',
      });
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }
    if (finalStatus !== 'granted') return null;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
    const tokenRes = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    const token = tokenRes?.data;
    if (!token) return null;

    await operationsApi.registerDeviceToken(token, {
      tokenType: 'EXPO',
      platform: Platform.OS,
      deviceName: Constants.deviceName ?? undefined,
    });
    registeredPushToken = token;
    return token;
  } catch {
    // Gracefully skip on emulators without push support.
    return null;
  }
}

export async function unregisterExpoPushToken(): Promise<void> {
  if (!registeredPushToken) return;
  const token = registeredPushToken;
  registeredPushToken = null;
  try {
    await operationsApi.removeDeviceToken(token);
  } catch {
    // Ignore network failures during sign-out.
  }
}

function handleNotificationResponse(
  response: NotificationsTypes.NotificationResponse | null | undefined,
  onTarget: (target: NotificationNavTarget) => void,
): void {
  const req = response?.notification?.request;
  const identifier = req?.identifier;
  if (!identifier || identifier === lastHandledNotificationId) return;

  const rawData = (req?.content?.data ?? {}) as Record<string, unknown>;
  const target = resolveNotificationNavigationTarget({
    referenceType: typeof rawData.referenceType === 'string' ? rawData.referenceType : null,
    referenceId: typeof rawData.referenceId === 'string' ? rawData.referenceId : null,
    type: typeof rawData.type === 'string' ? rawData.type : null,
  });
  if (!target) return;

  lastHandledNotificationId = identifier;
  onTarget(target);
}

export function subscribeToNotificationTaps(
  onTarget: (target: NotificationNavTarget) => void,
): () => void {
  const Notifications = getNotificationsModule();
  if (!Notifications) return () => {};

  let active = true;
  let subscription: { remove: () => void } | null = null;

  try {
    if (typeof Notifications.addNotificationResponseReceivedListener === 'function') {
      subscription = Notifications.addNotificationResponseReceivedListener((response) => {
        if (!active) return;
        handleNotificationResponse(response, onTarget);
      });
    }
    if (typeof Notifications.getLastNotificationResponseAsync === 'function') {
      Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (!active) return;
          handleNotificationResponse(response, onTarget);
        })
        .catch(() => {
          // Ignore in non-device environments.
        });
    }
  } catch {
    // Gracefully skip if expo-notifications listeners are unavailable.
  }

  return () => {
    active = false;
    try {
      subscription?.remove();
    } catch {
      // Ignore cleanup failures.
    }
  };
}

export function __resetLastHandledNotificationForTests(): void {
  lastHandledNotificationId = null;
}
