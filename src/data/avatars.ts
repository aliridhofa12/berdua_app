import { AvatarPreset } from '../types';

export const PRESET_AVATAR_PREFIX = 'preset:';

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'bear', emoji: '🐻', label: 'Beruang', bgColor: '#FDEBD0' },
  { id: 'bunny', emoji: '🐰', label: 'Kelinci', bgColor: '#FCE4EC' },
  { id: 'cat', emoji: '🐱', label: 'Kucing', bgColor: '#FFF3E0' },
  { id: 'fox', emoji: '🦊', label: 'Rubah', bgColor: '#FBE9E7' },
  { id: 'panda', emoji: '🐼', label: 'Panda', bgColor: '#E8F5E9' },
  { id: 'koala', emoji: '🐨', label: 'Koala', bgColor: '#EDE7F6' },
  { id: 'dog', emoji: '🐶', label: 'Anjing', bgColor: '#FFF8E1' },
  { id: 'heart', emoji: '💖', label: 'Hati', bgColor: '#FDE2E7' },
  { id: 'star', emoji: '⭐', label: 'Bintang', bgColor: '#FEF9E7' },
  { id: 'flower', emoji: '🌸', label: 'Bunga', bgColor: '#FCE4EC' },
  { id: 'moon', emoji: '🌙', label: 'Bulan', bgColor: '#E8EAF6' },
  { id: 'cactus', emoji: '🌵', label: 'Kaktus', bgColor: '#E0F2F1' },
];

export function toPresetAvatarUrl(presetId: string): string {
  return `${PRESET_AVATAR_PREFIX}${presetId}`;
}

export function parsePresetAvatar(
  avatarUrl?: string | null
): AvatarPreset | null {
  if (!avatarUrl || !avatarUrl.startsWith(PRESET_AVATAR_PREFIX)) {
    return null;
  }
  const id = avatarUrl.slice(PRESET_AVATAR_PREFIX.length);
  return AVATAR_PRESETS.find((item) => item.id === id) ?? null;
}
