// The login of the public listener: gcontext is the
// OAuth server for a chat app, such as a connector of claude.ai. It checks no password itself: /oauth/authorize sends
// the person to the sign-in of an OpenID Connect provider (Google by default), /oauth/callback takes the email that the
// provider gives, and only an email of GCONTEXT_ALLOWED_EMAILS passes. Then gcontext gives the chat app its own token,
// for one door: one handbook and one agent.
// The addresses, all plain node http:
//   GET  /.well-known/oauth-protected-resource/mcp/<name>/<agent>  RFC 9728: resource = <public>/mcp/<name>/<agent>.
//   GET  /.well-known/oauth-authorization-server                  RFC 8414.
//   POST /oauth/register   RFC 7591, JSON. Only the redirects of GCONTEXT_OAUTH_REDIRECTS. The client ID is signed, so
//                          the register keeps no state. The client is public: token_endpoint_auth_method "none", PKCE
//                          is its proof (the Claude doc: "DCR registers Claude as a public client").
//   GET  /oauth/authorize  checks the client, the redirect, PKCE S256, state, and resource, then sends the browser to
//                          the provider.
//   GET  /oauth/callback   checks the answer of the provider and the email, then sends the browser back to the chat app
//                          with a gcontext code (one use, 60 seconds).
//   POST /oauth/token      form body: authorization_code with the PKCE verifier, and refresh_token, which turns at each
//                          use. Access 1 hour, refresh 30 days.
// The codes and tokens live in oauth-store.ts, as hashes. Nothing here writes a token, a code, a secret, the
// Authorization header, or the query of /oauth/callback to the output. This module imports no route of the tailnet
// listener and no client. No model call.
import { createHmac, createPublicKey, randomBytes, timingSafeEqual, verify, type webcrypto } from "node:crypto";
type JsonWebKey = webcrypto.JsonWebKey & { kid?: string };
import type { IncomingMessage, ServerResponse } from "node:http";
import { promptFile } from "../prompt.js";
import { NAME } from "../state/paths.js";
import { body, HttpError, send } from "./http.js";
import { accessGrant, hash, newCode, newGrant, refreshGrant, signKey, takeCode, type Door, type Grant } from "./oauth-store.js";

const PAGE = promptFile(new URL("oauth-page.html", import.meta.url));
const REFUSED = promptFile(new URL("oauth-refused.md", import.meta.url));
const ERROR = promptFile(new URL("oauth-error.md", import.meta.url));

export const DEFAULT_ISSUER = "https://accounts.google.com";
export const DEFAULT_REDIRECTS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
const FORM_LIMIT = 64_000;
const SIGN_IN_LIFE = 10 * 60_000;
const OUTSIDE = 5_000;

// The values of the login, from the environment.
export type Login = { issuer: string; clientId: string; clientSecret: string; emails: Set<string>; public: string; redirects: Set<string> };

const list = (raw: string | undefined) => (raw ?? "").split(",").map((item) => item.trim()).filter(Boolean);

// The login of the environment: undefined when no login value is set, the names of the missing values when some are
// set, else the login.
export function loginOf(env: NodeJS.ProcessEnv): Login | { missing: string[] } | undefined {
  const values = {
    GCONTEXT_OIDC_CLIENT_ID: (env.GCONTEXT_OIDC_CLIENT_ID ?? "").trim(),
    GCONTEXT_OIDC_CLIENT_SECRET: (env.GCONTEXT_OIDC_CLIENT_SECRET ?? "").trim(),
    GCONTEXT_ALLOWED_EMAILS: list(env.GCONTEXT_ALLOWED_EMAILS).join(","),
  };
  if (!Object.values(values).some(Boolean)) return undefined;
  const address = (env.GCONTEXT_PUBLIC_ADDRESS ?? "").trim().replace(/\/+$/, "");
  const missing = Object.entries(values).filter(([, value]) => !value).map(([key]) => key);
  if (!/^https?:\/\/[^/?#\s]+(\/[^?#\s]*)?$/.test(address)) missing.push("GCONTEXT_PUBLIC_ADDRESS (an address that starts with https://)");
  if (missing.length) return { missing };
  return {
    issuer: ((env.GCONTEXT_OIDC_ISSUER ?? "").trim() || DEFAULT_ISSUER).replace(/\/+$/, ""),
    clientId: values.GCONTEXT_OIDC_CLIENT_ID,
    clientSecret: values.GCONTEXT_OIDC_CLIENT_SECRET,
    emails: new Set(list(env.GCONTEXT_ALLOWED_EMAILS).map((email) => email.toLowerCase())),
    public: address,
    redirects: new Set(list(env.GCONTEXT_OAUTH_REDIRECTS).length ? list(env.GCONTEXT_OAUTH_REDIRECTS) : DEFAULT_REDIRECTS),
  };
}

// The door of a resource: <public>/mcp/<name>/<agent>, with names that fit the name rules. A "/" at the end is left out.
export function doorOf(login: Login, resource: string): Door | undefined {
  const value = resource.replace(/\/+$/, ""), prefix = `${login.public}/mcp/`;
  if (!value.startsWith(prefix)) return undefined;
  const parts = value.slice(prefix.length).split("/");
  if (parts.length !== 2) return undefined;
  let name: string, agent: string;
  try { name = decodeURIComponent(parts[0]!); agent = decodeURIComponent(parts[1]!); } catch { return undefined; }
  return NAME.test(name) && NAME.test(agent) ? { resource: value, name, agent } : undefined;
}

// The 401 of the door, the same for every reason. path: the path that the request asked, as it came, so the answer shows
// no name that exists.
export function unauthorized(res: ServerResponse, login: Login, path: string): void {
  const safe = path.replace(/[^A-Za-z0-9._~!$&'()*+,;=:@%/-]/g, (char) => encodeURIComponent(char));
  res.setHeader("WWW-Authenticate", `Bearer resource_metadata="${login.public}/.well-known/oauth-protected-resource${safe}"`);
  send(res, 401, { error: "invalid_token", error_description: "Sign in to use this door." });
}

// The grant of the Bearer token of a request for one door, or undefined. The email of the grant must still be allowed.
export function doorGrant(req: IncomingMessage, login: Login, name: string, agent: string): Grant | undefined {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(String(req.headers.authorization ?? ""));
  const grant = match ? accessGrant(match[1]!) : undefined;
  return grant && grant.name === name && grant.agent === agent && login.emails.has(grant.email) ? grant : undefined;
}

// ---- The answers ----

const json = (res: ServerResponse, status: number, value: unknown) => send(res, status, value);
const oauthError = (res: ServerResponse, status: number, error: string, description: string) => json(res, status, { error, error_description: description });
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
function page(res: ServerResponse, status: number, title: string, text: string): void {
  send(res, status, PAGE({ title: escape(title), text }), "text/html; charset=utf-8");
}
const errorPage = (res: ServerResponse, reason: string) => page(res, 400, "The sign-in did not work", ERROR({ reason: escape(reason) }));
function redirect(res: ServerResponse, to: string): void {
  res.statusCode = 302;
  res.setHeader("Location", to);
  res.setHeader("Cache-Control", "no-store");
  res.end();
}
const withQuery = (address: string, values: Record<string, string>) => {
  const url = new URL(address);
  for (const [key, value] of Object.entries(values)) url.searchParams.set(key, value);
  return url.toString();
};

// ---- The client IDs of the register: signed, so the register keeps no state ----

const sign = (payload: string) => createHmac("sha256", signKey()).update(payload).digest("base64url");
function newClientId(redirects: string[]): string {
  const payload = Buffer.from(JSON.stringify({ r: redirects, t: Math.floor(Date.now() / 1000), n: randomBytes(9).toString("base64url") })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
// The redirects of a client ID, or undefined for a client ID that gcontext did not sign.
function clientRedirects(clientId: string): string[] | undefined {
  const [payload, mac, ...rest] = clientId.split(".");
  if (!payload || !mac || rest.length) return undefined;
  const want = Buffer.from(sign(payload)), got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return undefined;
  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { r?: unknown };
    return Array.isArray(value.r) && value.r.every((item) => typeof item === "string") ? value.r as string[] : undefined;
  } catch { return undefined; }
}

// ---- The OpenID Connect provider ----

type Provider = { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string };
let provider: { issuer: string; at: number; value: Promise<Provider> } | undefined;
let keys: { uri: string; at: number; value: Promise<JsonWebKey[]> } | undefined;

async function getJson(url: string, init?: RequestInit): Promise<any> {
  const reply = await fetch(url, { ...init, signal: AbortSignal.timeout(OUTSIDE) });
  if (!reply.ok) throw new Error(`${new URL(url).origin}${new URL(url).pathname} answered ${reply.status}.`);
  return reply.json();
}

// The discovery of the provider, kept for 1 hour. A failed discovery is not kept.
function discover(login: Login): Promise<Provider> {
  if (provider && provider.issuer === login.issuer && Date.now() - provider.at < 3_600_000) return provider.value;
  const value = getJson(`${login.issuer}/.well-known/openid-configuration`).then((doc: Partial<Provider>) => {
    if (!doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri || !doc.issuer) throw new Error("The provider discovery lacks an endpoint.");
    return doc as Provider;
  });
  provider = { issuer: login.issuer, at: Date.now(), value };
  value.catch(() => { if (provider?.value === value) provider = undefined; });
  return value;
}

// The keys of the provider, kept for 1 hour. again: fetch them again, for a key ID that the kept keys lack.
function jwks(uri: string, again = false): Promise<JsonWebKey[]> {
  if (!again && keys && keys.uri === uri && Date.now() - keys.at < 3_600_000) return keys.value;
  const value = getJson(uri).then((doc: { keys?: JsonWebKey[] }) => Array.isArray(doc.keys) ? doc.keys : []);
  keys = { uri, at: Date.now(), value };
  value.catch(() => { if (keys?.value === value) keys = undefined; });
  return value;
}

// The claims of an id_token after the check of its signature (RS256) with the keys of the provider. node:crypto only.
async function idClaims(token: string, found: Provider): Promise<Record<string, unknown>> {
  const [head, claims, signature, ...rest] = token.split(".");
  if (!head || !claims || !signature || rest.length) throw new Error("The id_token is not a JWT.");
  const header = JSON.parse(Buffer.from(head, "base64url").toString("utf8")) as { alg?: string; kid?: string };
  if (header.alg !== "RS256") throw new Error(`The id_token is signed with ${header.alg}, not RS256.`);
  const pick = (list: JsonWebKey[]) => list.find((key) => key.kty === "RSA" && (!header.kid || key.kid === header.kid));
  const key = pick(await jwks(found.jwks_uri)) ?? pick(await jwks(found.jwks_uri, true));
  if (!key) throw new Error("No key of the provider fits the id_token.");
  const ok = verify("RSA-SHA256", Buffer.from(`${head}.${claims}`), createPublicKey({ key, format: "jwk" }), Buffer.from(signature, "base64url"));
  if (!ok) throw new Error("The signature of the id_token is wrong.");
  return JSON.parse(Buffer.from(claims, "base64url").toString("utf8")) as Record<string, unknown>;
}

// ---- The sign-ins that wait for the callback, in memory: a restart in the middle of a sign-in asks for a new one ----

type SignIn = Door & { client: string; redirect: string; challenge: string; state: string; nonce: string; exp: number };
const signIns = new Map<string, SignIn>();
function keepSignIn(value: SignIn): string {
  const now = Date.now();
  for (const [key, item] of signIns) if (item.exp <= now) signIns.delete(key);
  // A cap, because /oauth/authorize is open to any address: the oldest sign-in goes first.
  while (signIns.size >= 1000) signIns.delete(signIns.keys().next().value!);
  const state = randomBytes(24).toString("base64url");
  signIns.set(hash(state), value);
  return state;
}

// ---- The routes ----

// One request of the login. false: the address is not a login address.
export async function oauthRoute(req: IncomingMessage, res: ServerResponse, login: Login, isDoor: (name: string, agent: string) => boolean): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost"), path = url.pathname;
  const resourcePrefix = "/.well-known/oauth-protected-resource/mcp/";
  if (req.method === "GET" && path.startsWith(resourcePrefix)) {
    const parts = path.slice(resourcePrefix.length).split("/");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
    // The same answer for every name: it shows no name that exists.
    json(res, 200, { resource: `${login.public}/mcp/${parts[0]}/${parts[1]}`, authorization_servers: [login.public], bearer_methods_supported: ["header"], resource_name: "gcontext" });
    return true;
  }
  if (req.method === "GET" && path === "/.well-known/oauth-authorization-server") {
    json(res, 200, {
      issuer: login.public,
      authorization_endpoint: `${login.public}/oauth/authorize`,
      token_endpoint: `${login.public}/oauth/token`,
      registration_endpoint: `${login.public}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    });
    return true;
  }
  if (path === "/oauth/register") { await register(req, res, login); return true; }
  if (path === "/oauth/authorize") { await authorize(req, res, login, url); return true; }
  if (path === "/oauth/callback") { await callback(req, res, login, url, isDoor); return true; }
  if (path === "/oauth/token") { await token(req, res, login); return true; }
  return false;
}

async function register(req: IncomingMessage, res: ServerResponse, login: Login): Promise<void> {
  if (req.method !== "POST") { oauthError(res, 405, "invalid_request", "POST only."); return; }
  let value: { redirect_uris?: unknown; client_name?: unknown };
  try { value = JSON.parse((await body(req, FORM_LIMIT)).toString("utf8")) as typeof value; }
  catch (error) { if (error instanceof HttpError && error.status === 413) throw error; oauthError(res, 400, "invalid_client_metadata", "The body is not JSON."); return; }
  const redirects = value?.redirect_uris;
  if (!Array.isArray(redirects) || !redirects.length || !redirects.every((item) => typeof item === "string")) {
    oauthError(res, 400, "invalid_redirect_uri", "redirect_uris must be a list of addresses."); return;
  }
  const outside = (redirects as string[]).filter((item) => !login.redirects.has(item));
  if (outside.length) { oauthError(res, 400, "invalid_redirect_uri", "This server takes only the redirects of its list."); return; }
  json(res, 201, {
    client_id: newClientId(redirects as string[]),
    client_id_issued_at: Math.floor(Date.now() / 1000),
    redirect_uris: redirects,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    ...(typeof value.client_name === "string" && { client_name: value.client_name.slice(0, 200) }),
  });
}

async function authorize(req: IncomingMessage, res: ServerResponse, login: Login, url: URL): Promise<void> {
  if (req.method !== "GET") { oauthError(res, 405, "invalid_request", "GET only."); return; }
  const q = (key: string) => url.searchParams.get(key) ?? "";
  const client = q("client_id"), redirectUri = q("redirect_uri");
  const redirects = clientRedirects(client);
  // A wrong client or redirect never redirects: the browser stays here.
  if (!redirects) { errorPage(res, "The chat app is not registered on this server."); return; }
  if (!redirects.includes(redirectUri) || !login.redirects.has(redirectUri)) { errorPage(res, "The return address of the chat app is not allowed on this server."); return; }
  const state = q("state");
  const back = (error: string, description: string) => redirect(res, withQuery(redirectUri, { error, error_description: description, ...(state && { state }) }));
  if (q("response_type") !== "code") { back("unsupported_response_type", "Only response_type code."); return; }
  if (!state) { back("invalid_request", "state is missing."); return; }
  if (q("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(q("code_challenge"))) { back("invalid_request", "PKCE with S256 is needed."); return; }
  const door = doorOf(login, q("resource"));
  if (!door) { back("invalid_target", "resource must be the address of a door of this server."); return; }
  let found: Provider;
  try { found = await discover(login); }
  catch { back("temporarily_unavailable", "The sign-in provider does not answer."); return; }
  const nonce = randomBytes(24).toString("base64url");
  const own = keepSignIn({ ...door, client, redirect: redirectUri, challenge: q("code_challenge"), state, nonce, exp: Date.now() + SIGN_IN_LIFE });
  redirect(res, withQuery(found.authorization_endpoint, {
    response_type: "code", client_id: login.clientId, redirect_uri: `${login.public}/oauth/callback`,
    scope: "openid email", state: own, nonce, prompt: "select_account",
  }));
}

async function callback(req: IncomingMessage, res: ServerResponse, login: Login, url: URL, isDoor: (name: string, agent: string) => boolean): Promise<void> {
  if (req.method !== "GET") { oauthError(res, 405, "invalid_request", "GET only."); return; }
  const key = hash(url.searchParams.get("state") ?? "");
  const signIn = signIns.get(key);
  signIns.delete(key);
  if (!signIn || signIn.exp <= Date.now()) { errorPage(res, "This sign-in is unknown or too old."); return; }
  const back = (values: Record<string, string>) => redirect(res, withQuery(signIn.redirect, { ...values, state: signIn.state }));
  const providerCode = url.searchParams.get("code");
  if (!providerCode) { back({ error: "access_denied", error_description: "The sign-in did not finish." }); return; }
  let claims: Record<string, unknown>;
  try {
    const found = await discover(login);
    const answer = await getJson(found.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: providerCode, redirect_uri: `${login.public}/oauth/callback`,
        client_id: login.clientId, client_secret: login.clientSecret }).toString(),
    }) as { id_token?: unknown };
    if (typeof answer.id_token !== "string") throw new Error("The provider gave no id_token.");
    // The signature is checked with the keys of the provider. The id_token also comes straight from the token endpoint
    // of the provider over TLS (OpenID Connect Core 3.1.3.7), so this is a second guard.
    claims = await idClaims(answer.id_token, found);
    const iss = String(claims.iss ?? "");
    if (iss !== found.issuer && `https://${iss}` !== found.issuer) throw new Error("The id_token is of another issuer.");
    const aud = claims.aud;
    if (!(aud === login.clientId || (Array.isArray(aud) && aud.includes(login.clientId) && (aud.length === 1 || claims.azp === login.clientId)))) throw new Error("The id_token is for another client.");
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now()) throw new Error("The id_token is too old.");
    if (claims.nonce !== signIn.nonce) throw new Error("The id_token has another nonce.");
  } catch (error) {
    errorPage(res, `The sign-in provider gave no valid answer. ${error instanceof Error ? error.message : ""}`.trim());
    return;
  }
  const email = String(claims.email ?? "").toLowerCase();
  const verified = claims.email_verified === true || claims.email_verified === "true";
  if (!email || !verified || !login.emails.has(email)) {
    page(res, 403, "This account is not allowed", REFUSED({ email: escape(email || "with no email") + (email && !verified ? " (not verified)" : "") }));
    return;
  }
  if (!isDoor(signIn.name, signIn.agent)) { back({ error: "access_denied", error_description: "This door is not open on this server." }); return; }
  const code = newCode({ client: signIn.client, redirect: signIn.redirect, challenge: signIn.challenge, resource: signIn.resource, name: signIn.name, agent: signIn.agent, email });
  back({ code });
}

async function token(req: IncomingMessage, res: ServerResponse, login: Login): Promise<void> {
  if (req.method !== "POST") { oauthError(res, 405, "invalid_request", "POST only."); return; }
  const form = new URLSearchParams((await body(req, FORM_LIMIT)).toString("utf8"));
  const q = (key: string) => form.get(key) ?? "";
  // A public client: the client ID in the form, or in a Basic header with an empty secret.
  let client = q("client_id");
  const basic = /^Basic\s+(\S+)$/i.exec(String(req.headers.authorization ?? ""));
  if (!client && basic) client = decodeURIComponent(Buffer.from(basic[1]!, "base64").toString("utf8").split(":")[0] ?? "");
  if (!clientRedirects(client)) { oauthError(res, 401, "invalid_client", "The client is not registered on this server."); return; }
  const resource = q("resource") ? doorOf(login, q("resource"))?.resource ?? "\0" : "";
  if (q("grant_type") === "authorization_code") {
    const code = takeCode(q("code"));
    if (!code || code.client !== client || code.redirect !== q("redirect_uri") || (resource && resource !== code.resource)) {
      oauthError(res, 400, "invalid_grant", "The code is unknown, used, too old, or of another client."); return;
    }
    const verifier = q("code_verifier");
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || hash(verifier) !== code.challenge) { oauthError(res, 400, "invalid_grant", "The code_verifier does not fit the code_challenge."); return; }
    json(res, 200, newGrant(code));
    return;
  }
  if (q("grant_type") === "refresh_token") {
    const tokens = refreshGrant(q("refresh_token"), (grant) => grant.client === client && (!resource || resource === grant.resource) && login.emails.has(grant.email));
    if (!tokens) { oauthError(res, 400, "invalid_grant", "The refresh token is unknown, used, or too old."); return; }
    json(res, 200, tokens);
    return;
  }
  oauthError(res, 400, "unsupported_grant_type", "Only authorization_code and refresh_token.");
}
