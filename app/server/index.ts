import fs from 'node:fs/promises';
import http from 'node:http';
import {
  createTierList,
  deleteTierList,
  getPackIconFilePath,
  getTierList,
  listPacks,
  saveTierList,
} from './packs.ts';
import {
  HttpError,
  PACKS_DIR,
  assertLocalOrigin,
  getMimeType,
  readJsonBody,
  sendError,
  sendJson,
} from './utils.ts';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 4173;
const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024;

function parsePort(argv: string[]): number {
  const portFlagIndex = argv.indexOf('--port');
  const rawPort =
    portFlagIndex >= 0 && argv[portFlagIndex + 1]
      ? argv[portFlagIndex + 1]
      : process.env.PORT;

  if (!rawPort) {
    return DEFAULT_PORT;
  }
  const parsed = Number.parseInt(rawPort, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid port number: ${rawPort}`);
  }
  return parsed;
}

function extractRawPath(url: string | undefined): string {
  const rawUrl = url ?? '/';
  const queryIndex = rawUrl.indexOf('?');
  return queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;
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

  throw new HttpError(404, 'Not Found');
}

export function createServer(): http.Server {
  return http.createServer((req, res) => {
    const rawPath = extractRawPath(req.url);
    const run = async () => {
      if (rawPath === '/api' || rawPath.startsWith('/api/')) {
        await handleApiRequest(req, res, rawPath);
        return;
      }
      throw new HttpError(404, 'Not Found');
    };

    run().catch((err: unknown) => {
      if (!res.headersSent) {
        sendError(res, err);
      } else {
        res.end();
      }
    });
  });
}

function main(): void {
  const port = parsePort(process.argv.slice(2));
  const server = createServer();

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[tier-studio] Port ${port} is already in use on ${HOST}. Close the existing server or pass --port <num>.`,
      );
      process.exit(1);
    }
    console.error('[tier-studio] Server error:', err);
    process.exit(1);
  });

  server.listen(port, HOST, () => {
    console.log(`[tier-studio] API server listening on http://${HOST}:${port}`);
    console.log(`[tier-studio] Watching packs directory: ${PACKS_DIR}`);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
