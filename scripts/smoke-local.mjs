import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Exercise both the Vite proxy and the real API. Use a disposable local account.
const origin = 'http://localhost:5173';
const account = { name: 'Release check', email: randomUUID() + '@example.test', password: randomUUID() };
let cookie = '';
async function call(route, method, status, body) {
  const response = await fetch(origin + '/api/' + route, {
    method, headers: { Origin: origin, Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  assert.equal(response.status, status, method + ' ' + route);
  return response;
}
await call('auth/register', 'POST', 201, account);
const login = await call('auth/login', 'POST', 200, account);
cookie = login.headers.getSetCookie()[0].split(';')[0];
try {
  const note = { title: 'Release check', content: '<p><strong>Hello</strong></p>' };
  const created = await (await call('notes', 'POST', 201, note)).json();
  const route = 'notes/' + created.note.id;
  try {
    const listed = await (await call('notes', 'GET', 200)).json();
    assert.ok(listed.notes.some(item => item.id === created.note.id));
    await call(route, 'PUT', 204, { ...note, title: 'Updated' });
    const saved = await (await call(route, 'GET', 200)).json();
    assert.equal(saved.note.title, 'Updated');
    assert.equal(saved.note.content, note.content);
  } finally { await call(route, 'DELETE', 204); }
} finally { await call('auth/logout', 'POST', 204, {}); }
await call('notes', 'GET', 401);
console.log('Local app smoke check passed.');
