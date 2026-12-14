export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  inviteCode: string;
  coupleId: string | null;
  partnerId: string | null;
  locationSharingEnabled: boolean;
  expoPushToken: string | null;
  avatarUrl: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AvatarPreset {
  id: string;
  emoji: string;
  label: string;
  bgColor: string;
}

export interface CoupleDoc {
  id: string;
  memberIds: [string, string];
  anniversaryDate: string | null; // Format: YYYY-MM-DD
  createdAt: number;
  updatedAt: number;
}

export interface PartnerLocation {
  uid: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speed: number | null; // km/jam (0 saat diam)
  heading: number | null;
  batteryLevel: number | null; // 0..100 integer percentage
  isCharging: boolean;
  isSharing: boolean;
  updatedAt: number;
}

export interface LocationHistoryPoint {
  id: string;
  uid: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speedKmh: number;
  distanceMeters: number;
  recordedAt: number;
}

export interface SavedPlace {
  id: string;
  coupleId: string;
  name: string;
  emoji: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  createdBy: string;
  createdAt: number;
}

export type ChatMessageType = 'text' | 'image' | 'audio';

export interface ChatMessage {
  id: string;
  senderId: string;
  type: ChatMessageType;
  text: string;
  imageUrl: string | null;
  audioUrl: string | null;
  audioDurationMs: number | null;
  replyToId: string | null;
  replyToText: string | null;
  replyToSender: string | null;
  reactions: Record<string, string[]>; // emoji -> array of uids
  readBy: string[];
  createdAt: number;
}

export interface MemoryItem {
  id: string;
  coupleId: string;
  title: string;
  caption: string;
  memoryDate: string; // YYYY-MM-DD
  imageUrl: string;
  createdBy: string;
  authorName: string;
  createdAt: number;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface MoodOption {
  id: string;
  emoji: string;
  label: string;
}

export interface MoodEntry {
  uid: string;
  emoji: string;
  label: string;
  note: string;
  updatedAt: number;
}

export interface DailyQuestion {
  id: string;
  category: string;
  text: string;
}

export interface DailyAnswerItem {
  text: string;
  answeredAt: number;
}

export interface DailyAnswerDoc {
  dateKey: string;
  questionId: string;
  questionText: string;
  answers: Record<string, DailyAnswerItem>;
}

export interface SharedNote {
  id: string;
  title: string;
  content: string;
  color: string;
  authorId: string;
  authorName: string;
  createdAt: number;
  updatedAt: number;
}

export type BucketCategory = 'Liburan' | 'Kuliner' | 'Target' | 'Lainnya';

export interface BucketItem {
  id: string;
  title: string;
  category: BucketCategory;
  completed: boolean;
  completedAt: number | null;
  createdBy: string;
  createdAt: number;
}

export interface ImportantEvent {
  id: string;
  title: string;
  date: string; // Format: YYYY-MM-DD
  recurringYearly: boolean;
  notes: string;
  createdBy: string;
  createdAt: number;
}

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  Beranda: undefined;
  Peta: undefined;
  Chat: undefined;
  Bareng: undefined;
  Profil: undefined;
};
