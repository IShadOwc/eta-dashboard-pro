/**
 * Moduł QA (Testy) – projekty/iteracje testów oprogramowania, katalog przypadków,
 * przebieg testów, rejestr defektów (z historią Re-open), wersje PLC A/B,
 * sekcje logów i załączniki.
 *
 * Wzorowane na narzędziu "Sowa QA" (Python/Flask/SQLite) – przeniesione na MySQL/Sequelize.
 * Każdy projekt QA (qa_projects) odpowiada jednemu plikowi .db z oryginalnego narzędzia.
 */
import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

export const QA_RESULTS = ['Pozytywny', 'Negatywny', 'Ponowić', 'W trakcie'];
export const QA_DEFECT_TYPES = ['Usterka', 'Spostrzeżenie'];
export const QA_DEFECT_STATUSES = ['Nowy', 'Przydzielony', 'W naprawie', 'Do retestu', 'Zamknięty', 'Zamknięty (z uwagą)'];
export const QA_CLOSED_STATUSES = ['Zamknięty', 'Zamknięty (z uwagą)'];
export const QA_PLCS = ['PLCA', 'PLCB'];

export const QaProject = sequelize.define('QaProject', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  name: { type: DataTypes.STRING(255), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  is_archived: { type: DataTypes.BOOLEAN, defaultValue: false },
  product_id: { type: DataTypes.INTEGER, allowNull: true },
  software_project_a_id: { type: DataTypes.INTEGER, allowNull: true },
  software_project_b_id: { type: DataTypes.INTEGER, allowNull: true },
  current_version_a_id: { type: DataTypes.INTEGER, allowNull: true },
  current_version_b_id: { type: DataTypes.INTEGER, allowNull: true },
  // Ustawienia dokumentu / raportu (.docx)
  project_name: { type: DataTypes.STRING(255), defaultValue: '' },
  project_system_name: { type: DataTypes.STRING(255), defaultValue: '' },
  system_subtitle: { type: DataTypes.TEXT, allowNull: true },
  document_number: { type: DataTypes.STRING(255), defaultValue: '' },
  doc_version: { type: DataTypes.STRING(50), defaultValue: '' },
  classification: { type: DataTypes.STRING(100), defaultValue: 'Poufne' },
  related_report: { type: DataTypes.STRING(500), defaultValue: '' },
  default_spec: { type: DataTypes.STRING(500), defaultValue: '' },
  default_reporter: { type: DataTypes.STRING(255), defaultValue: '' },
  doc_reviewer: { type: DataTypes.STRING(255), defaultValue: '' },
  doc_approver: { type: DataTypes.STRING(255), defaultValue: '' },
  distribution_list: { type: DataTypes.TEXT, allowNull: true },
  team_members: { type: DataTypes.TEXT, allowNull: true },
  components: { type: DataTypes.TEXT, allowNull: true },
  estimated_end_date: { type: DataTypes.STRING(30), allowNull: true },
  created_by: { type: DataTypes.STRING(255), allowNull: true },
}, { tableName: 'qa_projects', timestamps: true });

export const QaSoftwareVersion = sequelize.define('QaSoftwareVersion', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  qa_project_id: { type: DataTypes.INTEGER, allowNull: false },
  plc: { type: DataTypes.STRING(10), allowNull: false },
  software_iteration_id: { type: DataTypes.INTEGER, allowNull: true },
  software_file_id: { type: DataTypes.INTEGER, allowNull: true },
  software_name: { type: DataTypes.STRING(500), defaultValue: '' },
  version_num: { type: DataTypes.STRING(50), allowNull: false },
  label: { type: DataTypes.STRING(255), allowNull: false },
  build_date: { type: DataTypes.STRING(30), allowNull: true },
  size_mb: { type: DataTypes.STRING(50), allowNull: true },
  changelog: { type: DataTypes.TEXT, allowNull: true },
  is_hidden: { type: DataTypes.BOOLEAN, defaultValue: false },
}, {
  tableName: 'qa_software_versions',
  timestamps: true,
  indexes: [{ name: 'qa_ver_project_plc', fields: ['qa_project_id', 'plc'] }],
});

export const QaTestCase = sequelize.define('QaTestCase', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  qa_project_id: { type: DataTypes.INTEGER, allowNull: false },
  code: { type: DataTypes.STRING(100), allowNull: false },
  title: { type: DataTypes.STRING(500), defaultValue: '' },
  requirement: { type: DataTypes.STRING(500), defaultValue: '' },
  spec_section: { type: DataTypes.STRING(255), defaultValue: '' },
  notes: { type: DataTypes.TEXT, allowNull: true },
  sort_order: { type: DataTypes.INTEGER, defaultValue: 0 },
}, {
  tableName: 'qa_test_cases',
  timestamps: true,
  indexes: [{ name: 'qa_case_project_code', unique: true, fields: ['qa_project_id', 'code'] }],
});

export const QaTestRun = sequelize.define('QaTestRun', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  qa_project_id: { type: DataTypes.INTEGER, allowNull: false },
  case_group_id: { type: DataTypes.INTEGER, allowNull: true },
  test_case: { type: DataTypes.STRING(100), allowNull: false },
  version_a_id: { type: DataTypes.INTEGER, allowNull: true },
  version_b_id: { type: DataTypes.INTEGER, allowNull: true },
  result: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'W trakcie' },
  execution_date: { type: DataTypes.STRING(30), allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  created_by: { type: DataTypes.STRING(255), allowNull: true },
}, {
  tableName: 'qa_test_runs',
  timestamps: true,
  indexes: [{ name: 'qa_run_project_case', fields: ['qa_project_id', 'test_case'] }],
});

export const QaDefect = sequelize.define('QaDefect', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  qa_project_id: { type: DataTypes.INTEGER, allowNull: false },
  defect_number: { type: DataTypes.INTEGER, allowNull: false },
  document_ref: { type: DataTypes.TEXT, allowNull: true },
  test_spec: { type: DataTypes.STRING(500), defaultValue: '' },
  test_case: { type: DataTypes.STRING(100), allowNull: false },
  defect_type: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'Usterka' },
  status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'Nowy' },
  component: { type: DataTypes.STRING(255), defaultValue: '' },
  reporter: { type: DataTypes.STRING(255), defaultValue: '' },
  assignee: { type: DataTypes.STRING(500), defaultValue: '' },
  reported_date: { type: DataTypes.DATEONLY, allowNull: true },
  closed_date: { type: DataTypes.DATEONLY, allowNull: true },
  description: { type: DataTypes.TEXT, allowNull: false },
  comment: { type: DataTypes.TEXT, allowNull: true },
  dev_note: { type: DataTypes.TEXT, allowNull: true },
  target_plc: { type: DataTypes.STRING(15), defaultValue: '' },
  detected_a_id: { type: DataTypes.INTEGER, allowNull: true },
  detected_b_id: { type: DataTypes.INTEGER, allowNull: true },
  fixed_a_id: { type: DataTypes.INTEGER, allowNull: true },
  fixed_b_id: { type: DataTypes.INTEGER, allowNull: true },
  issue_id: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'qa_defects',
  timestamps: true,
  indexes: [{ name: 'qa_defect_project_number', unique: true, fields: ['qa_project_id', 'defect_number'] }],
});

export const QaDefectHistory = sequelize.define('QaDefectHistory', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  defect_id: { type: DataTypes.INTEGER, allowNull: false },
  iteration: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  reported_date: { type: DataTypes.DATEONLY, allowNull: true },
  closed_date: { type: DataTypes.DATEONLY, allowNull: true },
  assignee: { type: DataTypes.STRING(500), defaultValue: '' },
  detected_a_id: { type: DataTypes.INTEGER, allowNull: true },
  detected_b_id: { type: DataTypes.INTEGER, allowNull: true },
  fixed_a_id: { type: DataTypes.INTEGER, allowNull: true },
  fixed_b_id: { type: DataTypes.INTEGER, allowNull: true },
  comment: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: 'qa_defect_history',
  timestamps: true,
  indexes: [{ name: 'qa_hist_defect', fields: ['defect_id'] }],
});

export const QaTestRunDefect = sequelize.define('QaTestRunDefect', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  test_run_id: { type: DataTypes.INTEGER, allowNull: false },
  defect_id: { type: DataTypes.INTEGER, allowNull: false },
  link_type: { type: DataTypes.STRING(30), defaultValue: '' },
}, {
  tableName: 'qa_test_run_defects',
  timestamps: false,
  indexes: [{ name: 'qa_run_defect_unique', unique: true, fields: ['test_run_id', 'defect_id'] }],
});

export const QaLogSection = sequelize.define('QaLogSection', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  test_run_id: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(500), defaultValue: '' },
  sort_order: { type: DataTypes.INTEGER, defaultValue: 0 },
}, { tableName: 'qa_log_sections', timestamps: true });

export const QaAttachment = sequelize.define('QaAttachment', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  qa_project_id: { type: DataTypes.INTEGER, allowNull: false },
  entity_type: { type: DataTypes.STRING(20), allowNull: false }, // 'test_run' | 'defect'
  entity_id: { type: DataTypes.INTEGER, allowNull: false },
  filename: { type: DataTypes.STRING(1000), allowNull: false }, // może zawierać ścieżkę folderu "loga/plik.csv"
  stored_name: { type: DataTypes.STRING(255), allowNull: false },
  mime_type: { type: DataTypes.STRING(255), defaultValue: 'application/octet-stream' },
  size_bytes: { type: DataTypes.BIGINT, defaultValue: 0 },
  caption: { type: DataTypes.STRING(500), defaultValue: '' },
  log_group: { type: DataTypes.STRING(50), defaultValue: '' },
  uploaded_by: { type: DataTypes.STRING(255), allowNull: true },
}, {
  tableName: 'qa_attachments',
  timestamps: true,
  indexes: [{ name: 'qa_att_entity', fields: ['entity_type', 'entity_id'] }],
});

export const QaDefinition = sequelize.define('QaDefinition', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  qa_project_id: { type: DataTypes.INTEGER, allowNull: false },
  abbr: { type: DataTypes.STRING(100), allowNull: false },
  explanation: { type: DataTypes.TEXT, allowNull: false },
}, { tableName: 'qa_definitions', timestamps: true });

export const QaDefectComment = sequelize.define('QaDefectComment', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  defect_id: { type: DataTypes.INTEGER, allowNull: false },
  author_name: { type: DataTypes.STRING(255), allowNull: false },
  author_user_id: { type: DataTypes.INTEGER, allowNull: true },
  message: { type: DataTypes.TEXT, allowNull: false },
}, {
  tableName: 'qa_defect_comments',
  timestamps: true,
  indexes: [{ name: 'qa_comment_defect', fields: ['defect_id'] }],
});

// ===================== Relacje =====================
const noFk = { constraints: false };

QaProject.hasMany(QaSoftwareVersion, { foreignKey: 'qa_project_id', as: 'versions', ...noFk });
QaSoftwareVersion.belongsTo(QaProject, { foreignKey: 'qa_project_id', as: 'project', ...noFk });

QaProject.hasMany(QaTestCase, { foreignKey: 'qa_project_id', as: 'test_cases', ...noFk });
QaProject.hasMany(QaTestRun, { foreignKey: 'qa_project_id', as: 'test_runs', ...noFk });
QaProject.hasMany(QaDefect, { foreignKey: 'qa_project_id', as: 'defects', ...noFk });
QaProject.hasMany(QaDefinition, { foreignKey: 'qa_project_id', as: 'definitions', ...noFk });

QaTestRun.belongsTo(QaSoftwareVersion, { foreignKey: 'version_a_id', as: 'version_a', ...noFk });
QaTestRun.belongsTo(QaSoftwareVersion, { foreignKey: 'version_b_id', as: 'version_b', ...noFk });
QaTestRun.hasMany(QaLogSection, { foreignKey: 'test_run_id', as: 'log_sections', ...noFk });

QaDefect.belongsTo(QaSoftwareVersion, { foreignKey: 'detected_a_id', as: 'detected_a', ...noFk });
QaDefect.belongsTo(QaSoftwareVersion, { foreignKey: 'detected_b_id', as: 'detected_b', ...noFk });
QaDefect.belongsTo(QaSoftwareVersion, { foreignKey: 'fixed_a_id', as: 'fixed_a', ...noFk });
QaDefect.belongsTo(QaSoftwareVersion, { foreignKey: 'fixed_b_id', as: 'fixed_b', ...noFk });
QaDefect.hasMany(QaDefectHistory, { foreignKey: 'defect_id', as: 'history', ...noFk });
QaDefect.hasMany(QaDefectComment, { foreignKey: 'defect_id', as: 'comments', ...noFk });

QaTestRun.belongsToMany(QaDefect, { through: QaTestRunDefect, foreignKey: 'test_run_id', otherKey: 'defect_id', as: 'linked_defects', ...noFk });
QaDefect.belongsToMany(QaTestRun, { through: QaTestRunDefect, foreignKey: 'defect_id', otherKey: 'test_run_id', as: 'linked_runs', ...noFk });

export const QA_MODELS = [
  QaProject, QaSoftwareVersion, QaTestCase, QaTestRun, QaDefect,
  QaDefectHistory, QaTestRunDefect, QaLogSection, QaAttachment, QaDefinition, QaDefectComment,
];

/** Tworzy brakujące tabele modułu QA i bezpiecznie dogrywa nowe kolumny. */
export const syncQaModels = async () => {
  for (const m of QA_MODELS) {
    await m.sync();
  }
  const alters = [
    'ALTER TABLE qa_projects ADD COLUMN estimated_end_date VARCHAR(30) NULL',
    'ALTER TABLE qa_software_versions ADD COLUMN software_file_id INT NULL',
    'ALTER TABLE qa_software_versions ADD COLUMN is_hidden TINYINT(1) DEFAULT 0',
    'ALTER TABLE qa_defects ADD COLUMN dev_note TEXT NULL',
    "ALTER TABLE qa_defects ADD COLUMN target_plc VARCHAR(15) DEFAULT ''",
    'ALTER TABLE qa_test_runs MODIFY COLUMN execution_date VARCHAR(30) NULL',
  ];
  for (const sql of alters) {
    await sequelize.query(sql).catch(() => {});
  }
};

export const DEFAULT_QA_DEFINITIONS = [
  ['PLCA', 'Sterownik programowalny PLC kanału A'],
  ['PLCB', 'Sterownik programowalny PLC kanału B'],
];
