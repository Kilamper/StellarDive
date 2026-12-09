const path = require('path');
const fs = require('fs');
const express = require('express');
const compression = require('compression');

// Sirve el build de Vite (dist/). Si no existe, indica cómo generarlo.
function createApp({ distDir = path.join(__dirname, 'dist') } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(compression());

  app.use(
    express.static(distDir, {
      maxAge: '1h',
      index: false,
      setHeaders(res, file) {
        if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else if (file.includes(`${path.sep}textures${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
      },
    })
  );

  app.get('/', (req, res) => {
    const index = path.join(distDir, 'index.html');
    if (!fs.existsSync(index)) {
      return res.status(503).type('text').send('Falta el build. Ejecuta "npm run build" (o "npm run dev" para desarrollo).');
    }
    res.sendFile(index);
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
