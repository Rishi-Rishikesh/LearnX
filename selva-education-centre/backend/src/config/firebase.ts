import fs from 'fs';
import admin from 'firebase-admin';
import { env } from './env';
import { logger } from './logger';

let fcmInitialized = false;

export function initFirebase(): void {
  if (fcmInitialized || !env.FCM_SERVICE_ACCOUNT_PATH) {
    return;
  }
  try {
    const raw = fs.readFileSync(env.FCM_SERVICE_ACCOUNT_PATH, 'utf-8');
    const serviceAccount = JSON.parse(raw) as admin.ServiceAccount;
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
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
    await admin.messaging().sendEachForMulticast({
      tokens,
      notification: { title, body },
      data,
    });
  } catch (error) {
    logger.error('FCM multicast send failed', { error });
  }
}
