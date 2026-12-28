import mysql from 'mysql2/promise';

const conn = await mysql.createConnection({ host: 'localhost', user: 'root', password: '', database: 'dashboardeta_test' });

const columns = [
  "ADD COLUMN IF NOT EXISTS validator_id INT NULL",
  "ADD COLUMN IF NOT EXISTS designer_id INT NULL",
  "ADD COLUMN IF NOT EXISTS verificator_id INT NULL",
  "ADD COLUMN IF NOT EXISTS rqm_id INT NULL",
  "ADD COLUMN IF NOT EXISTS implementer_id INT NULL",
  "ADD COLUMN IF NOT EXISTS tester_id INT NULL",
  "ADD COLUMN IF NOT EXISTS cm_id INT NULL",
  "ADD COLUMN IF NOT EXISTS task_status ENUM('todo','in_progress','done','blocked') NOT NULL DEFAULT 'todo'"
];

try {
  for (const col of columns) {
    const sql = `ALTER TABLE gantt_tasks ${col}`;
    await conn.execute(sql);
    console.log('OK:', col.substring(0, 60));
  }
  console.log('Migration complete!');
} catch (e) {
  console.error('Error:', e.message);
} finally {
  await conn.end();
}
