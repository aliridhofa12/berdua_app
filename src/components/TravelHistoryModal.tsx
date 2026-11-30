import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { fetchLocationHistory } from '../services/locationService';
import { colors, radii, spacing } from '../theme/theme';
import { LocationHistoryPoint } from '../types';
import {
  formatClockTime,
  formatIndonesianDate,
  getTodayDateKey,
} from '../utils/date';
import { formatDistance, formatSpeedKmh } from '../utils/geo';
import { EmptyState } from './EmptyState';
import { PrimaryButton } from './PrimaryButton';

type TargetOwner = 'partner' | 'me';
type RangeFilter = 'today' | 'yesterday' | 'week';

interface TravelHistoryModalProps {
  visible: boolean;
  coupleId: string;
  myUid: string;
  partnerUid: string;
  myName: string;
  partnerName: string;
  onClose: () => void;
  onShowRoute: (points: LocationHistoryPoint[], label: string) => void;
}

export function TravelHistoryModal({
  visible,
  coupleId,
  myUid,
  partnerUid,
  myName,
  partnerName,
  onClose,
  onShowRoute,
}: TravelHistoryModalProps) {
  const [owner, setOwner] = useState<TargetOwner>('partner');
  const [range, setRange] = useState<RangeFilter>('today');
  const [points, setPoints] = useState<LocationHistoryPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeUid = owner === 'partner' ? partnerUid : myUid;
  const activeName = owner === 'partner' ? partnerName : myName;

  const loadHistory = useCallback(async () => {
    if (!visible || !coupleId || !activeUid) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLocationHistory(coupleId, activeUid, 7);
      setPoints(data);
    } catch {
      setErrorMsg(
        'Belum bisa memuat riwayat. Pastikan tabel location_history sudah dijalankan di SQL Editor Supabase.'
      );
      setPoints([]);
    } finally {
      setLoading(false);
    }
  }, [visible, coupleId, activeUid]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const filteredPoints = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;

    return points.filter((p) => {
      if (range === 'today') return p.recordedAt >= todayStart;
      if (range === 'yesterday') {
        return p.recordedAt >= yesterdayStart && p.recordedAt < todayStart;
      }
      return true;
    });
  }, [points, range]);

  const stats = useMemo(() => {
    const totalMeters = filteredPoints.reduce(
      (sum, item) => sum + (item.distanceMeters || 0),
      0
    );
    const maxSpeed = filteredPoints.reduce(
      (max, item) => Math.max(max, item.speedKmh || 0),
      0
    );
    return {
      count: filteredPoints.length,
      totalDistance: formatDistance(totalMeters),
      maxSpeed: maxSpeed >= 2 ? `${Math.round(maxSpeed)} km/jam` : 'Diam',
    };
  }, [filteredPoints]);

  const handleShowRoute = () => {
    if (filteredPoints.length < 2) return;
    const rangeLabel =
      range === 'today'
        ? 'Hari Ini'
        : range === 'yesterday'
        ? 'Kemarin'
        : '7 Hari';
    // Urutkan kronologis (lama -> baru) untuk Polyline rute
    const chronological = [...filteredPoints].sort(
      (a, b) => a.recordedAt - b.recordedAt
    );
    onShowRoute(chronological, `${activeName} (${rangeLabel})`);
    onClose();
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
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.title}>Riwayat Perjalanan</Text>
              <Text style={styles.subtitle}>
                Tercatat saat pindah ≥ 100 m • Hapus otomatis tiap 7 hari
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Switcher Pasangan vs Kamu */}
          <View style={styles.segmentBar}>
            <TouchableOpacity
              onPress={() => setOwner('partner')}
              style={[
                styles.segmentItem,
                owner === 'partner' && styles.segmentItemActive,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  owner === 'partner' && styles.segmentTextActive,
                ]}
              >
                {partnerName}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setOwner('me')}
              style={[
                styles.segmentItem,
                owner === 'me' && styles.segmentItemActive,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  owner === 'me' && styles.segmentTextActive,
                ]}
              >
                {myName} (Kamu)
              </Text>
            </TouchableOpacity>
          </View>

          {/* Filter Hari */}
          <View style={styles.rangeRow}>
            {(
              [
                { key: 'today', label: 'Hari Ini' },
                { key: 'yesterday', label: 'Kemarin' },
                { key: 'week', label: '7 Hari' },
              ] as { key: RangeFilter; label: string }[]
            ).map((r) => {
              const active = range === r.key;
              return (
                <TouchableOpacity
                  key={r.key}
                  onPress={() => setRange(r.key)}
                  style={[styles.rangeChip, active && styles.rangeChipActive]}
                >
                  <Text
                    style={[
                      styles.rangeText,
                      active && styles.rangeTextActive,
                    ]}
                  >
                    {r.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Ringkasan */}
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{stats.count}</Text>
              <Text style={styles.statLabel}>Titik</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{stats.totalDistance}</Text>
              <Text style={styles.statLabel}>Perpindahan</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{stats.maxSpeed}</Text>
              <Text style={styles.statLabel}>Kecepatan Max</Text>
            </View>
          </View>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.loadingText}>Memuat riwayat...</Text>
            </View>
          ) : errorMsg ? (
            <View style={styles.centerBox}>
              <EmptyState
                icon="alert-circle-outline"
                title="Riwayat Belum Siap"
                subtitle={errorMsg}
              />
            </View>
          ) : filteredPoints.length === 0 ? (
            <View style={styles.centerBox}>
              <EmptyState
                icon="footsteps-outline"
                title="Belum ada perpindahan tercatat"
                subtitle="Titik riwayat akan tersimpan otomatis ketika perangkat berpindah ≥ 100 meter."
              />
            </View>
          ) : (
            <ScrollView
              style={styles.listScroll}
              showsVerticalScrollIndicator={false}
            >
              {filteredPoints.map((pt, idx) => {
                const dateKey = getTodayDateKey(new Date(pt.recordedAt));
                return (
                  <View key={pt.id} style={styles.timelineRow}>
                    <View style={styles.timelineCol}>
                      <View
                        style={[
                          styles.dot,
                          idx === 0 && styles.dotLatest,
                        ]}
                      />
                      {idx < filteredPoints.length - 1 && (
                        <View style={styles.line} />
                      )}
                    </View>
                    <View style={styles.timelineCard}>
                      <View style={styles.timelineTop}>
                        <Text style={styles.timeText}>
                          {formatClockTime(pt.recordedAt)}
                        </Text>
                        <Text style={styles.dateText}>
                          {formatIndonesianDate(dateKey)}
                        </Text>
                      </View>
                      <View style={styles.badgeRow}>
                        <View style={styles.distBadge}>
                          <Ionicons
                            name="navigate-outline"
                            size={12}
                            color={colors.primaryDark}
                          />
                          <Text style={styles.distBadgeText}>
                            {pt.distanceMeters > 0
                              ? `+${formatDistance(pt.distanceMeters)}`
                              : 'Titik awal'}
                          </Text>
                        </View>
                        <View style={styles.speedBadge}>
                          <Ionicons
                            name="speedometer-outline"
                            size={12}
                            color={colors.secondary}
                          />
                          <Text style={styles.speedBadgeText}>
                            {formatSpeedKmh(pt.speedKmh)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          )}

          <View style={styles.footerRow}>
            <PrimaryButton
              title="Tampilkan Rute di Peta"
              onPress={handleShowRoute}
              disabled={filteredPoints.length < 2}
              style={styles.footerBtn}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(35, 25, 45, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.lg,
    height: '82%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: radii.sm,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 8,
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
  rangeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  rangeChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radii.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  rangeChipActive: {
    backgroundColor: colors.secondaryLight,
    borderColor: colors.secondary,
  },
  rangeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  rangeTextActive: {
    color: colors.secondary,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statVal: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  statLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    marginTop: 2,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 8,
  },
  listScroll: {
    flex: 1,
  },
  timelineRow: {
    flexDirection: 'row',
    minHeight: 68,
  },
  timelineCol: {
    width: 24,
    alignItems: 'center',
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.secondary,
    marginTop: 6,
  },
  dotLatest: {
    backgroundColor: colors.primary,
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  line: {
    width: 2,
    flex: 1,
    backgroundColor: colors.border,
    marginVertical: 3,
  },
  timelineCard: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    marginBottom: 8,
  },
  timelineTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  timeText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  dateText: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  distBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  distBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  speedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.secondaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  speedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.secondary,
  },
  footerRow: {
    paddingTop: spacing.sm,
  },
  footerBtn: {
    width: '100%',
  },
});
