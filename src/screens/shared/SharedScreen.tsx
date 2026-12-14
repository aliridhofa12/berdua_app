import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { PairPromptCard } from '../../components/PairPromptCard';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useAuth } from '../../context/AuthContext';
import {
  addBucketItem,
  addEvent,
  createNote,
  deleteBucketItem,
  deleteEvent,
  deleteNote,
  subscribeToBucketList,
  subscribeToEvents,
  subscribeToNotes,
  toggleBucketItem,
  updateNote,
} from '../../services/sharedService';
import { NOTE_COLORS, colors, radii, spacing } from '../../theme/theme';
import {
  BucketCategory,
  BucketItem,
  ImportantEvent,
  SharedNote,
} from '../../types';
import {
  calculateDaysUntilNextOccurrence,
  formatIndonesianDate,
  getTodayDateKey,
  isValidDateKey,
} from '../../utils/date';
import { useResponsiveLayout } from '../../utils/responsive';

type Segment = 'notes' | 'bucket' | 'calendar';
type BucketFilter = 'all' | 'pending' | 'completed';

const BUCKET_CATEGORIES: BucketCategory[] = [
  'Liburan',
  'Kuliner',
  'Target',
  'Lainnya',
];

export function SharedScreen() {
  const { authUser, userProfile, partnerProfile, couple, openPairingScreen } =
    useAuth();
  const {
    insets,
    horizontalPadding,
    contentContainerStyle,
    modalSheetStyle,
  } = useResponsiveLayout();
  const [segment, setSegment] = useState<Segment>('notes');
  const [bucketFilter, setBucketFilter] = useState<BucketFilter>('all');

  const [notes, setNotes] = useState<SharedNote[]>([]);
  const [bucketItems, setBucketItems] = useState<BucketItem[]>([]);
  const [events, setEvents] = useState<ImportantEvent[]>([]);

  // Modal Catatan
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<SharedNote | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteColor, setNoteColor] = useState<string>(NOTE_COLORS[0]);

  // Modal Bucket List
  const [bucketModalOpen, setBucketModalOpen] = useState(false);
  const [bucketTitle, setBucketTitle] = useState('');
  const [bucketCategory, setBucketCategory] =
    useState<BucketCategory>('Liburan');

  // Modal Kalender
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(getTodayDateKey());
  const [eventNotes, setEventNotes] = useState('');
  const [eventRecurring, setEventRecurring] = useState(true);

  const [saving, setSaving] = useState(false);

  const coupleId = couple?.id ?? '';
  const uid = authUser?.id ?? '';
  const myName = userProfile?.displayName ?? 'Kamu';

  useEffect(() => {
    if (!coupleId) return;
    const unsubNotes = subscribeToNotes(coupleId, setNotes);
    const unsubBucket = subscribeToBucketList(coupleId, setBucketItems);
    const unsubEvents = subscribeToEvents(coupleId, setEvents);
    return () => {
      unsubNotes();
      unsubBucket();
      unsubEvents();
    };
  }, [coupleId]);

  const pendingBucketItems = useMemo(
    () => bucketItems.filter((item) => !item.completed),
    [bucketItems]
  );

  const completedBucketItems = useMemo(
    () => bucketItems.filter((item) => item.completed),
    [bucketItems]
  );

  const completedBucketCount = completedBucketItems.length;

  const handleDeleteBucketItem = (item: BucketItem) => {
    Alert.alert(
      'Hapus Bucket List',
      `Yakin ingin menghapus "${item.title}"?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: () => deleteBucketItem(coupleId, item.id),
        },
      ]
    );
  };

  const renderBucketItem = (item: BucketItem) => (
    <Card key={item.id} style={styles.itemCard}>
      <View style={styles.bucketRow}>
        <TouchableOpacity
          onPress={() => toggleBucketItem(coupleId, item.id, !item.completed)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={styles.checkboxBtn}
        >
          <Ionicons
            name={item.completed ? 'checkbox' : 'square-outline'}
            size={24}
            color={item.completed ? colors.success : colors.primary}
          />
        </TouchableOpacity>

        <View style={styles.bucketTextWrap}>
          <Text
            style={[
              styles.bucketTitle,
              item.completed && styles.bucketCompleted,
            ]}
          >
            {item.title}
          </Text>
          <Text style={styles.bucketCat}>{item.category}</Text>
        </View>

        <TouchableOpacity
          onPress={() => handleDeleteBucketItem(item)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    </Card>
  );

  const sortedEvents = useMemo(() => {
    return [...events]
      .map((ev) => ({
        ...ev,
        daysLeft: calculateDaysUntilNextOccurrence(ev.date, ev.recurringYearly),
      }))
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [events]);

  const openNewNoteModal = () => {
    setEditingNote(null);
    setNoteTitle('');
    setNoteContent('');
    setNoteColor(NOTE_COLORS[0]);
    setNoteModalOpen(true);
  };

  const openEditNoteModal = (note: SharedNote) => {
    setEditingNote(note);
    setNoteTitle(note.title);
    setNoteContent(note.content);
    setNoteColor(note.color || NOTE_COLORS[0]);
    setNoteModalOpen(true);
  };

  const handleSaveNote = async () => {
    if (!coupleId || !noteTitle.trim()) {
      Alert.alert('Judul Kosong', 'Isi judul catatan terlebih dahulu.');
      return;
    }
    setSaving(true);
    try {
      if (editingNote) {
        await updateNote(coupleId, editingNote.id, {
          title: noteTitle.trim(),
          content: noteContent.trim(),
          color: noteColor,
          authorName: myName,
        });
      } else {
        await createNote(
          coupleId,
          {
            title: noteTitle.trim(),
            content: noteContent.trim(),
            color: noteColor,
            authorId: uid,
            authorName: myName,
          },
          partnerProfile?.expoPushToken
        );
      }
      setNoteModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = (noteId: string) => {
    Alert.alert('Hapus Catatan', 'Yakin ingin menghapus catatan ini?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: () => deleteNote(coupleId, noteId),
      },
    ]);
  };

  const handleSaveBucket = async () => {
    if (!coupleId || !bucketTitle.trim()) {
      Alert.alert('Rencana Kosong', 'Tulis keinginan kalian terlebih dahulu.');
      return;
    }
    setSaving(true);
    try {
      await addBucketItem(
        coupleId,
        bucketTitle,
        bucketCategory,
        uid,
        partnerProfile?.expoPushToken,
        myName
      );
      setBucketTitle('');
      setBucketModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEvent = async () => {
    if (!coupleId || !eventTitle.trim()) {
      Alert.alert('Judul Kosong', 'Masukkan nama acara atau tanggal penting.');
      return;
    }
    if (!isValidDateKey(eventDate.trim())) {
      Alert.alert(
        'Format Tanggal Salah',
        'Gunakan format YYYY-MM-DD (contoh: 2026-08-17).'
      );
      return;
    }
    setSaving(true);
    try {
      await addEvent(
        coupleId,
        {
          title: eventTitle.trim(),
          date: eventDate.trim(),
          recurringYearly: eventRecurring,
          notes: eventNotes.trim(),
          createdBy: uid,
        },
        partnerProfile?.expoPushToken,
        myName
      );
      setEventTitle('');
      setEventNotes('');
      setEventModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAddAction = () => {
    if (!coupleId) {
      openPairingScreen();
      return;
    }
    if (segment === 'notes') openNewNoteModal();
    else if (segment === 'bucket') setBucketModalOpen(true);
    else setEventModalOpen(true);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View
        style={[
          styles.header,
          contentContainerStyle,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <Text style={styles.title}>Ruang Bareng</Text>
        <TouchableOpacity
          onPress={handleAddAction}
          activeOpacity={0.82}
          style={styles.addBtn}
        >
          <Ionicons name="add" size={20} color={colors.white} />
          <Text style={styles.addBtnText}>Tambah</Text>
        </TouchableOpacity>
      </View>

      {/* Segmented Control */}
      <View
        style={[
          styles.segmentBar,
          contentContainerStyle,
          { paddingHorizontal: 4, width: undefined, marginHorizontal: horizontalPadding },
        ]}
      >
        {(
          [
            { key: 'notes', label: 'Catatan' },
            { key: 'bucket', label: 'Bucket List' },
            { key: 'calendar', label: 'Kalender' },
          ] as { key: Segment; label: string }[]
        ).map((tab) => {
          const active = segment === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setSegment(tab.key)}
              style={[styles.segmentItem, active && styles.segmentItemActive]}
            >
              <Text
                style={[
                  styles.segmentText,
                  active && styles.segmentTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          contentContainerStyle,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: spacing.xl + insets.bottom,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {!couple ? (
          <PairPromptCard description="Catatan bareng, Bucket List, dan Kalender tanggal penting otomatis tersinkron setelah terhubung dengan pasangan." />
        ) : null}

        {/* TAB 1: CATATAN */}
        {couple && segment === 'notes' && (
          <>
            {notes.length === 0 ? (
              <EmptyState
                icon="document-text-outline"
                title="Belum ada catatan bareng"
                subtitle="Catat daftar belanja, ide kencan, atau pesan manis untuk dibaca berdua."
              />
            ) : (
              notes.map((note) => (
                <TouchableOpacity
                  key={note.id}
                  activeOpacity={0.9}
                  onPress={() => openEditNoteModal(note)}
                >
                  <Card
                    style={[
                      styles.itemCard,
                      { backgroundColor: note.color || NOTE_COLORS[0] },
                    ]}
                  >
                    <View style={styles.itemHeader}>
                      <Text style={styles.noteTitle}>{note.title}</Text>
                      <TouchableOpacity
                        onPress={() => handleDeleteNote(note.id)}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={18}
                          color={colors.textSecondary}
                        />
                      </TouchableOpacity>
                    </View>
                    {!!note.content && (
                      <Text style={styles.noteBody}>{note.content}</Text>
                    )}
                    <Text style={styles.noteMeta}>
                      Diperbarui oleh {note.authorName}
                    </Text>
                  </Card>
                </TouchableOpacity>
              ))
            )}
          </>
        )}

        {/* TAB 2: BUCKET LIST */}
        {couple && segment === 'bucket' && (
          <>
            <Card style={styles.progressCard}>
              <Text style={styles.progressLabel}>
                Pencapaian Berdua: {completedBucketCount} / {bucketItems.length}
              </Text>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width:
                        bucketItems.length > 0
                          ? `${Math.round(
                              (completedBucketCount / bucketItems.length) * 100
                            )}%`
                          : '0%',
                    },
                  ]}
                />
              </View>
            </Card>

            {bucketItems.length === 0 ? (
              <EmptyState
                icon="checkbox-outline"
                title="Bucket list masih kosong"
                subtitle="Tambahkan impian yang ingin kalian wujudkan bersama, mulai dari kuliner hingga liburan!"
              />
            ) : (
              <>
                <View style={styles.filterRow}>
                  {(
                    [
                      {
                        key: 'all',
                        label: `Semua (${bucketItems.length})`,
                      },
                      {
                        key: 'pending',
                        label: `Belum (${pendingBucketItems.length})`,
                      },
                      {
                        key: 'completed',
                        label: `Tercapai (${completedBucketItems.length})`,
                      },
                    ] as { key: BucketFilter; label: string }[]
                  ).map((f) => {
                    const active = bucketFilter === f.key;
                    return (
                      <TouchableOpacity
                        key={f.key}
                        onPress={() => setBucketFilter(f.key)}
                        style={[
                          styles.filterChip,
                          active && styles.filterChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            active && styles.filterChipTextActive,
                          ]}
                        >
                          {f.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {bucketFilter === 'all' && (
                  <>
                    {pendingBucketItems.length > 0 && (
                      <>
                        <Text style={styles.groupHeader}>
                          Belum Tercapai ({pendingBucketItems.length})
                        </Text>
                        {pendingBucketItems.map(renderBucketItem)}
                      </>
                    )}
                    {completedBucketItems.length > 0 && (
                      <>
                        <Text style={styles.groupHeader}>
                          Sudah Tercapai ({completedBucketItems.length})
                        </Text>
                        {completedBucketItems.map(renderBucketItem)}
                      </>
                    )}
                  </>
                )}

                {bucketFilter === 'pending' &&
                  (pendingBucketItems.length === 0 ? (
                    <EmptyState
                      icon="sparkles-outline"
                      title="Semua bucket list sudah tercapai!"
                      subtitle="Hebat! Tambahkan impian baru kalian berdua dengan tombol + Tambah."
                    />
                  ) : (
                    pendingBucketItems.map(renderBucketItem)
                  ))}

                {bucketFilter === 'completed' &&
                  (completedBucketItems.length === 0 ? (
                    <EmptyState
                      icon="hourglass-outline"
                      title="Belum ada yang tercapai"
                      subtitle="Centang kotak di samping item jika kalian sudah mewujudkannya."
                    />
                  ) : (
                    completedBucketItems.map(renderBucketItem)
                  ))}
              </>
            )}
          </>
        )}

        {/* TAB 3: KALENDER */}
        {couple && segment === 'calendar' && (
          <>
            {sortedEvents.length === 0 ? (
              <EmptyState
                icon="calendar-outline"
                title="Belum ada tanggal penting"
                subtitle="Simpan ulang tahun, anniversary bulanan, atau rencana kencan kalian di sini."
              />
            ) : (
              sortedEvents.map((ev) => (
                <Card key={ev.id} style={styles.itemCard}>
                  <View style={styles.itemHeader}>
                    <View style={styles.eventLeft}>
                      <Text style={styles.noteTitle}>{ev.title}</Text>
                      <Text style={styles.eventDateText}>
                        {formatIndonesianDate(ev.date)}
                        {ev.recurringYearly ? ' • Berulang tiap tahun' : ''}
                      </Text>
                      {!!ev.notes && (
                        <Text style={styles.eventNotesText}>{ev.notes}</Text>
                      )}
                    </View>
                    <View style={styles.eventRight}>
                      <View style={styles.countdownBadge}>
                        <Text style={styles.countdownText}>
                          {ev.daysLeft === 0
                            ? 'Hari ini!'
                            : ev.daysLeft > 0
                            ? `${ev.daysLeft} hari lagi`
                            : `${Math.abs(ev.daysLeft)} hari lalu`}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => deleteEvent(coupleId, ev.id)}
                        style={styles.deleteEventBtn}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={18}
                          color={colors.textMuted}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                </Card>
              ))
            )}
          </>
        )}
      </ScrollView>

      {/* Modal Tambah/Edit Catatan */}
      <Modal
        visible={noteModalOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setNoteModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, modalSheetStyle]}>
            <View style={styles.sheetHandle} />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.modalTitle}>
                {editingNote ? 'Edit Catatan' : 'Catatan Baru'}
              </Text>
              <TextInput
                value={noteTitle}
                onChangeText={setNoteTitle}
                placeholder="Judul catatan"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <TextInput
                value={noteContent}
                onChangeText={setNoteContent}
                placeholder="Isi catatan..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[styles.input, styles.textArea]}
              />
              <Text style={styles.colorLabel}>Pilih Warna Kartu</Text>
              <View style={styles.colorRow}>
                {NOTE_COLORS.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setNoteColor(c)}
                    style={[
                      styles.colorDot,
                      { backgroundColor: c },
                      noteColor === c && styles.colorDotActive,
                    ]}
                  />
                ))}
              </View>
              <View style={styles.modalActions}>
                <PrimaryButton
                  title="Batal"
                  variant="outline"
                  onPress={() => setNoteModalOpen(false)}
                  style={styles.modalBtn}
                />
                <PrimaryButton
                  title="Simpan"
                  onPress={handleSaveNote}
                  loading={saving}
                  style={styles.modalBtn}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Tambah Bucket List */}
      <Modal
        visible={bucketModalOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setBucketModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, modalSheetStyle]}>
            <View style={styles.sheetHandle} />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.modalTitle}>Tambah Bucket List</Text>
              <TextInput
                value={bucketTitle}
                onChangeText={setBucketTitle}
                placeholder="Misal: Nonton konser bareng atau ke Bali"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Text style={styles.colorLabel}>Kategori</Text>
              <View style={styles.catRow}>
                {BUCKET_CATEGORIES.map((cat) => {
                  const active = bucketCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setBucketCategory(cat)}
                      style={[styles.catChip, active && styles.catChipActive]}
                    >
                      <Text
                        style={[
                          styles.catChipText,
                          active && styles.catChipTextActive,
                        ]}
                      >
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={styles.modalActions}>
                <PrimaryButton
                  title="Batal"
                  variant="outline"
                  onPress={() => setBucketModalOpen(false)}
                  style={styles.modalBtn}
                />
                <PrimaryButton
                  title="Simpan"
                  onPress={handleSaveBucket}
                  loading={saving}
                  style={styles.modalBtn}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Tambah Tanggal Penting */}
      <Modal
        visible={eventModalOpen}
        transparent
        statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setEventModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, modalSheetStyle]}>
            <View style={styles.sheetHandle} />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.modalTitle}>Tambah Tanggal Penting</Text>
              <TextInput
                value={eventTitle}
                onChangeText={setEventTitle}
                placeholder="Nama acara (misal: Ulang Tahun Pasangan)"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <TextInput
                value={eventDate}
                onChangeText={setEventDate}
                placeholder="Tanggal (YYYY-MM-DD)"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <TextInput
                value={eventNotes}
                onChangeText={setEventNotes}
                placeholder="Catatan tambahan (opsional)"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchText}>Ulangi setiap tahun</Text>
                <Switch
                  value={eventRecurring}
                  onValueChange={setEventRecurring}
                  trackColor={{ false: '#D5CED8', true: colors.primaryLight }}
                  thumbColor={eventRecurring ? colors.primary : '#F4F3F4'}
                />
              </View>
              <View style={styles.modalActions}>
                <PrimaryButton
                  title="Batal"
                  variant="outline"
                  onPress={() => setEventModalOpen(false)}
                  style={styles.modalBtn}
                />
                <PrimaryButton
                  title="Simpan"
                  onPress={handleSaveEvent}
                  loading={saving}
                  style={styles.modalBtn}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  addBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  segmentBar: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  segmentItemActive: {
    backgroundColor: colors.primary,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: colors.white,
  },
  scroll: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  itemCard: {
    marginBottom: spacing.sm,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  noteTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    flex: 1,
    marginRight: spacing.sm,
  },
  noteBody: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 6,
    lineHeight: 19,
  },
  noteMeta: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 10,
  },
  progressCard: {
    marginBottom: spacing.sm,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  filterChip: {
    flex: 1,
    minWidth: 90,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  filterChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.primaryDark,
  },
  groupHeader: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 4,
    marginBottom: spacing.xs,
  },
  progressLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 8,
  },
  progressTrack: {
    height: 8,
    backgroundColor: colors.background,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.success,
  },
  bucketRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  checkboxBtn: {
    padding: 2,
  },
  bucketTextWrap: {
    flex: 1,
  },
  bucketTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  bucketCompleted: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
  },
  bucketCat: {
    fontSize: 11,
    color: colors.secondary,
    fontWeight: '700',
    marginTop: 2,
  },
  eventLeft: {
    flex: 1,
    marginRight: spacing.sm,
  },
  eventDateText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 3,
  },
  eventNotesText: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 4,
  },
  eventRight: {
    alignItems: 'flex-end',
    gap: 8,
  },
  countdownBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  countdownText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  deleteEventBtn: {
    padding: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(35, 25, 45, 0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.lg,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.md,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  textArea: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  colorLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  colorRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: spacing.md,
  },
  colorDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
  },
  colorDotActive: {
    borderWidth: 2.5,
    borderColor: colors.primary,
  },
  catRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catChipActive: {
    backgroundColor: colors.secondaryLight,
    borderColor: colors.secondary,
  },
  catChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  catChipTextActive: {
    color: colors.secondary,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  switchText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtn: {
    flex: 1,
  },
});
