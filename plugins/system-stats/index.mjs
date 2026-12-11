import os from 'node:os';

export async function execute(actionId, params, ctx) {
  if (actionId === 'memory-snapshot') {
    const totalGb = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);
    const freeGb = (os.freemem() / 1024 / 1024 / 1024).toFixed(1);
    ctx.log(`Memory check: ${freeGb}GB free / ${totalGb}GB total`);
    return {
      ok: true,
      detail: `RAM: ${freeGb} GB free / ${totalGb} GB total (${os.cpus().length} cores)`
    };
  }

  if (actionId === 'ping-endpoint') {
    const url = String(params?.url || ctx.config?.pingUrl || 'https://api.github.com');
    const started = Date.now();
    const res = await ctx.fetch(url, { method: 'GET' });
    const ms = Date.now() - started;
    return {
      ok: res.ok,
      detail: `HTTP ${res.status} from ${url} in ${ms}ms`
    };
  }

  return { ok: false, detail: `Unknown plugin action: ${actionId}` };
}
