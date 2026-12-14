import { Ionicons } from '@expo/vector-icons';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { Card } from '../../components/Card';
import { DailyArchiveModal } from '../../components/DailyArchiveModal';
import { MoodPickerModal } from '../../components/MoodPickerModal';
import { PairPromptCard } from '../../components/PairPromptCard';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SpinWheelModal } from '../../components/SpinWheelModal';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { getDailyQuestionForDate } from '../../data/dailyQuestions';
import { sendTextMessage } from '../../services/chatService';
import { updateAnniversaryDate } from '../../services/coupleService';
import {
  setMyMood,
  submitDailyAnswer,
  subscribeToDailyAnswer,
  subscribeToMoods,
} from '../../services/moodAndQuestionService';
import { sendMissYouNotification } from '../../services/notificationService';
import { syncEventReminders } from '../../services/reminderService';
import { subscribeToEvents } from '../../services/sharedService';
import { AppColors, radii, spacing } from '../../theme/theme';
import {
  DailyAnswerDoc,
  ImportantEvent,
  MainTabParamList,
  MoodEntry,
  MoodOption,
} from '../../types';
import {
  calculateDaysTogether,
  calculateDaysUntilNextOccurrence,
  formatIndonesianDate,
  getTodayDateKey,
  isValidDateKey,
} from '../../utils/date';
import {
  calculateDistanceMeters,
  formatDistance,
  formatRelativeTime,
} from '../../utils/geo';
import { useResponsiveLayout } from '../../utils/responsive';

export function HomeScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const {
    authUser,
    userProfile,
    partnerProfile,
    couple,
    myLocation,
    partnerLocation,
    openPairingScreen,
  } = useAuth();

  const [moods, setMoods] = useState<Record<string, MoodEntry>>({});
  const [dailyDoc, setDailyDoc] = useState<DailyAnswerDoc | null>(null);
  const [events, setEvents] = useState<ImportantEvent[]>([]);
  const [moodModalVisible, setMoodModalVisible] = useState(false);
  const [answerInput, setAnswerInput] = useState('');
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [sendingMissYou, setSendingMissYou] = useState(false);

  const [annivModalVisible, setAnnivModalVisible] = useState(false);
  const [annivInput, setAnnivInput] = useState('');
  const [savingAnniv, setSavingAnniv] = useState(false);
  const [spinModalVisible, setSpinModalVisible] = useState(false);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);

  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const {
    insets,
    isCompactWidth,
    horizontalPadding,
    contentContainerStyle,
    dialogCardStyle,
  } = useResponsiveLayout();

  const coupleId = couple?.id ?? null;
  const uid = authUser?.id ?? '';
  const partnerId = partnerProfile?.uid ?? '';
  const todayKey = getTodayDateKey();
  const todayQuestion = useMemo(
    () => getDailyQuestionForDate(todayKey),
    [todayKey]
  );

  useEffect(() => {
    if (!coupleId) return;
    const unsubMoods = subscribeToMoods(coupleId, setMoods);
    const unsubDaily = subscribeToDailyAnswer(coupleId, todayKey, setDailyDoc);
    const unsubEvents = subscribeToEvents(coupleId, setEvents);
    return () => {
      unsubMoods();
      unsubDaily();
      unsubEvents();
    };
  }, [coupleId, todayKey]);

  useEffect(() => {
    if (!coupleId) return;
    syncEventReminders(events, couple?.anniversaryDate).catch(() => {});
  }, [coupleId, couple?.anniversaryDate, events]);

  const myMood = uid ? moods[uid] : undefined;
  const partnerMood = partnerId ? moods[partnerId] : undefined;
  const myAnswer = uid ? dailyDoc?.answers?.[uid] : undefined;
  const partnerAnswer = partnerId ? dailyDoc?.answers?.[partnerId] : undefined;

  const daysTogether = couple?.anniversaryDate
    ? calculateDaysTogether(couple.anniversaryDate)
    : 0;
  const daysToNextAnniv = couple?.anniversaryDate
    ? calculateDaysUntilNextOccurrence(couple.anniversaryDate, true)
    : null;

  const distanceText = useMemo(() => {
    if (!myLocation || !partnerLocation || !partnerLocation.isSharing) {
      return null;
    }
    const meters = calculateDistanceMeters(
      myLocation.latitude,
      myLocation.longitude,
      partnerLocation.latitude,
      partnerLocation.longitude
    );
    return formatDistance(meters);
  }, [myLocation, partnerLocation]);

  const upcomingEvents = useMemo(() => {
    return events
      .map((ev) => ({
        ...ev,
        daysLeft: calculateDaysUntilNextOccurrence(ev.date, ev.recurringYearly),
      }))
      .filter((ev) => ev.daysLeft >= 0)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 2);
  }, [events]);

  const promptPairAlert = (featureName: string) => {
    Alert.alert(
      'Hubungkan Pasangan Dulu',
      `${featureName} aktif setelah akunmu terhubung dengan pasangan.`,
      [
        { text: 'Nanti Saja', style: 'cancel' },
        { text: 'Hubungkan Sekarang', onPress: openPairingScreen },
      ]
    );
  };

  const handleSaveMood = async (mood: MoodOption, note: string) => {
    if (!coupleId || !uid) return;
    await setMyMood(
      coupleId,
      uid,
      mood.emoji,
      mood.label,
      note,
      partnerProfile?.expoPushToken,
      userProfile?.displayName
    );
  };

  const handleSubmitAnswer = async () => {
    if (!coupleId || !uid) {
      promptPairAlert('Pertanyaan Harian Pasangan');
      return;
    }
    if (!answerInput.trim()) return;
    setSavingAnswer(true);
    try {
      await submitDailyAnswer(
        coupleId,
        todayKey,
        todayQuestion,
        uid,
        answerInput,
        partnerProfile?.expoPushToken,
        userProfile?.displayName
      );
      setAnswerInput('');
    } finally {
      setSavingAnswer(false);
    }
  };

  const handleSendMissYou = async () => {
    if (!coupleId || !uid) {
      promptPairAlert('Kirim Kangen');
      return;
    }
    setSendingMissYou(true);
    try {
      await sendMissYouNotification(
        coupleId,
        uid,
        userProfile?.displayName ?? 'Pasanganmu',
        partnerProfile?.expoPushToken
      );
      Alert.alert(
        'Terkirim ❤️',
        `Sinyal kangen dikirim untuk ${partnerProfile?.displayName ?? 'pasanganmu'}.`
      );
    } finally {
      setSendingMissYou(false);
    }
  };

  const handleSaveAnniversary = async () => {
    if (!coupleId) return;
    const trimmed = annivInput.trim();
    if (!isValidDateKey(trimmed)) {
      Alert.alert(
        'Format Salah',
        'Masukkan tanggal jadian dengan format YYYY-MM-DD (contoh: 2024-02-14).'
      );
      return;
    }
    setSavingAnniv(true);
    try {
      await updateAnniversaryDate(coupleId, trimmed);
      setAnnivModalVisible(false);
    } finally {
      setSavingAnniv(false);
    }
  };

  const handleSendSpinResultToChat = async (resultText: string) => {
    if (!coupleId || !uid) {
      promptPairAlert('Kirim Hasil Roda ke Chat');
      return;
    }
    await sendTextMessage(
      coupleId,
      uid,
      `🎲 Hasil Roda Pilihan: ${resultText}`,
      partnerProfile?.expoPushToken,
      userProfile?.displayName
    );
    Alert.alert('Terkirim', `Hasil "${resultText}" berhasil dikirim ke Chat.`);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            contentContainerStyle,
            {
              paddingHorizontal: horizontalPadding,
              paddingBottom: spacing.xl + insets.bottom,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.headerRow}>
          <View style={styles.headerIdentity}>
            <View style={styles.headerAvatars}>
              <Avatar
                avatarUrl={userProfile?.avatarUrl}
                name={userProfile?.displayName ?? 'Kamu'}
                size={38}
                fallbackColor={colors.secondary}
                borderColor={colors.surface}
                borderWidth={2}
              />
              {couple && (
                <Avatar
                  avatarUrl={partnerProfile?.avatarUrl}
                  name={partnerProfile?.displayName ?? 'Pasangan'}
                  size={38}
                  fallbackColor={colors.primary}
                  borderColor={colors.surface}
                  borderWidth={2}
                  style={styles.overlapAvatar}
                />
              )}
            </View>
            <View style={styles.headerTextCol}>
              <Text style={styles.brandSmall}>BERDUA</Text>
              <Text
                style={[styles.headerTitle, isCompactWidth && { fontSize: 18 }]}
                numberOfLines={1}
              >
                {couple
                  ? `${userProfile?.displayName ?? 'Kamu'} & ${
                      partnerProfile?.displayName ?? 'Pasangan'
                    }`
                  : `Halo, ${userProfile?.displayName ?? 'Kamu'}!`}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={handleSendMissYou}
            disabled={sendingMissYou}
            activeOpacity={0.82}
            style={styles.missBtn}
          >
            <Ionicons name="heart" size={16} color={colors.white} />
            <Text style={styles.missBtnText}>
              {isCompactWidth ? 'Kangen' : 'Kirim Kangen'}
            </Text>
          </TouchableOpacity>
        </View>

        {!couple && (
          <PairPromptCard
            compact
            description="Hubungkan akun pasanganmu supaya lokasi, chat, mood, dan pertanyaan harian langsung sinkron berdua."
          />
        )}

        {/* Hero Anniversary Card */}
        <Card style={styles.heroCard}>
          {couple?.anniversaryDate ? (
            <View style={styles.heroContent}>
              <View style={styles.heroTextCol}>
                <Text style={styles.heroLabel}>HARI KEBERSAMAAN</Text>
                <Text
                  style={[styles.heroDays, isCompactWidth && { fontSize: 24 }]}
                >
                  Hari ke-{daysTogether}
                </Text>
                <Text style={styles.heroSub}>
                  Sejak {formatIndonesianDate(couple.anniversaryDate)}
                  {daysToNextAnniv !== null
                    ? daysToNextAnniv === 0
                      ? ' • 🎉 Selamat Anniversary hari ini!'
                      : ` • ${daysToNextAnniv} hari menuju anniversary`
                    : ''}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setAnnivInput(couple.anniversaryDate ?? '');
                  setAnnivModalVisible(true);
                }}
                style={styles.editIconBtn}
              >
                <Ionicons name="pencil" size={16} color={colors.primaryDark} />
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              <Text style={styles.heroLabel}>TANGGAL JADIAN</Text>
              <Text style={styles.heroEmptyText}>
                Atur tanggal jadian kalian untuk mengaktifkan hitungan hari
                kebersamaan & countdown anniversary.
              </Text>
              <PrimaryButton
                title="Atur Tanggal Jadian"
                onPress={() => {
                  if (!coupleId) {
                    promptPairAlert('Tanggal Jadian');
                    return;
                  }
                  setAnnivInput(todayKey);
                  setAnnivModalVisible(true);
                }}
                style={styles.heroSetBtn}
              />
            </View>
          )}
        </Card>

        {/* Partner Status & Live Location Summary */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>
              Status {partnerProfile?.displayName ?? 'Pasangan'}
            </Text>
            <TouchableOpacity onPress={() => navigation.navigate('Peta')}>
              <Text style={styles.linkText}>Buka Peta →</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.statusGrid}>
            <View style={styles.statusPill}>
              <Ionicons name="navigate" size={16} color={colors.primary} />
              <Text style={styles.statusValue}>
                {partnerLocation && !partnerLocation.isSharing
                  ? 'Lokasi dijeda'
                  : distanceText
                  ? `${distanceText} darimu`
                  : 'Menunggu lokasi'}
              </Text>
            </View>

            <View style={styles.statusPill}>
              <Ionicons
                name={
                  partnerLocation?.isCharging
                    ? 'battery-charging'
                    : 'battery-half'
                }
                size={16}
                color={colors.secondary}
              />
              <Text style={styles.statusValue}>
                {partnerLocation?.batteryLevel !== null &&
                partnerLocation?.batteryLevel !== undefined
                  ? `Baterai ${partnerLocation.batteryLevel}%`
                  : 'Baterai -'}
              </Text>
            </View>
          </View>

          <Text style={styles.metaText}>
            Pembaruan lokasi:{' '}
            {formatRelativeTime(partnerLocation?.updatedAt ?? null)}
          </Text>

          <View style={styles.quickActions}>
            <PrimaryButton
              title="Lihat Peta"
              variant="outline"
              onPress={() => navigation.navigate('Peta')}
              style={styles.quickBtn}
            />
            <PrimaryButton
              title="Kirim Chat"
              onPress={() => navigation.navigate('Chat')}
              style={styles.quickBtn}
            />
          </View>
        </Card>

        {/* Daily Mood Check-in */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Mood Hari Ini</Text>
            <TouchableOpacity
              onPress={() => {
                if (!coupleId) {
                  promptPairAlert('Mood Harian');
                  return;
                }
                setMoodModalVisible(true);
              }}
            >
              <Text style={styles.linkText}>Update Mood</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.moodRow}>
            <TouchableOpacity
              onPress={() => {
                if (!coupleId) {
                  promptPairAlert('Mood Harian');
                  return;
                }
                setMoodModalVisible(true);
              }}
              style={styles.moodBox}
            >
              <Text style={styles.moodOwner}>Kamu</Text>
              <Text style={styles.moodEmoji}>{myMood?.emoji ?? '🙂'}</Text>
              <Text style={styles.moodState}>
                {myMood?.label ?? 'Belum dipilih'}
              </Text>
              {!!myMood?.note && (
                <Text style={styles.moodNote} numberOfLines={2}>
                  "{myMood.note}"
                </Text>
              )}
            </TouchableOpacity>

            <View style={styles.moodBox}>
              <Text style={styles.moodOwner}>
                {partnerProfile?.displayName ?? 'Pasangan'}
              </Text>
              <Text style={styles.moodEmoji}>{partnerMood?.emoji ?? '💭'}</Text>
              <Text style={styles.moodState}>
                {partnerMood?.label ?? 'Belum update'}
              </Text>
              {!!partnerMood?.note && (
                <Text style={styles.moodNote} numberOfLines={2}>
                  "{partnerMood.note}"
                </Text>
              )}
            </View>
          </View>
        </Card>

        {/* Pertanyaan Harian Pasangan */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeader}>
            <View style={[styles.questionBadge, { marginBottom: 0 }]}>
              <Text style={styles.questionBadgeText}>
                PERTANYAAN HARIAN • {todayQuestion.category.toUpperCase()}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (!coupleId) {
                  promptPairAlert('Arsip Pertanyaan Harian');
                  return;
                }
                setArchiveModalOpen(true);
              }}
            >
              <Text style={styles.linkText}>Lihat Arsip →</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.questionText}>{todayQuestion.text}</Text>

          {myAnswer ? (
            <View style={styles.answersWrap}>
              <View style={styles.answerCard}>
                <Text style={styles.answerAuthor}>Jawaban Kamu</Text>
                <Text style={styles.answerBody}>{myAnswer.text}</Text>
              </View>
              <View style={[styles.answerCard, styles.partnerAnswerCard]}>
                <Text style={styles.answerAuthor}>
                  Jawaban {partnerProfile?.displayName ?? 'Pasangan'}
                </Text>
                <Text style={styles.answerBody}>
                  {partnerAnswer
                    ? partnerAnswer.text
                    : 'Menunggu pasangan menjawab pertanyaan hari ini...'}
                </Text>
              </View>
            </View>
          ) : (
            <View>
              <TextInput
                value={answerInput}
                onChangeText={setAnswerInput}
                placeholder="Tulis jawaban jujurmu untuk melihat jawaban pasangan..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={styles.answerInput}
              />
              <PrimaryButton
                title="Kirim Jawaban"
                onPress={handleSubmitAnswer}
                loading={savingAnswer}
                disabled={!answerInput.trim()}
              />
            </View>
          )}
        </Card>

        {/* Spin the Wheel */}
        <Card style={styles.sectionCard}>
          <View style={styles.spinCardRow}>
            <View style={styles.spinIconWrap}>
              <Text style={styles.spinEmoji}>🎡</Text>
            </View>
            <View style={styles.spinTextCol}>
              <Text style={styles.cardTitle}>Bingung Mau Makan / Ngapain?</Text>
              <Text style={styles.spinSub}>
                Putar roda pilihan acak berdua dan kirim hasilnya ke chat.
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setSpinModalVisible(true)}
              activeOpacity={0.85}
              style={styles.spinLaunchBtn}
            >
              <Ionicons name="dice-outline" size={16} color={colors.white} />
              <Text style={styles.spinLaunchText}>Putar</Text>
            </TouchableOpacity>
          </View>
        </Card>

        {/* Upcoming Dates Preview */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Tanggal Penting Terdekat</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Bareng')}>
              <Text style={styles.linkText}>Lihat Semua →</Text>
            </TouchableOpacity>
          </View>
          {upcomingEvents.length === 0 ? (
            <Text style={styles.metaText}>
              Belum ada acara terdekat. Tambahkan di tab Bareng → Kalender.
            </Text>
          ) : (
            upcomingEvents.map((ev) => (
              <View key={ev.id} style={styles.eventRow}>
                <View style={styles.eventInfo}>
                  <Text style={styles.eventTitle}>{ev.title}</Text>
                  <Text style={styles.eventDate}>
                    {formatIndonesianDate(ev.date)}
                  </Text>
                </View>
                <View style={styles.countdownBadge}>
                  <Text style={styles.countdownText}>
                    {ev.daysLeft === 0 ? 'Hari ini!' : `${ev.daysLeft} hari lagi`}
                  </Text>
                </View>
              </View>
            ))
          )}
        </Card>
        </ScrollView>
      </KeyboardAvoidingView>

      <MoodPickerModal
        visible={moodModalVisible}
        onClose={() => setMoodModalVisible(false)}
        onSelect={handleSaveMood}
      />

      <SpinWheelModal
        visible={spinModalVisible}
        onClose={() => setSpinModalVisible(false)}
        onSendToChat={coupleId ? handleSendSpinResultToChat : undefined}
      />

      {coupleId && (
        <DailyArchiveModal
          visible={archiveModalOpen}
          coupleId={coupleId}
          myUid={uid}
          partnerUid={partnerId}
          myName={userProfile?.displayName ?? 'Kamu'}
          partnerName={partnerProfile?.displayName ?? 'Pasangan'}
          onClose={() => setArchiveModalOpen(false)}
        />
      )}

      <Modal
        visible={annivModalVisible}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setAnnivModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, dialogCardStyle]}>
            <Text style={styles.modalTitle}>Tanggal Jadian</Text>
            <Text style={styles.modalSub}>
              Gunakan format YYYY-MM-DD (misal: 2024-02-14)
            </Text>
            <TextInput
              value={annivInput}
              onChangeText={setAnnivInput}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              style={styles.modalInput}
            />
            <View style={styles.quickActions}>
              <PrimaryButton
                title="Batal"
                variant="outline"
                onPress={() => setAnnivModalVisible(false)}
                style={styles.quickBtn}
              />
              <PrimaryButton
                title="Simpan"
                onPress={handleSaveAnniversary}
                loading={savingAnniv}
                style={styles.quickBtn}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: 8,
  },
  headerIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerAvatars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  overlapAvatar: {
    marginLeft: -12,
  },
  headerTextCol: {
    flex: 1,
  },
  brandSmall: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: colors.primary,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
  },
  missBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  missBtnText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  heroCard: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.primaryLight,
    marginBottom: spacing.md,
  },
  heroContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroTextCol: {
    flex: 1,
    marginRight: spacing.sm,
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryDark,
    letterSpacing: 1,
  },
  heroDays: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
    marginTop: 2,
  },
  heroSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
  },
  heroEmptyText: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 6,
    marginBottom: spacing.md,
    lineHeight: 19,
  },
  heroSetBtn: {
    alignSelf: 'flex-start',
  },
  editIconBtn: {
    padding: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
  sectionCard: {
    marginBottom: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  statusPill: {
    flex: 1,
    minWidth: 135,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.background,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusValue: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  metaText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  quickActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  quickBtn: {
    flex: 1,
  },
  moodRow: {
    flexDirection: 'row',
    gap: 10,
  },
  moodBox: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    alignItems: 'center',
  },
  moodOwner: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 4,
  },
  moodEmoji: {
    fontSize: 30,
    marginBottom: 4,
  },
  moodState: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  moodNote: {
    fontSize: 11,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    fontStyle: 'italic',
  },
  questionBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.secondaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    marginBottom: spacing.sm,
  },
  questionBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.secondary,
  },
  questionText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 22,
    marginBottom: spacing.md,
  },
  answerInput: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    padding: spacing.md,
    minHeight: 74,
    textAlignVertical: 'top',
    fontSize: 14,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  answersWrap: {
    gap: 8,
  },
  answerCard: {
    backgroundColor: colors.background,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  partnerAnswerCard: {
    backgroundColor: colors.surfaceAlt,
  },
  answerAuthor: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
    marginBottom: 4,
  },
  answerBody: {
    fontSize: 14,
    color: colors.text,
    lineHeight: 20,
  },
  eventRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  eventInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  eventTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  eventDate: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  countdownBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  countdownText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  spinCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  spinIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinEmoji: {
    fontSize: 22,
  },
  spinTextCol: {
    flex: 1,
  },
  spinSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  spinLaunchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.secondary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  spinLaunchText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.white,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.lg,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  modalSub: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: spacing.md,
  },
  modalInput: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    marginBottom: spacing.md,
  },
});
