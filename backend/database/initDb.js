const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const db = require('./db');
const { seedDatabase } = require('./seed');

(async () => {
  try {
    await db.initDatabase();
    await seedDatabase();
    await db.closeDatabase();
    console.log('Database initialization complete.');
    process.exit(0);
  } catch (err) {
    console.error('Database initialization failed:', err);
    process.exit(1);
  }
})();
