import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { projectKey } from '../data-folder.mjs';

export const loopback = port => `http://127.0.0.1:${port}`;
export function workspaceOrigin(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.origin === value && ['http:', 'https:'].includes(url.protocol) &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ? value : null;
}

export const dashboardProof = (token, challenge) => createHmac('sha256', token).update(challenge).digest('hex');

async function answers(server) {
  if (!server || !Number.isInteger(server.port) || server.port < 1 || server.port > 65535 ||
      typeof server.token !== 'string' || !/^[a-f0-9]{48}$/.test(server.token)) return false;
  const challenge = randomBytes(24).toString('hex');
  try {
    const response = await fetch(`${loopback(server.port)}/api/dashboard-identity?challenge=${challenge}`,
      { redirect: 'manual', signal: AbortSignal.timeout(1000) });
    return response.ok && (await response.text()) === dashboardProof(server.token, challenge);
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw new Error('The saved dashboard address did not answer. Try opening the dashboard again.', { cause: error });
  }
}

// SQLite releases this transaction if the starter dies. The lock covers discovery and binding
// so two launchers of the same store cannot publish different live servers.
export async function dashboardAddress(dataRoot, port, start) {
  const folder = path.join(dataRoot, '.dashboard');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(folder, 'address.sqlite'));
  try {
    db.exec('PRAGMA busy_timeout = 10000; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS address (id INTEGER PRIMARY KEY, port INTEGER, token TEXT)');
    let server = db.prepare('SELECT port, token FROM address WHERE id = 1').get();
    let started = false;
    if (await answers(server)) {
      if (port && port !== server.port) throw new Error(`The dashboard for this data folder is already running at ${loopback(server.port)}.`);
    } else {
      server = await start();
      db.prepare('INSERT INTO address VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET port = excluded.port, token = excluded.token')
        .run(server.port, server.token);
      started = true;
    }
    db.exec('COMMIT');
    return { ...server, started };
  } finally { db.close(); }
}

export async function projectDashboard(server, root, claudeSettingsHome, parent) {
  const address = loopback(server.port);
  if (!root) return address;
  const response = await fetch(`${address}/api/projects/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-context-health-token': server.token },
    body: JSON.stringify({ root, claudeSettingsHome, parent }), redirect: 'error', signal: AbortSignal.timeout(5000)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The dashboard could not open this project.');
  if (result.key !== projectKey(root)) throw new Error('The dashboard did not open the requested project.');
  if (parent) {
    if (!/^[a-f0-9]{64}$/.test(result.ticket)) throw new Error('Update the running Context Health dashboard to open this workspace.');
    return `${address}/workspace?${new URLSearchParams({ project: result.key, parent, ticket: result.ticket })}`;
  }
  return `${address}/#/p/${encodeURIComponent(result.key)}`;
}
