import { createUniqueChannelName, supabase } from '../config/supabase';
import { CoupleDoc, UserProfile } from '../types';

interface ProfileRow {
  uid: string;
  email: string;
  display_name: string;
  invite_code: string;
  couple_id: string | null;
  partner_id: string | null;
  location_sharing_enabled: boolean;
  expo_push_token: string | null;
  avatar_url: string | null;
  created_at: number;
  updated_at: number;
}

interface CoupleRow {
  id: string;
  member_ids: [string, string];
  anniversary_date: string | null;
  created_at: number;
  updated_at: number;
}

function mapProfileRow(row: ProfileRow): UserProfile {
  return {
    uid: row.uid,
    email: row.email,
    displayName: row.display_name,
    inviteCode: row.invite_code,
    coupleId: row.couple_id,
    partnerId: row.partner_id,
    locationSharingEnabled: row.location_sharing_enabled,
    expoPushToken: row.expo_push_token,
    avatarUrl: row.avatar_url ?? null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapCoupleRow(row: CoupleRow): CoupleDoc {
  return {
    id: row.id,
    memberIds: row.member_ids,
    anniversaryDate: row.anniversary_date,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export async function fetchUserProfile(
  uid: string
): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('uid', uid)
    .maybeSingle();

  if (error || !data) {
    return null;
  }
  return mapProfileRow(data as ProfileRow);
}

export function subscribeToUser(
  uid: string,
  onChange: (profile: UserProfile | null) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const profile = await fetchUserProfile(uid);
    if (!active) return;
    onChange(profile);
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`profile-${uid}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'profiles',
        filter: `uid=eq.${uid}`,
      },
      (payload) => {
        if (!active) return;
        if (payload.eventType === 'DELETE') {
          onChange(null);
          return;
        }
        if (payload.new) {
          onChange(mapProfileRow(payload.new as ProfileRow));
        } else {
          fetchLatest();
        }
      }
    )
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

export function subscribeToCouple(
  coupleId: string,
  onChange: (couple: CoupleDoc | null) => void
): () => void {
  let active = true;

  const fetchLatest = async () => {
    const { data, error } = await supabase
      .from('couples')
      .select('*')
      .eq('id', coupleId)
      .maybeSingle();

    if (!active) return;
    if (error || !data) {
      onChange(null);
      return;
    }
    onChange(mapCoupleRow(data as CoupleRow));
  };

  fetchLatest();

  const channel = supabase
    .channel(createUniqueChannelName(`couple-${coupleId}`))
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'couples',
        filter: `id=eq.${coupleId}`,
      },
      (payload) => {
        if (!active) return;
        if (payload.eventType === 'DELETE') {
          onChange(null);
          return;
        }
        if (payload.new) {
          onChange(mapCoupleRow(payload.new as CoupleRow));
        } else {
          fetchLatest();
        }
      }
    )
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}

/**
 * Menghubungkan dua pengguna secara atomik di PostgreSQL menggunakan kode undangan pasangan.
 */
export async function pairWithInviteCode(
  _currentUid: string,
  rawCode: string
): Promise<string> {
  const { data, error } = await supabase.rpc('pair_with_invite_code', {
    raw_code: rawCode.trim().toUpperCase(),
  });

  if (error) {
    throw new Error(error.message || 'Gagal menghubungkan pasangan.');
  }

  return String(data);
}

export async function updateAnniversaryDate(
  coupleId: string,
  anniversaryDate: string
): Promise<void> {
  const { error } = await supabase
    .from('couples')
    .update({
      anniversary_date: anniversaryDate,
      updated_at: Date.now(),
    })
    .eq('id', coupleId);

  if (error) {
    throw error;
  }
}

export async function unpairCouple(coupleId: string): Promise<void> {
  const { error } = await supabase.rpc('unpair_couple', {
    target_couple_id: coupleId,
  });

  if (error) {
    throw new Error(error.message || 'Gagal memutuskan koneksi pasangan.');
  }
}
