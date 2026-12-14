import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { MOOD_OPTIONS } from '../data/dailyQuestions';
import { AppColors, radii, spacing } from '../theme/theme';
import { MoodOption } from '../types';
import { useResponsiveLayout } from '../utils/responsive';
import { PrimaryButton } from './PrimaryButton';

interface MoodPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (mood: MoodOption, note: string) => Promise<void>;
}

export function MoodPickerModal({
  visible,
  onClose,
  onSelect,
}: MoodPickerModalProps) {
  const [selected, setSelected] = useState<MoodOption>(MOOD_OPTIONS[0]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { gridColumns, modalSheetStyle } = useResponsiveLayout();
  const moodItemWidth = `${Math.floor(94 / gridColumns)}%` as const;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSelect(selected, note);
      setNote('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View style={[styles.sheet, modalSheetStyle]}>
          <View style={styles.sheetHandle} />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.title}>Bagaimana mood kamu hari ini?</Text>
            <Text style={styles.subtitle}>
              Pilih perasaanmu sekarang supaya pasanganmu tahu.
            </Text>

            <View style={styles.grid}>
              {MOOD_OPTIONS.map((item) => {
                const active = item.id === selected.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    onPress={() => setSelected(item)}
                    style={[
                      styles.moodItem,
                      { width: moodItemWidth },
                      active && styles.moodItemActive,
                    ]}
                  >
                    <Text style={styles.emoji}>{item.emoji}</Text>
                    <Text
                      style={[
                        styles.moodLabel,
                        active && styles.moodLabelActive,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Catatan singkat (opsional, misal: Kangen banget!)"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              maxLength={100}
            />

            <View style={styles.actions}>
              <PrimaryButton
                title="Batal"
                variant="outline"
                onPress={onClose}
                style={styles.actionBtn}
              />
              <PrimaryButton
                title="Simpan Mood"
                onPress={handleSave}
                loading={saving}
                style={styles.actionBtn}
              />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.backdrop,
      justifyContent: 'flex-end',
    },
  sheet: {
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
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  moodItem: {
    width: '23%',
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: radii.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  moodItemActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  emoji: {
    fontSize: 24,
    marginBottom: 4,
  },
  moodLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  moodLabelActive: {
    color: colors.primaryDark,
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
    marginBottom: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtn: {
    flex: 1,
  },
});
