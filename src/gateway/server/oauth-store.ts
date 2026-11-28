// The store of the login of the public listener: the codes and
// the tokens that gcontext gives to a chat app, in <data folder>/.server/oauth-*.json, so a restart keeps them.
//   oauth-key.json     the key that signs the client IDs of the register. It never leaves the server.
//   oauth-codes.json   the codes of the callback, by their hash: one use, 60 seconds.
//   oauth-tokens.json  one grant for each sign-in, by a random ID: its client, its door (handbook and agent), the email,
//                      and the hashes of its access tokens (1 hour) and refresh tokens (30 days).
// The files hold only hashes (SHA-256) of the codes and the tokens, never a code or a token. A refresh token turns at
// each use; for 10 seconds after its use it still works one more time, for two refreshes that cross. Remove agent
// (agent-remove.ts) ends the grants of its door. This module imports no route and no client. No model call.
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { writeJson } from "../load/state.js";
import { dataDirectory } from "../state/paths.js";

export const CODE_LIFE = 60_000;
export const ACCESS_LIFE = 3_600_000;
export const REFRESH_LIFE = 30 * 24 * 3_600_000;
export const GRACE = 10_000;

// A folder name with a dot first is never a handbook name, so the list of handbooks never reads it.
const folder = () => join(dataDirectory(), ".server");
const file = (key: string) => join(folder(), `oauth-${key}.json`);
function readStore<T>(key: string, empty: T): T {
  try { return JSON.parse(readFileSync(file(key), "utf8")) as T; } catch { return empty; }
}
function writeStore(key: string, value: unknown): void {
  mkdirSync(folder(), { recursive: true, mode: 0o700 });
  writeJson(file(key), value);
}

export const hash = (text: string) => createHash("sha256").update(text).digest("base64url");
export const secret = () => randomBytes(32).toString("base64url");

// The key that signs the client IDs, made at the first use.
export function signKey(): Buffer {
  const kept = readStore<{ key?: string }>("key", {});
  if (kept.key) return Buffer.from(kept.key, "base64url");
  const key = randomBytes(32);
  writeStore("key", { key: key.toString("base64url") });
  return key;
}

// The door of a grant or a code: the resource as the chat app asked it, and its handbook and agent.
export type Door = { resource: string; name: string; agent: string };

export type CodeGrant = Door & { client: string; redirect: string; challenge: string; email: string; exp: number };
type Codes = Record<string, CodeGrant>;

// Keeps a new code for 60 seconds, by its hash. The answer is the code to give to the chat app.
export function newCode(value: Omit<CodeGrant, "exp">): string {
  const code = secret(), now = Date.now();
  const codes = Object.fromEntries(Object.entries(readStore<Codes>("codes", {})).filter(([, item]) => item.exp > now));
  codes[hash(code)] = { ...value, exp: now + CODE_LIFE };
  writeStore("codes", codes);
  return code;
}

// Takes a code one time: the second take, an old code, and an unknown code give undefined.
export function takeCode(code: string): CodeGrant | undefined {
  const codes = readStore<Codes>("codes", {}), key = hash(code), found = codes[key];
  if (!found) return undefined;
  delete codes[key];
  writeStore("codes", codes);
  return found.exp > Date.now() ? found : undefined;
}

type Access = { hash: string; exp: number };
type Refresh = { hash: string; exp: number; used?: number };
export type Grant = Door & { client: string; email: string; created: number; access: Access[]; refresh: Refresh[] };
type Grants = Record<string, Grant>;
export type Tokens = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string };

// The grants with only their live tokens. A grant with no live token goes.
function live(grants: Grants, now: number): Grants {
  const kept: Grants = {};
  for (const [id, grant] of Object.entries(grants)) {
    const access = grant.access.filter((item) => item.exp > now);
    const refresh = grant.refresh.filter((item) => item.exp > now && (item.used === undefined || item.used + GRACE > now));
    if (access.length || refresh.length) kept[id] = { ...grant, access, refresh };
  }
  return kept;
}

// A new access token and refresh token in a grant. The grant is changed in place.
function issue(grant: Grant, now: number): Tokens {
  const access = secret(), refresh = secret();
  grant.access.push({ hash: hash(access), exp: now + ACCESS_LIFE });
  grant.refresh.push({ hash: hash(refresh), exp: now + REFRESH_LIFE });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_LIFE / 1000, refresh_token: refresh };
}

// A new grant for a code that the chat app changed.
export function newGrant(code: CodeGrant): Tokens {
  const now = Date.now(), grants = live(readStore<Grants>("tokens", {}), now);
  const grant: Grant = { client: code.client, resource: code.resource, name: code.name, agent: code.agent, email: code.email, created: now, access: [], refresh: [] };
  const tokens = issue(grant, now);
  grants[secret()] = grant;
  writeStore("tokens", grants);
  return tokens;
}

// The grant of a live access token, or undefined.
export function accessGrant(token: string): Grant | undefined {
  const key = hash(token), now = Date.now();
  return Object.values(readStore<Grants>("tokens", {})).find((grant) => grant.access.some((item) => item.hash === key && item.exp > now));
}

// A refresh: the grant of the token, and new tokens. A token that was used more than 10 seconds ago, an old token, and an
// unknown token give undefined. check: false refuses the refresh (another client, another resource, an email that is
// no longer allowed) without a change.
export function refreshGrant(token: string, check: (grant: Grant) => boolean): Tokens | undefined {
  const key = hash(token), now = Date.now(), grants = live(readStore<Grants>("tokens", {}), now);
  for (const grant of Object.values(grants)) {
    const item = grant.refresh.find((entry) => entry.hash === key);
    if (!item) continue;
    if (!check(grant)) return undefined;
    item.used ??= now;
    const tokens = issue(grant, now);
    writeStore("tokens", grants);
    return tokens;
  }
  return undefined;
}

// Ends every grant of one door. The answer is the count of ended grants.
export function endDoor(name: string, agent: string): number {
  const grants = readStore<Grants>("tokens", {});
  const kept = Object.fromEntries(Object.entries(grants).filter(([, grant]) => grant.name !== name || grant.agent !== agent));
  const ended = Object.keys(grants).length - Object.keys(kept).length;
  if (ended) writeStore("tokens", kept);
  return ended;
}
