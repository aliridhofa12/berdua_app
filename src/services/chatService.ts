import { createUniqueChannelName, supabase } from '../config/supabase';
import { ChatMessage, ChatMessageType } from '../types';
import { sendExpoPushNotification } from './notificationService';

interface MessageRow {
  id: string;
  couple_id: string;
  sender_id: string;
  type: ChatMessageType;
  text: string;
  image_url: string | null;
  read_by: string[];
  created_at: number;
}

function mapMessageRow(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    type: row.type,
    text: row.text ?? '',
    imageUrl: row.image_url ?? null,
    readBy: Array.isArray(row.read_by) ? row.read_by : [],
    createdAt: Number(row.created_at),
  };
}

export function subscribeToMessages(
  coupleId: string,
  onChange: (messages: ChatMessage[]) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('couple_id', coupleId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (!active) return;
    if (error || !data) {
      onChange([]);
      return;
    }
    onChange((data as MessageRow[]).map(mapMessageRow));
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`messages-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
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

export async function sendTextMessage(
  coupleId: string,
  senderId: string,
  text: string,
  partnerPushToken?: string | null,
  senderName?: string
): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText) {
    return;
  }

  const createdAt = Date.now();
  const { error } = await supabase.from('messages').insert({
    couple_id: coupleId,
    sender_id: senderId,
    type: 'text',
    text: cleanText,
    image_url: null,
    read_by: [senderId],
    created_at: createdAt,
  });

  if (error) {
    throw error;
  }

  await sendExpoPushNotification(
    partnerPushToken,
    senderName || 'Pesan Baru ❤️',
    cleanText,
    { screen: 'Chat', eventKey: `msg:${senderId}:${createdAt}` }
  );
}

export async function uploadChatImage(
  coupleId: string,
  localUri: string
): Promise<string> {
  const response = await fetch(localUri);
  const arrayBuffer = await response.arrayBuffer();
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const filePath = `${coupleId}/${Date.now()}_${randomSuffix}.jpg`;

  const { error } = await supabase.storage
    .from('chat-photos')
    .upload(filePath, arrayBuffer, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (error) {
    throw error;
  }

  const { data } = supabase.storage.from('chat-photos').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function sendImageMessage(
  coupleId: string,
  senderId: string,
  localUri: string,
  caption: string = '',
  partnerPushToken?: string | null,
  senderName?: string
): Promise<void> {
  const imageUrl = await uploadChatImage(coupleId, localUri);
  const createdAt = Date.now();

  const { error } = await supabase.from('messages').insert({
    couple_id: coupleId,
    sender_id: senderId,
    type: 'image',
    text: caption.trim(),
    image_url: imageUrl,
    read_by: [senderId],
    created_at: createdAt,
  });

  if (error) {
    throw error;
  }

  await sendExpoPushNotification(
    partnerPushToken,
    senderName || 'Foto Baru 📷',
    caption.trim() || 'Mengirim foto untukmu',
    { screen: 'Chat', eventKey: `msg:${senderId}:${createdAt}` }
  );
}

export async function markMessagesAsRead(
  coupleId: string,
  myUid: string,
  messages: ChatMessage[]
): Promise<void> {
  const hasUnread = messages.some(
    (msg) => msg.senderId !== myUid && !msg.readBy?.includes(myUid)
  );
  if (!hasUnread) {
    return;
  }

  await supabase.rpc('mark_messages_read', {
    target_couple_id: coupleId,
  });
}
