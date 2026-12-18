import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {
  createTierList,
  deleteTierList,
  getPackIconFilePath,
  getTierList,
  listPacks,
  saveExportPng,
  saveTierList,
} from './packs.ts';
import {
  DIST_DIR,
  HttpError,
  PACKS_DIR,
  assertLocalOrigin,
  decodePathSegment,
  getMimeType,
  readBodyBuffer,
  readJsonBody,
  resolveWithin,
  sendError,
  sendJson,
  waitForPendingFileWrites,
} from './utils.ts';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;
const DEFAULT_EXIT_GRACE_MS = 2500;
const SESSION_HEARTBEAT_MS = 25000;
const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024;
const MAX_PNG_RAW_BYTES = 20 * 1024 * 1024;
const MAX_PNG_JSON_BYTES = 28 * 1024 * 1024;

interface ServerOptions {
  port: number;
  serveDist: boolean;
  openBrowser: boolean;
  exitOnClose: boolean;
  exitGraceMs: number;
}

interface SessionTracker {
  handleSessionRequest(req: http.IncomingMessage, res: http.ServerResponse): void;
  closeAll(): void;
}

function parseArgs(argv: string[]): ServerOptions {
  const portFlagIndex = argv.indexOf('--port');
  const rawPort =
    portFlagIndex >= 0 && argv[portFlagIndex + 1]
      ? argv[portFlagIndex + 1]
      : process.env.PORT;

  let port = DEFAULT_PORT;
  if (rawPort) {
    const parsed = Number.parseInt(rawPort, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      throw new Error(`Invalid port number: ${rawPort}`);
    }
    port = parsed;
  }

  const graceFlagIndex = argv.indexOf('--exit-grace-ms');
  const rawGrace =
    graceFlagIndex >= 0 && argv[graceFlagIndex + 1]
      ? argv[graceFlagIndex + 1]
      : undefined;

  let exitGraceMs = DEFAULT_EXIT_GRACE_MS;
  if (rawGrace !== undefined) {
    const parsed = Number.parseInt(rawGrace, 10);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 60000) {
      throw new Error(`Invalid exit grace ms: ${rawGrace}`);
    }
    exitGraceMs = parsed;
  }

  return {
    port,
    serveDist: argv.includes('--serve-dist'),
    openBrowser: argv.includes('--open'),
    exitOnClose: argv.includes('--exit-on-close'),
    exitGraceMs,
  };
}

function createSessionTracker(
  exitOnClose: boolean,
  exitGraceMs: number,
  onAllSessionsClosed: () => void,
): SessionTracker {
  const activeSessions = new Set<http.ServerResponse>();
  let hasConnectedClient = false;
  let shutdownTimer: NodeJS.Timeout | null = null;
  let isClosing = false;

  const clearShutdownTimer = () => {
    if (shutdownTimer !== null) {
      clearTimeout(shutdownTimer);
      shutdownTimer = null;
    }
  };

  return {
    handleSessionRequest(req, res) {
      const method = (req.method ?? 'GET').toUpperCase();
      if (method !== 'GET') {
        throw new HttpError(405, 'Method Not Allowed');
      }

      if (!exitOnClose) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        });
        res.end('data: {"autoExit":false}\n\n');
        return;
      }

      if (isClosing) {
        throw new HttpError(503, 'Server is shutting down');
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders?.();
      res.write('data: {"autoExit":true}\n\n');

      activeSessions.add(res);
      hasConnectedClient = true;
      clearShutdownTimer();

      const heartbeat = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) {
          res.write(': ping\n\n');
        }
      }, SESSION_HEARTBEAT_MS);
      heartbeat.unref();

      const onDisconnect = () => {
        clearInterval(heartbeat);
        if (!activeSessions.delete(res)) {
          return;
        }
        if (!isClosing && hasConnectedClient && activeSessions.size === 0) {
          clearShutdownTimer();
          shutdownTimer = setTimeout(() => {
            shutdownTimer = null;
            if (!isClosing && activeSessions.size === 0) {
              onAllSessionsClosed();
            }
          }, exitGraceMs);
        }
      };

      res.on('close', onDisconnect);
      res.on('error', onDisconnect);
    },

    closeAll() {
      isClosing = true;
      clearShutdownTimer();
      for (const sessionRes of activeSessions) {
        if (!sessionRes.writableEnded && !sessionRes.destroyed) {
          sessionRes.end();
        }
      }
      activeSessions.clear();
    },
  };
}

function extractRawPath(url: string | undefined): string {
  const rawUrl = url ?? '/';
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
}

function openBrowserUrl(url: string): void {
  if (process.platform === 'win32') {
    execFile('cmd.exe', ['/c', 'start', '', url], (err) => {
      if (err) {
        console.warn(`[tier-studio] Could not auto-open browser: ${err.message}`);
      }
    });
    return;
  }
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  execFile(cmd, [url], (err) => {
    if (err) {
      console.warn(`[tier-studio] Could not auto-open browser: ${err.message}`);
    }
  });
}

async function parseExportPayload(
  req: http.IncomingMessage,
): Promise<{ buffer: Buffer; label?: string }> {
  const contentType = (req.headers['content-type'] ?? '').toLowerCase();

  if (contentType.startsWith('image/png')) {
    const buffer = await readBodyBuffer(req, MAX_PNG_RAW_BYTES);
    return { buffer };
  }

  const body = await readJsonBody(req, MAX_PNG_JSON_BYTES);
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Export payload must be a JSON object');
  }
  const record = body as Record<string, unknown>;
  if (typeof record.dataUrl !== 'string') {
    throw new HttpError(400, 'Export payload must include dataUrl');
  }

  const prefix = 'data:image/png;base64,';
  if (!record.dataUrl.startsWith(prefix)) {
    throw new HttpError(400, 'dataUrl must be a base64-encoded PNG');
  }

  const base64 = record.dataUrl.slice(prefix.length);
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.byteLength > MAX_PNG_RAW_BYTES) {
    throw new HttpError(413, 'PNG image exceeds maximum size');
  }

  const label = typeof record.label === 'string' ? record.label : undefined;
  return { buffer, label };
}

async function handleApiRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  rawPath: string,
): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();

  if (
    rawPath.includes('\\') ||
    rawPath.split('/').some((seg) => seg === '..' || seg === '.')
  ) {
    throw new HttpError(400, 'Path traversal is not allowed');
  }

  const segments = rawPath.split('/').filter(Boolean);

  // GET /api/health
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'health') {
    if (method !== 'GET') {
      throw new HttpError(405, 'Method Not Allowed');
    }
    sendJson(res, 200, {
      ok: true,
      packsDir: PACKS_DIR,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // GET /api/packs
  if (segments.length === 2 && segments[0] === 'api' && segments[1] === 'packs') {
    if (method !== 'GET') {
      throw new HttpError(405, 'Method Not Allowed');
    }
    const packs = await listPacks();
    sendJson(res, 200, { packs });
    return;
  }

  // GET /api/packs/:packId/icons/:filename
  if (
    segments.length === 5 &&
    segments[0] === 'api' &&
    segments[1] === 'packs' &&
    segments[3] === 'icons'
  ) {
    if (method !== 'GET' && method !== 'HEAD') {
      throw new HttpError(405, 'Method Not Allowed');
    }
    const iconPath = await getPackIconFilePath(segments[2], segments[4]);
    const buffer = await fs.readFile(iconPath);
    res.writeHead(200, {
      'Content-Type': getMimeType(iconPath),
      'Content-Length': buffer.byteLength,
      'Cache-Control': 'no-cache',
    });
    if (method === 'HEAD') {
      res.end();
    } else {
      res.end(buffer);
    }
    return;
  }

  // POST /api/packs/:packId/tiers
  if (
    segments.length === 4 &&
    segments[0] === 'api' &&
    segments[1] === 'packs' &&
    segments[3] === 'tiers'
  ) {
    if (method !== 'POST') {
      throw new HttpError(405, 'Method Not Allowed');
    }
    assertLocalOrigin(req);
    const body = await readJsonBody(req, MAX_JSON_BODY_BYTES);
    const created = await createTierList(segments[2], body);
    sendJson(res, 201, created);
    return;
  }

  // GET / PUT / DELETE /api/packs/:packId/tiers/:tierId
  if (
    segments.length === 5 &&
    segments[0] === 'api' &&
    segments[1] === 'packs' &&
    segments[3] === 'tiers'
  ) {
    if (method === 'GET') {
      const detail = await getTierList(segments[2], segments[4]);
      sendJson(res, 200, detail);
      return;
    }
    if (method === 'PUT') {
      assertLocalOrigin(req);
      const body = await readJsonBody(req, MAX_JSON_BODY_BYTES);
      const saved = await saveTierList(segments[2], segments[4], body);
      sendJson(res, 200, saved);
      return;
    }
    if (method === 'DELETE') {
      assertLocalOrigin(req);
      const deleted = await deleteTierList(segments[2], segments[4]);
      sendJson(res, 200, deleted);
      return;
    }
    throw new HttpError(405, 'Method Not Allowed');
  }

  // POST /api/packs/:packId/exports
  if (
    segments.length === 4 &&
    segments[0] === 'api' &&
    segments[1] === 'packs' &&
    segments[3] === 'exports'
  ) {
    if (method !== 'POST') {
      throw new HttpError(405, 'Method Not Allowed');
    }
    assertLocalOrigin(req);
    const { buffer, label } = await parseExportPayload(req);
    const saved = await saveExportPng(segments[2], buffer, label);
    sendJson(res, 201, saved);
    return;
  }

  throw new HttpError(404, 'Not Found');
}

async function tryReadRegularFile(filePath: string): Promise<Buffer | null> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      return null;
    }
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

async function handleStaticDistRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  rawPath: string,
): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    throw new HttpError(405, 'Method Not Allowed');
  }

  if (rawPath.includes('\\')) {
    throw new HttpError(400, 'Invalid path');
  }

  const rawSegments = rawPath.split('/').filter(Boolean);
  const decodedSegments = rawSegments.map((seg) => {
    const decoded = decodePathSegment(seg, 'path');
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\')
    ) {
      throw new HttpError(400, 'Path traversal is not allowed');
    }
    return decoded;
  });

  if (decodedSegments.length > 0) {
    const candidatePath = resolveWithin(DIST_DIR, ...decodedSegments);
    const fileBuffer = await tryReadRegularFile(candidatePath);
    if (fileBuffer) {
      const isHashedAsset = decodedSegments[0] === 'assets';
      res.writeHead(200, {
        'Content-Type': getMimeType(candidatePath),
        'Content-Length': fileBuffer.byteLength,
        'Cache-Control': isHashedAsset
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      });
      if (method === 'HEAD') {
        res.end();
      } else {
        res.end(fileBuffer);
      }
      return;
    }
  }

  const indexPath = path.join(DIST_DIR, 'index.html');
  const indexBuffer = await tryReadRegularFile(indexPath);
  if (!indexBuffer) {
    throw new HttpError(
      500,
      'dist/index.html not found. Run "npm run build" in app/ first.',
    );
  }

  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': indexBuffer.byteLength,
    'Cache-Control': 'no-cache',
  });
  if (method === 'HEAD') {
    res.end();
  } else {
    res.end(indexBuffer);
  }
}

export function createServer(
  serveDist: boolean,
  hooks?: {
    sessionTracker?: SessionTracker;
    onRequestStart?: () => void;
    onRequestEnd?: () => void;
  },
): http.Server {
  return http.createServer((req, res) => {
    const rawPath = extractRawPath(req.url);

    if (rawPath === '/api/session' && hooks?.sessionTracker) {
      try {
        hooks.sessionTracker.handleSessionRequest(req, res);
      } catch (err: unknown) {
        if (!res.headersSent) {
          sendError(res, err);
        } else {
          res.end();
        }
      }
      return;
    }

    hooks?.onRequestStart?.();
    let ended = false;
    const finishRequest = () => {
      if (ended) return;
      ended = true;
      hooks?.onRequestEnd?.();
    };

    const run = async () => {
      if (rawPath === '/api' || rawPath.startsWith('/api/')) {
        await handleApiRequest(req, res, rawPath);
        return;
      }
      if (serveDist) {
        await handleStaticDistRequest(req, res, rawPath);
        return;
      }
      throw new HttpError(404, 'Not Found');
    };

    run()
      .catch((err: unknown) => {
        if (!res.headersSent) {
          sendError(res, err);
        } else {
          res.end();
        }
      })
      .finally(finishRequest);
  });
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const url = `http://${HOST}:${options.port}`;

  let inFlightRequests = 0;
  let inFlightWaiters: Array<() => void> = [];
  let shuttingDown = false;

  const waitForInFlightRequests = (timeoutMs: number): Promise<void> => {
    if (inFlightRequests === 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        inFlightWaiters = inFlightWaiters.filter((fn) => fn !== done);
        resolve();
      }, timeoutMs);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      inFlightWaiters.push(done);
    });
  };

  let server: http.Server;

  const shutdown = (reason?: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    if (reason) {
      console.log(reason);
    }

    sessionTracker.closeAll();

    void (async () => {
      await waitForInFlightRequests(5000);
      await waitForPendingFileWrites();

      const forceExitTimer = setTimeout(() => {
        process.exit(0);
      }, 2000);
      forceExitTimer.unref();

      server.close(() => {
        clearTimeout(forceExitTimer);
        process.exit(0);
      });
      server.closeIdleConnections?.();
      server.closeAllConnections?.();
    })();
  };

  const sessionTracker = createSessionTracker(
    options.exitOnClose,
    options.exitGraceMs,
    () => {
      shutdown('[tier-studio] All browser tabs closed. Stopping server...');
    },
  );

  server = createServer(options.serveDist, {
    sessionTracker,
    onRequestStart: () => {
      inFlightRequests += 1;
    },
    onRequestEnd: () => {
      inFlightRequests = Math.max(0, inFlightRequests - 1);
      if (inFlightRequests === 0 && inFlightWaiters.length > 0) {
        const waiters = inFlightWaiters;
        inFlightWaiters = [];
        for (const resolve of waiters) {
          resolve();
        }
      }
    },
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[tier-studio] Port ${options.port} is already in use on ${HOST}. Close the existing server or pass --port <num>.`,
      );
      process.exit(1);
    }
    console.error('[tier-studio] Server error:', err);
    process.exit(1);
  });

  server.listen(options.port, HOST, () => {
    const modeLabel = options.serveDist ? 'app + API' : 'API';
    console.log(`[tier-studio] ${modeLabel} server listening on ${url}`);
    console.log(`[tier-studio] Watching packs directory: ${PACKS_DIR}`);
    if (options.exitOnClose) {
      console.log(
        '[tier-studio] Auto-exit enabled: server will stop after all browser tabs close.',
      );
    }
    if (options.openBrowser) {
      openBrowserUrl(url);
    }
  });

  process.on('SIGINT', () => shutdown());
  process.on('SIGTERM', () => shutdown());
}

main();
