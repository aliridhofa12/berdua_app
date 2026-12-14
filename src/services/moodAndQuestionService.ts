import { createUniqueChannelName, supabase } from '../config/supabase';
import {
  DailyAnswerDoc,
  DailyAnswerItem,
  DailyQuestion,
  MoodEntry,
} from '../types';
import { sendExpoPushNotification } from './notificationService';

interface MoodRow {
  couple_id: string;
  uid: string;
  emoji: string;
  label: string;
  note: string;
  updated_at: number;
}

interface DailyAnswerRow {
  couple_id: string;
  date_key: string;
  uid: string;
  question_id: string;
  question_text: string;
  answer_text: string;
  answered_at: number;
}

export async function setMyMood(
  coupleId: string,
  uid: string,
  emoji: string,
  label: string,
  note: string,
  partnerPushToken?: string | null,
  senderName?: string
): Promise<void> {
  const cleanNote = note.trim();
  const updatedAt = Date.now();
  const { error } = await supabase.from('moods').upsert(
    {
      couple_id: coupleId,
      uid,
      emoji,
      label,
      note: cleanNote,
      updated_at: updatedAt,
    },
    { onConflict: 'couple_id,uid' }
  );

  if (error) {
    throw error;
  }

  await sendExpoPushNotification(
    partnerPushToken,
    `${senderName || 'Pasanganmu'} update mood ${emoji}`,
    cleanNote ? `${label}: "${cleanNote}"` : `Sedang merasa ${label}`,
    { screen: 'Beranda', eventKey: `mood:${uid}:${updatedAt}` }
  );
}

export function subscribeToMoods(
  coupleId: string,
  onChange: (moods: Record<string, MoodEntry>) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('moods')
      .select('*')
      .eq('couple_id', coupleId);

    if (!active) return;
    if (error || !data) {
      onChange({});
      return;
    }

    const map: Record<string, MoodEntry> = {};
    (data as MoodRow[]).forEach((row) => {
      map[row.uid] = {
        uid: row.uid,
        emoji: row.emoji,
        label: row.label,
        note: row.note ?? '',
        updatedAt: Number(row.updated_at),
      };
    });
    onChange(map);
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`moods-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'moods',
        filter: `couple_id=eq.${coupleId}`,
      },
      () => {
        fetchLatest();
      }
    )
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

export function subscribeToDailyAnswer(
  coupleId: string,
  dateKey: string,
  onChange: (data: DailyAnswerDoc | null) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('daily_answers')
      .select('*')
      .eq('couple_id', coupleId)
      .eq('date_key', dateKey);

    if (!active) return;
    if (error || !data || data.length === 0) {
      onChange(null);
      return;
    }

    const rows = data as DailyAnswerRow[];
    const answers: Record<string, DailyAnswerItem> = {};
    rows.forEach((row) => {
      answers[row.uid] = {
        text: row.answer_text,
        answeredAt: Number(row.answered_at),
      };
    });

    onChange({
      dateKey,
      questionId: rows[0].question_id,
      questionText: rows[0].question_text,
      answers,
    });
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`daily-answers-${coupleId}-${dateKey}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'daily_answers',
        filter: `couple_id=eq.${coupleId}`,
      },
      () => {
        fetchLatest();
      }
    )
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

export async function submitDailyAnswer(
  coupleId: string,
  dateKey: string,
  question: DailyQuestion,
  uid: string,
  answerText: string,
  partnerPushToken?: string | null,
  senderName?: string
): Promise<void> {
  const clean = answerText.trim();
  if (!clean) {
    return;
  }

  const answeredAt = Date.now();
  const { error } = await supabase.from('daily_answers').upsert(
    {
      couple_id: coupleId,
      date_key: dateKey,
      uid,
      question_id: question.id,
      question_text: question.text,
      answer_text: clean,
      answered_at: answeredAt,
    },
    { onConflict: 'couple_id,date_key,uid' }
  );

  if (error) {
    throw error;
  }

  await sendExpoPushNotification(
    partnerPushToken,
    `${senderName || 'Pasanganmu'} menjawab Pertanyaan Harian 💬`,
    'Buka Beranda untuk melihat jawabannya!',
    { screen: 'Beranda', eventKey: `daily:${uid}:${answeredAt}` }
  );
}

/**
 * Mengambil riwayat Pertanyaan Harian dan jawaban pasangan yang pernah diisi,
 * dikelompokkan per tanggal terbaru terlebih dahulu.
 */
export async function fetchDailyAnswerHistory(
  coupleId: string,
  limitRows: number = 200
): Promise<DailyAnswerDoc[]> {
  const { data, error } = await supabase
    .from('daily_answers')
    .select('*')
    .eq('couple_id', coupleId)
    .order('date_key', { ascending: false })
    .order('answered_at', { ascending: false })
    .limit(limitRows);

  if (error || !data) {
    throw error ?? new Error('Gagal memuat arsip pertanyaan harian.');
  }

  const byDate = new Map<string, DailyAnswerDoc>();
  for (const row of data as DailyAnswerRow[]) {
    const existing = byDate.get(row.date_key);
    const answerItem: DailyAnswerItem = {
      text: row.answer_text,
      answeredAt: Number(row.answered_at),
    };

    if (!existing) {
      byDate.set(row.date_key, {
        dateKey: row.date_key,
        questionId: row.question_id,
        questionText: row.question_text,
        answers: { [row.uid]: answerItem },
      });
    } else {
      existing.answers[row.uid] = answerItem;
    }
  }

  return Array.from(byDate.values());
}
