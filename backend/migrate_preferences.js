import { connectDB } from './config/db.js';
import User from './models/User.js';

async function migrate() {
  await connectDB();
  try {
    await User.sync({ alter: true });
    console.log('User table synchronized with new preferences column.');
  } catch (err) {
    console.error('Migration failed:', err);
  }
  process.exit(0);
}

migrate();
