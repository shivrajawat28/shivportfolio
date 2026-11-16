import 'dotenv/config';
import { initDatabase } from './index.ts';

initDatabase();
console.log('Database migrations applied and initial data verified.');
