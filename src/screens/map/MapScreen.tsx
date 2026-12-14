import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, {
  Circle,
  Marker,
  PROVIDER_GOOGLE,
  Polyline,
} from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SavedPlacesModal } from '../../components/SavedPlacesModal';
import { SetupRequiredBanner } from '../../components/SetupRequiredBanner';
import { TravelHistoryModal } from '../../components/TravelHistoryModal';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { reverseGeocodeArea } from '../../services/geocodingService';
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
import {
  findMatchingSavedPlace,
  subscribeToSavedPlaces,
} from '../../services/savedPlacesService';
import { AppColors, cardShadow, radii, spacing } from '../../theme/theme';
import { LocationHistoryPoint, SavedPlace } from '../../types';
import { formatClockTime } from '../../utils/date';
import {
  calculateDistanceMeters,
  formatDistance,
  formatRelativeTime,
  formatSpeedKmh,
} from '../../utils/geo';
import { TravelTrip, formatDurationMinutes } from '../../utils/trips';
import { useResponsiveLayout } from '../../utils/responsive';

const DEFAULT_REGION = {
  latitude: -6.2088,
  longitude: 106.8456,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

const FAST_MODE_PRESETS = [
  { minutes: 15, label: '15 mnt' },
  { minutes: 30, label: '30 mnt' },
  { minutes: 60, label: '1 jam' },
  { minutes: 120, label: '2 jam' },
  { minutes: 240, label: '4 jam' },
];

function formatRemainingDuration(
  totalMinutes: number,
  compact: boolean = false
): string {
  const safe = Math.max(1, Math.round(totalMinutes));
  if (safe >= 60) {
    const hours = Math.floor(safe / 60);
    const mins = safe % 60;
    if (compact) {
      return mins > 0 ? `${hours}j ${mins}m` : `${hours}j`;
    }
    return mins > 0 ? `${hours} jam ${mins} mnt` : `${hours} jam`;
  }
  return compact ? `${safe}m` : `${safe} mnt`;
}

export function MapScreen() {
  const {
    authUser,
    userProfile,
    partnerProfile,
    couple,
    myLocation,
    partnerLocation,
    openPairingScreen,
    refreshLocations,
    fastModeUntil,
    setFastMode,
    isGoogleMapsConfigured,
  } = useAuth();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const mapRef = useRef<MapView | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [bgTrackingEnabled, setBgTrackingEnabled] = useState(false);
  const [myMarkerTracking, setMyMarkerTracking] = useState(true);
  const [partnerMarkerTracking, setPartnerMarkerTracking] = useState(true);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [placesModalOpen, setPlacesModalOpen] = useState(false);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>([]);
  const [mapType, setMapType] = useState<'standard' | 'hybrid'>('standard');
  const [mapCenter, setMapCenter] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [partnerAreaLabel, setPartnerAreaLabel] = useState<string | null>(null);
  const [togglingFastMode, setTogglingFastMode] = useState(false);
  const [fastModeModalOpen, setFastModeModalOpen] = useState(false);
  const [selectedFastPreset, setSelectedFastPreset] = useState<number | null>(
    30
  );
  const [customFastValue, setCustomFastValue] = useState('');
  const [customFastUnit, setCustomFastUnit] = useState<'minutes' | 'hours'>(
    'minutes'
  );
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
  const [bottomSheetHeight, setBottomSheetHeight] = useState(248);
  const { height, isCompactWidth, isLandscape, isWideScreen, dialogCardStyle } =
    useResponsiveLayout();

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
    if (!coupleId) {
      setSavedPlaces([]);
      return;
    }
    return subscribeToSavedPlaces(coupleId, setSavedPlaces);
  }, [coupleId]);

  const partnerLat = partnerLocation?.latitude ?? null;
  const partnerLon = partnerLocation?.longitude ?? null;
  const partnerSharingFlag = partnerLocation?.isSharing !== false;

  useEffect(() => {
    if (
      !coupleId ||
      partnerLat === null ||
      partnerLon === null ||
      !partnerSharingFlag
    ) {
      setPartnerAreaLabel(null);
      return;
    }

    let cancelled = false;
    reverseGeocodeArea(partnerLat, partnerLon).then((label) => {
      if (!cancelled) {
        setPartnerAreaLabel(label);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [coupleId, partnerLat, partnerLon, partnerSharingFlag]);

  useFocusEffect(
    useCallback(() => {
      if (!coupleId) return;
      setNowTick(Date.now());
      refreshLocations().catch(() => {});
    }, [coupleId, refreshLocations])
  );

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

  const partnerSavedPlace = useMemo(() => {
    if (!partnerLocation || !partnerIsVisible || savedPlaces.length === 0) {
      return null;
    }
    return findMatchingSavedPlace(
      partnerLocation.latitude,
      partnerLocation.longitude,
      savedPlaces
    );
  }, [partnerLocation, partnerIsVisible, savedPlaces]);

  const fastModeMinutesLeft =
    fastModeUntil > nowTick
      ? Math.max(1, Math.ceil((fastModeUntil - nowTick) / 60_000))
      : 0;
  const isFastModeActive = fastModeMinutesLeft > 0;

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
      const [updated] = await Promise.all([
        refreshCurrentLocationOnce(coupleId, uid),
        refreshLocations(),
      ]);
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

  const handleOpenGoogleMapsNavigation = async () => {
    if (!partnerLocation || !partnerIsVisible) return;
    const lat = partnerLocation.latitude;
    const lon = partnerLocation.longitude;
    const url =
      Platform.OS === 'android'
        ? `google.navigation:q=${lat},${lon}`
        : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
    const fallbackUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

    try {
      const canOpen = await Linking.canOpenURL(url);
      await Linking.openURL(canOpen ? url : fallbackUrl);
    } catch {
      Linking.openURL(fallbackUrl).catch(() => {
        Alert.alert(
          'Gagal Membuka Peta',
          'Pastikan aplikasi Google Maps terpasang di HP-mu.'
        );
      });
    }
  };

  const handleOpenFastModePicker = () => {
    if (!coupleId || !uid) return;
    if (!sharingEnabled) {
      Alert.alert(
        'Berbagi Lokasi Nonaktif',
        'Aktifkan "Bagikan Lokasiku" terlebih dahulu.'
      );
      return;
    }
    setFastModeModalOpen(true);
  };

  const handleConfirmFastMode = async () => {
    if (!coupleId || !uid) return;

    let resolvedMinutes = selectedFastPreset ?? 30;
    if (customFastValue.trim().length > 0) {
      const parsed = Number(customFastValue.replace(',', '.').trim());
      if (!Number.isFinite(parsed) || parsed <= 0) {
        Alert.alert(
          'Durasi Tidak Valid',
          'Masukkan angka durasi lebih dari 0.'
        );
        return;
      }
      resolvedMinutes =
        customFastUnit === 'hours' ? Math.round(parsed * 60) : Math.round(parsed);
      if (resolvedMinutes < 1 || resolvedMinutes > 720) {
        Alert.alert(
          'Batas Durasi',
          'Pilih durasi antara 1 menit hingga 12 jam (720 menit).'
        );
        return;
      }
    }

    setTogglingFastMode(true);
    try {
      await setFastMode(true, resolvedMinutes);
      setFastModeModalOpen(false);
      Alert.alert(
        'Mode Live Cepat Aktif ⚡',
        `Update GPS dipercepat menjadi tiap 5 detik selama ${formatRemainingDuration(
          resolvedMinutes
        )}, lalu otomatis kembali normal.`
      );
    } finally {
      setTogglingFastMode(false);
    }
  };

  const handleTurnOffFastMode = async () => {
    if (!coupleId || !uid) return;
    setTogglingFastMode(true);
    try {
      await setFastMode(false);
      setFastModeModalOpen(false);
    } finally {
      setTogglingFastMode(false);
    }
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
          mapType={mapType}
          initialRegion={initialRegion}
          onRegionChangeComplete={(region) =>
            setMapCenter({
              latitude: region.latitude,
              longitude: region.longitude,
            })
          }
          showsUserLocation={false}
          showsMyLocationButton={false}
        >
          {!activeTripRoute &&
            savedPlaces.map((place) => (
              <React.Fragment key={place.id}>
                <Circle
                  center={{
                    latitude: place.latitude,
                    longitude: place.longitude,
                  }}
                  radius={place.radiusMeters}
                  fillColor="rgba(232, 93, 117, 0.12)"
                  strokeColor="rgba(232, 93, 117, 0.45)"
                  strokeWidth={1.5}
                />
                <Marker
                  coordinate={{
                    latitude: place.latitude,
                    longitude: place.longitude,
                  }}
                  title={`${place.emoji} ${place.name}`}
                  description={`Radius deteksi ${place.radiusMeters} m`}
                  tracksViewChanges={false}
                >
                  <View style={styles.savedPlacePin}>
                    <Text style={styles.savedPlacePinEmoji}>
                      {place.emoji}
                    </Text>
                  </View>
                </Marker>
              </React.Fragment>
            ))}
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

          {isFastModeActive && (
            <View style={styles.fastBanner}>
              <Text style={styles.fastBannerText} numberOfLines={1}>
                ⚡ Live Cepat (5 dtk) • Sisa{' '}
                {formatRemainingDuration(fastModeMinutesLeft)}
              </Text>
              <TouchableOpacity
                onPress={handleTurnOffFastMode}
                disabled={togglingFastMode}
              >
                <Text style={styles.routeCloseText}>Matikan</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Floating Action Buttons */}
        <View
          style={[
            styles.fabColumn,
            { bottom: Math.max(170, bottomSheetHeight + 22) },
          ]}
        >
          <TouchableOpacity
            style={styles.fab}
            onPress={() =>
              setMapType((prev) =>
                prev === 'standard' ? 'hybrid' : 'standard'
              )
            }
          >
            <Ionicons
              name={mapType === 'hybrid' ? 'map-outline' : 'layers-outline'}
              size={20}
              color={mapType === 'hybrid' ? colors.primary : colors.text}
            />
          </TouchableOpacity>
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
        <View
          onLayout={(e) => {
            const nextHeight = Math.round(e.nativeEvent.layout.height);
            if (Math.abs(nextHeight - bottomSheetHeight) > 2) {
              setBottomSheetHeight(nextHeight);
            }
          }}
          style={[
            styles.bottomSheet,
            {
              maxHeight: Math.min(
                Math.round(height * (isLandscape ? 0.56 : 0.45)),
                350
              ),
              padding: isCompactWidth ? spacing.sm : spacing.md,
              ...(isWideScreen
                ? {
                    left: undefined,
                    right: undefined,
                    width: 520,
                    alignSelf: 'center',
                  }
                : {}),
            },
          ]}
        >
          <View style={styles.sheetHandle} />
          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            nestedScrollEnabled
          >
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
                  {(partnerSavedPlace || partnerAreaLabel) &&
                    partnerIsVisible && (
                      <Text style={styles.partnerAreaText} numberOfLines={1}>
                        {partnerSavedPlace
                          ? `${partnerSavedPlace.emoji} Di ${partnerSavedPlace.name}${
                              partnerAreaLabel ? ` • ${partnerAreaLabel}` : ''
                            }`
                          : `📍 ${partnerAreaLabel}`}
                      </Text>
                    )}
                </View>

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

              <View style={styles.quickActionsRow}>
                {effectiveMyLocation &&
                  sharingEnabled &&
                  partnerLocation &&
                  partnerIsVisible &&
                  !activeTripRoute && (
                    <TouchableOpacity
                      onPress={handleTogglePartnerRoadRoute}
                      disabled={loadingPartnerRoute}
                      style={[
                        styles.actionChip,
                        partnerRoadRoute && styles.actionChipActive,
                      ]}
                    >
                      {loadingPartnerRoute ? (
                        <ActivityIndicator
                          size="small"
                          color={
                            partnerRoadRoute ? colors.white : colors.primaryDark
                          }
                        />
                      ) : (
                        <>
                          <Ionicons
                            name="car-outline"
                            size={13}
                            color={
                              partnerRoadRoute
                                ? colors.white
                                : colors.primaryDark
                            }
                          />
                          <Text
                            style={[
                              styles.actionChipText,
                              partnerRoadRoute && styles.actionChipTextActive,
                            ]}
                          >
                            {partnerRoadRoute ? 'Jalur Nyata ✓' : 'Jalur Nyata'}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}

                {partnerLocation && partnerIsVisible && (
                  <TouchableOpacity
                    onPress={handleOpenGoogleMapsNavigation}
                    style={styles.actionChip}
                  >
                    <Ionicons
                      name="navigate-outline"
                      size={13}
                      color={colors.primaryDark}
                    />
                    <Text style={styles.actionChipText}>Arahkan</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={handleOpenFastModePicker}
                  disabled={togglingFastMode}
                  style={[
                    styles.actionChip,
                    isFastModeActive && styles.actionChipActive,
                  ]}
                >
                  <Ionicons
                    name="flash-outline"
                    size={13}
                    color={
                      isFastModeActive ? colors.white : colors.primaryDark
                    }
                  />
                  <Text
                    style={[
                      styles.actionChipText,
                      isFastModeActive && styles.actionChipTextActive,
                    ]}
                  >
                    {isFastModeActive
                      ? `Live ${formatRemainingDuration(
                          fastModeMinutesLeft,
                          true
                        )}`
                      : 'Live 5 dtk'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setPlacesModalOpen(true)}
                  style={styles.actionChip}
                >
                  <Ionicons
                    name="home-outline"
                    size={13}
                    color={colors.primaryDark}
                  />
                  <Text style={styles.actionChipText}>
                    Tempat ({savedPlaces.length})
                  </Text>
                </TouchableOpacity>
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
                  trackColor={{ false: colors.border, true: colors.primaryLight }}
                  thumbColor={sharingEnabled ? colors.primary : colors.surfaceAlt}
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
                  trackColor={{ false: colors.border, true: colors.secondaryLight }}
                  thumbColor={bgTrackingEnabled ? colors.secondary : colors.surfaceAlt}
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
          </ScrollView>
        </View>
      </View>

      {couple && (
        <>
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
          <SavedPlacesModal
            visible={placesModalOpen}
            coupleId={coupleId}
            uid={uid}
            places={savedPlaces}
            myLocation={effectiveMyLocation}
            partnerLocation={partnerIsVisible ? partnerLocation : null}
            mapCenter={mapCenter}
            onClose={() => setPlacesModalOpen(false)}
            onFocusPlace={(place) =>
              focusCoordinate(place.latitude, place.longitude)
            }
          />
          <Modal
            visible={fastModeModalOpen}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setFastModeModalOpen(false)}
          >
            <KeyboardAvoidingView behavior="padding" style={styles.modalBackdrop}>
              <View style={[styles.modalCard, dialogCardStyle]}>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  bounces={false}
                  showsVerticalScrollIndicator={false}
                >
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Mode Live Cepat ⚡</Text>
                  <TouchableOpacity
                    onPress={() => setFastModeModalOpen(false)}
                    hitSlop={8}
                  >
                    <Ionicons
                      name="close"
                      size={22}
                      color={colors.textSecondary}
                    />
                  </TouchableOpacity>
                </View>

                <Text style={styles.modalSub}>
                  Pilih berapa lama GPS diperbarui tiap 5 detik (maksimal 12
                  jam), setelah itu otomatis kembali normal.
                </Text>

                <Text style={styles.modalLabel}>Pilihan Cepat</Text>
                <View style={styles.presetRow}>
                  {FAST_MODE_PRESETS.map((preset) => {
                    const active =
                      selectedFastPreset === preset.minutes &&
                      customFastValue.trim().length === 0;
                    return (
                      <TouchableOpacity
                        key={preset.minutes}
                        onPress={() => {
                          setSelectedFastPreset(preset.minutes);
                          setCustomFastValue('');
                        }}
                        style={[
                          styles.presetChip,
                          active && styles.presetChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetChipText,
                            active && styles.presetChipTextActive,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.modalLabel}>
                  Atau Masukkan Sendiri (Opsional)
                </Text>
                <View style={styles.customDurationRow}>
                  <TextInput
                    value={customFastValue}
                    onChangeText={(txt) => {
                      setCustomFastValue(txt);
                      if (txt.trim().length > 0) {
                        setSelectedFastPreset(null);
                      } else if (selectedFastPreset === null) {
                        setSelectedFastPreset(30);
                      }
                    }}
                    placeholder={
                      customFastUnit === 'hours' ? 'Contoh: 3' : 'Contoh: 45'
                    }
                    placeholderTextColor={colors.textMuted}
                    keyboardType="number-pad"
                    maxLength={3}
                    style={styles.customInput}
                  />
                  <TouchableOpacity
                    onPress={() => setCustomFastUnit('minutes')}
                    style={[
                      styles.unitChip,
                      customFastUnit === 'minutes' && styles.presetChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        customFastUnit === 'minutes' &&
                          styles.presetChipTextActive,
                      ]}
                    >
                      Menit
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setCustomFastUnit('hours')}
                    style={[
                      styles.unitChip,
                      customFastUnit === 'hours' && styles.presetChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        customFastUnit === 'hours' &&
                          styles.presetChipTextActive,
                      ]}
                    >
                      Jam
                    </Text>
                  </TouchableOpacity>
                </View>

                <PrimaryButton
                  title={
                    isFastModeActive
                      ? 'Perbarui Durasi ⚡'
                      : 'Aktifkan Live Cepat ⚡'
                  }
                  onPress={handleConfirmFastMode}
                  loading={togglingFastMode}
                  style={styles.modalPrimaryBtn}
                />

                {isFastModeActive && (
                  <PrimaryButton
                    title="Matikan Live Cepat"
                    variant="outline"
                    onPress={handleTurnOffFastMode}
                    loading={togglingFastMode}
                    style={styles.modalSecondaryBtn}
                  />
                )}
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </Modal>
        </>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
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
    bottom: 260,
    gap: 10,
  },
  savedPlacePin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...cardShadow,
  },
  savedPlacePinEmoji: {
    fontSize: 15,
  },
  fastBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.sm,
  },
  fastBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
    flex: 1,
    marginRight: 8,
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
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 8,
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
  partnerAreaText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.secondary,
    marginTop: 3,
  },
  quickActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  actionChipActive: {
    backgroundColor: colors.primary,
  },
  actionChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  actionChipTextActive: {
    color: colors.white,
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  modalSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  modalLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 8,
    marginTop: 6,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.sm,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  presetChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  presetChipTextActive: {
    color: colors.primaryDark,
  },
  customDurationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: spacing.md,
  },
  customInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.text,
  },
  unitChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalPrimaryBtn: {
    marginTop: 4,
  },
  modalSecondaryBtn: {
    marginTop: 8,
  },
});
