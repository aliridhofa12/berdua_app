import { RealtimeChannel } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { createUniqueChannelName, supabase } from '../config/supabase';

export const DEFAULT_NOTIFICATION_CHANNEL_ID = 'berdua-default';
const SEEN_KEY_TTL_MS = 60_000;

export type PushPermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface PushRegistrationResult {
  token: string | null;
  permissionStatus: PushPermissionStatus;
  errorMessage: string | null;
}

interface RealtimeNotificationOptions {
  coupleId: string;
  myUid: string;
  getPartnerName: () => string;
  hasRemotePushToken: () => boolean;
}

let activeRouteName: string | null = null;
const seenNotificationKeys = new Map<string, number>();

let activeSignalChannel: RealtimeChannel | null = null;
let activeSignalCoupleId: string | null = null;

function pruneSeenKeys(now: number = Date.now()): void {
  for (const [key, expiresAt] of seenNotificationKeys.entries()) {
    if (expiresAt <= now) {
      seenNotificationKeys.delete(key);
    }
  }
}

function hasSeenNotificationKey(eventKey: string): boolean {
  const now = Date.now();
  pruneSeenKeys(now);
  const expiresAt = seenNotificationKeys.get(eventKey);
  return typeof expiresAt === 'number' && expiresAt > now;
}

function markNotificationKeySeen(eventKey: string): void {
  const now = Date.now();
  pruneSeenKeys(now);
  seenNotificationKeys.set(eventKey, now + SEEN_KEY_TTL_MS);
}

/**
 * Mencatat nama rute tab yang sedang aktif agar notifikasi chat tidak muncul
 * saat pengguna sudah membuka layar Chat secara aktif.
 */
export function setActiveNotificationRoute(routeName: string | null): void {
  activeRouteName = routeName;
}

function getStringField(
  record: Record<string, unknown> | undefined,
  key: string
): string | null {
  const value = record?.[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

try {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      const screen = getStringField(data, 'screen');
      const eventKey = getStringField(data, 'eventKey');

      if (
        screen === 'Chat' &&
        activeRouteName === 'Chat' &&
        AppState.currentState === 'active'
      ) {
        if (eventKey) {
          markNotificationKeySeen(eventKey);
        }
        return {
          shouldShowBanner: false,
          shouldShowList: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
        };
      }

      if (eventKey && hasSeenNotificationKey(eventKey)) {
        return {
          shouldShowBanner: false,
          shouldShowList: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
        };
      }

      if (eventKey) {
        markNotificationKeySeen(eventKey);
      }

      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        priority: Notifications.AndroidNotificationPriority.HIGH,
      };
    },
  });
} catch {
  // Hindari crash saat inisialisasi modul notifikasi di startup
}

function normalizePermissionStatus(status: string): PushPermissionStatus {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }

  await Notifications.setNotificationChannelAsync(
    DEFAULT_NOTIFICATION_CHANNEL_ID,
    {
      name: 'Notifikasi Berdua',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#E85D75',
    }
  );
}

/**
 * Mendaftarkan channel notifikasi Android, meminta izin, dan mengambil Expo Push Token
 * lengkap dengan detail status izin maupun pesan diagnostik.
 */
export async function registerForPushNotificationsDetailedAsync(): Promise<PushRegistrationResult> {
  try {
    await ensureAndroidNotificationChannel();

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let permissionStatus = normalizePermissionStatus(existingStatus);

    if (permissionStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      permissionStatus = normalizePermissionStatus(status);
    }

    if (!Device.isDevice) {
      return {
        token: null,
        permissionStatus,
        errorMessage: 'Membutuhkan perangkat fisik.',
      };
    }

    if (permissionStatus !== 'granted') {
      return {
        token: null,
        permissionStatus,
        errorMessage: 'Izin notifikasi belum diaktifkan.',
      };
    }

    const projectId =
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
        ?.eas?.projectId ||
      Constants.easConfig?.projectId;

    if (!projectId) {
      return {
        token: null,
        permissionStatus,
        errorMessage: 'EAS Project ID belum diatur.',
      };
    }

    try {
      const tokenResponse = await Notifications.getExpoPushTokenAsync({
        projectId,
      });
      return {
        token: tokenResponse.data ?? null,
        permissionStatus,
        errorMessage: null,
      };
    } catch (err) {
      return {
        token: null,
        permissionStatus,
        errorMessage:
          err instanceof Error && err.message
            ? err.message
            : 'Konfigurasi FCM (google-services.json) belum aktif.',
      };
    }
  } catch (err) {
    return {
      token: null,
      permissionStatus: 'undetermined',
      errorMessage:
        err instanceof Error && err.message
          ? err.message
          : 'Gagal menyiapkan notifikasi perangkat.',
    };
  }
}

/**
 * Mendaftarkan channel notifikasi Android dan mengambil Expo Push Token (jika tersedia).
 * Mengembalikan null secara aman di emulator atau jika FCM belum diatur.
 */
export async function registerForPushNotificationsAsync(): Promise<
  string | null
> {
  const result = await registerForPushNotificationsDetailedAsync();
  return result.token;
}

/**
 * Menampilkan notifikasi lokal segera (digunakan oleh listener Supabase Realtime dan uji coba).
 */
export async function presentLocalNotificationAsync(
  title: string,
  body: string,
  data?: Record<string, string>
): Promise<boolean> {
  try {
    await ensureAndroidNotificationChannel();

    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      return false;
    }

    if (
      data?.screen === 'Chat' &&
      activeRouteName === 'Chat' &&
      AppState.currentState === 'active'
    ) {
      return false;
    }

    if (data?.eventKey && hasSeenNotificationKey(data.eventKey)) {
      return false;
    }

    // Catatan penting: jangan menandai eventKey sebelum scheduleNotificationAsync,
    // karena setNotificationHandler juga memeriksa eventKey saat notifikasi tampil di foreground.
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        color: '#E85D75',
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: data ?? {},
      },
      trigger:
        Platform.OS === 'android'
          ? { channelId: DEFAULT_NOTIFICATION_CHANNEL_ID }
          : null,
    });
    return true;
  } catch {
    return false;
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
        priority: 'high',
        title,
        body,
        channelId: DEFAULT_NOTIFICATION_CHANNEL_ID,
        data: data ?? {},
      }),
    });
  } catch {
    // Best-effort notification: kegagalan jaringan tidak boleh memblokir aksi utama
  }
}

/**
 * Mengirim sinyal "Kangen" melalui broadcast realtime (untuk aplikasi aktif/background)
 * sekaligus lewat Expo Push Notification (untuk HP pasangan meski aplikasi ditutup).
 */
export async function sendMissYouNotification(
  coupleId: string,
  senderId: string,
  senderName: string,
  partnerPushToken?: string | null
): Promise<void> {
  const sentAt = Date.now();
  const safeSenderName = senderName.trim() || 'Pasanganmu';
  const eventKey = `kangen:${senderId}:${sentAt}`;

  if (activeSignalChannel && activeSignalCoupleId === coupleId) {
    try {
      await activeSignalChannel.send({
        type: 'broadcast',
        event: 'miss_you',
        payload: {
          senderId,
          senderName: safeSenderName,
          sentAt,
        },
      });
    } catch {
      // Abaikan jika broadcast gagal; push notification tetap dikirim
    }
  }

  await sendExpoPushNotification(
    partnerPushToken,
    `Kangen dari ${safeSenderName} ❤️`,
    'Pasanganmu baru saja mengirim sinyal kangen buatmu!',
    { screen: 'Beranda', eventKey }
  );
}

/**
 * Mengirim notifikasi tiba atau berangkat dari Tempat Tersimpan melalui broadcast realtime
 * sekaligus Expo Push Notification ke HP pasangan.
 */
export async function sendPlaceTransitionNotification(
  coupleId: string,
  senderId: string,
  senderName: string,
  placeName: string,
  placeEmoji: string,
  transition: 'enter' | 'exit',
  partnerPushToken?: string | null
): Promise<void> {
  const sentAt = Date.now();
  const safeSenderName = senderName.trim() || 'Pasanganmu';
  const safePlace = placeName.trim() || 'Tempat Tersimpan';
  const emoji = placeEmoji || '📍';
  const eventKey = `place:${senderId}:${transition}:${safePlace}:${Math.floor(sentAt / 60_000)}`;

  const title =
    transition === 'enter'
      ? `${safeSenderName} tiba di ${safePlace} ${emoji}`
      : `${safeSenderName} berangkat dari ${safePlace} ${emoji}`;
  const body =
    transition === 'enter'
      ? `Pasanganmu baru saja memasuki area ${safePlace}.`
      : `Pasanganmu baru saja meninggalkan area ${safePlace}.`;

  if (activeSignalChannel && activeSignalCoupleId === coupleId) {
    try {
      await activeSignalChannel.send({
        type: 'broadcast',
        event: 'place_transition',
        payload: {
          senderId,
          senderName: safeSenderName,
          placeName: safePlace,
          placeEmoji: emoji,
          transition,
          sentAt,
        },
      });
    } catch {
      // Abaikan jika broadcast gagal
    }
  }

  await sendExpoPushNotification(partnerPushToken, title, body, {
    screen: 'Peta',
    eventKey,
  });
}

/**
 * Mengirim notifikasi peringatan baterai lemah (≤ 15%) ke HP pasangan.
 */
export async function sendLowBatteryNotification(
  coupleId: string,
  senderId: string,
  senderName: string,
  batteryLevel: number,
  partnerPushToken?: string | null
): Promise<void> {
  const sentAt = Date.now();
  const safeSenderName = senderName.trim() || 'Pasanganmu';
  const roundedLevel = Math.max(1, Math.round(batteryLevel));
  const eventKey = `lowbat:${senderId}:${Math.floor(sentAt / 600_000)}`;

  const title = `Baterai HP ${safeSenderName} tinggal ${roundedLevel}% 🔋`;
  const body = `Ingatkan ${safeSenderName} untuk segera charge HP ya!`;

  if (activeSignalChannel && activeSignalCoupleId === coupleId) {
    try {
      await activeSignalChannel.send({
        type: 'broadcast',
        event: 'low_battery',
        payload: {
          senderId,
          senderName: safeSenderName,
          batteryLevel: roundedLevel,
          sentAt,
        },
      });
    } catch {
      // Abaikan jika broadcast gagal
    }
  }

  await sendExpoPushNotification(partnerPushToken, title, body, {
    screen: 'Peta',
    eventKey,
  });
}

/**
 * Menjalankan listener global Supabase Realtime untuk memunculkan notifikasi lokal
 * atas aktivitas pasangan (chat, mood, pertanyaan harian, catatan, bucket list, kalender, kangen).
 */
export function subscribeToCoupleRealtimeNotifications(
  options: RealtimeNotificationOptions
): () => void {
  const { coupleId, myUid, getPartnerName, hasRemotePushToken } = options;

  const shouldSkipLocalInBackground = () =>
    AppState.currentState !== 'active' && hasRemotePushToken();

  const dbChannel = supabase
    .channel(createUniqueChannelName(`notif-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `couple_id=eq.${coupleId}`,
      },
      (payload) => {
        const row = payload.new as Record<string, unknown> | undefined;
        if (!row) return;
        const senderId = String(row.sender_id ?? '');
        if (!senderId || senderId === myUid || shouldSkipLocalInBackground()) {
          return;
        }
        const type = String(row.type ?? 'text');
        const text = String(row.text ?? '').trim();
        const createdAt = String(row.created_at ?? Date.now());
        const body =
          type === 'image'
            ? text
              ? `📷 ${text}`
              : '📷 Mengirim foto untukmu'
            : type === 'audio'
              ? '🎤 Mengirim pesan suara'
              : text || 'Mengirim pesan baru';

        void presentLocalNotificationAsync(getPartnerName(), body, {
          screen: 'Chat',
          eventKey: `msg:${senderId}:${createdAt}`,
        });
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'moods',
        filter: `couple_id=eq.${coupleId}`,
      },
      (payload) => {
        if (payload.eventType === 'DELETE') return;
        const row = payload.new as Record<string, unknown> | undefined;
        if (!row) return;
        const uid = String(row.uid ?? '');
        if (!uid || uid === myUid || shouldSkipLocalInBackground()) {
          return;
        }
        const emoji = String(row.emoji ?? '💛');
        const label = String(row.label ?? 'Mood baru');
        const note = String(row.note ?? '').trim();
        const updatedAt = String(row.updated_at ?? Date.now());

        void presentLocalNotificationAsync(
          `${getPartnerName()} update mood ${emoji}`,
          note ? `${label}: "${note}"` : `Sedang merasa ${label}`,
          {
            screen: 'Beranda',
            eventKey: `mood:${uid}:${updatedAt}`,
          }
        );
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'daily_answers',
        filter: `couple_id=eq.${coupleId}`,
      },
      (payload) => {
        if (payload.eventType === 'DELETE') return;
        const row = payload.new as Record<string, unknown> | undefined;
        if (!row) return;
        const uid = String(row.uid ?? '');
        if (!uid || uid === myUid || shouldSkipLocalInBackground()) {
          return;
        }
        const answeredAt = String(row.answered_at ?? Date.now());

        void presentLocalNotificationAsync(
          `${getPartnerName()} menjawab Pertanyaan Harian 💬`,
          'Buka Beranda untuk melihat jawabannya!',
          {
            screen: 'Beranda',
            eventKey: `daily:${uid}:${answeredAt}`,
          }
        );
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notes',
        filter: `couple_id=eq.${coupleId}`,
      },
      (payload) => {
        const row = payload.new as Record<string, unknown> | undefined;
        if (!row) return;
        const authorId = String(row.author_id ?? '');
        if (!authorId || authorId === myUid || shouldSkipLocalInBackground()) {
          return;
        }
        const title = String(row.title ?? '').trim();
        const createdAt = String(row.created_at ?? Date.now());

        void presentLocalNotificationAsync(
          `Catatan Baru dari ${getPartnerName()} 📝`,
          title || 'Menambahkan catatan bareng baru',
          {
            screen: 'Bareng',
            eventKey: `note:${authorId}:${createdAt}`,
          }
        );
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'bucket_items',
        filter: `couple_id=eq.${coupleId}`,
      },
      (payload) => {
        const row = payload.new as Record<string, unknown> | undefined;
        if (!row) return;
        const createdBy = String(row.created_by ?? '');
        if (
          !createdBy ||
          createdBy === myUid ||
          shouldSkipLocalInBackground()
        ) {
          return;
        }
        const title = String(row.title ?? '').trim();
        const createdAt = String(row.created_at ?? Date.now());

        void presentLocalNotificationAsync(
          'Bucket List Baru ✨',
          title
            ? `${getPartnerName()} menambahkan "${title}"`
            : `${getPartnerName()} menambahkan rencana baru`,
          {
            screen: 'Bareng',
            eventKey: `bucket:${createdBy}:${createdAt}`,
          }
        );
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'events',
        filter: `couple_id=eq.${coupleId}`,
      },
      (payload) => {
        const row = payload.new as Record<string, unknown> | undefined;
        if (!row) return;
        const createdBy = String(row.created_by ?? '');
        if (
          !createdBy ||
          createdBy === myUid ||
          shouldSkipLocalInBackground()
        ) {
          return;
        }
        const title = String(row.title ?? '').trim();
        const createdAt = String(row.created_at ?? Date.now());

        void presentLocalNotificationAsync(
          'Tanggal Penting Baru 📅',
          title
            ? `${getPartnerName()} menambahkan "${title}"`
            : `${getPartnerName()} menambahkan tanggal penting baru`,
          {
            screen: 'Bareng',
            eventKey: `event:${createdBy}:${createdAt}`,
          }
        );
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'memories',
        filter: `couple_id=eq.${coupleId}`,
      },
      (payload) => {
        const row = payload.new as Record<string, unknown> | undefined;
        if (!row) return;
        const createdBy = String(row.created_by ?? '');
        if (
          !createdBy ||
          createdBy === myUid ||
          shouldSkipLocalInBackground()
        ) {
          return;
        }
        const title = String(row.title ?? '').trim();
        const createdAt = String(row.created_at ?? Date.now());

        void presentLocalNotificationAsync(
          `Kenangan Baru dari ${getPartnerName()} 📸`,
          title || 'Menambahkan foto ke Album Kenangan',
          {
            screen: 'Bareng',
            eventKey: `memory:${createdBy}:${createdAt}`,
          }
        );
      }
    )
    .subscribe();

  const signalChannel = supabase
    .channel(`couple-signals-${coupleId}`)
    .on('broadcast', { event: 'miss_you' }, ({ payload }) => {
      const data = payload as
        | { senderId?: string; senderName?: string; sentAt?: number }
        | undefined;
      if (!data?.senderId || data.senderId === myUid) {
        return;
      }
      if (shouldSkipLocalInBackground()) {
        return;
      }
      const senderName = data.senderName?.trim() || getPartnerName();
      const sentAt = data.sentAt ?? Date.now();
      void presentLocalNotificationAsync(
        `Kangen dari ${senderName} ❤️`,
        'Pasanganmu baru saja mengirim sinyal kangen buatmu!',
        {
          screen: 'Beranda',
          eventKey: `kangen:${data.senderId}:${sentAt}`,
        }
      );
    })
    .on('broadcast', { event: 'place_transition' }, ({ payload }) => {
      const data = payload as
        | {
            senderId?: string;
            senderName?: string;
            placeName?: string;
            placeEmoji?: string;
            transition?: 'enter' | 'exit';
            sentAt?: number;
          }
        | undefined;
      if (!data?.senderId || data.senderId === myUid || shouldSkipLocalInBackground()) {
        return;
      }
      const senderName = data.senderName?.trim() || getPartnerName();
      const placeName = data.placeName?.trim() || 'Tempat Tersimpan';
      const placeEmoji = data.placeEmoji || '📍';
      const transition = data.transition === 'exit' ? 'exit' : 'enter';
      const sentAt = data.sentAt ?? Date.now();
      const title =
        transition === 'enter'
          ? `${senderName} tiba di ${placeName} ${placeEmoji}`
          : `${senderName} berangkat dari ${placeName} ${placeEmoji}`;
      const body =
        transition === 'enter'
          ? `Pasanganmu baru saja memasuki area ${placeName}.`
          : `Pasanganmu baru saja meninggalkan area ${placeName}.`;

      void presentLocalNotificationAsync(title, body, {
        screen: 'Peta',
        eventKey: `place:${data.senderId}:${transition}:${placeName}:${Math.floor(sentAt / 60_000)}`,
      });
    })
    .on('broadcast', { event: 'low_battery' }, ({ payload }) => {
      const data = payload as
        | {
            senderId?: string;
            senderName?: string;
            batteryLevel?: number;
            sentAt?: number;
          }
        | undefined;
      if (!data?.senderId || data.senderId === myUid || shouldSkipLocalInBackground()) {
        return;
      }
      const senderName = data.senderName?.trim() || getPartnerName();
      const batteryLevel = data.batteryLevel ?? 15;
      const sentAt = data.sentAt ?? Date.now();

      void presentLocalNotificationAsync(
        `Baterai HP ${senderName} tinggal ${batteryLevel}% 🔋`,
        `Ingatkan ${senderName} untuk segera charge HP ya!`,
        {
          screen: 'Peta',
          eventKey: `lowbat:${data.senderId}:${Math.floor(sentAt / 600_000)}`,
        }
      );
    })
    .subscribe();

  activeSignalChannel = signalChannel;
  activeSignalCoupleId = coupleId;

  return () => {
    if (activeSignalChannel === signalChannel) {
      activeSignalChannel = null;
      activeSignalCoupleId = null;
    }
    supabase.removeChannel(dbChannel);
    supabase.removeChannel(signalChannel);
  };
}
