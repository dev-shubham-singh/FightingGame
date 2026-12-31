import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { FightRoom } from './FightRoom';

const port = Number(process.env.PORT ?? 2567);
const allowed = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const originOk = (origin?: string) => allowed.length === 0 || (!!origin && allowed.includes(origin));

if (allowed.length) {
  matchMaker.controller.getCorsHeaders = (headers: Headers) => {
    const origin = headers.get('origin') ?? undefined;
    return { 'Access-Control-Allow-Origin': originOk(origin) ? origin! : allowed[0]!, Vary: 'Origin' };
  };
}

const server = new Server({
  greet: false,
  transport: new WebSocketTransport({
    maxPayload: 4096,
    pingInterval: 3000,
    pingMaxRetries: 2,
    verifyClient: (info: { origin: string }) => originOk(info.origin || undefined),
  }),
  express: (app) => {
    app.get('/health', (_req, res) => {
      res.json({ ok: true });
    });
  },
});

// Quick match fills public rooms; private rooms are joined by their 6-digit code.
server.define('quick', FightRoom);
server.define('private', FightRoom, { private: true });

server.listen(port).then(() => console.log(`Fight server listening on :${port}`));
