import { createUniqueChannelName, supabase } from '../config/supabase';
import { ChatMessage, ChatMessageType } from '../types';
import { uploadMediaFile } from './mediaStorageService';
import { sendExpoPushNotification } from './notificationService';

interface MessageRow {
  id: string;
  couple_id: string;
  sender_id: string;
  type: ChatMessageType;
  text: string;
  image_url: string | null;
  audio_url?: string | null;
  audio_duration_ms?: number | null;
  reply_to_id?: string | null;
  reply_to_text?: string | null;
  reply_to_sender?: string | null;
  reactions?: Record<string, string[]> | null;
  read_by: string[];
  created_at: number;
}

export interface ReplyPayload {
  id: string;
  text: string;
  senderName: string;
}

export interface PartnerChatPresence {
  isOnline: boolean;
  isTyping: boolean;
}

function normalizeReactions(
  raw: Record<string, string[]> | null | undefined
): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string[]> = {};
  for (const [emoji, list] of Object.entries(raw)) {
    if (Array.isArray(list) && list.length > 0) {
      out[emoji] = list.filter((u): u is string => typeof u === 'string');
    }
  }
  return out;
}

function mapMessageRow(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    type: row.type,
    text: row.text ?? '',
    imageUrl: row.image_url ?? null,
    audioUrl: row.audio_url ?? null,
    audioDurationMs:
      typeof row.audio_duration_ms === 'number' ? row.audio_duration_ms : null,
    replyToId: row.reply_to_id ?? null,
    replyToText: row.reply_to_text ?? null,
    replyToSender: row.reply_to_sender ?? null,
    reactions: normalizeReactions(row.reactions),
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

/**
 * Menggunakan Supabase Realtime Presence untuk status Online dan "Sedang mengetik..."
 * tanpa menulis apa pun ke database.
 */
export function subscribeToChatPresence(
  coupleId: string,
  myUid: string,
  partnerUid: string,
  onPresenceChange: (presence: PartnerChatPresence) => void
): {
  setTyping: (typing: boolean) => void;
  cleanup: () => void;
} {
  let currentTyping = false;

  const channel = supabase.channel(`couple-presence-${coupleId}`, {
    config: { presence: { key: myUid } },
  });

  const syncFromState = () => {
    if (!partnerUid) {
      onPresenceChange({ isOnline: false, isTyping: false });
      return;
    }
    const state = channel.presenceState<{ typing?: boolean }>();
    const partnerEntries = state[partnerUid];
    if (!Array.isArray(partnerEntries) || partnerEntries.length === 0) {
      onPresenceChange({ isOnline: false, isTyping: false });
      return;
    }
    const isTyping = partnerEntries.some((entry) => Boolean(entry.typing));
    onPresenceChange({ isOnline: true, isTyping });
  };

  channel
    .on('presence', { event: 'sync' }, syncFromState)
    .on('presence', { event: 'join' }, syncFromState)
    .on('presence', { event: 'leave' }, syncFromState)
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void channel.track({ typing: currentTyping });
      }
    });

  return {
    setTyping: (typing: boolean) => {
      if (currentTyping === typing) return;
      currentTyping = typing;
      void channel.track({ typing });
    },
    cleanup: () => {
      supabase.removeChannel(channel);
    },
  };
}

export async function sendTextMessage(
  coupleId: string,
  senderId: string,
  text: string,
  partnerPushToken?: string | null,
  senderName?: string,
  replyTo?: ReplyPayload | null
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
    audio_url: null,
    audio_duration_ms: null,
    reply_to_id: replyTo?.id ?? null,
    reply_to_text: replyTo?.text ?? null,
    reply_to_sender: replyTo?.senderName ?? null,
    reactions: {},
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
  const { url } = await uploadMediaFile({
    localUri,
    folder: 'chat-photos',
    ownerId: coupleId,
    contentType: 'image/jpeg',
    extension: 'jpg',
    compressImage: true,
    maxWidth: 1280,
  });
  return url;
}

export async function sendImageMessage(
  coupleId: string,
  senderId: string,
  localUri: string,
  caption: string = '',
  partnerPushToken?: string | null,
  senderName?: string,
  replyTo?: ReplyPayload | null
): Promise<void> {
  const imageUrl = await uploadChatImage(coupleId, localUri);
  const createdAt = Date.now();

  const { error } = await supabase.from('messages').insert({
    couple_id: coupleId,
    sender_id: senderId,
    type: 'image',
    text: caption.trim(),
    image_url: imageUrl,
    audio_url: null,
    audio_duration_ms: null,
    reply_to_id: replyTo?.id ?? null,
    reply_to_text: replyTo?.text ?? null,
    reply_to_sender: replyTo?.senderName ?? null,
    reactions: {},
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

export async function sendAudioMessage(
  coupleId: string,
  senderId: string,
  localUri: string,
  durationMs: number,
  partnerPushToken?: string | null,
  senderName?: string,
  replyTo?: ReplyPayload | null
): Promise<void> {
  const { url } = await uploadMediaFile({
    localUri,
    folder: 'chat-audio',
    ownerId: coupleId,
    contentType: 'audio/mp4',
    extension: 'm4a',
    compressImage: false,
  });

  const createdAt = Date.now();
  const { error } = await supabase.from('messages').insert({
    couple_id: coupleId,
    sender_id: senderId,
    type: 'audio',
    text: '',
    image_url: null,
    audio_url: url,
    audio_duration_ms: Math.max(0, Math.round(durationMs)),
    reply_to_id: replyTo?.id ?? null,
    reply_to_text: replyTo?.text ?? null,
    reply_to_sender: replyTo?.senderName ?? null,
    reactions: {},
    read_by: [senderId],
    created_at: createdAt,
  });

  if (error) {
    throw error;
  }

  await sendExpoPushNotification(
    partnerPushToken,
    senderName || 'Pesan Suara 🎤',
    'Mengirim pesan suara untukmu',
    { screen: 'Chat', eventKey: `msg:${senderId}:${createdAt}` }
  );
}

export async function toggleMessageReaction(
  coupleId: string,
  messageId: string,
  myUid: string,
  emoji: string,
  currentReactions: Record<string, string[]>
): Promise<void> {
  const nextReactions: Record<string, string[]> = { ...currentReactions };
  const existing = Array.isArray(nextReactions[emoji])
    ? [...nextReactions[emoji]]
    : [];

  if (existing.includes(myUid)) {
    const filtered = existing.filter((id) => id !== myUid);
    if (filtered.length > 0) {
      nextReactions[emoji] = filtered;
    } else {
      delete nextReactions[emoji];
    }
  } else {
    nextReactions[emoji] = [...existing, myUid];
  }

  const { error } = await supabase
    .from('messages')
    .update({ reactions: nextReactions })
    .eq('id', messageId)
    .eq('couple_id', coupleId);

  if (error) {
    throw error;
  }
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
