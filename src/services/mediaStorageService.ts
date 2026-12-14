import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { ensureFreshSupabaseSession, supabase } from '../config/supabase';

export type MediaFolder = 'avatars' | 'chat-photos' | 'chat-audio' | 'memories';

const r2WorkerUrl = (process.env.EXPO_PUBLIC_R2_WORKER_URL ?? '')
  .trim()
  .replace(/\/+$/, '');

export function isR2StorageConfigured(): boolean {
  return (
    r2WorkerUrl.startsWith('http://') || r2WorkerUrl.startsWith('https://')
  );
}

/**
 * Mengompres gambar lokal secara efisien menggunakan API ImageManipulator SDK 58
 * agar upload jauh lebih cepat dan hemat kuota penyimpanan.
 */
export async function compressImageUri(
  localUri: string,
  maxWidth: number = 1280,
  compressQuality: number = 0.72
): Promise<string> {
  try {
    const context = ImageManipulator.manipulate(localUri, { maxWidth });
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: compressQuality,
      format: SaveFormat.JPEG,
    });
    return saved.uri || localUri;
  } catch {
    return localUri;
  }
}

async function uploadToR2Worker(
  arrayBuffer: ArrayBuffer,
  folder: MediaFolder,
  contentType: string,
  extension: string
): Promise<string> {
  await ensureFreshSupabaseSession();
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) {
    throw new Error('Sesi login tidak ditemukan.');
  }

  const response = await fetch(`${r2WorkerUrl}/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': contentType,
      'X-Media-Folder': folder,
      'X-File-Ext': extension,
    },
    body: arrayBuffer,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(detail || `Gagal upload ke Cloudflare R2 (${response.status})`);
  }

  const result = (await response.json()) as { url?: string };
  if (!result?.url) {
    throw new Error('URL media dari Worker R2 kosong.');
  }
  return result.url;
}

async function uploadToSupabaseFallback(
  arrayBuffer: ArrayBuffer,
  folder: MediaFolder,
  ownerId: string,
  contentType: string,
  extension: string
): Promise<string> {
  const bucket = folder === 'avatars' ? 'avatars' : 'chat-photos';
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const filePath = `${ownerId}/${folder}_${Date.now()}_${randomSuffix}.${extension}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(filePath, arrayBuffer, {
      contentType,
      upsert: folder === 'avatars',
    });

  if (error) {
    throw error;
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
  return data.publicUrl;
}

export async function uploadMediaFile(params: {
  localUri: string;
  folder: MediaFolder;
  ownerId: string;
  contentType: string;
  extension: string;
  compressImage?: boolean;
  maxWidth?: number;
}): Promise<{ url: string; provider: 'r2' | 'supabase' }> {
  const targetUri = params.compressImage
    ? await compressImageUri(params.localUri, params.maxWidth ?? 1280)
    : params.localUri;

  const res = await fetch(targetUri);
  const arrayBuffer = await res.arrayBuffer();

  if (isR2StorageConfigured()) {
    const url = await uploadToR2Worker(
      arrayBuffer,
      params.folder,
      params.contentType,
      params.extension
    );
    return { url, provider: 'r2' };
  }

  const url = await uploadToSupabaseFallback(
    arrayBuffer,
    params.folder,
    params.ownerId,
    params.contentType,
    params.extension
  );
  return { url, provider: 'supabase' };
}
