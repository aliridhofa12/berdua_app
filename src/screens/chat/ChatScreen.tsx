import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { EmptyState } from '../../components/EmptyState';
import { PairPromptCard } from '../../components/PairPromptCard';
import { VoiceMessageBubble } from '../../components/VoiceMessageBubble';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import {
  PartnerChatPresence,
  ReplyPayload,
  markMessagesAsRead,
  sendAudioMessage,
  sendImageMessage,
  sendTextMessage,
  subscribeToChatPresence,
  subscribeToMessages,
  toggleMessageReaction,
} from '../../services/chatService';
import { radii, spacing } from '../../theme/theme';
import { ChatMessage } from '../../types';
import { formatClockTime } from '../../utils/date';
import { useResponsiveLayout } from '../../utils/responsive';

const QUICK_REACTIONS = ['❤️', '😂', '🥺', '🔥', '👍', '🙏'];

function formatDurationClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function ChatScreen() {
  const { authUser, userProfile, partnerProfile, couple } = useAuth();
  const { colors, isDark } = useAppTheme();
  const { width, insets, horizontalPadding, isWideScreen, modalSheetStyle } =
    useResponsiveLayout();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadLabel, setUploadLabel] = useState('Mengunggah foto...');
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyPayload | null>(null);
  const [actionMessage, setActionMessage] = useState<ChatMessage | null>(null);
  const [presence, setPresence] = useState<PartnerChatPresence>({
    isOnline: false,
    isTyping: false,
  });

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);
  const setTypingRef = useRef<(typing: boolean) => void>(() => {});
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const coupleId = couple?.id ?? '';
  const uid = authUser?.id ?? '';
  const partnerId = partnerProfile?.uid ?? '';
  const chatImageSize = Math.min(240, Math.round(width * 0.54));

  useEffect(() => {
    if (!coupleId) return;
    return subscribeToMessages(coupleId, setMessages);
  }, [coupleId]);

  useEffect(() => {
    if (!coupleId || !uid) return;
    const tracker = subscribeToChatPresence(
      coupleId,
      uid,
      partnerId,
      setPresence
    );
    setTypingRef.current = tracker.setTyping;
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      setTypingRef.current = () => {};
      tracker.cleanup();
    };
  }, [coupleId, uid, partnerId]);

  useFocusEffect(
    useCallback(() => {
      if (coupleId && uid && messages.length > 0) {
        markMessagesAsRead(coupleId, uid, messages).catch(() => {});
      }
    }, [coupleId, uid, messages])
  );

  const handleTextChange = (next: string) => {
    setInputText(next);
    if (!coupleId) return;
    const hasChars = next.trim().length > 0;
    setTypingRef.current(hasChars);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    if (hasChars) {
      typingTimeoutRef.current = setTimeout(() => {
        setTypingRef.current(false);
      }, 2500);
    }
  };

  const buildReplySummary = (msg: ChatMessage): ReplyPayload => {
    const senderName =
      msg.senderId === uid
        ? userProfile?.displayName ?? 'Kamu'
        : partnerProfile?.displayName ?? 'Pasangan';
    let summary = msg.text.trim();
    if (!summary) {
      if (msg.type === 'image') summary = '📷 Foto';
      else if (msg.type === 'audio') summary = '🎤 Pesan Suara';
      else summary = 'Pesan';
    }
    return {
      id: msg.id,
      text: summary,
      senderName,
    };
  };

  const handleSendText = async () => {
    if (!coupleId || !uid || !inputText.trim() || sending) return;
    const textToSend = inputText;
    const activeReply = replyTarget;
    setInputText('');
    setReplyTarget(null);
    setTypingRef.current(false);
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    setSending(true);
    try {
      await sendTextMessage(
        coupleId,
        uid,
        textToSend,
        partnerProfile?.expoPushToken,
        userProfile?.displayName,
        activeReply
      );
    } catch {
      Alert.alert('Gagal Mengirim', 'Pesan gagal dikirim. Coba lagi.');
      setInputText(textToSend);
      setReplyTarget(activeReply);
    } finally {
      setSending(false);
    }
  };

  const handlePickImage = async (fromCamera: boolean) => {
    if (!coupleId || !uid) return;

    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permission.status !== 'granted') {
      Alert.alert(
        'Izin Diperlukan',
        fromCamera
          ? 'Izinkan akses kamera untuk mengambil foto.'
          : 'Izinkan akses galeri untuk mengirim foto.'
      );
      return;
    }

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.75,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.75,
        });

    if (result.canceled || !result.assets?.length) {
      return;
    }

    const uri = result.assets[0].uri;
    const activeReply = replyTarget;
    setReplyTarget(null);
    setUploadLabel('Mengompres & mengunggah foto...');
    setUploadingMedia(true);
    try {
      await sendImageMessage(
        coupleId,
        uid,
        uri,
        '',
        partnerProfile?.expoPushToken,
        userProfile?.displayName,
        activeReply
      );
    } catch {
      Alert.alert(
        'Gagal Mengunggah Foto',
        'Pastikan storage Cloudflare R2 / Supabase Storage aktif dan koneksi internet lancar.'
      );
      setReplyTarget(activeReply);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleStartRecording = async () => {
    if (!coupleId || !uid || uploadingMedia) return;
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Izin Mikrofon Diperlukan',
          'Aktifkan izin mikrofon di pengaturan perangkat untuk mengirim pesan suara.'
        );
        return;
      }

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });

      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      Alert.alert(
        'Gagal Merekam',
        'Mikrofon tidak dapat dibuka pada perangkat saat ini.'
      );
    }
  };

  const handleCancelRecording = async () => {
    try {
      await recorder.stop();
    } catch {
      // Abaikan error stop saat batal
    } finally {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
      }).catch(() => {});
    }
  };

  const handleSendRecording = async () => {
    if (!coupleId || !uid) return;
    const durationMs = recorderState.durationMillis;
    try {
      await recorder.stop();
    } catch {
      Alert.alert('Gagal Menyimpan Rekaman', 'Coba rekam ulang pesan suaramu.');
      return;
    } finally {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
      }).catch(() => {});
    }

    const uri = recorder.uri;
    if (!uri || durationMs < 400) {
      Alert.alert('Terlalu Singkat', 'Tahan atau rekam minimal 1 detik ya.');
      return;
    }

    const activeReply = replyTarget;
    setReplyTarget(null);
    setUploadLabel('Mengirim pesan suara...');
    setUploadingMedia(true);
    try {
      await sendAudioMessage(
        coupleId,
        uid,
        uri,
        durationMs,
        partnerProfile?.expoPushToken,
        userProfile?.displayName,
        activeReply
      );
    } catch {
      Alert.alert(
        'Gagal Mengirim Suara',
        'Pastikan storage media mendukung audio dan script SQL terbaru sudah dijalankan.'
      );
      setReplyTarget(activeReply);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleToggleReaction = async (msg: ChatMessage, emoji: string) => {
    if (!coupleId || !uid) return;
    setActionMessage(null);
    try {
      await toggleMessageReaction(
        coupleId,
        msg.id,
        uid,
        emoji,
        msg.reactions ?? {}
      );
    } catch {
      Alert.alert(
        'Gagal Memberi Reaksi',
        'Pastikan kolom reactions sudah ditambahkan lewat SQL terbaru di Supabase.'
      );
    }
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isMine = item.senderId === uid;
    const isReadByPartner = Boolean(
      partnerId && item.readBy?.includes(partnerId)
    );
    const reactionEntries = Object.entries(item.reactions ?? {}).filter(
      ([, voters]) => voters.length > 0
    );

    return (
      <View
        style={[
          styles.bubbleRow,
          isMine ? styles.bubbleRowMine : styles.bubbleRowPartner,
        ]}
      >
        <View style={isMine ? styles.bubbleColMine : styles.bubbleColPartner}>
          <TouchableOpacity
            activeOpacity={0.88}
            delayLongPress={260}
            onLongPress={() => setActionMessage(item)}
            style={[
              styles.bubble,
              isMine
                ? [styles.bubbleMine, { backgroundColor: colors.primary }]
                : [
                    styles.bubblePartner,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ],
            ]}
          >
            {!!item.replyToText && (
              <View
                style={[
                  styles.replyQuoteBox,
                  {
                    backgroundColor: isMine
                      ? 'rgba(255,255,255,0.16)'
                      : colors.surfaceAlt,
                    borderLeftColor: isMine ? colors.white : colors.secondary,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.replyQuoteSender,
                    { color: isMine ? colors.white : colors.secondary },
                  ]}
                  numberOfLines={1}
                >
                  {item.replyToSender || 'Balasan'}
                </Text>
                <Text
                  style={[
                    styles.replyQuoteText,
                    {
                      color: isMine
                        ? 'rgba(255,255,255,0.9)'
                        : colors.textSecondary,
                    },
                  ]}
                  numberOfLines={2}
                >
                  {item.replyToText}
                </Text>
              </View>
            )}

            {item.type === 'image' && item.imageUrl && (
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setPreviewImageUrl(item.imageUrl)}
                onLongPress={() => setActionMessage(item)}
              >
                <Image
                  source={{ uri: item.imageUrl }}
                  style={[
                    styles.chatImage,
                    { width: chatImageSize, height: chatImageSize },
                  ]}
                  resizeMode="cover"
                />
              </TouchableOpacity>
            )}

            {item.type === 'audio' && item.audioUrl && (
              <VoiceMessageBubble
                audioUrl={item.audioUrl}
                durationMs={item.audioDurationMs}
                isMine={isMine}
              />
            )}

            {!!item.text && (
              <Text
                style={[
                  styles.messageText,
                  { color: isMine ? colors.white : colors.text },
                ]}
              >
                {item.text}
              </Text>
            )}

            <View style={styles.metaRow}>
              <Text
                style={[
                  styles.timeText,
                  {
                    color: isMine
                      ? 'rgba(255,255,255,0.85)'
                      : colors.textMuted,
                  },
                ]}
              >
                {formatClockTime(item.createdAt)}
              </Text>
              {isMine && (
                <Ionicons
                  name={isReadByPartner ? 'checkmark-done' : 'checkmark'}
                  size={14}
                  color={isReadByPartner ? '#FFE3E8' : 'rgba(255,255,255,0.7)'}
                />
              )}
            </View>
          </TouchableOpacity>

          {reactionEntries.length > 0 && (
            <View
              style={[
                styles.reactionsRow,
                isMine ? styles.reactionsRight : styles.reactionsLeft,
              ]}
            >
              {reactionEntries.map(([emoji, voters]) => {
                const iVoted = voters.includes(uid);
                return (
                  <TouchableOpacity
                    key={emoji}
                    onPress={() => handleToggleReaction(item, emoji)}
                    style={[
                      styles.reactionPill,
                      {
                        backgroundColor: iVoted
                          ? colors.primaryLight
                          : colors.surface,
                        borderColor: iVoted ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={styles.reactionEmoji}>{emoji}</Text>
                    {voters.length > 1 && (
                      <Text
                        style={[
                          styles.reactionCount,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {voters.length}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      </View>
    );
  };

  const presenceSubtitle = !couple
    ? 'Menunggu terhubung pasangan'
    : presence.isTyping
      ? 'Sedang mengetik...'
      : presence.isOnline
        ? 'Online sekarang'
        : 'Chat Privat Berdua';

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top']}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.headerInner,
            isWideScreen && {
              maxWidth: 720,
              width: '100%',
              alignSelf: 'center',
            },
          ]}
        >
          {couple ? (
            <View style={styles.avatarContainer}>
              <Avatar
                avatarUrl={partnerProfile?.avatarUrl}
                name={partnerProfile?.displayName ?? 'Pasangan'}
                size={40}
                fallbackColor={colors.primary}
              />
              {presence.isOnline && (
                <View
                  style={[
                    styles.onlineDot,
                    {
                      backgroundColor: colors.success,
                      borderColor: colors.surface,
                    },
                  ]}
                />
              )}
            </View>
          ) : (
            <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
              <Ionicons name="heart" size={18} color={colors.white} />
            </View>
          )}
          <View style={styles.headerInfo}>
            <Text style={[styles.headerName, { color: colors.text }]}>
              {couple
                ? partnerProfile?.displayName ?? 'Pasangan'
                : 'Chat Privat'}
            </Text>
            <Text
              style={[
                styles.headerSub,
                {
                  color: presence.isTyping
                    ? colors.primary
                    : presence.isOnline
                      ? colors.success
                      : colors.textSecondary,
                },
              ]}
            >
              {presenceSubtitle}
            </Text>
          </View>
        </View>
      </View>

      {!couple ? (
        <View style={styles.unpairedWrap}>
          <PairPromptCard description="Chat privat, pesan suara, dan kirim foto langsung aktif setelah akunmu terhubung dengan pasangan." />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior="padding"
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        >
          {messages.length === 0 ? (
            <View style={styles.emptyWrap}>
              <EmptyState
                icon="chatbubbles-outline"
                title="Belum ada pesan"
                subtitle="Mulai obrolan manis, kirim foto, atau rekam pesan suaramu hari ini."
              />
            </View>
          ) : (
            <FlatList
              data={messages}
              keyExtractor={(item) => item.id}
              renderItem={renderMessage}
              inverted
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                styles.listContent,
                {
                  paddingHorizontal: horizontalPadding,
                  maxWidth: 720,
                  width: '100%',
                  alignSelf: 'center',
                },
              ]}
            />
          )}

          {uploadingMedia && (
            <View
              style={[
                styles.uploadingBanner,
                { backgroundColor: colors.surfaceAlt },
              ]}
            >
              <ActivityIndicator size="small" color={colors.primary} />
              <Text
                style={[styles.uploadingText, { color: colors.primaryDark }]}
              >
                {uploadLabel}
              </Text>
            </View>
          )}

          {replyTarget && (
            <View
              style={[
                styles.replyBanner,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderTopColor: colors.border,
                },
                isWideScreen && {
                  maxWidth: 720,
                  width: '100%',
                  alignSelf: 'center',
                },
              ]}
            >
              <View
                style={[
                  styles.replyAccentBar,
                  { backgroundColor: colors.primary },
                ]}
              />
              <View style={styles.replyBannerContent}>
                <Text
                  style={[styles.replyBannerName, { color: colors.primary }]}
                  numberOfLines={1}
                >
                  Membalas {replyTarget.senderName}
                </Text>
                <Text
                  style={[
                    styles.replyBannerText,
                    { color: colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {replyTarget.text}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setReplyTarget(null)}
                hitSlop={8}
              >
                <Ionicons name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          )}

          {recorderState.isRecording ? (
            <View
              style={[
                styles.composer,
                {
                  backgroundColor: colors.surface,
                  borderTopColor: colors.border,
                  paddingBottom: Math.max(8, insets.bottom),
                  ...(isWideScreen
                    ? {
                        maxWidth: 720,
                        width: '100%',
                        alignSelf: 'center',
                        borderLeftWidth: 1,
                        borderRightWidth: 1,
                        borderColor: colors.border,
                      }
                    : {}),
                },
              ]}
            >
              <TouchableOpacity
                onPress={handleCancelRecording}
                style={[
                  styles.recCancelBtn,
                  { backgroundColor: colors.dangerLight },
                ]}
              >
                <Ionicons name="trash-outline" size={20} color={colors.danger} />
              </TouchableOpacity>

              <View
                style={[
                  styles.recordingPill,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.primaryLight,
                  },
                ]}
              >
                <View
                  style={[styles.recDot, { backgroundColor: colors.danger }]}
                />
                <Text style={[styles.recText, { color: colors.text }]}>
                  Merekam... {formatDurationClock(recorderState.durationMillis)}
                </Text>
              </View>

              <TouchableOpacity
                onPress={handleSendRecording}
                style={[styles.sendBtn, { backgroundColor: colors.primary }]}
              >
                <Ionicons name="send" size={18} color={colors.white} />
              </TouchableOpacity>
            </View>
          ) : (
            <View
              style={[
                styles.composer,
                {
                  backgroundColor: colors.surface,
                  borderTopColor: colors.border,
                  paddingBottom: Math.max(8, insets.bottom),
                  ...(isWideScreen
                    ? {
                        maxWidth: 720,
                        width: '100%',
                        alignSelf: 'center',
                        borderLeftWidth: 1,
                        borderRightWidth: 1,
                        borderColor: colors.border,
                      }
                    : {}),
                },
              ]}
            >
              <TouchableOpacity
                onPress={() => handlePickImage(false)}
                disabled={uploadingMedia}
                style={styles.iconAction}
              >
                <Ionicons
                  name="image-outline"
                  size={23}
                  color={colors.primary}
                />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handlePickImage(true)}
                disabled={uploadingMedia}
                style={styles.iconAction}
              >
                <Ionicons
                  name="camera-outline"
                  size={23}
                  color={colors.secondary}
                />
              </TouchableOpacity>

              <TextInput
                value={inputText}
                onChangeText={handleTextChange}
                placeholder="Tulis pesan..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              {inputText.trim().length > 0 ? (
                <TouchableOpacity
                  onPress={handleSendText}
                  disabled={sending}
                  style={[
                    styles.sendBtn,
                    { backgroundColor: colors.primary },
                    sending && styles.sendBtnDisabled,
                  ]}
                >
                  <Ionicons name="send" size={18} color={colors.white} />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={handleStartRecording}
                  disabled={uploadingMedia}
                  style={[
                    styles.sendBtn,
                    {
                      backgroundColor: isDark
                        ? colors.secondary
                        : colors.secondary,
                    },
                    uploadingMedia && styles.sendBtnDisabled,
                  ]}
                >
                  <Ionicons name="mic" size={19} color={colors.white} />
                </TouchableOpacity>
              )}
            </View>
          )}
        </KeyboardAvoidingView>
      )}

      {/* Modal Aksi Pesan (Reaksi Emoji + Balas) */}
      <Modal
        visible={Boolean(actionMessage)}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setActionMessage(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setActionMessage(null)}
          style={[styles.actionBackdrop, { backgroundColor: colors.backdrop }]}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.actionSheet,
              modalSheetStyle,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View
              style={[styles.sheetHandle, { backgroundColor: colors.border }]}
            />
            <Text style={[styles.actionSheetTitle, { color: colors.text }]}>
              Beri Reaksi atau Balas
            </Text>

            <View style={styles.quickReactionRow}>
              {QUICK_REACTIONS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  onPress={() =>
                    actionMessage && handleToggleReaction(actionMessage, emoji)
                  }
                  style={[
                    styles.quickReactionBtn,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={styles.quickReactionEmoji}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              onPress={() => {
                if (!actionMessage) return;
                setReplyTarget(buildReplySummary(actionMessage));
                setActionMessage(null);
              }}
              style={[
                styles.replyActionRow,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons
                name="arrow-undo-outline"
                size={18}
                color={colors.primary}
              />
              <Text style={[styles.replyActionText, { color: colors.text }]}>
                Balas Pesan Ini
              </Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Modal Preview Foto */}
      <Modal
        visible={Boolean(previewImageUrl)}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setPreviewImageUrl(null)}
      >
        <View style={styles.previewBackdrop}>
          <TouchableOpacity
            style={[
              styles.closePreviewBtn,
              { top: Math.max(32, insets.top + 8) },
            ]}
            onPress={() => setPreviewImageUrl(null)}
          >
            <Ionicons name="close" size={28} color={colors.white} />
          </TouchableOpacity>
          {previewImageUrl && (
            <Image
              source={{ uri: previewImageUrl }}
              style={styles.fullImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 10,
  },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  headerInfo: {
    flex: 1,
  },
  headerName: {
    fontSize: 16,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  unpairedWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  listContent: {
    paddingVertical: spacing.md,
  },
  bubbleRow: {
    marginBottom: 10,
    flexDirection: 'row',
  },
  bubbleRowMine: {
    justifyContent: 'flex-end',
  },
  bubbleRowPartner: {
    justifyContent: 'flex-start',
  },
  bubbleColMine: {
    maxWidth: '80%',
    alignItems: 'flex-end',
  },
  bubbleColPartner: {
    maxWidth: '80%',
    alignItems: 'flex-start',
  },
  bubble: {
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bubbleMine: {
    borderBottomRightRadius: 4,
  },
  bubblePartner: {
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  replyQuoteBox: {
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 6,
  },
  replyQuoteSender: {
    fontSize: 11,
    fontWeight: '800',
  },
  replyQuoteText: {
    fontSize: 12,
    marginTop: 1,
  },
  chatImage: {
    borderRadius: radii.sm,
    marginBottom: 4,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 4,
  },
  timeText: {
    fontSize: 10,
  },
  reactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: -6,
    marginBottom: 2,
    paddingHorizontal: 4,
  },
  reactionsRight: {
    justifyContent: 'flex-end',
  },
  reactionsLeft: {
    justifyContent: 'flex-start',
  },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderRadius: radii.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  reactionEmoji: {
    fontSize: 12,
  },
  reactionCount: {
    fontSize: 10,
    fontWeight: '700',
  },
  uploadingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  uploadingText: {
    fontSize: 12,
    fontWeight: '600',
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderTopWidth: 1,
    gap: 10,
  },
  replyAccentBar: {
    width: 3,
    height: '100%',
    minHeight: 28,
    borderRadius: 2,
  },
  replyBannerContent: {
    flex: 1,
  },
  replyBannerName: {
    fontSize: 11,
    fontWeight: '800',
  },
  replyBannerText: {
    fontSize: 12,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderTopWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  iconAction: {
    padding: 8,
  },
  input: {
    flex: 1,
    maxHeight: 100,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  recCancelBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingPill: {
    flex: 1,
    height: 40,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  recText: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  actionSheet: {
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    borderTopWidth: 1,
    padding: spacing.lg,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  actionSheetTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  quickReactionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: spacing.md,
  },
  quickReactionBtn: {
    flex: 1,
    height: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickReactionEmoji: {
    fontSize: 22,
  },
  replyActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  replyActionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closePreviewBtn: {
    position: 'absolute',
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  fullImage: {
    width: '94%',
    height: '80%',
  },
});
