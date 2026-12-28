import { connectDB } from './config/db.js';
import Note from './models/Note.js';
import SharedNote from './models/SharedNote.js';
import SharedNoteRecipient from './models/SharedNoteRecipient.js';

async function migrate() {
  try {
    await connectDB();
    await Note.sync({ alter: true });
    await SharedNote.sync({ alter: true });
    await SharedNoteRecipient.sync({ alter: true });
    console.log('Notes tables synchronized with new features.');
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

migrate();
