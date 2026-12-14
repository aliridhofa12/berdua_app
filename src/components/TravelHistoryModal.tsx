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
import { useAppTheme } from '../context/ThemeContext';
import { AppColors, radii, spacing } from '../theme/theme';
import { LocationHistoryPoint } from '../types';
import {
  formatClockTime,
  formatIndonesianDate,
  getTodayDateKey,
} from '../utils/date';
import { formatDistance, formatSpeedKmh } from '../utils/geo';
import {
  TravelTrip,
  formatDurationMinutes,
  segmentLocationHistoryIntoTrips,
} from '../utils/trips';
import { useResponsiveLayout } from '../utils/responsive';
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
  onShowTripRoute: (trip: TravelTrip, ownerName: string) => void;
  onFocusPoint: (lat: number, lon: number, label: string) => void;
}

export function TravelHistoryModal({
  visible,
  coupleId,
  myUid,
  partnerUid,
  myName,
  partnerName,
  onClose,
  onShowTripRoute,
  onFocusPoint,
}: TravelHistoryModalProps) {
  const [owner, setOwner] = useState<TargetOwner>('partner');
  const [range, setRange] = useState<RangeFilter>('today');
  const [points, setPoints] = useState<LocationHistoryPoint[]>([]);
  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { modalSheetStyle, insets } = useResponsiveLayout();

  const activeUid = owner === 'partner' ? partnerUid : myUid;
  const activeName = owner === 'partner' ? partnerName : myName;

  const loadHistory = useCallback(async () => {
    if (!visible || !coupleId || !activeUid) return;
    setLoading(true);
    setErrorMsg(null);
    setExpandedTripId(null);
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

  const trips = useMemo(
    () => segmentLocationHistoryIntoTrips(filteredPoints),
    [filteredPoints]
  );

  const stats = useMemo(() => {
    const totalMeters = trips.reduce(
      (sum, trip) => sum + trip.distanceMeters,
      0
    );
    const maxSpeed = trips.reduce(
      (max, trip) => Math.max(max, trip.maxSpeedKmh),
      0
    );
    return {
      tripCount: trips.length,
      totalDistance: formatDistance(totalMeters),
      maxSpeed: maxSpeed >= 2 ? `${Math.round(maxSpeed)} km/jam` : 'Diam',
    };
  }, [trips]);

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            modalSheetStyle,
            { paddingBottom: Math.max(spacing.md, insets.bottom + spacing.xs) },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.headerRow}>
            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>Riwayat Perjalanan</Text>
              <Text style={styles.subtitle}>
                Dipisah per perjalanan (jeda &gt; 15 mnt) • Hapus otomatis 7 hari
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
                  onPress={() => {
                    setRange(r.key);
                    setExpandedTripId(null);
                  }}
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
              <Text style={styles.statVal}>{stats.tripCount}</Text>
              <Text style={styles.statLabel}>Perjalanan</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{stats.totalDistance}</Text>
              <Text style={styles.statLabel}>Total Jarak</Text>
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
          ) : trips.length === 0 ? (
            <View style={styles.centerBox}>
              <EmptyState
                icon="footsteps-outline"
                title="Belum ada perjalanan tercatat"
                subtitle="Titik riwayat akan tersimpan otomatis ketika perangkat berpindah ≥ 100 meter."
              />
            </View>
          ) : (
            <ScrollView
              style={styles.listScroll}
              showsVerticalScrollIndicator={false}
            >
              {trips.map((trip, idx) => {
                const tripNumber = trips.length - idx;
                const dateKey = getTodayDateKey(new Date(trip.startedAt));
                const isExpanded = expandedTripId === trip.id;
                const hasRoute = trip.points.length >= 2;
                const singlePt = trip.points[0];

                return (
                  <View key={trip.id} style={styles.tripCard}>
                    <View style={styles.tripHeader}>
                      <View>
                        <Text style={styles.tripTitle}>
                          Perjalanan {tripNumber} •{' '}
                          {formatClockTime(trip.startedAt)}
                          {hasRoute ? ` – ${formatClockTime(trip.endedAt)}` : ''}
                        </Text>
                        <Text style={styles.tripDate}>
                          {formatIndonesianDate(dateKey)} • {trip.points.length}{' '}
                          titik
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() =>
                          setExpandedTripId(isExpanded ? null : trip.id)
                        }
                        style={styles.detailToggle}
                      >
                        <Text style={styles.detailToggleText}>
                          {isExpanded ? 'Tutup' : 'Detail'}
                        </Text>
                        <Ionicons
                          name={isExpanded ? 'chevron-up' : 'chevron-down'}
                          size={14}
                          color={colors.secondary}
                        />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.badgeRow}>
                      <View style={styles.distBadge}>
                        <Ionicons
                          name="navigate-outline"
                          size={12}
                          color={colors.primaryDark}
                        />
                        <Text style={styles.distBadgeText}>
                          {hasRoute
                            ? formatDistance(trip.distanceMeters)
                            : '1 titik lokasi'}
                        </Text>
                      </View>
                      {hasRoute && (
                        <View style={styles.durBadge}>
                          <Ionicons
                            name="time-outline"
                            size={12}
                            color={colors.textSecondary}
                          />
                          <Text style={styles.durBadgeText}>
                            {formatDurationMinutes(trip.durationMinutes)}
                          </Text>
                        </View>
                      )}
                      <View style={styles.speedBadge}>
                        <Ionicons
                          name="speedometer-outline"
                          size={12}
                          color={colors.secondary}
                        />
                        <Text style={styles.speedBadgeText}>
                          {formatSpeedKmh(trip.maxSpeedKmh)}
                        </Text>
                      </View>
                    </View>

                    {isExpanded && (
                      <View style={styles.pointsDetailBox}>
                        {[...trip.points].reverse().map((pt) => (
                          <View key={pt.id} style={styles.pointRow}>
                            <Text style={styles.pointTime}>
                              {formatClockTime(pt.recordedAt)}
                            </Text>
                            <Text style={styles.pointMeta}>
                              {pt.distanceMeters > 0
                                ? `+${formatDistance(pt.distanceMeters)}`
                                : 'Titik awal'}{' '}
                              • {formatSpeedKmh(pt.speedKmh)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    <PrimaryButton
                      title={
                        hasRoute
                          ? 'Tampilkan Rute Jalan di Peta'
                          : 'Lihat Titik di Peta'
                      }
                      variant={hasRoute ? 'primary' : 'outline'}
                      onPress={() => {
                        if (hasRoute) {
                          onShowTripRoute(trip, activeName);
                        } else {
                          onFocusPoint(
                            singlePt.latitude,
                            singlePt.longitude,
                            `${activeName} (${formatClockTime(
                              singlePt.recordedAt
                            )})`
                          );
                        }
                        onClose();
                      }}
                      style={styles.tripBtn}
                    />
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
    height: '84%',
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
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  headerTextWrap: {
    flex: 1,
    marginRight: spacing.sm,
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
  tripCard: {
    backgroundColor: colors.background,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  tripHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  tripTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  tripDate: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  detailToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: colors.secondaryLight,
  },
  detailToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.secondary,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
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
  durBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  durBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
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
  pointsDetailBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 8,
    marginBottom: 10,
    gap: 6,
  },
  pointRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pointTime: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  pointMeta: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  tripBtn: {
    paddingVertical: 10,
  },
});
