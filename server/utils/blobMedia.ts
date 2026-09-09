import { readFileSync } from 'node:fs';
import { blob } from 'hub:blob';
import { AwsClient } from 'aws4fetch';

type BlobReadResult = {
  body: ArrayBuffer;
  contentType: string;
  size: number;
};

type BlobHeadResult = {
  contentType: string;
  size: number;
};

type BlobRange = {
  offset: number;
  length: number;
  signal?: AbortSignal;
  requireBounded?: boolean;
};

type BlobRangeReadResult = {
  body: BodyInit;
  contentType: string;
  size: number;
};

type RemoteR2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
};

const isLocalDev =
  process.env.npm_lifecycle_event === 'dev'
  || process.env.NUXT_COMMAND === 'dev'
  || process.argv.includes('dev');

let remoteR2ConfigCache: RemoteR2Config | undefined;
let remoteR2ClientCache: AwsClient | null = null;

const stripJsonc = (value: string) =>
  value
    .replaceAll(/\/\*[\s\S]*?\*\//g, '')
    .replaceAll(/(^|\s)\/\/.*$/gm, '');

const extractWranglerBindingValue = (
  jsonc: string,
  binding: string,
  key: 'bucket_name'
) => {
  const cleaned = stripJsonc(jsonc);
  const re = new RegExp(`"binding"\\s*:\\s*"${binding}"[\\s\\S]*?"${key}"\\s*:\\s*"([^"]+)"`, 'm');
  return re.exec(cleaned)?.[1] ?? null;
};

function resolveRemoteR2Config(): RemoteR2Config | null {
  if (remoteR2ConfigCache !== undefined) {
    return remoteR2ConfigCache;
  }

  if (!isLocalDev) {
    remoteR2ConfigCache = undefined;
    return null;
  }

  const accountId = String(process.env.NUXT_HUB_CLOUDFLARE_ACCOUNT_ID || '').trim();
  const accessKeyId = String(process.env.NUXT_HUB_R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(process.env.NUXT_HUB_R2_SECRET_ACCESS_KEY || '').trim();
  if (!accountId || !accessKeyId || !secretAccessKey) {
    remoteR2ConfigCache = undefined;
    return null;
  }

  const wranglerJsonc = readFileSync(new URL('../../wrangler.staging.jsonc', import.meta.url), 'utf-8');
  const bucketName = extractWranglerBindingValue(wranglerJsonc, 'BLOB', 'bucket_name');
  if (!bucketName) {
    remoteR2ConfigCache = undefined;
    return null;
  }

  remoteR2ConfigCache = { accountId, accessKeyId, secretAccessKey, bucketName };
  return remoteR2ConfigCache;
}

function getRemoteR2Client(config: RemoteR2Config) {
  if (!remoteR2ClientCache) {
    remoteR2ClientCache = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      region: 'auto',
      service: 's3'
    });
  }

  return remoteR2ClientCache;
}

function isMissingBlobBindingError(error: unknown) {
  return String((error as { message?: string } | null | undefined)?.message || '').includes('R2 binding "BLOB" not found');
}

function getNativeR2Bucket(): any | null {
  const globalEnv = globalThis as any;
  return globalEnv.BLOB || globalEnv.__env__?.BLOB || null;
}

async function headBlobViaNativeR2(pathname: string, fallbackContentType?: string | null): Promise<BlobHeadResult | null> {
  const bucket = getNativeR2Bucket();
  if (!bucket) {
    return null;
  }

  const object = await bucket.head(decodeURIComponent(pathname));
  if (!object) {
    return null;
  }

  return {
    contentType: object.httpMetadata?.contentType || fallbackContentType || 'application/octet-stream',
    size: object.size ?? 0
  };
}

async function readBlobRangeViaNativeR2(
  pathname: string,
  fallbackContentType: string | null | undefined,
  range: BlobRange
): Promise<BlobRangeReadResult | null> {
  const bucket = getNativeR2Bucket();
  if (!bucket) {
    return null;
  }

  const object = await bucket.get(decodeURIComponent(pathname), {
    range: {
      offset: range.offset,
      length: range.length
    }
  });
  if (!object) {
    return null;
  }

  return {
    body: object.body ?? await object.arrayBuffer(),
    contentType: object.httpMetadata?.contentType || fallbackContentType || 'application/octet-stream',
    size: range.length
  };
}

async function fetchRemoteR2(
  pathname: string,
  init?: RequestInit
): Promise<Response | null> {
  const config = resolveRemoteR2Config();
  if (!config) {
    return null;
  }

  const client = getRemoteR2Client(config);
  const normalizedPath = encodeURI(decodeURIComponent(pathname));
  const url = `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucketName}/${normalizedPath}`;
  return client.fetch(url, init);
}

async function headBlobViaRemoteR2(pathname: string, fallbackContentType?: string | null): Promise<BlobHeadResult | null> {
  const response = await fetchRemoteR2(pathname, { method: 'HEAD' });

  if (!response) {
    return null;
  }
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Remote R2 head failed: ${response.status} ${response.statusText}`);
  }

  return {
    contentType: response.headers.get('content-type') || fallbackContentType || 'application/octet-stream',
    size: Number.parseInt(response.headers.get('content-length') || '', 10) || 0
  };
}

async function readBlobBodyViaRemoteR2(pathname: string, fallbackContentType?: string | null): Promise<BlobReadResult | null> {
  const response = await fetchRemoteR2(pathname);

  if (!response) {
    return null;
  }

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Remote R2 read failed: ${response.status} ${response.statusText}`);
  }

  return {
    body: await response.arrayBuffer(),
    contentType: response.headers.get('content-type') || fallbackContentType || 'application/octet-stream',
    size: Number.parseInt(response.headers.get('content-length') || '', 10) || 0
  };
}

async function readBlobRangeViaRemoteR2(
  pathname: string,
  fallbackContentType: string | null | undefined,
  range: BlobRange
): Promise<BlobRangeReadResult | null> {
  const start = range.offset;
  const end = range.offset + range.length - 1;
  const response = await fetchRemoteR2(pathname, {
    signal: range.signal,
    headers: {
      Range: `bytes=${start}-${end}`
    }
  });

  if (!response) {
    return null;
  }
  if (response.status === 404) {
    return null;
  }
  if (response.status !== 206) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`Remote R2 range read failed: ${response.status} ${response.statusText}`);
  }
  const contentRange = response.headers.get('content-range');
  const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(contentRange || '');
  if (!match || Number(match[1]) !== start || Number(match[2]) !== end) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('Remote R2 returned an invalid byte range');
  }
  const declaredLength = response.headers.get('content-length');
  if (declaredLength && Number(declaredLength) !== range.length) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('Remote R2 returned an invalid range length');
  }

  return {
    body: response.body ?? new ArrayBuffer(0),
    contentType: response.headers.get('content-type') || fallbackContentType || 'application/octet-stream',
    size: range.length
  };
}

export async function headMediaBlob(pathname: string, fallbackContentType?: string | null): Promise<BlobHeadResult | null> {
  const nativeResult = await headBlobViaNativeR2(pathname, fallbackContentType);
  if (nativeResult) {
    return nativeResult;
  }

  try {
    const file = await blob.head(pathname);
    if (!file) {
      return null;
    }

    return {
      contentType: file.contentType || fallbackContentType || 'application/octet-stream',
      size: file.size ?? 0
    };
  } catch (error) {
    if (!isMissingBlobBindingError(error)) {
      throw error;
    }

    return headBlobViaRemoteR2(pathname, fallbackContentType);
  }
}

export async function readMediaBlob(pathname: string, fallbackContentType?: string | null): Promise<BlobReadResult | null> {
  try {
    const file = await blob.get(pathname);
    if (!file) {
      return null;
    }

    return {
      body: await file.arrayBuffer(),
      contentType: file.type || fallbackContentType || 'application/octet-stream',
      size: file.size
    };
  } catch (error) {
    if (!isMissingBlobBindingError(error)) {
      throw error;
    }

    return readBlobBodyViaRemoteR2(pathname, fallbackContentType);
  }
}

export async function readMediaBlobRange(
  pathname: string,
  fallbackContentType: string | null | undefined,
  range: BlobRange
): Promise<BlobRangeReadResult | null> {
  const normalizedRange = {
    offset: Math.max(0, Math.floor(range.offset)),
    length: Math.max(0, Math.floor(range.length)),
    signal: range.signal,
    requireBounded: range.requireBounded
  };

  if (normalizedRange.length <= 0) {
    return {
      body: new ArrayBuffer(0),
      contentType: fallbackContentType || 'application/octet-stream',
      size: 0
    };
  }

  const nativeResult = await readBlobRangeViaNativeR2(pathname, fallbackContentType, normalizedRange);
  if (nativeResult) {
    return nativeResult;
  }

  const remoteResult = await readBlobRangeViaRemoteR2(pathname, fallbackContentType, normalizedRange);
  if (remoteResult) {
    return remoteResult;
  }

  if (range.requireBounded) throw new Error('bounded_blob_range_unavailable');

  // Last-resort compatibility for non-R2 blob drivers used in tests/dev.
  const file = await readMediaBlob(pathname, fallbackContentType);
  if (!file) {
    return null;
  }

  const body = file.body.slice(normalizedRange.offset, normalizedRange.offset + normalizedRange.length);
  return {
    body,
    contentType: file.contentType,
    size: body.byteLength
  };
}

export function hasRemoteR2BlobSupport() {
  return Boolean(resolveRemoteR2Config());
}
