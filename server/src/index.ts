import { createApp } from './app.js';

const { app, config, close } = createApp();

const server = app.listen(config.port, () => {
  console.log(`pvz-garden-hub server listening on port ${config.port}`);
  console.log(`DATA_DIR=${config.dataDir}`);
  console.log(`STATIC_DIR=${config.staticDir}`);
  console.log(`ASSETS_DIR=${config.assetsDir}`);
});

let shuttingDown = false;
let dbClosed = false;

const closeDbOnce = () => {
  if (dbClosed) return;
  dbClosed = true;
  try {
    close();
  } catch (err) {
    console.error('Error closing database:', err);
  }
};

const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;

  const forceTimer = setTimeout(() => {
    server.closeAllConnections?.();
    closeDbOnce();
    process.exit(1);
  }, 5000);
  forceTimer.unref();

  server.close(() => {
    clearTimeout(forceTimer);
    closeDbOnce();
    process.exit(0);
  });
  server.closeIdleConnections?.();
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
