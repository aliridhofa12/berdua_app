import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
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
import {
  createSavedPlace,
  deleteSavedPlace,
} from '../services/savedPlacesService';
import { useAppTheme } from '../context/ThemeContext';
import { AppColors, radii, spacing } from '../theme/theme';
import { SavedPlace } from '../types';
import { useResponsiveLayout } from '../utils/responsive';
import { PrimaryButton } from './PrimaryButton';

const EMOJI_PRESETS = ['🏠', '🏢', '🎓', '🛏️', '☕', '❤️'];
const RADIUS_OPTIONS = [100, 150, 300];

type CoordinateSource = 'mine' | 'partner' | 'center';

interface SavedPlacesModalProps {
  visible: boolean;
  coupleId: string;
  uid: string;
  places: SavedPlace[];
  myLocation: { latitude: number; longitude: number } | null;
  partnerLocation: { latitude: number; longitude: number } | null;
  mapCenter: { latitude: number; longitude: number } | null;
  onClose: () => void;
  onFocusPlace: (place: SavedPlace) => void;
}

export function SavedPlacesModal({
  visible,
  coupleId,
  uid,
  places,
  myLocation,
  partnerLocation,
  mapCenter,
  onClose,
  onFocusPlace,
}: SavedPlacesModalProps) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🏠');
  const [radiusMeters, setRadiusMeters] = useState(150);
  const [source, setSource] = useState<CoordinateSource>('mine');
  const [saving, setSaving] = useState(false);
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { modalSheetStyle } = useResponsiveLayout();

  const selectedCoord = useMemo(() => {
    if (source === 'mine' && myLocation) return myLocation;
    if (source === 'partner' && partnerLocation) return partnerLocation;
    if (source === 'center' && mapCenter) return mapCenter;
    return myLocation ?? partnerLocation ?? mapCenter;
  }, [source, myLocation, partnerLocation, mapCenter]);

  const handleSave = async () => {
    if (!coupleId || !uid) return;
    if (!name.trim()) {
      Alert.alert(
        'Nama Kosong',
        'Masukkan nama tempat (misal: Rumah, Kantor, atau Kampus).'
      );
      return;
    }
    if (!selectedCoord) {
      Alert.alert(
        'Koordinat Belum Tersedia',
        'Tunggu sinyal GPS atau geser peta ke lokasi yang ingin disimpan.'
      );
      return;
    }

    setSaving(true);
    try {
      await createSavedPlace(coupleId, {
        name: name.trim(),
        emoji,
        latitude: selectedCoord.latitude,
        longitude: selectedCoord.longitude,
        radiusMeters,
        createdBy: uid,
      });
      setName('');
      Alert.alert(
        'Tersimpan!',
        `"${name.trim()}" ditambahkan. Kamu akan mendapat notifikasi saat pasangan tiba atau berangkat dari sini.`
      );
    } catch {
      Alert.alert(
        'Gagal Menyimpan Tempat',
        'Pastikan tabel saved_places sudah dijalankan di SQL Editor Supabase dan internet aktif.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (place: SavedPlace) => {
    Alert.alert(
      'Hapus Tempat Tersimpan',
      `Yakin ingin menghapus "${place.emoji} ${place.name}"?`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteSavedPlace(coupleId, place.id);
            } catch {
              Alert.alert('Gagal', 'Tidak dapat menghapus tempat saat ini.');
            }
          },
        },
      ]
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View style={[styles.sheet, modalSheetStyle]}>
          <View style={styles.sheetHandle} />
          <View style={styles.headerRow}>
            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>Tempat Tersimpan 📍</Text>
              <Text style={styles.subtitle}>
                Dapatkan notifikasi otomatis saat pasangan tiba atau berangkat
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {places.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  Belum ada tempat tersimpan. Tambahkan Rumah, Kos, atau Kantor
                  di bawah ini.
                </Text>
              </View>
            ) : (
              <View style={styles.listWrap}>
                {places.map((place) => (
                  <View key={place.id} style={styles.placeRow}>
                    <TouchableOpacity
                      style={styles.placeMain}
                      onPress={() => {
                        onFocusPlace(place);
                        onClose();
                      }}
                    >
                      <Text style={styles.placeEmoji}>{place.emoji}</Text>
                      <View style={styles.placeInfo}>
                        <Text style={styles.placeName}>{place.name}</Text>
                        <Text style={styles.placeMeta}>
                          Radius {place.radiusMeters} m • Tap untuk lihat di peta
                        </Text>
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleDelete(place)}
                      hitSlop={8}
                      style={styles.deleteBtn}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={18}
                        color={colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.formSection}>
              <Text style={styles.formHeading}>Tambah Tempat Baru</Text>

              <Text style={styles.fieldLabel}>Nama Tempat</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Misal: Rumah Endah, Kantor, Kampus"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                maxLength={40}
              />

              <Text style={styles.fieldLabel}>Ikon</Text>
              <View style={styles.chipRow}>
                {EMOJI_PRESETS.map((item) => (
                  <TouchableOpacity
                    key={item}
                    onPress={() => setEmoji(item)}
                    style={[
                      styles.emojiChip,
                      emoji === item && styles.chipActive,
                    ]}
                  >
                    <Text style={styles.emojiChipText}>{item}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Ambil Titik Lokasi Dari</Text>
              <View style={styles.chipRow}>
                <TouchableOpacity
                  disabled={!myLocation}
                  onPress={() => setSource('mine')}
                  style={[
                    styles.choiceChip,
                    source === 'mine' && styles.chipActive,
                    !myLocation && styles.chipDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      source === 'mine' && styles.choiceChipTextActive,
                    ]}
                  >
                    Lokasiku
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={!partnerLocation}
                  onPress={() => setSource('partner')}
                  style={[
                    styles.choiceChip,
                    source === 'partner' && styles.chipActive,
                    !partnerLocation && styles.chipDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      source === 'partner' && styles.choiceChipTextActive,
                    ]}
                  >
                    Pasangan
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={!mapCenter}
                  onPress={() => setSource('center')}
                  style={[
                    styles.choiceChip,
                    source === 'center' && styles.chipActive,
                    !mapCenter && styles.chipDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      source === 'center' && styles.choiceChipTextActive,
                    ]}
                  >
                    Tengah Peta
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>Radius Deteksi</Text>
              <View style={styles.chipRow}>
                {RADIUS_OPTIONS.map((rad) => (
                  <TouchableOpacity
                    key={rad}
                    onPress={() => setRadiusMeters(rad)}
                    style={[
                      styles.choiceChip,
                      radiusMeters === rad && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceChipText,
                        radiusMeters === rad && styles.choiceChipTextActive,
                      ]}
                    >
                      {rad} m
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <PrimaryButton
                title="Simpan Tempat Ini"
                onPress={handleSave}
                loading={saving}
                style={styles.saveBtn}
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  emptyBox: {
    backgroundColor: colors.background,
    borderRadius: radii.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  emptyText: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  listWrap: {
    gap: 8,
    marginBottom: spacing.md,
  },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  placeMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  placeEmoji: {
    fontSize: 22,
  },
  placeInfo: {
    flex: 1,
  },
  placeName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  placeMeta: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  deleteBtn: {
    padding: 4,
  },
  formSection: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  formHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    marginBottom: spacing.sm,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  emojiChip: {
    width: 40,
    height: 36,
    borderRadius: radii.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiChipText: {
    fontSize: 18,
  },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  chipDisabled: {
    opacity: 0.45,
  },
  choiceChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  choiceChipTextActive: {
    color: colors.primaryDark,
  },
  saveBtn: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
});
