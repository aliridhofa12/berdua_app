import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { ImportantEvent } from '../types';
import { DEFAULT_NOTIFICATION_CHANNEL_ID } from './notificationService';

const REMINDERS_ENABLED_KEY = '@berdua/reminders_enabled';
const SCHEDULED_REMINDER_IDS_KEY = '@berdua/scheduled_reminder_ids';

interface UpcomingTarget {
  title: string;
  occurrenceDate: Date;
}

interface ScheduledCandidate {
  triggerDate: Date;
  title: string;
  body: string;
}

export async function getEventRemindersEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(REMINDERS_ENABLED_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export async function setEventRemindersEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(
    REMINDERS_ENABLED_KEY,
    enabled ? 'true' : 'false'
  ).catch(() => {});
  if (!enabled) {
    await cancelExistingReminders();
  }
}

async function cancelExistingReminders(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(SCHEDULED_REMINDER_IDS_KEY);
    if (raw) {
      const ids = JSON.parse(raw) as unknown;
      if (Array.isArray(ids)) {
        await Promise.all(
          ids
            .filter((id): id is string => typeof id === 'string')
            .map((id) =>
              Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
            )
        );
      }
    }
  } catch {
    // Abaikan kegagalan pembatalan
  } finally {
    await AsyncStorage.removeItem(SCHEDULED_REMINDER_IDS_KEY).catch(() => {});
  }
}

function parseDateParts(dateKey: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function getNextOccurrenceDate(
  dateKey: string,
  recurringYearly: boolean,
  now: Date
): Date | null {
  const parts = parseDateParts(dateKey);
  if (!parts) return null;

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!recurringYearly) {
    const target = new Date(parts.y, parts.m - 1, parts.d, 9, 0, 0, 0);
    return target >= todayStart ? target : null;
  }

  let candidate = new Date(now.getFullYear(), parts.m - 1, parts.d, 9, 0, 0, 0);
  if (candidate < todayStart) {
    candidate = new Date(
      now.getFullYear() + 1,
      parts.m - 1,
      parts.d,
      9,
      0,
      0,
      0
    );
  }
  return candidate;
}

/**
 * Menjadwalkan notifikasi lokal otomatis pukul 09:00 pagi untuk H-7, H-1, dan Hari-H
 * dari setiap tanggal penting & anniversary pasangan.
 */
export async function syncEventReminders(
  events: ImportantEvent[],
  anniversaryDate?: string | null
): Promise<void> {
  await cancelExistingReminders();

  const enabled = await getEventRemindersEnabled();
  if (!enabled) {
    return;
  }

  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      return;
    }
  } catch {
    return;
  }

  const now = new Date();
  const targets: UpcomingTarget[] = [];

  if (anniversaryDate) {
    const occ = getNextOccurrenceDate(anniversaryDate, true, now);
    if (occ) {
      targets.push({ title: 'Anniversary Berdua ❤️', occurrenceDate: occ });
    }
  }

  for (const ev of events) {
    const occ = getNextOccurrenceDate(ev.date, ev.recurringYearly, now);
    if (occ) {
      targets.push({ title: ev.title, occurrenceDate: occ });
    }
  }

  const candidates: ScheduledCandidate[] = [];
  const offsets: Array<{ daysBefore: number; prefix: string; bodyPrefix: string }> = [
    {
      daysBefore: 7,
      prefix: '7 Hari Lagi 📅',
      bodyPrefix: 'Siap-siap! Seminggu lagi menuju',
    },
    {
      daysBefore: 1,
      prefix: 'Besok! ⏰',
      bodyPrefix: 'Jangan lupa, besok adalah',
    },
    {
      daysBefore: 0,
      prefix: 'Hari Ini! 🎉',
      bodyPrefix: 'Selamat merayakan hari spesial:',
    },
  ];

  const oneYearAhead = now.getTime() + 365 * 24 * 60 * 60 * 1000;

  for (const target of targets) {
    for (const off of offsets) {
      const triggerDate = new Date(target.occurrenceDate);
      triggerDate.setDate(triggerDate.getDate() - off.daysBefore);
      triggerDate.setHours(9, 0, 0, 0);

      const ms = triggerDate.getTime();
      if (ms > Date.now() + 60_000 && ms <= oneYearAhead) {
        candidates.push({
          triggerDate,
          title: `${off.prefix} — ${target.title}`,
          body: `${off.bodyPrefix} ${target.title}.`,
        });
      }
    }
  }

  candidates.sort(
    (a, b) => a.triggerDate.getTime() - b.triggerDate.getTime()
  );

  const scheduledIds: string[] = [];
  for (const item of candidates.slice(0, 30)) {
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: item.title,
          body: item.body,
          sound: 'default',
          color: '#E85D75',
          data: { screen: 'Bareng' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.triggerDate,
          ...(Platform.OS === 'android'
            ? { channelId: DEFAULT_NOTIFICATION_CHANNEL_ID }
            : {}),
        },
      });
      scheduledIds.push(id);
    } catch {
      // Abaikan jika OS membatasi jadwal
    }
  }

  if (scheduledIds.length > 0) {
    await AsyncStorage.setItem(
      SCHEDULED_REMINDER_IDS_KEY,
      JSON.stringify(scheduledIds)
    ).catch(() => {});
  }
}
