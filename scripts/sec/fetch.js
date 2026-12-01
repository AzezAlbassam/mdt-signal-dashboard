// Cached, throttled GET for sec.gov, shared by the SEC statements scripts (load-statements.js, the golden-fixture reader).
// - SEC_USER_AGENT is read here from process.env and handed to curl on stdin (`-H @-`), never on a command line (`ps`
//   showed it once when it was an argument) and never printed. It is sent to sec.gov hosts only: any other host throws.
// - At most 3 requests a second from this process (other agents use SEC at the same time). POST-HOC (2026-12-01): was 4;
//   the owner's limit for this work is 3.
// - Every response is cached under <cache>/<url as a file name> (the naming the foreign-filer agent's cache uses, so each
//   reads the other's files), written atomically (temp file + rename). A 404 is cached as the text __404__.
// - 403/429 (SEC's throttle) and server errors are waited out, doubling from 30 s (SEC_BACKOFF_MS); still refused after
//   six tries, it throws: the caller stops rather than read a refusal as "no data".
// - get(url, json, { store: false }) reads the cache but does not write the answer to it (POST-HOC, 2026-12-01: the
//   filings' own XBRL instances are megabytes each and the disk is nearly full; scripts/sec/xbrl.js caches its small
//   extract of each instead).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const cacheKey = (url) => url.replace(/^https?:\/\//, '').replace(/[^A-Za-z0-9._-]/g, '_').slice(-200);
export const MIN_GAP_MS = 340;

export function secGet(cacheDir, alsoRead = []) {
  mkdirSync(cacheDir, { recursive: true });
  let last = 0;
  const backoff = +(process.env.SEC_BACKOFF_MS ?? 30e3);
  return (url, json = true, { store = true } = {}) => {
    const k = cacheKey(url);
    for (const d of [cacheDir, ...alsoRead]) {
      const p = join(d, k);
      if (existsSync(p)) { const b = readFileSync(p, 'utf8'); return b === '__404__' ? null : json ? JSON.parse(b) : b; }
    }
    if (!/(^|\.)sec\.gov$/.test(new URL(url).hostname)) throw new Error(`not a sec.gov host: ${url}`);
    const UA = process.env.SEC_USER_AGENT;
    if (!UA) throw new Error('SEC_USER_AGENT is not set');
    let refused = false;
    for (let i = 0; i < 6; i++) {
      if (i) sleep(backoff * 2 ** (i - 1));
      const wait = MIN_GAP_MS - (Date.now() - last);
      if (wait > 0) sleep(wait);
      last = Date.now();
      let out;
      try {
        out = execFileSync('curl', ['-s', '--compressed', '--max-time', '120', '-H', '@-', '-w', '\n%{http_code}', url], { input: `User-Agent: ${UA}\n`, maxBuffer: 1 << 30 }).toString();
      } catch { continue; }
      const cut = out.lastIndexOf('\n'), body = out.slice(0, cut), code = +out.slice(cut + 1);
      refused ||= code === 403 || code === 429;
      if (code === 404) { if (store) save(cacheDir, k, '__404__'); return null; }
      if (code !== 200) continue;
      let parsed = body;
      if (json) { try { parsed = JSON.parse(body); } catch { continue; } } // a cut-off body: try again, never cache it
      if (store) save(cacheDir, k, body);
      return parsed;
    }
    throw new Error(`SEC ${refused ? 'refused (403/429)' : 'did not answer'} ${url}: stopped`);
  };
}

function save(dir, k, body) {
  const tmp = join(dir, `.${k}.${process.pid}.tmp`);
  writeFileSync(tmp, body);
  renameSync(tmp, join(dir, k));
}
