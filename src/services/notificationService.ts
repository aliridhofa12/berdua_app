import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} catch {
  // Hindari crash saat inisialisasi modul notifikasi di startup
}

/**
 * Mendaftarkan channel notifikasi Android dan mengambil Expo Push Token (jika tersedia).
 * Mengembalikan null secara aman di emulator atau jika EAS Project ID belum diatur.
 */
export async function registerForPushNotificationsAsync(): Promise<
  string | null
> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('berdua-default', {
        name: 'Notifikasi Berdua',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#E85D75',
      });
    }

    if (!Device.isDevice) {
      return null;
    }

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId =
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
        ?.eas?.projectId ||
      Constants.easConfig?.projectId;

    if (!projectId) {
      // Tanpa EAS Project ID pada dev build, token tidak dapat diambil; lewati tanpa crash.
      return null;
    }

    const tokenResponse = await Notifications.getExpoPushTokenAsync({
      projectId,
    });
    return tokenResponse.data ?? null;
  } catch {
    return null;
  }
}

/**
 * Mengirim push notification ringan lewat Expo Push API (best-effort).
 */
export async function sendExpoPushNotification(
  toToken: string | null | undefined,
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<void> {
  if (!toToken || !toToken.startsWith('ExponentPushToken[')) {
    return;
  }

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: toToken,
        sound: 'default',
        title,
        body,
        channelId: 'berdua-default',
        data: data ?? {},
      }),
    });
  } catch {
    // Best-effort notification: kegagalan jaringan tidak boleh memblokir aksi utama
  }
}
