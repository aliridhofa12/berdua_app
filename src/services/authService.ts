import { isSupabaseConfigured, supabase } from '../config/supabase';
import { UserProfile } from '../types';
import { generateInviteCode } from '../utils/inviteCode';
import {
  clearBackgroundTrackingContext,
  stopBackgroundTracking,
} from './locationService';

export function mapAuthError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message)
      : '';

  const lower = message.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Email atau kata sandi salah.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email belum diverifikasi. Cek inbox atau matikan Confirm Email di Supabase Auth.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Email ini sudah terdaftar. Silakan masuk.';
  }
  if (lower.includes('password should be at least')) {
    return 'Kata sandi terlalu pendek (minimal 6 karakter).';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid format')) {
    return 'Format email tidak valid.';
  }
  if (lower.includes('network request failed') || lower.includes('fetch')) {
    return 'Koneksi internet bermasalah. Periksa jaringanmu.';
  }
  if (message) {
    return message;
  }
  return 'Terjadi kesalahan pada autentikasi. Coba lagi.';
}

export async function registerWithEmail(
  displayName: string,
  email: string,
  password: string
): Promise<UserProfile> {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase belum dikonfigurasi. Isi file .env terlebih dahulu.'
    );
  }

  const cleanName = displayName.trim();
  const cleanEmail = email.trim().toLowerCase();

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: {
        display_name: cleanName,
      },
    },
  });

  if (error) {
    throw error;
  }

  if (!data.user) {
    throw new Error('Pendaftaran gagal. Coba lagi.');
  }

  if (!data.session) {
    throw new Error(
      'Akun dibuat! Cek email untuk verifikasi, atau matikan "Confirm email" di Supabase Dashboard -> Authentication -> Providers -> Email lalu masuk.'
    );
  }

  // Cek apakah trigger handle_new_user sudah membuat profil; jika belum, buat dari client
  const { data: existing } = await supabase
    .from('profiles')
    .select('*')
    .eq('uid', data.user.id)
    .maybeSingle();

  const now = Date.now();
  if (!existing) {
    const fallbackCode = generateInviteCode(6);
    const { error: insertError } = await supabase.from('profiles').insert({
      uid: data.user.id,
      email: cleanEmail,
      display_name: cleanName,
      invite_code: fallbackCode,
      couple_id: null,
      partner_id: null,
      location_sharing_enabled: true,
      expo_push_token: null,
      avatar_url: null,
      created_at: now,
      updated_at: now,
    });
    if (insertError) {
      throw insertError;
    }

    return {
      uid: data.user.id,
      email: cleanEmail,
      displayName: cleanName,
      inviteCode: fallbackCode,
      coupleId: null,
      partnerId: null,
      locationSharingEnabled: true,
      expoPushToken: null,
      avatarUrl: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  return {
    uid: existing.uid,
    email: existing.email,
    displayName: existing.display_name,
    inviteCode: existing.invite_code,
    coupleId: existing.couple_id,
    partnerId: existing.partner_id,
    locationSharingEnabled: existing.location_sharing_enabled,
    expoPushToken: existing.expo_push_token,
    avatarUrl: existing.avatar_url ?? null,
    createdAt: Number(existing.created_at),
    updatedAt: Number(existing.updated_at),
  };
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<void> {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase belum dikonfigurasi. Isi file .env terlebih dahulu.'
    );
  }
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) {
    throw error;
  }
}

export async function logoutUser(): Promise<void> {
  await stopBackgroundTracking();
  await clearBackgroundTrackingContext();
  await supabase.auth.signOut();
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      'displayName' | 'locationSharingEnabled' | 'expoPushToken' | 'avatarUrl'
    >
  >
): Promise<void> {
  const payload: Record<string, unknown> = {
    updated_at: Date.now(),
  };
  if (updates.displayName !== undefined) {
    payload.display_name = updates.displayName;
  }
  if (updates.locationSharingEnabled !== undefined) {
    payload.location_sharing_enabled = updates.locationSharingEnabled;
  }
  if (updates.expoPushToken !== undefined) {
    payload.expo_push_token = updates.expoPushToken;
  }
  if (updates.avatarUrl !== undefined) {
    payload.avatar_url = updates.avatarUrl;
  }

  const { error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('uid', uid);

  if (error) {
    throw error;
  }
}

export async function uploadAvatarImage(
  uid: string,
  localUri: string
): Promise<string> {
  const response = await fetch(localUri);
  const arrayBuffer = await response.arrayBuffer();
  const filePath = `${uid}/avatar_${Date.now()}.jpg`;

  const { error } = await supabase.storage
    .from('avatars')
    .upload(filePath, arrayBuffer, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (error) {
    throw error;
  }

  const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function updateUserAvatar(
  uid: string,
  avatarUrl: string | null
): Promise<void> {
  await updateUserProfile(uid, { avatarUrl });
}

export async function savePushToken(uid: string, token: string): Promise<void> {
  await supabase
    .from('profiles')
    .update({
      expo_push_token: token,
      updated_at: Date.now(),
    })
    .eq('uid', uid);
}
