import 'dotenv/config';
import {
  closeDatabase,
  db,
  seedInitialPortfolioDataIfEmpty,
} from './index.ts';

async function main() {
  await seedInitialPortfolioDataIfEmpty(db);
  console.log('Cloud SQL PostgreSQL initial data check completed cleanly.');
  await closeDatabase();
}

main().catch(async (err) => {
  console.error('Failed to verify Cloud SQL initial data:', err);
  await closeDatabase();
  process.exit(1);
});
