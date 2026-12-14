interface R2PutOptions {
  httpMetadata?: {
    contentType?: string;
    cacheControl?: string;
  };
}

interface R2ObjectBodyLike {
  body: ReadableStream<Uint8Array>;
  size: number;
  httpEtag: string;
  httpMetadata?: {
    contentType?: string;
  };
}

interface R2BucketLike {
  put(key: string, value: ArrayBuffer, options?: R2PutOptions): Promise<unknown>;
  get(
    key: string,
    options?: { range?: { offset?: number; length?: number; suffix?: number } }
  ): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<{ size: number; httpMetadata?: { contentType?: string } } | null>;
  delete(key: string): Promise<void>;
}

export interface Env {
  MEDIA_BUCKET: R2BucketLike;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

const ALLOWED_FOLDERS = new Set([
  'avatars',
  'chat-photos',
  'chat-audio',
  'memories',
]);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, X-Media-Folder, X-File-Ext, Range',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

async function verifySupabaseUser(
  request: Request,
  env: Env
): Promise<{ id: string } | null> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const supabaseUrl = env.SUPABASE_URL?.replace(/\/+$/, '');
  if (!supabaseUrl || !env.SUPABASE_ANON_KEY) {
    return null;
  }

  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      Authorization: authHeader,
      apikey: env.SUPABASE_ANON_KEY,
    },
  });

  if (!res.ok) {
    return null;
  }

  const user = (await res.json()) as { id?: string };
  return user?.id ? { id: user.id } : null;
}

function sanitizeExtension(rawExt: string | null, contentType: string): string {
  const cleaned = (rawExt ?? '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  if (cleaned) return cleaned;
  if (contentType.includes('png')) return 'png';
  if (contentType.includes('webp')) return 'webp';
  if (contentType.includes('mp4') || contentType.includes('m4a')) return 'm4a';
  if (contentType.includes('mpeg')) return 'mp3';
  if (contentType.includes('aac')) return 'aac';
  return 'jpg';
}

function parseRangeHeader(
  rangeHeader: string | null,
  totalSize: number
): { offset: number; end: number; length: number } | null {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) {
    return null;
  }
  const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
  const offset = startStr ? Number(startStr) : 0;
  const end = endStr ? Math.min(totalSize - 1, Number(endStr)) : totalSize - 1;
  if (
    !Number.isFinite(offset) ||
    !Number.isFinite(end) ||
    offset < 0 ||
    end < offset ||
    offset >= totalSize
  ) {
    return null;
  }
  return { offset, end, length: end - offset + 1 };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'berdua-r2-worker' });
    }

    if (request.method === 'POST' && url.pathname === '/upload') {
      const user = await verifySupabaseUser(request, env);
      if (!user) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }

      const folder = (
        request.headers.get('X-Media-Folder') ??
        url.searchParams.get('folder') ??
        'chat-photos'
      ).trim();

      if (!ALLOWED_FOLDERS.has(folder)) {
        return jsonResponse({ error: 'Folder tidak valid' }, 400);
      }

      const contentType =
        request.headers.get('Content-Type') ?? 'application/octet-stream';
      if (
        !contentType.startsWith('image/') &&
        !contentType.startsWith('audio/')
      ) {
        return jsonResponse(
          { error: 'Hanya file gambar dan audio yang diizinkan' },
          400
        );
      }

      const body = await request.arrayBuffer();
      if (body.byteLength === 0 || body.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse({ error: 'Ukuran file tidak valid (maks 15 MB)' }, 400);
      }

      const ext = sanitizeExtension(
        request.headers.get('X-File-Ext') ?? url.searchParams.get('ext'),
        contentType
      );
      const randomId = crypto.randomUUID().slice(0, 8);
      const objectKey = `${folder}/${user.id}/${Date.now()}_${randomId}.${ext}`;

      await env.MEDIA_BUCKET.put(objectKey, body, {
        httpMetadata: {
          contentType,
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });

      const publicUrl = `${url.origin}/media/${objectKey}`;
      return jsonResponse({ key: objectKey, url: publicUrl }, 201);
    }

    if (request.method === 'GET' && url.pathname.startsWith('/media/')) {
      const key = decodeURIComponent(url.pathname.slice('/media/'.length));
      if (!key || key.includes('..')) {
        return jsonResponse({ error: 'Key tidak valid' }, 400);
      }

      const rangeHeader = request.headers.get('Range');
      if (rangeHeader) {
        const meta = await env.MEDIA_BUCKET.head(key);
        if (!meta) {
          return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
        }
        const parsedRange = parseRangeHeader(rangeHeader, meta.size);
        if (!parsedRange) {
          return new Response('Range Not Satisfiable', {
            status: 416,
            headers: CORS_HEADERS,
          });
        }
        const partial = await env.MEDIA_BUCKET.get(key, {
          range: { offset: parsedRange.offset, length: parsedRange.length },
        });
        if (!partial) {
          return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
        }
        return new Response(partial.body, {
          status: 206,
          headers: {
            ...CORS_HEADERS,
            'Content-Type':
              partial.httpMetadata?.contentType ?? 'application/octet-stream',
            'Content-Range': `bytes ${parsedRange.offset}-${parsedRange.end}/${meta.size}`,
            'Content-Length': String(parsedRange.length),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        });
      }

      const object = await env.MEDIA_BUCKET.get(key);
      if (!object) {
        return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
      }

      return new Response(object.body, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type':
            object.httpMetadata?.contentType ?? 'application/octet-stream',
          'Content-Length': String(object.size),
          'Accept-Ranges': 'bytes',
          ETag: object.httpEtag,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }

    if (request.method === 'DELETE' && url.pathname.startsWith('/media/')) {
      const user = await verifySupabaseUser(request, env);
      if (!user) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }
      const key = decodeURIComponent(url.pathname.slice('/media/'.length));
      if (!key || !key.includes(`/${user.id}/`)) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }
      await env.MEDIA_BUCKET.delete(key);
      return jsonResponse({ deleted: true });
    }

    return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
  },
};
