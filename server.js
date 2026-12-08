const path = require('path');
const express = require('express');
const compression = require('compression');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());

  // Three.js servido localmente (sin depender de CDNs)
  app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules/three'), { maxAge: '7d' }));
  app.use('/textures', express.static(path.join(__dirname, 'public/textures'), { maxAge: '30d', immutable: true }));
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

  app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'views/index.html'));
  });

  app.use((req, res) => res.status(404).type('text').send('No encontrado'));
  return app;
}

module.exports = { createApp };

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const server = createApp().listen(port, () => {
    console.log(`StellarDive escuchando en http://localhost:${server.address().port}`);
  });
}
