import { createUniqueChannelName, supabase } from '../config/supabase';
import { MemoryItem } from '../types';
import { uploadMediaFile } from './mediaStorageService';
import { sendExpoPushNotification } from './notificationService';

interface MemoryRow {
  id: string;
  couple_id: string;
  title: string;
  caption: string;
  memory_date: string;
  image_url: string;
  created_by: string;
  author_name: string;
  created_at: number;
}

function mapMemoryRow(row: MemoryRow): MemoryItem {
  return {
    id: row.id,
    coupleId: row.couple_id,
    title: row.title,
    caption: row.caption ?? '',
    memoryDate: row.memory_date,
    imageUrl: row.image_url,
    createdBy: row.created_by,
    authorName: row.author_name,
    createdAt: Number(row.created_at),
  };
}

export function subscribeToMemories(
  coupleId: string,
  onChange: (items: MemoryItem[]) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('memories')
      .select('*')
      .eq('couple_id', coupleId)
      .order('memory_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(120);

    if (!active) return;
    if (error || !data) {
      onChange([]);
      return;
    }

    onChange((data as MemoryRow[]).map(mapMemoryRow));
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`memories-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'memories',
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

export async function createMemory(
  coupleId: string,
  payload: {
    title: string;
    caption: string;
    memoryDate: string;
    localUri: string;
    createdBy: string;
    authorName: string;
  },
  partnerPushToken?: string | null
): Promise<void> {
  const { url } = await uploadMediaFile({
    localUri: payload.localUri,
    folder: 'memories',
    ownerId: coupleId,
    contentType: 'image/jpeg',
    extension: 'jpg',
    compressImage: true,
    maxWidth: 1440,
  });

  const createdAt = Date.now();
  const { error } = await supabase.from('memories').insert({
    couple_id: coupleId,
    title: payload.title.trim(),
    caption: payload.caption.trim(),
    memory_date: payload.memoryDate.trim(),
    image_url: url,
    created_by: payload.createdBy,
    author_name: payload.authorName,
    created_at: createdAt,
  });

  if (error) {
    throw error;
  }

  await sendExpoPushNotification(
    partnerPushToken,
    `Kenangan Baru dari ${payload.authorName || 'Pasanganmu'} 📸`,
    payload.title.trim() || 'Menambahkan foto kenangan baru',
    { screen: 'Bareng', eventKey: `memory:${payload.createdBy}:${createdAt}` }
  );
}

export async function deleteMemory(
  coupleId: string,
  memoryId: string
): Promise<void> {
  const { error } = await supabase
    .from('memories')
    .delete()
    .eq('id', memoryId)
    .eq('couple_id', coupleId);

  if (error) {
    throw error;
  }
}
