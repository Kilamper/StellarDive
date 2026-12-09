const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server.js');

function get(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ port, path: p }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

test('servidor con build', async (t) => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-dist-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.mkdirSync(path.join(dist, 'textures'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<title>StellarDive</title>');
  fs.writeFileSync(path.join(dist, 'assets', 'app-abc.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dist, 'textures', 'sun.jpg'), 'x');
  const server = createApp({ distDir: dist }).listen(0);
  const { port } = server.address();
  t.after(() => {
    server.close();
    fs.rmSync(dist, { recursive: true, force: true });
  });

  await t.test('GET / devuelve el HTML', async () => {
    const r = await get(port, '/');
    assert.strictEqual(r.status, 200);
    assert.match(r.body, /StellarDive/);
  });
  await t.test('assets con hash: caché inmutable', async () => {
    const r = await get(port, '/assets/app-abc.js');
    assert.strictEqual(r.status, 200);
    assert.match(r.headers['cache-control'], /immutable/);
  });
  await t.test('texturas con caché larga', async () => {
    const r = await get(port, '/textures/sun.jpg');
    assert.strictEqual(r.status, 200);
    assert.match(r.headers['cache-control'], /max-age=2592000/);
  });
  await t.test('404 en rutas desconocidas', async () => {
    assert.strictEqual((await get(port, '/nope')).status, 404);
  });
  await t.test('no expone x-powered-by', async () => {
    assert.strictEqual((await get(port, '/')).headers['x-powered-by'], undefined);
  });
});

test('servidor sin build', async (t) => {
  const server = createApp({ distDir: path.join(os.tmpdir(), 'sd-no-existe') }).listen(0);
  t.after(() => server.close());
  const r = await get(server.address().port, '/');
  assert.strictEqual(r.status, 503);
  assert.match(r.body, /npm run build/);
});
