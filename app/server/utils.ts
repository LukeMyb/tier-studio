import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

export const APP_ROOT = path.resolve(import.meta.dirname, '..');
export const REPO_ROOT = path.resolve(APP_ROOT, '..');
export const PACKS_DIR = path.resolve(REPO_ROOT, 'packs');
export const DIST_DIR = path.resolve(APP_ROOT, 'dist');

export const ALLOWED_IMAGE_EXTENSIONS = new Set([
  '.png',
  '.webp',
  '.jpg',
  '.jpeg',
]);

const WINDOWS_INVALID_CHARS = /[<>:"/\\|?*]/;
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

export function isImageFilename(filename: string): boolean {
  if (!filename || filename.startsWith('.')) {
    return false;
  }
  const ext = path.extname(filename).toLowerCase();
  return ALLOWED_IMAGE_EXTENSIONS.has(ext);
}

export function decodePathSegment(raw: string, label: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new HttpError(400, `Invalid URL encoding in ${label}`);
  }
}

export function validatePathSegment(
  rawSegment: string,
  kind: 'packId' | 'tierId' | 'filename',
): string {
  const segment = decodePathSegment(rawSegment, kind);

  if (!segment || segment.length > 200) {
    throw new HttpError(400, `Invalid ${kind}`);
  }
  if (segment === '.' || segment === '..' || segment.includes('..')) {
    throw new HttpError(400, `Path traversal is not allowed in ${kind}`);
  }
  if (segment.includes('/') || segment.includes('\\')) {
    throw new HttpError(400, `Path separators are not allowed in ${kind}`);
  }
  if (WINDOWS_INVALID_CHARS.test(segment) || hasControlChar(segment)) {
    throw new HttpError(400, `Invalid characters in ${kind}`);
  }
  if (segment.endsWith('.') || segment.endsWith(' ')) {
    throw new HttpError(400, `Trailing dot or space is not allowed in ${kind}`);
  }
  if (WINDOWS_RESERVED_NAMES.test(segment)) {
    throw new HttpError(400, `Reserved name is not allowed in ${kind}`);
  }
  if (path.basename(segment) !== segment) {
    throw new HttpError(400, `Invalid ${kind}`);
  }

  return segment;
}

export function resolveWithin(baseDir: string, ...segments: string[]): string {
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, ...segments);

  const baseForCompare =
    process.platform === 'win32'
      ? normalizedBase.toLowerCase()
      : normalizedBase;
  const resolvedForCompare =
    process.platform === 'win32' ? resolved.toLowerCase() : resolved;

  const prefix = baseForCompare.endsWith(path.sep)
    ? baseForCompare
    : `${baseForCompare}${path.sep}`;

  if (
    resolvedForCompare !== baseForCompare &&
    !resolvedForCompare.startsWith(prefix)
  ) {
    throw new HttpError(400, 'Resolved path escapes allowed directory');
  }

  return resolved;
}

export function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.svg':
      return 'image/svg+xml';
    case '.html':
      return 'text/html; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'application/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.ico':
      return 'image/x-icon';
    default:
      return 'application/octet-stream';
  }
}

export function isLocalHostHeader(host: string | undefined): boolean {
  if (!host) {
    return false;
  }
  const hostname = host.split(':')[0]?.toLowerCase();
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

export function assertLocalOrigin(req: IncomingMessage): void {
  if (!isLocalHostHeader(req.headers.host)) {
    throw new HttpError(403, 'Forbidden host');
  }
  const origin = req.headers.origin;
  if (origin) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new HttpError(403, 'Invalid origin');
    }
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      throw new HttpError(403, 'Cross-origin request denied');
    }
  }
}

export function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export function sendError(res: ServerResponse, err: unknown): void {
  if (err instanceof HttpError) {
    sendJson(res, err.statusCode, { error: err.message });
    return;
  }
  console.error('[tier-studio server] Unexpected error:', err);
  sendJson(res, 500, { error: 'Internal Server Error' });
}

export async function readBodyBuffer(
  req: IncomingMessage,
  maxBytes: number,
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      totalBytes += buf.byteLength;
      if (totalBytes > maxBytes) {
        req.resume();
        fail(new HttpError(413, `Request body exceeds limit (${maxBytes} bytes)`));
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, totalBytes));
    });

    req.on('error', (err) => {
      fail(err);
    });
  });
}

export async function readJsonBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<unknown> {
  const buffer = await readBodyBuffer(req, maxBytes);
  const text = buffer.toString('utf-8').trim();
  if (!text) {
    throw new HttpError(400, 'Request body is empty');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

const fileWriteQueues = new Map<string, Promise<void>>();

function isRetryableRenameError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || !('code' in err)) {
    return false;
  }
  const code = (err as { code?: unknown }).code;
  return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function renameWithRetry(src: string, dest: string): Promise<void> {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await fs.rename(src, dest);
      return;
    } catch (err) {
      if (!isRetryableRenameError(err) || attempt === maxAttempts) {
        throw err;
      }
      await delay(attempt * 30);
    }
  }
}

export async function atomicWriteFile(
  filePath: string,
  data: string | Buffer,
): Promise<void> {
  const normalizedKey =
    process.platform === 'win32'
      ? path.resolve(filePath).toLowerCase()
      : path.resolve(filePath);

  const previous = fileWriteQueues.get(normalizedKey) ?? Promise.resolve();

  const current = previous
    .catch(() => undefined)
    .then(async () => {
      const dir = path.dirname(filePath);
      await fs.mkdir(dir, { recursive: true });
      const uniqueSuffix = `${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}`;
      const tmpPath = `${filePath}.${uniqueSuffix}.tmp`;
      try {
        await fs.writeFile(tmpPath, data);
        await renameWithRetry(tmpPath, filePath);
      } catch (err) {
        await fs.unlink(tmpPath).catch(() => undefined);
        throw err;
      }
    });

  fileWriteQueues.set(normalizedKey, current);
  try {
    await current;
  } finally {
    if (fileWriteQueues.get(normalizedKey) === current) {
      fileWriteQueues.delete(normalizedKey);
    }
  }
}

export async function waitForPendingFileWrites(): Promise<void> {
  while (fileWriteQueues.size > 0) {
    await Promise.allSettled(Array.from(fileWriteQueues.values()));
  }
}
