import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import { connectDB } from './config/db.js';
import sequelize from './config/db.js';
import { securityHeadersMiddleware, buildCorsOptions, multerFileFilter } from './utils/security.js';
import { createProtectedUploadsMiddleware } from './middleware/protectedUploadsMiddleware.js';

import RCPUser from './models/User.js';
import WorkEntry from './models/WorkEntry.js';
import Project from './models/Project.js';
import Holiday from './models/Holiday.js';
import MonthStatus from './models/MonthStatus.js';
import EmployeeSchedule from './models/EmployeeSchedule.js';
import EmployeeScheduleOverride from './models/EmployeeScheduleOverride.js';
import ProjectRequest from './models/ProjectRequest.js';

import authRoutes from './routes/auth.js';
import workEntriesRoutes from './routes/workEntries.js';
import calendarRoutes from './routes/calendar.js';
import reportsRoutes from './routes/reports.js';
import schedulesRoutes from './routes/schedules.js';
import usersRoutes from './routes/users.js';
import projectsRoutes from './routes/projects.js';
import holidaysRoutes from './routes/holidays.js';
import { protect } from './middleware/authMiddleware.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Model associations (guarded to prevent duplicate alias errors)
if (!WorkEntry.associations.project) {
  WorkEntry.belongsTo(Project, { foreignKey: 'project_id', as: 'project' });
}
if (!Project.associations.work_entries) {
  Project.hasMany(WorkEntry, { foreignKey: 'project_id', as: 'work_entries' });
}

if (!WorkEntry.associations.user) {
  WorkEntry.belongsTo(RCPUser, { foreignKey: 'user_id', as: 'user' });
}
if (!RCPUser.associations.work_entries) {
  RCPUser.hasMany(WorkEntry, { foreignKey: 'user_id', as: 'work_entries' });
}

if (!EmployeeSchedule.associations?.user) {
  EmployeeSchedule.belongsTo(RCPUser, { foreignKey: 'user_id', as: 'user' });
}
if (!EmployeeScheduleOverride.associations?.user) {
  EmployeeScheduleOverride.belongsTo(RCPUser, { foreignKey: 'user_id', as: 'user' });
}
if (!ProjectRequest.associations?.requester) {
  ProjectRequest.belongsTo(RCPUser, { foreignKey: 'user_id', as: 'requester' });
}
if (!ProjectRequest.associations?.reviewer) {
  ProjectRequest.belongsTo(RCPUser, { foreignKey: 'reviewed_by', as: 'reviewer' });
}

const app = express();
const PORT = process.env.PORT || 5001;

// Upload directory shared with backend
const sharedUploadDir = path.resolve(__dirname, '../backend/uploads');
const localUploadDir = path.resolve(__dirname, 'uploads');
const uploadDir = fs.existsSync(path.resolve(__dirname, '../backend')) ? sharedUploadDir : localUploadDir;

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer configuration
const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, uploadDir);
  },
  filename(req, file, cb) {
    cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`);
  }
});

const upload = multer({
  storage,
  fileFilter: multerFileFilter,
  limits: { fileSize: 50 * 1024 * 1024 }
});

// Middleware
app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(cors(buildCorsOptions()));
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', protect, createProtectedUploadsMiddleware(uploadDir));

// Upload Endpoint
app.post(['/api/rcp/upload', '/api/upload'], protect, upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Nie wybrano pliku' });
  }
  res.status(200).json({
    message: 'Plik przesłany pomyślnie',
    filePath: `/uploads/${req.file.filename}`
  });
});

// API Routes (Zarówno z prefiksem /api/rcp jak i /api)
app.use('/api/rcp/auth', authRoutes);
app.use('/api/rcp/work-entries', workEntriesRoutes);
app.use('/api/rcp/calendar', calendarRoutes);
app.use('/api/rcp/reports', reportsRoutes);
app.use('/api/rcp/schedules', schedulesRoutes);
app.use('/api/rcp/users', usersRoutes);
app.use('/api/rcp/projects', projectsRoutes);
app.use('/api/rcp/holidays', holidaysRoutes);

// Fallback compatibility
app.use('/api/auth', authRoutes);
app.use('/api/work-entries', workEntriesRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/schedules', schedulesRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/holidays', holidaysRoutes);

app.get('/', (req, res) => {
  res.send('RCP API is running on port ' + PORT);
});

app.use((err, req, res, next) => {
  if (err) {
    const status = err.status || (err.message?.includes('Niedozwolony typ pliku') ? 400 : 500);
    return res.status(status).json({
      message: status === 400 ? err.message : 'Wystąpił błąd podczas przetwarzania żądania.'
    });
  }
  next();
});

const startServer = async () => {
  await connectDB();

  try {
    // Upewnij się, że kolumny istnieją w bazie RCP
    await sequelize.query('ALTER TABLE users ADD COLUMN preferences JSON').catch(() => {});
    await sequelize.query('ALTER TABLE users ADD COLUMN preferences TEXT').catch(() => {});
    await sequelize.query('ALTER TABLE users ADD COLUMN permissions JSON').catch(() => {});
    await sequelize.query('ALTER TABLE users ADD COLUMN permissions TEXT').catch(() => {});
    await sequelize.query('ALTER TABLE users MODIFY COLUMN role VARCHAR(50) DEFAULT "user"').catch(() => {});
    await sequelize.query('ALTER TABLE users ADD COLUMN failed_login_attempts INT DEFAULT 0').catch(() => {});
    await sequelize.query('ALTER TABLE users ADD COLUMN locked_until DATETIME DEFAULT NULL').catch(() => {});
    await sequelize.query('ALTER TABLE users ADD COLUMN token_version INT DEFAULT 0').catch(() => {});
    await sequelize.query('ALTER TABLE users ADD COLUMN two_factor_enabled TINYINT(1) DEFAULT 0').catch(() => {});
    await sequelize.query('ALTER TABLE users ADD COLUMN two_factor_secret VARCHAR(255) DEFAULT NULL').catch(() => {});

    // Automatyczna migracja ewentualnych starych haseł plaintextowych w RCP na bcrypt
    try {
      const rcpUsers = await RCPUser.findAll();
      for (const u of rcpUsers) {
        if (u.password_hash && !/^\$2[aby]\$\d{2}\$/.test(u.password_hash)) {
          u.password_hash = await bcrypt.hash(u.password_hash, 10);
          await u.save();
        }
      }
    } catch {}
    await sequelize.query('ALTER TABLE employee_schedules ADD COLUMN is_remote TINYINT(1) DEFAULT 0').catch(() => {});
    await sequelize.query('ALTER TABLE employee_schedule_overrides ADD COLUMN is_remote TINYINT(1) DEFAULT 0').catch(() => {});
    await sequelize.query("ALTER TABLE employee_schedules ADD COLUMN location VARCHAR(150) DEFAULT 'Gliwice'").catch(() => {});
    await sequelize.query("ALTER TABLE employee_schedule_overrides ADD COLUMN location VARCHAR(150) DEFAULT 'Gliwice'").catch(() => {});
    await sequelize.query("ALTER TABLE work_entries ADD COLUMN location VARCHAR(150) DEFAULT 'Gliwice'").catch(() => {});
    await sequelize.query("ALTER TABLE work_entries ADD COLUMN end_time VARCHAR(5) DEFAULT NULL").catch(() => {});
    await ProjectRequest.sync().catch((e) => console.error('ProjectRequest sync error:', e));
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN scan_file_path VARCHAR(255) NULL').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN scan_file_name VARCHAR(255) NULL').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN scan_uploaded_at DATETIME NULL').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN scan_uploaded_by INT NULL').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status MODIFY COLUMN status VARCHAR(50) DEFAULT "oczekuje"').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN approval_status VARCHAR(50) DEFAULT "oczekuje"').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN approved_at DATETIME NULL').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN approved_by INT NULL').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN approved_by_name VARCHAR(150) NULL').catch(() => {});
    await sequelize.query('ALTER TABLE rcp_month_status ADD COLUMN payout_note VARCHAR(255) NULL').catch(() => {});
    console.log('\x1b[32m✓ RCP Models and tables ready.\x1b[0m');
  } catch (err) {
    console.error('Błąd przygotowania bazy RCP:', err);
  }

  app.listen(PORT, () => {
    console.log(`\x1b[32m🚀 RCP Server running on port ${PORT}\x1b[0m`);
  });
};

startServer();
