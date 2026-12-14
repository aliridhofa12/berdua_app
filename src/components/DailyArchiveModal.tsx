import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { fetchDailyAnswerHistory } from '../services/moodAndQuestionService';
import { radii, spacing } from '../theme/theme';
import { DailyAnswerDoc } from '../types';
import { formatIndonesianDate } from '../utils/date';
import { useResponsiveLayout } from '../utils/responsive';
import { EmptyState } from './EmptyState';

interface DailyArchiveModalProps {
  visible: boolean;
  coupleId: string;
  myUid: string;
  partnerUid: string;
  myName: string;
  partnerName: string;
  onClose: () => void;
}

export function DailyArchiveModal({
  visible,
  coupleId,
  myUid,
  partnerUid,
  myName,
  partnerName,
  onClose,
}: DailyArchiveModalProps) {
  const { colors } = useAppTheme();
  const { modalSheetStyle } = useResponsiveLayout();
  const [items, setItems] = useState<DailyAnswerDoc[]>([]);
  const [loading, setLoading] = useState(false);

  const loadArchive = useCallback(async () => {
    if (!visible || !coupleId) return;
    setLoading(true);
    try {
      const data = await fetchDailyAnswerHistory(coupleId, 200);
      setItems(data);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [visible, coupleId]);

  useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
        <View
          style={[
            styles.sheet,
            modalSheetStyle,
            { backgroundColor: colors.surface },
          ]}
        >
          <View
            style={[styles.sheetHandle, { backgroundColor: colors.border }]}
          />
          <View style={styles.headerRow}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: colors.text }]}>
                Arsip Pertanyaan Harian 💬
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Kumpulan jawaban jujur kalian dari hari ke hari
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={colors.primary} />
              <Text
                style={[styles.loadingText, { color: colors.textSecondary }]}
              >
                Memuat arsip...
              </Text>
            </View>
          ) : items.length === 0 ? (
            <View style={styles.centerBox}>
              <EmptyState
                icon="chatbox-ellipses-outline"
                title="Belum ada arsip jawaban"
                subtitle="Jawab Pertanyaan Harian di Beranda supaya tersimpan sebagai kenangan obrolan berdua."
              />
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              {items.map((doc) => {
                const mine = myUid ? doc.answers[myUid] : undefined;
                const partner = partnerUid ? doc.answers[partnerUid] : undefined;
                return (
                  <View
                    key={doc.dateKey}
                    style={[
                      styles.card,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.dateBadge,
                        { backgroundColor: colors.secondaryLight },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dateBadgeText,
                          { color: colors.secondary },
                        ]}
                      >
                        {formatIndonesianDate(doc.dateKey)}
                      </Text>
                    </View>

                    <Text style={[styles.questionText, { color: colors.text }]}>
                      {doc.questionText}
                    </Text>

                    {mine && (
                      <View
                        style={[
                          styles.answerRow,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.authorLabel,
                            { color: colors.secondary },
                          ]}
                        >
                          {myName} (Kamu)
                        </Text>
                        <Text
                          style={[styles.answerText, { color: colors.text }]}
                        >
                          {mine.text}
                        </Text>
                      </View>
                    )}

                    {partner && (
                      <View
                        style={[
                          styles.answerRow,
                          {
                            backgroundColor: colors.surfaceAlt,
                            borderColor: colors.primaryLight,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.authorLabel,
                            { color: colors.primaryDark },
                          ]}
                        >
                          {partnerName}
                        </Text>
                        <Text
                          style={[styles.answerText, { color: colors.text }]}
                        >
                          {partner.text}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.lg,
    height: '84%',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 13,
    marginTop: 8,
  },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  dateBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    marginBottom: 8,
  },
  dateBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  questionText: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  answerRow: {
    borderRadius: radii.sm,
    borderWidth: 1,
    padding: spacing.sm,
    marginTop: 6,
  },
  authorLabel: {
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 2,
  },
  answerText: {
    fontSize: 13,
    lineHeight: 19,
  },
});
