import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const googleMapsApiKey =
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY ?? '';

function isConfiguredValue(value: string): boolean {
  return Boolean(
    value &&
      value.trim().length > 0 &&
      !value.includes('YOUR_')
  );
}

export const isSupabaseConfigured: boolean =
  isConfiguredValue(supabaseUrl) &&
  supabaseUrl.startsWith('http') &&
  isConfiguredValue(supabaseAnonKey);

export const isGoogleMapsConfigured: boolean =
  isConfiguredValue(googleMapsApiKey);

const resolvedUrl = isSupabaseConfigured
  ? supabaseUrl
  : 'https://placeholder-setup.supabase.co';
const resolvedAnonKey = isSupabaseConfigured
  ? supabaseAnonKey
  : 'placeholder-anon-key-for-local-boot';

export const supabase = createClient(resolvedUrl, resolvedAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

let channelCounter = 0;

/**
 * Menghasilkan nama channel Realtime yang unik setiap kali berlangganan
 * agar tidak bentrok dengan instance channel lama yang masih dalam proses unsubscribe.
 */
export function createUniqueChannelName(prefix: string): string {
  channelCounter += 1;
  return `${prefix}-${Date.now()}-${channelCounter}`;
}

// Sinkronkan refresh token otomatis saat aplikasi aktif di foreground
try {
  AppState.addEventListener('change', (state) => {
    if (!isSupabaseConfigured) return;
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
} catch {
  // Hindari error listener di environment non-standar
}
