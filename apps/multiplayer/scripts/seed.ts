import { seed } from '../lib/seed';
await seed(process.argv.includes('--reset'));
console.log('Synthetic company data ready.');
