import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';

const APP_LOCK_ENABLED_KEY = '@berdua/app_lock_enabled';
const APP_LOCK_PIN_KEY = '@berdua/app_lock_pin';
const BACKGROUND_GRACE_MS = 15_000;

interface AppLockContextValue {
  lockEnabled: boolean;
  hasPin: boolean;
  isLocked: boolean;
  biometricAvailable: boolean;
  setAppLockEnabled: (enabled: boolean) => Promise<void>;
  setPinCode: (pin: string) => Promise<void>;
  clearPinCode: () => Promise<void>;
  verifyPinAndUnlock: (pin: string) => boolean;
  unlockWithBiometrics: () => Promise<boolean>;
}

const AppLockContext = createContext<AppLockContextValue | undefined>(undefined);

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const [lockEnabled, setLockEnabledState] = useState(false);
  const [savedPin, setSavedPin] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [ready, setReady] = useState(false);

  const backgroundedAtRef = useRef<number | null>(null);
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus) ?? 'active'
  );

  useEffect(() => {
    let active = true;

    Promise.all([
      AsyncStorage.getItem(APP_LOCK_ENABLED_KEY),
      AsyncStorage.getItem(APP_LOCK_PIN_KEY),
      LocalAuthentication.hasHardwareAsync().catch(() => false),
      LocalAuthentication.isEnrolledAsync().catch(() => false),
    ])
      .then(([enabledRaw, pinRaw, hasHw, enrolled]) => {
        if (!active) return;
        const enabled = enabledRaw === 'true';
        const validPin = pinRaw && pinRaw.length === 4 ? pinRaw : null;
        setLockEnabledState(enabled);
        setSavedPin(validPin);
        setBiometricAvailable(Boolean(hasHw && enrolled));
        setIsLocked(enabled && (Boolean(hasHw && enrolled) || Boolean(validPin)));
        setReady(true);
      })
      .catch(() => {
        if (active) setReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;

    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (
        prevState === 'active' &&
        (nextState === 'background' || nextState === 'inactive')
      ) {
        if (backgroundedAtRef.current === null) {
          backgroundedAtRef.current = Date.now();
        }
        return;
      }

      if (nextState === 'active') {
        const bgTime = backgroundedAtRef.current;
        backgroundedAtRef.current = null;
        if (
          lockEnabled &&
          (biometricAvailable || Boolean(savedPin)) &&
          bgTime !== null &&
          Date.now() - bgTime >= BACKGROUND_GRACE_MS
        ) {
          setIsLocked(true);
        }
      }
    });

    return () => {
      sub.remove();
    };
  }, [ready, lockEnabled, biometricAvailable, savedPin]);

  const setAppLockEnabled = useCallback(async (enabled: boolean) => {
    setLockEnabledState(enabled);
    if (!enabled) {
      setIsLocked(false);
    }
    await AsyncStorage.setItem(
      APP_LOCK_ENABLED_KEY,
      enabled ? 'true' : 'false'
    ).catch(() => {});
  }, []);

  const setPinCode = useCallback(async (pin: string) => {
    const clean = pin.trim().slice(0, 4);
    setSavedPin(clean);
    await AsyncStorage.setItem(APP_LOCK_PIN_KEY, clean).catch(() => {});
  }, []);

  const clearPinCode = useCallback(async () => {
    setSavedPin(null);
    await AsyncStorage.removeItem(APP_LOCK_PIN_KEY).catch(() => {});
  }, []);

  const verifyPinAndUnlock = useCallback(
    (pin: string): boolean => {
      if (savedPin && pin === savedPin) {
        setIsLocked(false);
        return true;
      }
      return false;
    },
    [savedPin]
  );

  const unlockWithBiometrics = useCallback(async (): Promise<boolean> => {
    try {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !enrolled) {
        setBiometricAvailable(false);
        if (!savedPin) {
          setIsLocked(false);
          return true;
        }
        return false;
      }

      setBiometricAvailable(true);
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Buka Aplikasi Berdua',
        cancelLabel: savedPin ? 'Gunakan PIN' : 'Batal',
        fallbackLabel: 'Gunakan Sandi HP',
        disableDeviceFallback: false,
      });

      if (res.success) {
        setIsLocked(false);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [savedPin]);

  const value = useMemo<AppLockContextValue>(
    () => ({
      lockEnabled,
      hasPin: Boolean(savedPin),
      isLocked,
      biometricAvailable,
      setAppLockEnabled,
      setPinCode,
      clearPinCode,
      verifyPinAndUnlock,
      unlockWithBiometrics,
    }),
    [
      lockEnabled,
      savedPin,
      isLocked,
      biometricAvailable,
      setAppLockEnabled,
      setPinCode,
      clearPinCode,
      verifyPinAndUnlock,
      unlockWithBiometrics,
    ]
  );

  return (
    <AppLockContext.Provider value={value}>{children}</AppLockContext.Provider>
  );
}

export function useAppLock(): AppLockContextValue {
  const ctx = useContext(AppLockContext);
  if (!ctx) {
    throw new Error('useAppLock harus dipanggil di dalam AppLockProvider');
  }
  return ctx;
}
