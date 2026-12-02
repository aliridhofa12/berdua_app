import { createUniqueChannelName, supabase } from '../config/supabase';
import {
  BucketCategory,
  BucketItem,
  ImportantEvent,
  SharedNote,
} from '../types';
import { sendExpoPushNotification } from './notificationService';

interface NoteRow {
  id: string;
  couple_id: string;
  title: string;
  content: string;
  color: string;
  author_id: string;
  author_name: string;
  created_at: number;
  updated_at: number;
}

interface BucketRow {
  id: string;
  couple_id: string;
  title: string;
  category: BucketCategory;
  completed: boolean;
  completed_at: number | null;
  created_by: string;
  created_at: number;
}

interface EventRow {
  id: string;
  couple_id: string;
  title: string;
  date: string;
  recurring_yearly: boolean;
  notes: string;
  created_by: string;
  created_at: number;
}

// --- CATATAN BARENG ---

export function subscribeToNotes(
  coupleId: string,
  onChange: (notes: SharedNote[]) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .eq('couple_id', coupleId)
      .order('updated_at', { ascending: false });

    if (!active) return;
    if (error || !data) {
      onChange([]);
      return;
    }

    onChange(
      (data as NoteRow[]).map((row) => ({
        id: row.id,
        title: row.title,
        content: row.content ?? '',
        color: row.color,
        authorId: row.author_id,
        authorName: row.author_name,
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
      }))
    );
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`notes-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notes',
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

export async function createNote(
  coupleId: string,
  payload: Omit<SharedNote, 'id' | 'createdAt' | 'updatedAt'>,
  partnerPushToken?: string | null
): Promise<void> {
  const now = Date.now();
  const { error } = await supabase.from('notes').insert({
    couple_id: coupleId,
    title: payload.title,
    content: payload.content,
    color: payload.color,
    author_id: payload.authorId,
    author_name: payload.authorName,
    created_at: now,
    updated_at: now,
  });

  if (error) throw error;

  await sendExpoPushNotification(
    partnerPushToken,
    `Catatan Baru dari ${payload.authorName || 'Pasanganmu'} 📝`,
    payload.title || 'Menambahkan catatan bareng baru',
    { screen: 'Bareng', eventKey: `note:${payload.authorId}:${now}` }
  );
}

export async function updateNote(
  coupleId: string,
  noteId: string,
  updates: Pick<SharedNote, 'title' | 'content' | 'color' | 'authorName'>
): Promise<void> {
  const { error } = await supabase
    .from('notes')
    .update({
      title: updates.title,
      content: updates.content,
      color: updates.color,
      author_name: updates.authorName,
      updated_at: Date.now(),
    })
    .eq('id', noteId)
    .eq('couple_id', coupleId);

  if (error) throw error;
}

export async function deleteNote(
  coupleId: string,
  noteId: string
): Promise<void> {
  const { error } = await supabase
    .from('notes')
    .delete()
    .eq('id', noteId)
    .eq('couple_id', coupleId);

  if (error) throw error;
}

// --- BUCKET LIST ---

export function subscribeToBucketList(
  coupleId: string,
  onChange: (items: BucketItem[]) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('bucket_items')
      .select('*')
      .eq('couple_id', coupleId)
      .order('created_at', { ascending: false });

    if (!active) return;
    if (error || !data) {
      onChange([]);
      return;
    }

    onChange(
      (data as BucketRow[]).map((row) => ({
        id: row.id,
        title: row.title,
        category: row.category,
        completed: Boolean(row.completed),
        completedAt: row.completed_at ? Number(row.completed_at) : null,
        createdBy: row.created_by,
        createdAt: Number(row.created_at),
      }))
    );
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`bucket-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'bucket_items',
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

export async function addBucketItem(
  coupleId: string,
  title: string,
  category: BucketCategory,
  createdBy: string,
  partnerPushToken?: string | null,
  senderName?: string
): Promise<void> {
  const cleanTitle = title.trim();
  const createdAt = Date.now();
  const { error } = await supabase.from('bucket_items').insert({
    couple_id: coupleId,
    title: cleanTitle,
    category,
    completed: false,
    completed_at: null,
    created_by: createdBy,
    created_at: createdAt,
  });

  if (error) throw error;

  await sendExpoPushNotification(
    partnerPushToken,
    'Bucket List Baru ✨',
    cleanTitle
      ? `${senderName || 'Pasanganmu'} menambahkan "${cleanTitle}"`
      : `${senderName || 'Pasanganmu'} menambahkan rencana baru`,
    { screen: 'Bareng', eventKey: `bucket:${createdBy}:${createdAt}` }
  );
}

export async function toggleBucketItem(
  coupleId: string,
  itemId: string,
  completed: boolean
): Promise<void> {
  const { error } = await supabase
    .from('bucket_items')
    .update({
      completed,
      completed_at: completed ? Date.now() : null,
    })
    .eq('id', itemId)
    .eq('couple_id', coupleId);

  if (error) throw error;
}

export async function deleteBucketItem(
  coupleId: string,
  itemId: string
): Promise<void> {
  const { error } = await supabase
    .from('bucket_items')
    .delete()
    .eq('id', itemId)
    .eq('couple_id', coupleId);

  if (error) throw error;
}

// --- KALENDER & TANGGAL PENTING ---

export function subscribeToEvents(
  coupleId: string,
  onChange: (events: ImportantEvent[]) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .eq('couple_id', coupleId)
      .order('date', { ascending: true });

    if (!active) return;
    if (error || !data) {
      onChange([]);
      return;
    }

    onChange(
      (data as EventRow[]).map((row) => ({
        id: row.id,
        title: row.title,
        date: row.date,
        recurringYearly: Boolean(row.recurring_yearly),
        notes: row.notes ?? '',
        createdBy: row.created_by,
        createdAt: Number(row.created_at),
      }))
    );
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`events-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'events',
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

export async function addEvent(
  coupleId: string,
  payload: Omit<ImportantEvent, 'id' | 'createdAt'>,
  partnerPushToken?: string | null,
  senderName?: string
): Promise<void> {
  const createdAt = Date.now();
  const { error } = await supabase.from('events').insert({
    couple_id: coupleId,
    title: payload.title,
    date: payload.date,
    recurring_yearly: payload.recurringYearly,
    notes: payload.notes,
    created_by: payload.createdBy,
    created_at: createdAt,
  });

  if (error) throw error;

  await sendExpoPushNotification(
    partnerPushToken,
    'Tanggal Penting Baru 📅',
    payload.title
      ? `${senderName || 'Pasanganmu'} menambahkan "${payload.title}"`
      : `${senderName || 'Pasanganmu'} menambahkan tanggal penting baru`,
    { screen: 'Bareng', eventKey: `event:${payload.createdBy}:${createdAt}` }
  );
}

export async function deleteEvent(
  coupleId: string,
  eventId: string
): Promise<void> {
  const { error } = await supabase
    .from('events')
    .delete()
    .eq('id', eventId)
    .eq('couple_id', coupleId);

  if (error) throw error;
}
