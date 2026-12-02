import { createNavigationContainerRef } from '@react-navigation/native';
import { MainTabParamList } from '../types';

export const navigationRef = createNavigationContainerRef<MainTabParamList>();

let pendingScreen: keyof MainTabParamList | null = null;

/**
 * Memastikan nama layar dari payload notifikasi merupakan tab utama yang valid.
 */
export function isValidMainTabScreen(
  value: unknown
): value is keyof MainTabParamList {
  return (
    value === 'Beranda' ||
    value === 'Peta' ||
    value === 'Chat' ||
    value === 'Bareng' ||
    value === 'Profil'
  );
}

/**
 * Mengarahkan pengguna ke tab terkait saat notifikasi ditekan, atau menyimpan sementara
 * jika navigator utama belum siap / sedang di layar auth.
 */
export function navigateToNotificationScreen(screen: unknown): void {
  if (!isValidMainTabScreen(screen)) {
    return;
  }

  if (navigationRef.isReady()) {
    try {
      navigationRef.navigate(screen as never);
      pendingScreen = null;
      return;
    } catch {
      pendingScreen = screen;
      return;
    }
  }

  pendingScreen = screen;
}

/**
 * Menjalankan navigasi tertunda begitu MainTabNavigator selesai terpasang.
 */
export function flushPendingNotificationNavigation(): void {
  if (!pendingScreen || !navigationRef.isReady()) {
    return;
  }

  const target = pendingScreen;
  try {
    navigationRef.navigate(target as never);
    pendingScreen = null;
  } catch {
    // Biarkan tertunda jika navigator belum aktif
  }
}
