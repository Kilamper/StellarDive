const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createApp } = require('../server.js');

function get(port, path) {
  return new Promise((resolve, reject) => {
    http.get({ port, path }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

test('servidor', async (t) => {
  const server = createApp().listen(0);
  const { port } = server.address();
  t.after(() => server.close());

  await t.test('GET / devuelve el HTML', async () => {
    const r = await get(port, '/');
    assert.strictEqual(r.status, 200);
    assert.match(r.body, /StellarDive/);
  });
  await t.test('sirve three.js local', async () => {
    const r = await get(port, '/vendor/three/build/three.module.js');
    assert.strictEqual(r.status, 200);
  });
  await t.test('sirve texturas', async () => {
    const r = await get(port, '/textures/sun.jpg');
    assert.strictEqual(r.status, 200);
  });
  await t.test('404 en rutas desconocidas', async () => {
    const r = await get(port, '/nope');
    assert.strictEqual(r.status, 404);
  });
});
