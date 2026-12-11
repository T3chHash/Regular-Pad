import crypto from 'node:crypto';
import { WebSocket } from 'ws';

interface ObsRequestOptions {
  host: string;
  port: number;
  password?: string;
  requestType: string;
  requestData?: Record<string, unknown>;
}

export function callObsWebSocket(opts: ObsRequestOptions): Promise<{ ok: boolean; detail: string; responseData?: unknown }> {
  return new Promise((resolve) => {
    const url = `ws://${opts.host || '127.0.0.1'}:${opts.port || 4455}`;
    let settled = false;
    const finish = (res: { ok: boolean; detail: string; responseData?: unknown }) => {
      if (settled) return;
      settled = true;
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(res);
    };

    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      finish({ ok: false, detail: `OBS WebSocket timeout connecting to ${url}` });
    }, 4500);

    ws.on('error', (err) => {
      clearTimeout(timer);
      finish({ ok: false, detail: `OBS WebSocket error (${url}): ${err.message}. Ensure OBS WebSocket v5 is enabled.` });
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { op: number; d: Record<string, any> };
        // Op 0: Hello
        if (msg.op === 0) {
          const identifyPayload: Record<string, unknown> = { rpcVersion: 1 };
          const auth = msg.d.authentication as { challenge: string; salt: string } | undefined;
          if (auth) {
            const secret = crypto
              .createHash('sha256')
              .update((opts.password ?? '') + auth.salt)
              .digest('base64');
            identifyPayload.authentication = crypto
              .createHash('sha256')
              .update(secret + auth.challenge)
              .digest('base64');
          }
          ws.send(JSON.stringify({ op: 1, d: identifyPayload }));
        }
        // Op 2: Identified -> send Request (Op 6)
        else if (msg.op === 2) {
          ws.send(
            JSON.stringify({
              op: 6,
              d: {
                requestType: opts.requestType,
                requestId: crypto.randomUUID(),
                requestData: opts.requestData ?? {}
              }
            })
          );
        }
        // Op 7: RequestResponse
        else if (msg.op === 7) {
          clearTimeout(timer);
          const status = msg.d.requestStatus as { result: boolean; code: number; comment?: string };
          if (status?.result) {
            finish({
              ok: true,
              detail: `OBS ${opts.requestType} succeeded`,
              responseData: msg.d.responseData
            });
          } else {
            finish({
              ok: false,
              detail: `OBS error (${status?.code}): ${status?.comment ?? 'Request rejected'}`
            });
          }
        }
      } catch (err) {
        clearTimeout(timer);
        finish({ ok: false, detail: err instanceof Error ? err.message : 'Malformed OBS frame' });
      }
    });
  });
}
