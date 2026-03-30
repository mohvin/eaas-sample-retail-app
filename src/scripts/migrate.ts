import { runMigrations } from '../shared/migrations';

runMigrations()
  .then(() => {
    console.log('Migration complete');
    process.exit(0);
  })
  .catch((err: Error) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
