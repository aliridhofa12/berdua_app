import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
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
import { useAuth } from '../../context/AuthContext';
import {
  markMessagesAsRead,
  sendImageMessage,
  sendTextMessage,
  subscribeToMessages,
} from '../../services/chatService';
import { colors, radii, spacing } from '../../theme/theme';
import { ChatMessage } from '../../types';
import { formatClockTime } from '../../utils/date';
import { useResponsiveLayout } from '../../utils/responsive';

export function ChatScreen() {
  const { authUser, userProfile, partnerProfile, couple } = useAuth();
  const { width, insets, horizontalPadding, isWideScreen } =
    useResponsiveLayout();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const chatImageSize = Math.min(240, Math.round(width * 0.54));

  const coupleId = couple?.id ?? '';
  const uid = authUser?.id ?? '';
  const partnerId = partnerProfile?.uid ?? '';

  useEffect(() => {
    if (!coupleId) return;
    return subscribeToMessages(coupleId, setMessages);
  }, [coupleId]);

  useFocusEffect(
    useCallback(() => {
      if (coupleId && uid && messages.length > 0) {
        markMessagesAsRead(coupleId, uid, messages).catch(() => {});
      }
    }, [coupleId, uid, messages])
  );

  const handleSendText = async () => {
    if (!coupleId || !uid || !inputText.trim() || sending) return;
    const textToSend = inputText;
    setInputText('');
    setSending(true);
    try {
      await sendTextMessage(
        coupleId,
        uid,
        textToSend,
        partnerProfile?.expoPushToken,
        userProfile?.displayName
      );
    } catch {
      Alert.alert('Gagal Mengirim', 'Pesan gagal dikirim. Coba lagi.');
      setInputText(textToSend);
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
    setUploadingPhoto(true);
    try {
      await sendImageMessage(
        coupleId,
        uid,
        uri,
        '',
        partnerProfile?.expoPushToken,
        userProfile?.displayName
      );
    } catch {
      Alert.alert(
        'Gagal Mengunggah Foto',
        'Pastikan bucket Supabase Storage "chat-photos" sudah dibuat lewat supabase/schema.sql dan jaringan lancar.'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isMine = item.senderId === uid;
    const isReadByPartner = Boolean(
      partnerId && item.readBy?.includes(partnerId)
    );

    return (
      <View
        style={[
          styles.bubbleRow,
          isMine ? styles.bubbleRowMine : styles.bubbleRowPartner,
        ]}
      >
        <View
          style={[
            styles.bubble,
            isMine ? styles.bubbleMine : styles.bubblePartner,
          ]}
        >
          {item.type === 'image' && item.imageUrl && (
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => setPreviewImageUrl(item.imageUrl)}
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
          {!!item.text && (
            <Text
              style={[
                styles.messageText,
                isMine ? styles.messageTextMine : styles.messageTextPartner,
              ]}
            >
              {item.text}
            </Text>
          )}
          <View style={styles.metaRow}>
            <Text
              style={[
                styles.timeText,
                isMine ? styles.timeTextMine : styles.timeTextPartner,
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
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        {couple ? (
          <Avatar
            avatarUrl={partnerProfile?.avatarUrl}
            name={partnerProfile?.displayName ?? 'Pasangan'}
            size={40}
            fallbackColor={colors.primary}
            style={styles.avatarWrap}
          />
        ) : (
          <View style={styles.avatar}>
            <Ionicons name="heart" size={18} color={colors.white} />
          </View>
        )}
        <View style={styles.headerInfo}>
          <Text style={styles.headerName}>
            {couple
              ? partnerProfile?.displayName ?? 'Pasangan'
              : 'Chat Privat'}
          </Text>
          <Text style={styles.headerSub}>
            {couple ? 'Chat Privat Berdua' : 'Menunggu terhubung pasangan'}
          </Text>
        </View>
      </View>

      {!couple ? (
        <View style={styles.unpairedWrap}>
          <PairPromptCard description="Chat privat dan kirim foto langsung aktif setelah akunmu terhubung dengan pasangan." />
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
                subtitle="Mulai obrolan manis atau kirim foto momenmu hari ini."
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

          {uploadingPhoto && (
            <View style={styles.uploadingBanner}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.uploadingText}>Mengunggah foto...</Text>
            </View>
          )}

          <View
            style={[
              styles.composer,
              {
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
              disabled={uploadingPhoto}
              style={styles.iconAction}
            >
              <Ionicons name="image-outline" size={24} color={colors.primary} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => handlePickImage(true)}
              disabled={uploadingPhoto}
              style={styles.iconAction}
            >
              <Ionicons name="camera-outline" size={24} color={colors.secondary} />
            </TouchableOpacity>

            <TextInput
              value={inputText}
              onChangeText={setInputText}
              placeholder="Tulis pesan untuk pasangan..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={styles.input}
            />

            <TouchableOpacity
              onPress={handleSendText}
              disabled={!inputText.trim() || sending}
              style={[
                styles.sendBtn,
                (!inputText.trim() || sending) && styles.sendBtnDisabled,
              ]}
            >
              <Ionicons name="send" size={18} color={colors.white} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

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
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  avatarWrap: {
    marginRight: 10,
  },
  headerInfo: {
    flex: 1,
  },
  headerName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  headerSub: {
    fontSize: 12,
    color: colors.textSecondary,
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
    paddingHorizontal: spacing.md,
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
  bubble: {
    maxWidth: '78%',
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bubbleMine: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  bubblePartner: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  chatImage: {
    width: 210,
    height: 210,
    borderRadius: radii.sm,
    marginBottom: 4,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
  },
  messageTextMine: {
    color: colors.white,
  },
  messageTextPartner: {
    color: colors.text,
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
  timeTextMine: {
    color: 'rgba(255,255,255,0.85)',
  },
  timeTextPartner: {
    color: colors.textMuted,
  },
  uploadingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: colors.surfaceAlt,
  },
  uploadingText: {
    fontSize: 12,
    color: colors.primaryDark,
    fontWeight: '600',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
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
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.text,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closePreviewBtn: {
    position: 'absolute',
    top: 44,
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  fullImage: {
    width: '94%',
    height: '80%',
  },
});
