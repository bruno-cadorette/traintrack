import { buildApp } from './app';
import { loadConfig } from './config';
import { createFacebookClient } from './facebook';
import { Store } from './store';

const HOUSEKEEPING_INTERVAL_MS = 60 * 1000;

async function main() {
  const config = loadConfig();
  const store = new Store(config.databasePath);
  const facebook = config.facebook ? createFacebookClient(config.facebook) : null;
  const { app, housekeeping } = buildApp({ config, store, facebook, logger: true });

  if (!facebook) {
    app.log.warn('FACEBOOK_APP_ID / FACEBOOK_APP_SECRET absents : connexion Facebook désactivée.');
  }

  // Rewards are also settled on demand; the timer pays winners who never ask.
  housekeeping();
  const timer = setInterval(() => {
    try {
      housekeeping();
    } catch (error) {
      app.log.error({ err: error }, 'Housekeeping failed');
    }
  }, HOUSEKEEPING_INTERVAL_MS);

  const shutdown = async () => {
    clearInterval(timer);
    await app.close();
    store.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ host: config.host, port: config.port });
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
