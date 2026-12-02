import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, Polyline } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SetupRequiredBanner } from '../../components/SetupRequiredBanner';
import { TravelHistoryModal } from '../../components/TravelHistoryModal';
import { useAuth } from '../../context/AuthContext';
import {
  isBackgroundTrackingActive,
  refreshCurrentLocationOnce,
  setLocationSharingEnabled,
  startBackgroundTracking,
  stopBackgroundTracking,
} from '../../services/locationService';
import {
  LatLng,
  RoutedPathResult,
  fetchRoadRoute,
} from '../../services/routingService';
import { cardShadow, colors, radii, spacing } from '../../theme/theme';
import { LocationHistoryPoint } from '../../types';
import { formatClockTime } from '../../utils/date';
import {
  calculateDistanceMeters,
  formatDistance,
  formatRelativeTime,
  formatSpeedKmh,
} from '../../utils/geo';
import { TravelTrip, formatDurationMinutes } from '../../utils/trips';

const DEFAULT_REGION = {
  latitude: -6.2088,
  longitude: 106.8456,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

export function MapScreen() {
  const {
    authUser,
    userProfile,
    partnerProfile,
    couple,
    myLocation,
    partnerLocation,
    openPairingScreen,
    isGoogleMapsConfigured,
  } = useAuth();

  const mapRef = useRef<MapView | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [bgTrackingEnabled, setBgTrackingEnabled] = useState(false);
  const [myMarkerTracking, setMyMarkerTracking] = useState(true);
  const [partnerMarkerTracking, setPartnerMarkerTracking] = useState(true);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [loadingTripRoute, setLoadingTripRoute] = useState(false);
  const [activeTripRoute, setActiveTripRoute] = useState<{
    coordinates: LatLng[];
    startPoint: LocationHistoryPoint;
    endPoint: LocationHistoryPoint;
    label: string;
    distanceMeters: number;
    durationSeconds: number;
    isRoadSnapped: boolean;
  } | null>(null);
  const [loadingPartnerRoute, setLoadingPartnerRoute] = useState(false);
  const [partnerRoadRoute, setPartnerRoadRoute] =
    useState<RoutedPathResult | null>(null);
  const [localPreviewLoc, setLocalPreviewLoc] = useState<{
    latitude: number;
    longitude: number;
    updatedAt: number;
  } | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const uid = authUser?.id ?? '';
  const coupleId = couple?.id ?? '';
  const sharingEnabled = userProfile?.locationSharingEnabled !== false;
  const effectiveMyLocation = couple ? myLocation : localPreviewLoc;

  useEffect(() => {
    setMyMarkerTracking(true);
  }, [userProfile?.avatarUrl]);

  useEffect(() => {
    setPartnerMarkerTracking(true);
  }, [partnerProfile?.avatarUrl]);

  useEffect(() => {
    isBackgroundTrackingActive().then(setBgTrackingEnabled);
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNowTick(Date.now());
        isBackgroundTrackingActive().then(setBgTrackingEnabled);
      }
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        setNowTick(Date.now());
      }
    }, 30_000);
    return () => {
      appStateSub.remove();
      clearInterval(timer);
    };
  }, []);

  // Jika belum terhubung pasangan, tetap ambil lokasi GPS lokal untuk pratinjau peta
  useEffect(() => {
    if (couple) return;
    let active = true;
    Location.requestForegroundPermissionsAsync()
      .then(({ status }) => {
        if (status !== 'granted') return null;
        return Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      })
      .then((pos) => {
        if (!active || !pos) return;
        setLocalPreviewLoc({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          updatedAt: Date.now(),
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [couple]);

  const partnerIsVisible = Boolean(
    couple && partnerLocation && partnerLocation.isSharing !== false
  );

  const distanceLabel = useMemo(() => {
    if (!effectiveMyLocation || !partnerLocation || !partnerIsVisible) {
      return null;
    }
    const meters = calculateDistanceMeters(
      effectiveMyLocation.latitude,
      effectiveMyLocation.longitude,
      partnerLocation.latitude,
      partnerLocation.longitude
    );
    return formatDistance(meters);
  }, [effectiveMyLocation, partnerLocation, partnerIsVisible]);

  const initialRegion = useMemo(() => {
    if (partnerLocation && partnerIsVisible) {
      return {
        latitude: partnerLocation.latitude,
        longitude: partnerLocation.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03,
      };
    }
    if (effectiveMyLocation) {
      return {
        latitude: effectiveMyLocation.latitude,
        longitude: effectiveMyLocation.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03,
      };
    }
    return DEFAULT_REGION;
  }, [effectiveMyLocation, partnerLocation, partnerIsVisible]);

  const focusCoordinate = (lat: number, lon: number) => {
    mapRef.current?.animateToRegion(
      {
        latitude: lat,
        longitude: lon,
        latitudeDelta: 0.015,
        longitudeDelta: 0.015,
      },
      500
    );
  };

  const fitBothMarkers = () => {
    if (effectiveMyLocation && partnerLocation && partnerIsVisible) {
      mapRef.current?.fitToCoordinates(
        [
          {
            latitude: effectiveMyLocation.latitude,
            longitude: effectiveMyLocation.longitude,
          },
          {
            latitude: partnerLocation.latitude,
            longitude: partnerLocation.longitude,
          },
        ],
        {
          edgePadding: { top: 90, right: 60, bottom: 220, left: 60 },
          animated: true,
        }
      );
    } else if (effectiveMyLocation) {
      focusCoordinate(
        effectiveMyLocation.latitude,
        effectiveMyLocation.longitude
      );
    } else if (partnerLocation && partnerIsVisible) {
      focusCoordinate(partnerLocation.latitude, partnerLocation.longitude);
    }
  };

  const handleRefreshNow = async () => {
    setRefreshing(true);
    try {
      if (!coupleId || !uid) {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          throw new Error('Izin lokasi belum diberikan.');
        }
        const current = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        setLocalPreviewLoc({
          latitude: current.coords.latitude,
          longitude: current.coords.longitude,
          updatedAt: Date.now(),
        });
        focusCoordinate(current.coords.latitude, current.coords.longitude);
        return;
      }
      const updated = await refreshCurrentLocationOnce(coupleId, uid);
      if (updated) {
        focusCoordinate(updated.latitude, updated.longitude);
      }
    } catch (err) {
      Alert.alert(
        'Gagal Memperbarui Lokasi',
        err instanceof Error ? err.message : 'Pastikan GPS dan izin lokasi aktif.'
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleSharing = async (value: boolean) => {
    if (!uid || !coupleId) return;
    await setLocationSharingEnabled(uid, coupleId, value);
    if (!value) {
      setBgTrackingEnabled(false);
    }
  };

  const handleToggleBackground = async (value: boolean) => {
    if (!uid || !coupleId) return;
    if (!value) {
      await stopBackgroundTracking();
      setBgTrackingEnabled(false);
      return;
    }

    if (!sharingEnabled) {
      Alert.alert(
        'Berbagi Lokasi Nonaktif',
        'Aktifkan "Bagikan Lokasiku" terlebih dahulu.'
      );
      return;
    }

    const res = await startBackgroundTracking(coupleId, uid);
    if (!res.ok) {
      setBgTrackingEnabled(false);
      Alert.alert(
        'Tracking Background',
        res.reason || 'Tidak dapat mengaktifkan tracking background.'
      );
      return;
    }
    setBgTrackingEnabled(true);
  };

  const handleOpenBatterySettings = () => {
    Alert.alert(
      'Agar Live Tracking Selalu Aktif',
      'Android sering menghentikan app di background untuk menghemat baterai. Pastikan di pengaturan aplikasi Berdua:\n\n1. Izin Lokasi → "Izinkan sepanjang waktu"\n2. Baterai → "Tidak dibatasi"\n3. (Xiaomi/Oppo/Vivo/Realme) Aktifkan "Mulai Otomatis / Autostart"',
      [
        { text: 'Nanti', style: 'cancel' },
        {
          text: 'Buka Pengaturan App',
          onPress: () => {
            Linking.openSettings().catch(() => {});
          },
        },
      ]
    );
  };

  const handleShowTripRoute = async (
    trip: TravelTrip,
    ownerName: string
  ) => {
    if (trip.points.length < 2) return;
    setPartnerRoadRoute(null);
    setLoadingTripRoute(true);
    try {
      const result = await fetchRoadRoute(trip.points);
      const label = `${ownerName} (${formatClockTime(
        trip.startedAt
      )}–${formatClockTime(trip.endedAt)})`;
      setActiveTripRoute({
        coordinates: result.coordinates,
        startPoint: trip.points[0],
        endPoint: trip.points[trip.points.length - 1],
        label,
        distanceMeters: result.isRoadSnapped
          ? result.distanceMeters
          : trip.distanceMeters,
        durationSeconds: result.durationSeconds,
        isRoadSnapped: result.isRoadSnapped,
      });

      if (result.coordinates.length >= 2) {
        mapRef.current?.fitToCoordinates(result.coordinates, {
          edgePadding: { top: 120, right: 60, bottom: 230, left: 60 },
          animated: true,
        });
      }
    } finally {
      setLoadingTripRoute(false);
    }
  };

  const handleFocusHistoryPoint = (
    lat: number,
    lon: number,
    label: string
  ) => {
    setActiveTripRoute(null);
    setPartnerRoadRoute(null);
    focusCoordinate(lat, lon);
    Alert.alert('Titik Riwayat', label);
  };

  const handleTogglePartnerRoadRoute = async () => {
    if (partnerRoadRoute) {
      setPartnerRoadRoute(null);
      return;
    }
    if (!effectiveMyLocation || !partnerLocation || !partnerIsVisible) return;
    setLoadingPartnerRoute(true);
    try {
      const result = await fetchRoadRoute([
        {
          latitude: effectiveMyLocation.latitude,
          longitude: effectiveMyLocation.longitude,
        },
        {
          latitude: partnerLocation.latitude,
          longitude: partnerLocation.longitude,
        },
      ]);
      setPartnerRoadRoute(result);
      if (result.coordinates.length >= 2) {
        mapRef.current?.fitToCoordinates(result.coordinates, {
          edgePadding: { top: 110, right: 60, bottom: 230, left: 60 },
          animated: true,
        });
      }
    } finally {
      setLoadingPartnerRoute(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.mapContainer}>
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          initialRegion={initialRegion}
          showsUserLocation={false}
          showsMyLocationButton={false}
        >
          {effectiveMyLocation && sharingEnabled && (
            <Marker
              key={`me-${userProfile?.avatarUrl ?? 'none'}`}
              coordinate={{
                latitude: effectiveMyLocation.latitude,
                longitude: effectiveMyLocation.longitude,
              }}
              tracksViewChanges={myMarkerTracking}
              title="Lokasimu"
              description={`Diperbarui ${formatRelativeTime(
                effectiveMyLocation.updatedAt
              )}`}
            >
              <View style={[styles.avatarMarkerPin, styles.myPinBorder]}>
                <Avatar
                  avatarUrl={userProfile?.avatarUrl}
                  name={userProfile?.displayName ?? 'Kamu'}
                  size={34}
                  fallbackColor={colors.secondary}
                  onImageLoad={() => setMyMarkerTracking(false)}
                />
              </View>
            </Marker>
          )}

          {partnerLocation && partnerIsVisible && (
            <Marker
              key={`partner-${partnerProfile?.avatarUrl ?? 'none'}`}
              coordinate={{
                latitude: partnerLocation.latitude,
                longitude: partnerLocation.longitude,
              }}
              tracksViewChanges={partnerMarkerTracking}
              title={partnerProfile?.displayName ?? 'Pasangan'}
              description={`Diperbarui ${formatRelativeTime(
                partnerLocation.updatedAt
              )}`}
            >
              <View style={[styles.avatarMarkerPin, styles.partnerPinBorder]}>
                <Avatar
                  avatarUrl={partnerProfile?.avatarUrl}
                  name={partnerProfile?.displayName ?? 'Pasangan'}
                  size={34}
                  fallbackColor={colors.primary}
                  onImageLoad={() => setPartnerMarkerTracking(false)}
                />
              </View>
            </Marker>
          )}

          {!activeTripRoute &&
            effectiveMyLocation &&
            sharingEnabled &&
            partnerLocation &&
            partnerIsVisible && (
              <Polyline
                coordinates={
                  partnerRoadRoute && partnerRoadRoute.coordinates.length >= 2
                    ? partnerRoadRoute.coordinates
                    : [
                        {
                          latitude: effectiveMyLocation.latitude,
                          longitude: effectiveMyLocation.longitude,
                        },
                        {
                          latitude: partnerLocation.latitude,
                          longitude: partnerLocation.longitude,
                        },
                      ]
                }
                strokeColor={colors.primary}
                strokeWidth={partnerRoadRoute ? 4 : 3}
                lineDashPattern={partnerRoadRoute ? undefined : [8, 6]}
              />
            )}

          {activeTripRoute && activeTripRoute.coordinates.length >= 2 && (
            <>
              <Polyline
                coordinates={activeTripRoute.coordinates}
                strokeColor={colors.secondary}
                strokeWidth={4}
              />
              <Marker
                coordinate={{
                  latitude: activeTripRoute.startPoint.latitude,
                  longitude: activeTripRoute.startPoint.longitude,
                }}
                title="Mulai Perjalanan"
                description={`${formatClockTime(
                  activeTripRoute.startPoint.recordedAt
                )}`}
                pinColor="#2ECC71"
              />
              <Marker
                coordinate={{
                  latitude: activeTripRoute.endPoint.latitude,
                  longitude: activeTripRoute.endPoint.longitude,
                }}
                title="Akhir Perjalanan"
                description={`${formatClockTime(
                  activeTripRoute.endPoint.recordedAt
                )} • ${formatSpeedKmh(
                  activeTripRoute.endPoint.speedKmh
                )}`}
                pinColor={colors.secondary}
              />
            </>
          )}
        </MapView>

        {/* Top Floating Distance Banner */}
        <View style={styles.topOverlay}>
          {!isGoogleMapsConfigured && Platform.OS === 'android' && (
            <SetupRequiredBanner
              title="Google Maps API Key Belum Diisi"
              message="Isi EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY di .env sebelum membangun APK / Dev Build agar peta Google tampil penuh."
            />
          )}

          <View style={styles.topRow}>
            <TouchableOpacity
              activeOpacity={couple ? 1 : 0.85}
              onPress={() => {
                if (!couple) openPairingScreen();
              }}
              style={[styles.distancePill, styles.distancePillFlex]}
            >
              <Ionicons name="heart-circle" size={20} color={colors.primary} />
              <Text style={styles.distanceText} numberOfLines={1}>
                {!couple
                  ? 'Belum terhubung pasangan • Tap'
                  : partnerLocation && !partnerIsVisible
                  ? `${partnerProfile?.displayName ?? 'Pasangan'} sedang menjeda lokasi`
                  : partnerRoadRoute && !activeTripRoute
                  ? `Jalan nyata: ${formatDistance(
                      partnerRoadRoute.distanceMeters
                    )}${
                      partnerRoadRoute.durationSeconds > 0
                        ? ` (~${formatDurationMinutes(
                            partnerRoadRoute.durationSeconds / 60
                          )})`
                        : ''
                    }`
                  : distanceLabel
                  ? `Jarak lurus: ${distanceLabel}`
                  : 'Menunggu sinyal GPS...'}
              </Text>
            </TouchableOpacity>

            {couple && (
              <TouchableOpacity
                onPress={() => setHistoryModalOpen(true)}
                style={styles.historyBtn}
              >
                <Ionicons
                  name="footsteps"
                  size={16}
                  color={colors.white}
                />
                <Text style={styles.historyBtnText}>Riwayat</Text>
              </TouchableOpacity>
            )}
          </View>

          {loadingTripRoute && (
            <View style={styles.routeBanner}>
              <ActivityIndicator size="small" color={colors.secondary} />
              <Text style={[styles.routeBannerText, { marginLeft: 8 }]}>
                Menyesuaikan rute ke jalan raya...
              </Text>
            </View>
          )}

          {!loadingTripRoute && activeTripRoute && (
            <View style={styles.routeBanner}>
              <Text style={styles.routeBannerText} numberOfLines={2}>
                {activeTripRoute.label} •{' '}
                {formatDistance(activeTripRoute.distanceMeters)} (
                {activeTripRoute.isRoadSnapped ? 'Jalur jalan' : 'Garis GPS'})
              </Text>
              <TouchableOpacity onPress={() => setActiveTripRoute(null)}>
                <Text style={styles.routeCloseText}>Tutup</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Floating Action Buttons */}
        <View style={styles.fabColumn}>
          <TouchableOpacity
            style={styles.fab}
            onPress={() =>
              effectiveMyLocation &&
              focusCoordinate(
                effectiveMyLocation.latitude,
                effectiveMyLocation.longitude
              )
            }
          >
            <Ionicons name="locate" size={20} color={colors.secondary} />
          </TouchableOpacity>
          {couple && (
            <TouchableOpacity
              style={styles.fab}
              onPress={() =>
                partnerLocation &&
                partnerIsVisible &&
                focusCoordinate(
                  partnerLocation.latitude,
                  partnerLocation.longitude
                )
              }
            >
              <Ionicons name="heart" size={20} color={colors.primary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.fab} onPress={fitBothMarkers}>
            <Ionicons name="scan-outline" size={20} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.fab}
            onPress={handleRefreshNow}
            disabled={refreshing}
          >
            <Ionicons
              name={refreshing ? 'hourglass-outline' : 'refresh'}
              size={20}
              color={colors.text}
            />
          </TouchableOpacity>
        </View>

        {/* Bottom Info Sheet */}
        <View style={styles.bottomSheet}>
          {!couple ? (
            <View>
              <Text style={styles.partnerName}>Pratinjau Peta Aktif</Text>
              <Text style={styles.unpairedMapDesc}>
                Hubungkan akun pasanganmu agar bisa melihat posisi real-time,
                jarak, dan status baterai pasangan di peta ini.
              </Text>
              <PrimaryButton
                title="Hubungkan Pasangan ❤️"
                onPress={openPairingScreen}
              />
            </View>
          ) : (
            <>
              <View style={styles.partnerRow}>
                <View style={styles.partnerInfo}>
                  <Text style={styles.partnerName}>
                    {partnerProfile?.displayName ?? 'Pasangan'}
                  </Text>
                  <Text style={styles.partnerMeta}>
                    {partnerLocation
                      ? `${formatRelativeTime(
                          partnerLocation.updatedAt,
                          nowTick
                        )} • ${formatSpeedKmh(partnerLocation.speed)}`
                      : 'Belum ada data lokasi'}
                  </Text>
                </View>
                <View style={styles.rightChipsRow}>
                  {effectiveMyLocation &&
                    sharingEnabled &&
                    partnerLocation &&
                    partnerIsVisible &&
                    !activeTripRoute && (
                      <TouchableOpacity
                        onPress={handleTogglePartnerRoadRoute}
                        disabled={loadingPartnerRoute}
                        style={[
                          styles.roadChip,
                          partnerRoadRoute && styles.roadChipActive,
                        ]}
                      >
                        {loadingPartnerRoute ? (
                          <ActivityIndicator
                            size="small"
                            color={
                              partnerRoadRoute ? colors.white : colors.primary
                            }
                          />
                        ) : (
                          <>
                            <Ionicons
                              name="car-outline"
                              size={14}
                              color={
                                partnerRoadRoute ? colors.white : colors.primary
                              }
                            />
                            <Text
                              style={[
                                styles.roadChipText,
                                partnerRoadRoute && styles.roadChipTextActive,
                              ]}
                            >
                              {partnerRoadRoute ? 'Jalur Nyata ✓' : 'Jalur Nyata'}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    )}

                  <View style={styles.batteryChip}>
                    <Ionicons
                      name={
                        partnerLocation?.isCharging
                          ? 'battery-charging'
                          : 'battery-half'
                      }
                      size={16}
                      color={colors.secondary}
                    />
                    <Text style={styles.batteryText}>
                      {partnerLocation?.batteryLevel !== null &&
                      partnerLocation?.batteryLevel !== undefined
                        ? `${partnerLocation.batteryLevel}%`
                        : '--'}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchLabelWrap}>
                  <Text style={styles.switchTitle}>Bagikan Lokasiku</Text>
                  <Text style={styles.switchSub}>
                    Pasangan bisa melihat posisi & baterai HP kamu
                  </Text>
                </View>
                <Switch
                  value={sharingEnabled}
                  onValueChange={handleToggleSharing}
                  trackColor={{ false: '#D5CED8', true: colors.primaryLight }}
                  thumbColor={sharingEnabled ? colors.primary : '#F4F3F4'}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={styles.switchLabelWrap}>
                  <Text style={styles.switchTitle}>Tracking di Background</Text>
                  <Text style={styles.switchSub}>
                    {bgTrackingEnabled
                      ? 'Aktif terus saat layar mati. Pastikan baterai HP tidak dibatasi.'
                      : 'Aktifkan agar lokasi & baterai tetap ter-update saat app ditutup'}
                  </Text>
                </View>
                <Switch
                  value={bgTrackingEnabled}
                  onValueChange={handleToggleBackground}
                  trackColor={{ false: '#D5CED8', true: colors.secondaryLight }}
                  thumbColor={bgTrackingEnabled ? colors.secondary : '#F4F3F4'}
                />
              </View>

              {Platform.OS === 'android' && (
                <TouchableOpacity
                  onPress={handleOpenBatterySettings}
                  style={styles.batteryGuideBtn}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name="battery-charging-outline"
                    size={15}
                    color={colors.secondary}
                  />
                  <Text style={styles.batteryGuideText}>
                    Optimasi Baterai HP (Agar Tidak Mati di Background)
                  </Text>
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color={colors.secondary}
                  />
                </TouchableOpacity>
              )}
            </>
          )}
        </View>
      </View>

      {couple && (
        <TravelHistoryModal
          visible={historyModalOpen}
          coupleId={coupleId}
          myUid={uid}
          partnerUid={partnerProfile?.uid ?? ''}
          myName={userProfile?.displayName ?? 'Kamu'}
          partnerName={partnerProfile?.displayName ?? 'Pasangan'}
          onClose={() => setHistoryModalOpen(false)}
          onShowTripRoute={handleShowTripRoute}
          onFocusPoint={handleFocusHistoryPoint}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  mapContainer: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  avatarMarkerPin: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
  },
  myPinBorder: {
    borderColor: colors.secondary,
  },
  partnerPinBorder: {
    borderColor: colors.primary,
  },
  topOverlay: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  distancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    ...cardShadow,
  },
  distancePillFlex: {
    flex: 1,
  },
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.secondary,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: radii.full,
    ...cardShadow,
  },
  historyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.white,
  },
  routeBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.secondaryLight,
    borderWidth: 1,
    borderColor: colors.secondary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.sm,
  },
  routeBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.secondary,
    flex: 1,
    marginRight: 8,
  },
  routeCloseText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  distanceText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    flex: 1,
  },
  fabColumn: {
    position: 'absolute',
    right: 14,
    bottom: 200,
    gap: 10,
  },
  fab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    ...cardShadow,
  },
  bottomSheet: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...cardShadow,
  },
  partnerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 8,
  },
  partnerInfo: {
    flex: 1,
  },
  partnerName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  partnerMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  batteryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.secondaryLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  rightChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  roadChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  roadChipActive: {
    backgroundColor: colors.primary,
  },
  roadChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  roadChipTextActive: {
    color: colors.white,
  },
  batteryText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.secondary,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  switchLabelWrap: {
    flex: 1,
    marginRight: spacing.sm,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  switchSub: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  unpairedMapDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  batteryGuideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.sm,
    backgroundColor: colors.secondaryLight,
  },
  batteryGuideText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: colors.secondary,
  },
});
