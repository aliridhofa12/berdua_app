import AsyncStorage from '@react-native-async-storage/async-storage';
import { User } from '@supabase/supabase-js';
import * as Location from 'expo-location';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  isGoogleMapsConfigured,
  isSupabaseConfigured,
  supabase,
} from '../config/supabase';
import { savePushToken } from '../services/authService';
import {
  fetchUserProfile,
  subscribeToCouple,
  subscribeToUser,
} from '../services/coupleService';
import {
  ensureBackgroundTrackingRunning,
  fetchCoupleLocations,
  getFastModeUntil,
  saveBackgroundTrackingContext,
  setFastLiveModeEnabled,
  startForegroundTracking,
  subscribeToCoupleLocations,
} from '../services/locationService';
import {
  PushPermissionStatus,
  registerForPushNotificationsDetailedAsync,
  subscribeToCoupleRealtimeNotifications,
} from '../services/notificationService';
import { CoupleDoc, PartnerLocation, UserProfile } from '../types';

function getSkipPairingKey(uid: string): string {
  return `@berdua/skip_pairing_${uid}`;
}

interface AuthContextValue {
  authUser: User | null;
  userProfile: UserProfile | null;
  partnerProfile: UserProfile | null;
  couple: CoupleDoc | null;
  myLocation: PartnerLocation | null;
  partnerLocation: PartnerLocation | null;
  loading: boolean;
  hasSkippedPairing: boolean;
  skipPairing: () => void;
  openPairingScreen: () => void;
  refreshProfile: () => Promise<void>;
  refreshLocations: () => Promise<void>;
  pushPermissionStatus: PushPermissionStatus;
  pushRegistrationError: string | null;
  retryPushRegistration: () => Promise<boolean>;
  fastModeUntil: number;
  setFastMode: (enabled: boolean, durationMinutes?: number) => Promise<void>;
  isSupabaseConfigured: boolean;
  isGoogleMapsConfigured: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [partnerProfile, setPartnerProfile] = useState<UserProfile | null>(
    null
  );
  const [couple, setCouple] = useState<CoupleDoc | null>(null);
  const [locations, setLocations] = useState<Record<string, PartnerLocation>>(
    {}
  );
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [skipReady, setSkipReady] = useState(false);
  const [hasSkippedPairing, setHasSkippedPairing] = useState(false);
  const [pushPermissionStatus, setPushPermissionStatus] =
    useState<PushPermissionStatus>('undetermined');
  const [pushRegistrationError, setPushRegistrationError] = useState<
    string | null
  >(null);
  const [fastModeUntil, setFastModeUntil] = useState(0);

  // 1. Pantau status autentikasi Supabase
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthReady(true);
      setProfileReady(true);
      setSkipReady(true);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const user = data.session?.user ?? null;
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setProfileReady(true);
        setSkipReady(true);
      }
    });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const user = session?.user ?? null;
        setAuthUser(user);
        setAuthReady(true);
        if (!user) {
          setUserProfile(null);
          setPartnerProfile(null);
          setCouple(null);
          setLocations({});
          setHasSkippedPairing(false);
          setProfileReady(true);
          setSkipReady(true);
        } else {
          setProfileReady(false);
          setSkipReady(false);
        }
      }
    );

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  // 2. Pantau profil pengguna & preferensi lewati pairing
  const authUid = authUser?.id ?? null;

  useEffect(() => {
    if (!authUid || !isSupabaseConfigured) {
      return;
    }

    let active = true;
    AsyncStorage.getItem(getSkipPairingKey(authUid))
      .then((val) => {
        if (!active) return;
        setHasSkippedPairing(val === 'true');
        setSkipReady(true);
      })
      .catch(() => {
        if (!active) return;
        setSkipReady(true);
      });

    const unsub = subscribeToUser(authUid, (profile) => {
      setUserProfile(profile);
      setProfileReady(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [authUid]);

  // Bersihkan preferensi skip pairing jika user sudah terhubung dengan pasangan
  useEffect(() => {
    if (authUid && userProfile?.coupleId) {
      setHasSkippedPairing(false);
      AsyncStorage.removeItem(getSkipPairingKey(authUid)).catch(() => {});
    }
  }, [authUid, userProfile?.coupleId]);

  const skipPairing = useCallback(() => {
    setHasSkippedPairing(true);
    if (authUid) {
      AsyncStorage.setItem(getSkipPairingKey(authUid), 'true').catch(() => {});
    }
  }, [authUid]);

  const openPairingScreen = useCallback(() => {
    setHasSkippedPairing(false);
    if (authUid) {
      AsyncStorage.removeItem(getSkipPairingKey(authUid)).catch(() => {});
    }
  }, [authUid]);

  const refreshProfile = useCallback(async () => {
    if (!authUid || !isSupabaseConfigured) return;
    const latest = await fetchUserProfile(authUid);
    if (latest) {
      setUserProfile(latest);
    }
  }, [authUid]);

  // 3. Daftarkan Expo Push Token saat login & sediakan muat ulang manual
  const currentPushTokenRef = useRef<string | null>(null);
  currentPushTokenRef.current = userProfile?.expoPushToken ?? null;

  const syncPushRegistration = useCallback(async (): Promise<boolean> => {
    if (!authUid || !isSupabaseConfigured) {
      return false;
    }
    const result = await registerForPushNotificationsDetailedAsync();
    setPushPermissionStatus(result.permissionStatus);
    setPushRegistrationError(result.errorMessage);

    if (result.token) {
      await savePushToken(authUid, result.token).catch(() => {});
      if (currentPushTokenRef.current !== result.token) {
        const latest = await fetchUserProfile(authUid).catch(() => null);
        if (latest) {
          setUserProfile(latest);
        }
      }
      return true;
    }

    return false;
  }, [authUid]);

  useEffect(() => {
    if (!authUid || !isSupabaseConfigured) {
      setPushPermissionStatus('undetermined');
      setPushRegistrationError(null);
      return;
    }

    let cancelled = false;
    registerForPushNotificationsDetailedAsync().then((result) => {
      if (cancelled) return;
      setPushPermissionStatus(result.permissionStatus);
      setPushRegistrationError(result.errorMessage);
      if (result.token) {
        savePushToken(authUid, result.token)
          .then(() => {
            if (!cancelled && currentPushTokenRef.current !== result.token) {
              return refreshProfile();
            }
            return undefined;
          })
          .catch(() => {});
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authUid, refreshProfile]);

  // 4. Pantau data couple, profil pasangan, dan lokasi real-time
  const coupleId = userProfile?.coupleId ?? null;
  const partnerId = userProfile?.partnerId ?? null;

  useEffect(() => {
    if (!coupleId || !isSupabaseConfigured) {
      setCouple(null);
      setLocations({});
      return;
    }

    const unsubCouple = subscribeToCouple(coupleId, setCouple);
    const unsubLocations = subscribeToCoupleLocations(coupleId, setLocations);

    return () => {
      unsubCouple();
      unsubLocations();
    };
  }, [coupleId]);

  useEffect(() => {
    if (!partnerId || !isSupabaseConfigured) {
      setPartnerProfile(null);
      return;
    }
    return subscribeToUser(partnerId, setPartnerProfile);
  }, [partnerId]);

  // 5a. Sinkronkan konteks background tracking tanpa me-restart watcher setiap profil/token berubah
  const sharingEnabled = userProfile?.locationSharingEnabled !== false;

  useEffect(() => {
    if (!authUid || !coupleId || !isSupabaseConfigured) {
      return;
    }

    saveBackgroundTrackingContext(
      authUid,
      coupleId,
      sharingEnabled,
      userProfile?.displayName,
      partnerProfile?.expoPushToken
    ).catch(() => {});
  }, [
    authUid,
    coupleId,
    sharingEnabled,
    userProfile?.displayName,
    partnerProfile?.expoPushToken,
  ]);

  // 5b. Muat & pantau batas waktu Mode Live Cepat (5 detik)
  useEffect(() => {
    getFastModeUntil().then(setFastModeUntil).catch(() => {});
  }, [authUid, coupleId]);

  useEffect(() => {
    if (fastModeUntil <= 0) return;
    const remainingMs = fastModeUntil - Date.now();
    if (remainingMs <= 0) {
      setFastModeUntil(0);
      return;
    }
    const timer = setTimeout(() => {
      setFastModeUntil(0);
    }, remainingMs);
    return () => clearTimeout(timer);
  }, [fastModeUntil]);

  const refreshLocations = useCallback(async () => {
    const cid = userProfile?.coupleId;
    if (!cid || !isSupabaseConfigured) return;
    const latest = await fetchCoupleLocations(cid);
    if (latest) {
      setLocations(latest);
    }
  }, [userProfile?.coupleId]);

  const setFastMode = useCallback(
    async (enabled: boolean, durationMinutes?: number) => {
      if (!authUid || !coupleId) return;
      const until = await setFastLiveModeEnabled(
        coupleId,
        authUid,
        enabled,
        durationMinutes
      );
      setFastModeUntil(until);
    },
    [authUid, coupleId]
  );

  // 5c. Jalankan foreground tracking & auto-recovery background tracking
  const isFastModeActive = fastModeUntil > Date.now();

  useEffect(() => {
    if (!authUid || !coupleId || !isSupabaseConfigured) {
      return;
    }

    if (!sharingEnabled) {
      return;
    }

    let subscription: Location.LocationSubscription | null = null;
    let active = true;

    startForegroundTracking(coupleId, authUid, { fastMode: isFastModeActive })
      .then((sub) => {
        if (!active) {
          sub?.remove();
          return;
        }
        subscription = sub;
      })
      .catch(() => {});

    ensureBackgroundTrackingRunning(coupleId, authUid).catch(() => {});

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        getFastModeUntil().then(setFastModeUntil).catch(() => {});
        ensureBackgroundTrackingRunning(coupleId, authUid).catch(() => {});
      }
    });

    return () => {
      active = false;
      appStateSub.remove();
      subscription?.remove();
    };
  }, [authUid, coupleId, sharingEnabled, isFastModeActive]);

  // 6. Listener notifikasi lokal realtime untuk pesan, mood, pertanyaan harian, catatan, bucket, kalender, & kangen
  const partnerNameRef = useRef('Pasanganmu');
  const hasRemotePushTokenRef = useRef(false);
  partnerNameRef.current = partnerProfile?.displayName ?? 'Pasanganmu';
  hasRemotePushTokenRef.current = Boolean(userProfile?.expoPushToken);

  useEffect(() => {
    if (!authUid || !coupleId || !isSupabaseConfigured) {
      return;
    }

    return subscribeToCoupleRealtimeNotifications({
      coupleId,
      myUid: authUid,
      getPartnerName: () => partnerNameRef.current,
      hasRemotePushToken: () => hasRemotePushTokenRef.current,
    });
  }, [authUid, coupleId]);

  const value = useMemo<AuthContextValue>(() => {
    const myLocation = authUid ? (locations[authUid] ?? null) : null;
    const partnerLocation = partnerId ? (locations[partnerId] ?? null) : null;

    return {
      authUser,
      userProfile,
      partnerProfile,
      couple,
      myLocation,
      partnerLocation,
      loading: !authReady || !profileReady || !skipReady,
      hasSkippedPairing,
      skipPairing,
      openPairingScreen,
      refreshProfile,
      refreshLocations,
      pushPermissionStatus,
      pushRegistrationError,
      retryPushRegistration: syncPushRegistration,
      fastModeUntil,
      setFastMode,
      isSupabaseConfigured,
      isGoogleMapsConfigured,
    };
  }, [
    authUser,
    userProfile,
    partnerProfile,
    couple,
    locations,
    authUid,
    partnerId,
    authReady,
    profileReady,
    skipReady,
    hasSkippedPairing,
    skipPairing,
    openPairingScreen,
    refreshProfile,
    refreshLocations,
    pushPermissionStatus,
    pushRegistrationError,
    syncPushRegistration,
    fastModeUntil,
    setFastMode,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus dipanggil di dalam AuthProvider');
  }
  return ctx;
}
