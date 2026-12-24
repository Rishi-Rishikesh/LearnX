import fs from 'fs';
import { cert, initializeApp, ServiceAccount } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { env } from './env';
import { logger } from './logger';

let fcmInitialized = false;

export function initFirebase(): void {
  if (fcmInitialized || !env.FCM_SERVICE_ACCOUNT_PATH) {
    return;
  }
  try {
    const raw = fs.readFileSync(env.FCM_SERVICE_ACCOUNT_PATH, 'utf-8');
    const serviceAccount = JSON.parse(raw) as ServiceAccount;
    initializeApp({
      credential: cert(serviceAccount),
    });
    fcmInitialized = true;
    logger.info('Firebase Cloud Messaging initialized');
  } catch (error) {
    logger.warn('Failed to initialize Firebase Cloud Messaging; push notifications disabled', { error });
  }
}

export async function sendFcmPush(tokens: string[], title: string, body: string, data?: Record<string, string>): Promise<void> {
  if (!fcmInitialized || tokens.length === 0) return;
  try {
    await getMessaging().sendEachForMulticast({
      tokens,
      notification: { title, body },
      data,
    });
  } catch (error) {
    logger.error('FCM multicast send failed', { error });
  }
}
