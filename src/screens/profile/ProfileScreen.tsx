import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { AvatarPickerModal } from '../../components/AvatarPickerModal';
import { Card } from '../../components/Card';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useAuth } from '../../context/AuthContext';
import { logoutUser } from '../../services/authService';
import {
  unpairCouple,
  updateAnniversaryDate,
} from '../../services/coupleService';
import {
  isBackgroundTrackingActive,
  setLocationSharingEnabled,
} from '../../services/locationService';
import { presentLocalNotificationAsync } from '../../services/notificationService';
import { colors, radii, spacing } from '../../theme/theme';
import {
  calculateDaysTogether,
  formatIndonesianDate,
  getTodayDateKey,
  isValidDateKey,
} from '../../utils/date';
import { useResponsiveLayout } from '../../utils/responsive';

export function ProfileScreen() {
  const {
    authUser,
    userProfile,
    partnerProfile,
    couple,
    openPairingScreen,
    refreshProfile,
    pushPermissionStatus,
    retryPushRegistration,
  } = useAuth();
  const [bgActive, setBgActive] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [annivModalOpen, setAnnivModalOpen] = useState(false);
  const [annivInput, setAnnivInput] = useState(
    couple?.anniversaryDate ?? getTodayDateKey()
  );
  const [savingAnniv, setSavingAnniv] = useState(false);
  const [unpairing, setUnpairing] = useState(false);
  const [retryingPush, setRetryingPush] = useState(false);
  const { insets, horizontalPadding, contentContainerStyle, dialogCardStyle } =
    useResponsiveLayout();

  const uid = authUser?.id ?? '';
  const coupleId = couple?.id ?? '';
  const sharingEnabled = userProfile?.locationSharingEnabled !== false;

  useEffect(() => {
    isBackgroundTrackingActive().then(setBgActive);
  }, []);

  const handleToggleSharing = async (value: boolean) => {
    if (!uid || !coupleId) return;
    await setLocationSharingEnabled(uid, coupleId, value);
    if (!value) {
      setBgActive(false);
    }
  };

  const handleSaveAnniv = async () => {
    if (!coupleId) return;
    if (!isValidDateKey(annivInput.trim())) {
      Alert.alert(
        'Format Salah',
        'Masukkan tanggal jadian dengan format YYYY-MM-DD (misal: 2024-02-14).'
      );
      return;
    }
    setSavingAnniv(true);
    try {
      await updateAnniversaryDate(coupleId, annivInput.trim());
      setAnnivModalOpen(false);
    } finally {
      setSavingAnniv(false);
    }
  };

  const handleUnpair = () => {
    if (!coupleId || !uid) return;
    Alert.alert(
      'Putuskan Koneksi Pasangan?',
      'Hubungan akun kalian akan diputus dan data couple bersama akan dihapus. Lanjutkan?',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Ya, Putuskan',
          style: 'destructive',
          onPress: async () => {
            setUnpairing(true);
            try {
              await unpairCouple(coupleId);
            } catch {
              Alert.alert('Gagal', 'Tidak dapat memutus koneksi saat ini.');
            } finally {
              setUnpairing(false);
            }
          },
        },
      ]
    );
  };

  const handleCopyCode = async () => {
    if (!userProfile?.inviteCode) return;
    await Clipboard.setStringAsync(userProfile.inviteCode);
    Alert.alert('Tersalin', `Kode ${userProfile.inviteCode} berhasil disalin.`);
  };

  const handleShareCode = async () => {
    if (!userProfile?.inviteCode) return;
    await Share.share({
      message: `Yuk gabung di aplikasi Berdua! Masukkan kode undangan pasanganku: ${userProfile.inviteCode}`,
    });
  };

  const handleTestNotification = async () => {
    const sent = await presentLocalNotificationAsync(
      'Tes Notifikasi Berdua ❤️',
      'Notifikasi realtime dan suara sudah aktif di HP-mu!',
      { screen: 'Beranda' }
    );
    if (!sent) {
      Alert.alert(
        'Izin Notifikasi Diperlukan',
        'Aktifkan izin notifikasi untuk aplikasi Berdua di Pengaturan HP-mu agar pesan dan notif bisa tampil.'
      );
    }
  };

  const handleRetryPush = async () => {
    setRetryingPush(true);
    try {
      const ok = await retryPushRegistration();
      if (ok) {
        Alert.alert(
          'Berhasil',
          'Push notification FCM sudah aktif dan siap menerima pesan meski aplikasi ditutup.'
        );
      } else {
        Alert.alert(
          'Push FCM Belum Aktif',
          'Notifikasi realtime tetap jalan saat aplikasi terbuka/background. Agar tetap masuk saat aplikasi ditutup total, pastikan izin notifikasi aktif dan APK sudah terhubung dengan FCM (google-services.json).'
        );
      }
    } finally {
      setRetryingPush(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Keluar Akun', 'Yakin ingin keluar dari akun Berdua?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluar',
        style: 'destructive',
        onPress: () => logoutUser(),
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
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
        <Text style={styles.screenTitle}>Profil & Pengaturan</Text>

        {/* Couple Card */}
        <Card style={styles.card}>
          {couple ? (
            <>
              <View style={styles.coupleRow}>
                <View style={styles.personCol}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setAvatarModalOpen(true)}
                    style={styles.avatarTouch}
                  >
                    <Avatar
                      avatarUrl={userProfile?.avatarUrl}
                      name={userProfile?.displayName ?? 'Kamu'}
                      size={58}
                      fallbackColor={colors.secondary}
                    />
                    <View style={styles.cameraBadge}>
                      <Ionicons name="camera" size={12} color={colors.white} />
                    </View>
                  </TouchableOpacity>
                  <Text style={styles.personName}>
                    {userProfile?.displayName ?? 'Kamu'}
                  </Text>
                  <TouchableOpacity onPress={() => setAvatarModalOpen(true)}>
                    <Text style={styles.changeAvatarText}>Ganti Avatar</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.heartMid}>
                  <Ionicons name="heart" size={24} color={colors.primary} />
                </View>

                <View style={styles.personCol}>
                  <View style={styles.avatarTouch}>
                    <Avatar
                      avatarUrl={partnerProfile?.avatarUrl}
                      name={partnerProfile?.displayName ?? 'Pasangan'}
                      size={58}
                      fallbackColor={colors.primary}
                    />
                  </View>
                  <Text style={styles.personName}>
                    {partnerProfile?.displayName ?? 'Pasangan'}
                  </Text>
                  <Text style={styles.personEmail} numberOfLines={1}>
                    {partnerProfile?.email ?? 'Terhubung'}
                  </Text>
                </View>
              </View>

              <View style={styles.annivBox}>
                <Text style={styles.annivLabel}>Tanggal Jadian</Text>
                <Text style={styles.annivValue}>
                  {couple.anniversaryDate
                    ? `${formatIndonesianDate(
                        couple.anniversaryDate
                      )} (Hari ke-${calculateDaysTogether(
                        couple.anniversaryDate
                      )})`
                    : 'Belum diatur'}
                </Text>
                <PrimaryButton
                  title="Ubah Tanggal Jadian"
                  variant="outline"
                  onPress={() => {
                    setAnnivInput(couple.anniversaryDate ?? getTodayDateKey());
                    setAnnivModalOpen(true);
                  }}
                  style={styles.annivBtn}
                />
              </View>
            </>
          ) : (
            <View>
              <View style={styles.singleUserRow}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setAvatarModalOpen(true)}
                  style={styles.avatarTouch}
                >
                  <Avatar
                    avatarUrl={userProfile?.avatarUrl}
                    name={userProfile?.displayName ?? 'Kamu'}
                    size={58}
                    fallbackColor={colors.secondary}
                  />
                  <View style={styles.cameraBadge}>
                    <Ionicons name="camera" size={12} color={colors.white} />
                  </View>
                </TouchableOpacity>
                <View style={styles.singleUserInfo}>
                  <Text style={styles.personName}>
                    {userProfile?.displayName ?? 'Kamu'}
                  </Text>
                  <Text style={styles.personEmail}>{userProfile?.email}</Text>
                  <TouchableOpacity onPress={() => setAvatarModalOpen(true)}>
                    <Text style={styles.changeAvatarText}>Ganti Avatar</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.annivBox}>
                <Text style={styles.annivLabel}>
                  BELUM TERHUBUNG DENGAN PASANGAN
                </Text>
                <Text style={styles.inviteCodeBig}>
                  {userProfile?.inviteCode ?? '------'}
                </Text>
                <View style={styles.codeBtnRow}>
                  <PrimaryButton
                    title="Salin Kode"
                    variant="outline"
                    onPress={handleCopyCode}
                    style={styles.modalBtn}
                  />
                  <PrimaryButton
                    title="Bagikan"
                    variant="secondary"
                    onPress={handleShareCode}
                    style={styles.modalBtn}
                  />
                </View>
                <PrimaryButton
                  title="Hubungkan Pasangan ❤️"
                  onPress={openPairingScreen}
                  style={styles.annivBtn}
                />
              </View>
            </View>
          )}
        </Card>

        {/* Privacy & Status */}
        <Card style={styles.card}>
          <Text style={styles.sectionTitle}>Privasi & Lokasi</Text>

          {couple && (
            <>
              <View style={styles.rowBetween}>
                <View style={styles.rowTextWrap}>
                  <Text style={styles.rowTitle}>Bagikan Lokasiku</Text>
                  <Text style={styles.rowSub}>
                    Izinkan pasangan melihat posisi GPS terkinimu
                  </Text>
                </View>
                <Switch
                  value={sharingEnabled}
                  onValueChange={handleToggleSharing}
                  trackColor={{ false: '#D5CED8', true: colors.primaryLight }}
                  thumbColor={sharingEnabled ? colors.primary : '#F4F3F4'}
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.rowBetween}>
                <Text style={styles.rowTitle}>Tracking Background</Text>
                <Text style={styles.statusTag}>
                  {bgActive ? 'Aktif' : 'Nonaktif'}
                </Text>
              </View>

              <View style={styles.divider} />
            </>
          )}

          <View style={styles.notifSection}>
            <View style={styles.notifHeaderRow}>
              <Text style={styles.rowTitle}>Notifikasi</Text>
              <View
                style={[
                  styles.statusBadge,
                  userProfile?.expoPushToken
                    ? styles.statusBadgeReady
                    : pushPermissionStatus === 'denied'
                      ? styles.statusBadgeDenied
                      : undefined,
                ]}
              >
                <Text
                  style={[
                    styles.statusTag,
                    userProfile?.expoPushToken
                      ? styles.statusReady
                      : pushPermissionStatus === 'denied'
                        ? styles.statusDenied
                        : undefined,
                  ]}
                >
                  {userProfile?.expoPushToken
                    ? 'Aktif (Push + Realtime)'
                    : pushPermissionStatus === 'denied'
                      ? 'Izin Ditolak'
                      : 'Realtime Lokal (Butuh FCM)'}
                </Text>
              </View>
            </View>
            <Text style={styles.rowSub}>
              {userProfile?.expoPushToken
                ? 'Push & notifikasi realtime aktif meski aplikasi ditutup'
                : pushPermissionStatus === 'denied'
                  ? 'Izin notifikasi ditolak di pengaturan perangkat'
                  : 'Notifikasi realtime aktif saat aplikasi berjalan (butuh FCM untuk saat app ditutup)'}
            </Text>
          </View>

          <View style={styles.notifBtnRow}>
            <PrimaryButton
              title="Tes Notifikasi"
              variant="outline"
              onPress={handleTestNotification}
              style={styles.modalBtn}
            />
            {!userProfile?.expoPushToken && (
              <PrimaryButton
                title="Muat Ulang Token"
                variant="secondary"
                onPress={handleRetryPush}
                loading={retryingPush}
                style={styles.modalBtn}
              />
            )}
          </View>
        </Card>

        {/* Account Actions */}
        <Card style={styles.card}>
          {couple && (
            <PrimaryButton
              title="Putuskan Koneksi Pasangan"
              variant="outline"
              onPress={handleUnpair}
              loading={unpairing}
              style={styles.actionSpacing}
            />
          )}
          <PrimaryButton
            title="Keluar dari Akun"
            variant="danger"
            onPress={handleLogout}
          />
        </Card>
      </ScrollView>

      <AvatarPickerModal
        visible={avatarModalOpen}
        uid={uid}
        displayName={userProfile?.displayName}
        currentAvatarUrl={userProfile?.avatarUrl}
        onClose={() => setAvatarModalOpen(false)}
        onUpdated={refreshProfile}
      />

      <Modal
        visible={annivModalOpen}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setAnnivModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, dialogCardStyle]}>
            <Text style={styles.modalTitle}>Ubah Tanggal Jadian</Text>
            <Text style={styles.modalSub}>
              Format: YYYY-MM-DD (contoh: 2024-02-14)
            </Text>
            <TextInput
              value={annivInput}
              onChangeText={setAnnivInput}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
            <View style={styles.modalActions}>
              <PrimaryButton
                title="Batal"
                variant="outline"
                onPress={() => setAnnivModalOpen(false)}
                style={styles.modalBtn}
              />
              <PrimaryButton
                title="Simpan"
                onPress={handleSaveAnniv}
                loading={savingAnniv}
                style={styles.modalBtn}
              />
            </View>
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
  scroll: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    marginBottom: spacing.md,
  },
  card: {
    marginBottom: spacing.md,
  },
  coupleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  personCol: {
    flex: 1,
    alignItems: 'center',
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  avatarLetter: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.white,
  },
  personName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  personEmail: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  heartMid: {
    paddingHorizontal: 8,
  },
  annivBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radii.sm,
    padding: spacing.md,
    alignItems: 'center',
  },
  annivLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  annivValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    marginTop: 4,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  annivBtn: {
    alignSelf: 'stretch',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  rowTextWrap: {
    flex: 1,
    marginRight: spacing.sm,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  rowSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  statusTag: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.secondary,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 8,
  },
  actionSpacing: {
    marginBottom: spacing.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(35, 25, 45, 0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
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
  input: {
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
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtn: {
    flex: 1,
  },
  singleUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: spacing.md,
  },
  singleUserInfo: {
    flex: 1,
  },
  inviteCodeBig: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 4,
    color: colors.primaryDark,
    marginVertical: 8,
  },
  codeBtnRow: {
    flexDirection: 'row',
    gap: 10,
    alignSelf: 'stretch',
    marginBottom: spacing.sm,
  },
  avatarTouch: {
    position: 'relative',
    marginBottom: 8,
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.surface,
  },
  changeAvatarText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    marginTop: 2,
  },
  statusReady: {
    color: colors.success,
  },
  statusDenied: {
    color: colors.danger,
  },
  notifBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: spacing.md,
  },
  notifSection: {
    paddingVertical: 6,
  },
  notifHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  statusBadge: {
    backgroundColor: colors.secondaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  statusBadgeReady: {
    backgroundColor: colors.successLight,
  },
  statusBadgeDenied: {
    backgroundColor: colors.dangerLight,
  },
});
