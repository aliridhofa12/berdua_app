import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import {
  AVATAR_PRESETS,
  parsePresetAvatar,
  toPresetAvatarUrl,
} from '../data/avatars';
import {
  updateUserAvatar,
  uploadAvatarImage,
} from '../services/authService';
import { AppColors, radii, spacing } from '../theme/theme';
import { useResponsiveLayout } from '../utils/responsive';
import { Avatar } from './Avatar';
import { PrimaryButton } from './PrimaryButton';

interface AvatarPickerModalProps {
  visible: boolean;
  uid: string;
  displayName?: string | null;
  currentAvatarUrl?: string | null;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}

export function AvatarPickerModal({
  visible,
  uid,
  displayName,
  currentAvatarUrl,
  onClose,
  onUpdated,
}: AvatarPickerModalProps) {
  const [saving, setSaving] = useState(false);
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const currentPreset = parsePresetAvatar(currentAvatarUrl);
  const { gridColumns, modalSheetStyle } = useResponsiveLayout();
  const presetCardWidth = `${Math.floor(94 / gridColumns)}%` as const;

  const handlePickPhoto = async (fromCamera: boolean) => {
    if (!uid || saving) return;

    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (permission.status !== 'granted') {
      Alert.alert(
        'Izin Diperlukan',
        fromCamera
          ? 'Izinkan akses kamera untuk mengambil foto profil.'
          : 'Izinkan akses galeri untuk memilih foto profil.'
      );
      return;
    }

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.7,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.7,
        });

    if (result.canceled || !result.assets?.length) {
      return;
    }

    setSaving(true);
    try {
      const publicUrl = await uploadAvatarImage(uid, result.assets[0].uri);
      await updateUserAvatar(uid, publicUrl);
      await onUpdated();
      onClose();
    } catch {
      Alert.alert(
        'Gagal Mengunggah Avatar',
        'Pastikan bucket Supabase Storage "avatars" sudah dibuat dan koneksi internet lancar.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSelectPreset = async (presetId: string) => {
    if (!uid || saving) return;
    setSaving(true);
    try {
      await updateUserAvatar(uid, toPresetAvatarUrl(presetId));
      await onUpdated();
      onClose();
    } catch {
      Alert.alert('Gagal Menyimpan', 'Tidak dapat menyimpan pilihan avatar.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetInitial = async () => {
    if (!uid || saving) return;
    setSaving(true);
    try {
      await updateUserAvatar(uid, null);
      await onUpdated();
      onClose();
    } catch {
      Alert.alert('Gagal Mereset', 'Tidak dapat mereset avatar.');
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
      <View style={styles.backdrop}>
        <View style={[styles.sheet, modalSheetStyle]}>
          <View style={styles.sheetHandle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>Pilih Avatar Profil</Text>
            <TouchableOpacity onPress={onClose} disabled={saving}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.previewWrap}>
            <Avatar
              avatarUrl={currentAvatarUrl}
              name={displayName}
              size={76}
              fallbackColor={colors.secondary}
              borderColor={colors.primaryLight}
              borderWidth={3}
            />
            <Text style={styles.previewHint}>
              Upload foto sendiri atau pilih karakter lucu di bawah
            </Text>
          </View>

          <View style={styles.uploadRow}>
            <TouchableOpacity
              onPress={() => handlePickPhoto(false)}
              disabled={saving}
              style={styles.uploadBtn}
            >
              <Ionicons name="images-outline" size={20} color={colors.primary} />
              <Text style={styles.uploadBtnText}>Dari Galeri</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handlePickPhoto(true)}
              disabled={saving}
              style={styles.uploadBtn}
            >
              <Ionicons
                name="camera-outline"
                size={20}
                color={colors.secondary}
              />
              <Text style={styles.uploadBtnText}>Kamera</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionLabel}>PILIH PRESET AVATAR</Text>
          <ScrollView
            style={styles.presetScroll}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.presetGrid}>
              {AVATAR_PRESETS.map((item) => {
                const active = currentPreset?.id === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    disabled={saving}
                    onPress={() => handleSelectPreset(item.id)}
                    style={[
                      styles.presetCard,
                      { width: presetCardWidth },
                      active && styles.presetCardActive,
                    ]}
                  >
                    <View
                      style={[
                        styles.presetCircle,
                        { backgroundColor: item.bgColor },
                      ]}
                    >
                      <Text style={styles.presetEmoji}>{item.emoji}</Text>
                    </View>
                    <Text
                      style={[
                        styles.presetLabel,
                        active && styles.presetLabelActive,
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          {saving ? (
            <View style={styles.savingRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.savingText}>Menyimpan avatar...</Text>
            </View>
          ) : (
            <View style={styles.footerBtns}>
              {currentAvatarUrl ? (
                <PrimaryButton
                  title="Gunakan Inisial Nama"
                  variant="outline"
                  onPress={handleResetInitial}
                  style={styles.footerBtn}
                />
              ) : null}
              <PrimaryButton
                title="Tutup"
                variant="secondary"
                onPress={onClose}
                style={styles.footerBtn}
              />
            </View>
          )}
        </View>
      </View>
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
    maxHeight: '85%',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  previewWrap: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  previewHint: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 8,
    textAlign: 'center',
  },
  uploadRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: spacing.md,
  },
  uploadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingVertical: 12,
  },
  uploadBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  presetScroll: {
    maxHeight: 220,
    marginBottom: spacing.md,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetCard: {
    width: '23%',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: radii.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  presetCardActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  presetCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  presetEmoji: {
    fontSize: 22,
  },
  presetLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  presetLabelActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  savingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  savingText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  footerBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  footerBtn: {
    flex: 1,
  },
});
