import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { operationsApi } from '../api/endpoints';

let registeredPushToken: string | null = null;

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
} catch {
  // Ignore in non-device environments (e.g., Jest tests).
}

export async function registerExpoPushToken(): Promise<string | null> {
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
    // Gracefully skip on emulators/Expo Go without EAS project ID.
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
