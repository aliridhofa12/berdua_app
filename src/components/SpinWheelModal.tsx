import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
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
import { radii, spacing } from '../theme/theme';
import { useResponsiveLayout } from '../utils/responsive';
import { PrimaryButton } from './PrimaryButton';

const WHEEL_CUSTOM_KEY = '@berdua/wheel_custom_items';

type WheelPresetKey = 'food' | 'activity' | 'custom';

const FOOD_OPTIONS = [
  'Bakso / Mie Ayam',
  'Sate / Pecel Lele',
  'Seblak / Pedas',
  'Ayam Geprek',
  'Nasi Goreng',
  'Sushi / Ramen',
  'Kopi & Roti',
  'Masak Bareng',
];

const ACTIVITY_OPTIONS = [
  'Nonton Film',
  'Jalan Sore',
  'Kulineran Malam',
  'Main Game Berdua',
  'Ngopi Santai',
  'Foto-foto Lucu',
  'Karaoke di Kamar',
  'Hunting Jajanan',
];

const SLICE_PALETTE = [
  '#E85D75',
  '#6C5CE7',
  '#F39C12',
  '#2ECC71',
  '#E84393',
  '#0984E3',
  '#00B894',
  '#FD79A8',
];

interface SpinWheelModalProps {
  visible: boolean;
  onClose: () => void;
  onSendToChat?: (resultText: string) => Promise<void> | void;
}

export function SpinWheelModal({
  visible,
  onClose,
  onSendToChat,
}: SpinWheelModalProps) {
  const { colors } = useAppTheme();
  const { modalSheetStyle } = useResponsiveLayout();

  const [preset, setPreset] = useState<WheelPresetKey>('food');
  const [customItems, setCustomItems] = useState<string[]>([
    'Martabak',
    'Mixue / Es Krim',
    'Burger',
  ]);
  const [newItemInput, setNewItemInput] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [sendingChat, setSendingChat] = useState(false);

  const rotationAnim = useRef(new Animated.Value(0)).current;
  const currentRotationRef = useRef(0);

  useEffect(() => {
    AsyncStorage.getItem(WHEEL_CUSTOM_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (v): v is string => typeof v === 'string' && v.trim().length > 0
          );
          if (valid.length > 0) setCustomItems(valid);
        }
      })
      .catch(() => {});
  }, []);

  const items = useMemo(() => {
    if (preset === 'food') return FOOD_OPTIONS;
    if (preset === 'activity') return ACTIVITY_OPTIONS;
    return customItems;
  }, [preset, customItems]);

  const persistCustomItems = (next: string[]) => {
    setCustomItems(next);
    AsyncStorage.setItem(WHEEL_CUSTOM_KEY, JSON.stringify(next)).catch(() => {});
  };

  const handleAddCustom = () => {
    const clean = newItemInput.trim();
    if (!clean) return;
    if (customItems.includes(clean)) {
      setNewItemInput('');
      return;
    }
    persistCustomItems([...customItems, clean]);
    setNewItemInput('');
  };

  const handleRemoveCustom = (idx: number) => {
    persistCustomItems(customItems.filter((_, i) => i !== idx));
  };

  const handleSpin = () => {
    if (spinning) return;
    if (items.length < 2) {
      Alert.alert(
        'Pilihan Kurang',
        'Tambahkan minimal 2 pilihan sebelum memutar roda!'
      );
      return;
    }

    setSpinning(true);
    setWinner(null);

    const chosenIdx = Math.floor(Math.random() * items.length);
    const chosenItem = items[chosenIdx];
    const extraSpins = 360 * (4 + Math.floor(Math.random() * 2));
    const randomOffset = Math.floor(Math.random() * 360);
    const nextAngle = currentRotationRef.current + extraSpins + randomOffset;

    Animated.timing(rotationAnim, {
      toValue: nextAngle,
      duration: 2400,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      currentRotationRef.current = nextAngle;
      setWinner(chosenItem);
      setSpinning(false);
    });
  };

  const handleShareWinner = async () => {
    if (!winner || !onSendToChat) return;
    setSendingChat(true);
    try {
      const label =
        preset === 'food'
          ? 'Menu makan kita hari ini'
          : preset === 'activity'
            ? 'Aktivitas kencan kita'
            : 'Pilihan roda berdua';
      await onSendToChat(`🎲 Hasil Spin Wheel — ${label}: **${winner}**!`);
      Alert.alert('Terkirim ke Chat 💬', `"${winner}" dikirim ke chat berdua.`);
      onClose();
    } finally {
      setSendingChat(false);
    }
  };

  const spinInterpolate = rotationAnim.interpolate({
    inputRange: [0, 3600],
    outputRange: ['0deg', '3600deg'],
  });

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior="padding"
        style={[styles.backdrop, { backgroundColor: colors.backdrop }]}
      >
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
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: colors.text }]}>
                Spin the Wheel 🎲
              </Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Solusi cepat pas bingung mau makan apa atau ngapain berdua
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Preset tabs */}
          <View style={styles.presetTabs}>
            {(
              [
                { key: 'food', label: '🍽️ Makan Apa?' },
                { key: 'activity', label: '🎬 Aktivitas' },
                { key: 'custom', label: '✏️ Sendiri' },
              ] as { key: WheelPresetKey; label: string }[]
            ).map((tab) => {
              const active = preset === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => {
                    setPreset(tab.key);
                    setWinner(null);
                  }}
                  style={[
                    styles.presetTab,
                    {
                      backgroundColor: active
                        ? colors.primaryLight
                        : colors.background,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.presetTabText,
                      {
                        color: active
                          ? colors.primaryDark
                          : colors.textSecondary,
                      },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Visual Wheel Disc */}
            <View style={styles.wheelStage}>
              <Ionicons
                name="caret-down"
                size={26}
                color={colors.primary}
                style={styles.pointer}
              />
              <Animated.View
                style={[
                  styles.wheelDisc,
                  {
                    borderColor: colors.primary,
                    backgroundColor: colors.surfaceAlt,
                    transform: [{ rotate: spinInterpolate }],
                  },
                ]}
              >
                {items.slice(0, 8).map((_, idx) => {
                  const angle = (360 / Math.min(8, items.length)) * idx;
                  const dotColor = SLICE_PALETTE[idx % SLICE_PALETTE.length];
                  return (
                    <View
                      key={idx}
                      style={[
                        styles.spokeWrap,
                        { transform: [{ rotate: `${angle}deg` }] },
                      ]}
                    >
                      <View
                        style={[styles.spokeDot, { backgroundColor: dotColor }]}
                      />
                    </View>
                  );
                })}
                <View
                  style={[
                    styles.wheelHub,
                    {
                      backgroundColor: colors.primary,
                      borderColor: colors.surface,
                    },
                  ]}
                >
                  <Ionicons name="sparkles" size={22} color={colors.white} />
                </View>
              </Animated.View>
            </View>

            {winner && (
              <View
                style={[
                  styles.winnerCard,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.primary,
                  },
                ]}
              >
                <Text
                  style={[styles.winnerLabel, { color: colors.primaryDark }]}
                >
                  TERPILIH UNTUK KALIAN 🎉
                </Text>
                <Text style={[styles.winnerText, { color: colors.text }]}>
                  {winner}
                </Text>
                {onSendToChat && (
                  <PrimaryButton
                    title="Kirim Hasil ke Chat 💬"
                    variant="secondary"
                    onPress={handleShareWinner}
                    loading={sendingChat}
                    style={styles.shareBtn}
                  />
                )}
              </View>
            )}

            <PrimaryButton
              title={
                spinning
                  ? 'Memutar...'
                  : winner
                    ? 'Putar Lagi 🎲'
                    : 'Putar Roda Sekarang! 🎲'
              }
              onPress={handleSpin}
              loading={spinning}
              style={styles.spinBtn}
            />

            {preset === 'custom' && (
              <View style={styles.customInputRow}>
                <TextInput
                  value={newItemInput}
                  onChangeText={setNewItemInput}
                  placeholder="Tambah opsi (misal: Soto)"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                  onSubmitEditing={handleAddCustom}
                />
                <TouchableOpacity
                  onPress={handleAddCustom}
                  style={[styles.addBtn, { backgroundColor: colors.primary }]}
                >
                  <Ionicons name="add" size={20} color={colors.white} />
                </TouchableOpacity>
              </View>
            )}

            <Text style={[styles.listLabel, { color: colors.textMuted }]}>
              DAFTAR PILIHAN ({items.length})
            </Text>
            <View style={styles.chipsWrap}>
              {items.map((item, idx) => (
                <View
                  key={`${item}-${idx}`}
                  style={[
                    styles.itemChip,
                    {
                      backgroundColor: colors.background,
                      borderColor:
                        winner === item ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.chipColorDot,
                      {
                        backgroundColor:
                          SLICE_PALETTE[idx % SLICE_PALETTE.length],
                      },
                    ]}
                  />
                  <Text style={[styles.itemChipText, { color: colors.text }]}>
                    {item}
                  </Text>
                  {preset === 'custom' && (
                    <TouchableOpacity
                      onPress={() => handleRemoveCustom(idx)}
                      hitSlop={6}
                    >
                      <Ionicons
                        name="close-circle"
                        size={16}
                        color={colors.textMuted}
                      />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
  headerText: {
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
  presetTabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  presetTab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: 'center',
  },
  presetTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  wheelStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: spacing.sm,
  },
  pointer: {
    marginBottom: -8,
    zIndex: 2,
  },
  wheelDisc: {
    width: 148,
    height: 148,
    borderRadius: 74,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spokeWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    paddingTop: 10,
  },
  spokeDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  wheelHub: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  winnerCard: {
    borderRadius: radii.md,
    borderWidth: 1.5,
    padding: spacing.md,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  winnerLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  winnerText: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 4,
    textAlign: 'center',
  },
  shareBtn: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
  spinBtn: {
    marginVertical: spacing.md,
  },
  customInputRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
  addBtn: {
    width: 44,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingBottom: spacing.sm,
  },
  itemChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipColorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  itemChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
