import { runMigrations, seedData } from '../shared/migrations';

async function run(): Promise<void> {
  await runMigrations();
  await seedData();
  console.log('Seed complete');
  process.exit(0);
}

run().catch((err: Error) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
