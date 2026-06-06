import { readFileSync } from 'node:fs';
import { blob } from 'hub:blob';
import { AwsClient } from 'aws4fetch';

type BlobReadResult = {
  body: ArrayBuffer;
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

async function readBlobBodyViaRemoteR2(pathname: string, fallbackContentType?: string | null): Promise<BlobReadResult | null> {
  const config = resolveRemoteR2Config();
  if (!config) {
    return null;
  }

  const client = getRemoteR2Client(config);
  const normalizedPath = encodeURI(decodeURIComponent(pathname));
  const url = `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucketName}/${normalizedPath}`;
  const response = await client.fetch(url);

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
