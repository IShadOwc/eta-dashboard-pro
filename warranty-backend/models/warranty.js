import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
/**
 * Modele modułu Gwarancji ETA (zapisywane w dedykowanej bazie `eta_warranty`).
 * Model danych:
 *   KONTRAKT -> GWARANCJA ETA -> URZĄDZENIE -> ZGŁOSZENIE -> ZDARZENIA/ZADANIA/WIADOMOŚCI/ZAŁĄCZNIKI
 *   równolegle PRODUCENT/PODWYKONAWCA -> GWARANCJA DOSTAWCY.
 * Relacje są bez twardych ograniczeń FK (constraints: false) dla pełnej elastyczności i wydajności.
 */

// Model Użytkownika oparty o widok 'users' z bazy głównej (eta_dashboard_pro)
export const User = sequelize.define('User', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  username: { type: DataTypes.STRING(100), allowNull: false },
  full_name: { type: DataTypes.STRING(150), allowNull: true },
  email: { type: DataTypes.STRING(150), allowNull: true },
  is_admin: { type: DataTypes.BOOLEAN, defaultValue: false }
}, {
  tableName: 'users',
  timestamps: false
});

const json = (field, fallback) => ({
  type: DataTypes.TEXT('long'),
  allowNull: true,
  get() {
    const raw = this.getDataValue(field);
    if (raw === null || raw === undefined || raw === '') return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
  },
  set(value) {
    this.setDataValue(field, value === null || value === undefined ? null : JSON.stringify(value));
  }
});

const common = (tableName, extra = {}) => ({
  tableName,
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  ...extra
});

// --- Kontrakt i gwarancja ETA (wobec klienta / PKP PLK) ---------------------------------
export const WarrantyContract = sequelize.define('WarrantyContract', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  contract_number: { type: DataTypes.STRING(120), allowNull: false },
  task_name: { type: DataTypes.STRING(255), allowNull: true },
  construction_number: { type: DataTypes.STRING(60), allowNull: true },
  client_id: { type: DataTypes.INTEGER, allowNull: true },
  pkp_unit: { type: DataTypes.STRING(255), allowNull: true },
  eta_warranty_start: { type: DataTypes.DATEONLY, allowNull: true },
  eta_warranty_end: { type: DataTypes.DATEONLY, allowNull: true },
  obligations: { type: DataTypes.TEXT, allowNull: true },
  required_documents: { type: DataTypes.TEXT, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  status: { type: DataTypes.STRING(30), defaultValue: 'aktywny' },
  created_by: { type: DataTypes.INTEGER, allowNull: true }
}, common('warranty_contracts', { indexes: [{ name: 'idx_wc_number', fields: ['contract_number'] }] }));

// --- Konfigurowalne terminy umowne (SLA) ------------------------------------------------
export const WarrantySlaRule = sequelize.define('WarrantySlaRule', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  contract_id: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING(30), allowNull: false },
  label: { type: DataTypes.STRING(120), allowNull: false },
  duration: { type: DataTypes.INTEGER, allowNull: false },
  unit: { type: DataTypes.STRING(20), defaultValue: 'hours' },
  start_event: { type: DataTypes.STRING(30), defaultValue: 'received' },
  applies_to_priority: { type: DataTypes.STRING(30), defaultValue: 'ALL' },
  priority: { type: DataTypes.STRING(30), allowNull: true },
  warn_before_hours: json('warn_before_hours', []),
  escalation_user_id: { type: DataTypes.INTEGER, allowNull: true },
  escalation_after_hours: { type: DataTypes.INTEGER, allowNull: true },
  active: { type: DataTypes.BOOLEAN, defaultValue: true },
  description: { type: DataTypes.STRING(255), allowNull: true }
}, common('warranty_sla_rules', { indexes: [{ name: 'idx_sla_contract', fields: ['contract_id'] }] }));

// --- Producenci i podwykonawcy ---------------------------------------------------------
export const WarrantyVendor = sequelize.define('WarrantyVendor', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(255), allowNull: false },
  type: { type: DataTypes.STRING(30), defaultValue: 'producent' },
  contact_person: { type: DataTypes.STRING(150), allowNull: true },
  email: { type: DataTypes.STRING(150), allowNull: true },
  phone: { type: DataTypes.STRING(50), allowNull: true },
  service_contact: { type: DataTypes.TEXT, allowNull: true },
  complaint_rules: { type: DataTypes.TEXT, allowNull: true },
  claim_portal_url: { type: DataTypes.STRING(255), allowNull: true },
  claim_rules: { type: DataTypes.TEXT, allowNull: true },
  response_due_days: { type: DataTypes.INTEGER, defaultValue: 14 },
  notes: { type: DataTypes.TEXT, allowNull: true },
  is_active: { type: DataTypes.BOOLEAN, defaultValue: true },
  active: {
    type: DataTypes.VIRTUAL,
    get() {
      const val = this.getDataValue('is_active');
      return val !== false;
    },
    set(v) {
      this.setDataValue('is_active', Boolean(v));
    }
  }
}, common('warranty_vendors'));

// --- Gwarancja dostawcy (odrębna od gwarancji ETA) --------------------------------------
export const WarrantyVendorGuarantee = sequelize.define('WarrantyVendorGuarantee', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendor_id: { type: DataTypes.INTEGER, allowNull: false },
  contract_id: { type: DataTypes.INTEGER, allowNull: true },
  device_id: { type: DataTypes.INTEGER, allowNull: true },
  guarantee_number: { type: DataTypes.STRING(100), allowNull: true },
  scope: { type: DataTypes.STRING(255), allowNull: true },
  start_date: { type: DataTypes.DATEONLY, allowNull: true },
  end_date: { type: DataTypes.DATEONLY, allowNull: true },
  response_hours: { type: DataTypes.INTEGER, allowNull: true },
  fix_days: { type: DataTypes.INTEGER, allowNull: true },
  claim_contact: { type: DataTypes.STRING(255), allowNull: true },
  claim_rules: { type: DataTypes.TEXT, allowNull: true },
  service_terms: { type: DataTypes.TEXT, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true }
}, common('warranty_vendor_guarantees', { indexes: [{ name: 'idx_wvg_vendor', fields: ['vendor_id'] }] }));

// --- Karty urządzeń / produktów --------------------------------------------------------
export const WarrantyDevice = sequelize.define('WarrantyDevice', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  contract_id: { type: DataTypes.INTEGER, allowNull: true },
  vendor_id: { type: DataTypes.INTEGER, allowNull: true },
  product_id: { type: DataTypes.INTEGER, allowNull: true },
  order_id: { type: DataTypes.INTEGER, allowNull: true },
  name: { type: DataTypes.STRING(255), allowNull: false },
  type: { type: DataTypes.STRING(100), allowNull: true },
  serial_number: { type: DataTypes.STRING(100), allowNull: true },
  location: { type: DataTypes.STRING(255), allowNull: true },
  line_track_km: { type: DataTypes.STRING(100), allowNull: true },
  coordinate_x: { type: DataTypes.DECIMAL(10, 6), allowNull: true },
  coordinate_y: { type: DataTypes.DECIMAL(10, 6), allowNull: true },
  installation_date: { type: DataTypes.DATEONLY, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true }
}, common('warranty_devices', { indexes: [{ name: 'idx_wd_serial', fields: ['serial_number'] }] }));

// --- Zgłoszenie gwarancyjne (rdzeń modułu) ----------------------------------------------
export const WarrantyTicket = sequelize.define('WarrantyTicket', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_number: { type: DataTypes.STRING(80), allowNull: false, unique: true },
  year: { type: DataTypes.INTEGER, allowNull: false },
  seq_in_year: { type: DataTypes.INTEGER, allowNull: false },
  contract_id: { type: DataTypes.INTEGER, allowNull: true },
  device_id: { type: DataTypes.INTEGER, allowNull: true },
  product_id: { type: DataTypes.INTEGER, allowNull: true },
  main_issue_id: { type: DataTypes.INTEGER, allowNull: true },
  main_issue_number: { type: DataTypes.STRING(50), allowNull: true },
  vendor_id: { type: DataTypes.INTEGER, allowNull: true },
  title: { type: DataTypes.STRING(255), allowNull: true },
  received_at: { type: DataTypes.DATE, allowNull: false },
  occurred_at: { type: DataTypes.DATE, allowNull: true },
  confirmed_at: { type: DataTypes.DATE, allowNull: true },
  channel: { type: DataTypes.STRING(30), defaultValue: 'email' },
  client_reference: { type: DataTypes.STRING(150), allowNull: true },
  reporter: { type: DataTypes.STRING(150), allowNull: true },
  contact_person: { type: DataTypes.STRING(150), allowNull: true },
  pkp_unit: { type: DataTypes.STRING(255), allowNull: true },
  description: { type: DataTypes.TEXT, allowNull: false },
  station_location: { type: DataTypes.STRING(255), allowNull: true },
  location_text: { type: DataTypes.STRING(255), allowNull: true },
  line_km: { type: DataTypes.STRING(100), allowNull: true },
  line_number: { type: DataTypes.STRING(60), allowNull: true },
  kilometer: { type: DataTypes.STRING(60), allowNull: true },
  station: { type: DataTypes.STRING(150), allowNull: true },
  coordinate_x: { type: DataTypes.DECIMAL(10, 6), allowNull: true },
  coordinate_y: { type: DataTypes.DECIMAL(10, 6), allowNull: true },
  branch: { type: DataTypes.STRING(100), allowNull: true },
  traffic_impact: { type: DataTypes.STRING(255), allowNull: true },
  warranty_basis: { type: DataTypes.STRING(80), allowNull: true },
  failure_cause: { type: DataTypes.STRING(255), allowNull: true },
  owner_id: { type: DataTypes.INTEGER, allowNull: true },
  owner_ids: json('owner_ids', []),
  coordinator_id: { type: DataTypes.INTEGER, allowNull: true },
  coordinator_ids: json('coordinator_ids', []),
  executor_id: { type: DataTypes.INTEGER, allowNull: true },
  priority: { type: DataTypes.STRING(10), defaultValue: 'P3' },
  status: { type: DataTypes.STRING(40), defaultValue: 'Nowe' },
  flags: json('flags', []),
  next_action: { type: DataTypes.STRING(255), allowNull: true },
  next_action_due: { type: DataTypes.DATE, allowNull: true },
  next_action_assignee_id: { type: DataTypes.INTEGER, allowNull: true },
  vendor_declared_response_due: { type: DataTypes.DATE, allowNull: true },
  vendor_declared_fix_due: { type: DataTypes.DATE, allowNull: true },
  liability: { type: DataTypes.STRING(100), allowNull: true },
  liability_justification: { type: DataTypes.TEXT, allowNull: true },
  liability_evidence: { type: DataTypes.TEXT, allowNull: true },
  liability_decided_by: { type: DataTypes.INTEGER, allowNull: true },
  liability_decided_at: { type: DataTypes.DATE, allowNull: true },
  closed_at: { type: DataTypes.DATE, allowNull: true },
  closed_by: { type: DataTypes.INTEGER, allowNull: true },
  close_reason: { type: DataTypes.STRING(100), allowNull: true },
  resolution_type: { type: DataTypes.STRING(150), allowNull: true },
  repair_date: { type: DataTypes.DATE, allowNull: true },
  protocol_number: { type: DataTypes.STRING(120), allowNull: true },
  verification_result: { type: DataTypes.TEXT, allowNull: true },
  client_response_date: { type: DataTypes.DATEONLY, allowNull: true },
  client_response_summary: { type: DataTypes.TEXT, allowNull: true },
  service_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  close_notes: { type: DataTypes.TEXT, allowNull: true },
  reopened_at: { type: DataTypes.DATE, allowNull: true },
  reopened_by: { type: DataTypes.INTEGER, allowNull: true },
  reopen_reason: { type: DataTypes.TEXT, allowNull: true },
  reopen_count: { type: DataTypes.INTEGER, defaultValue: 0 },
  sla_warning: { type: DataTypes.BOOLEAN, defaultValue: false },
  sla_breached: { type: DataTypes.BOOLEAN, defaultValue: false },
}, common('warranty_tickets', {
  indexes: [
    { name: 'idx_wt_number', fields: ['ticket_number'] },
    { name: 'idx_wt_status', fields: ['status'] },
    { name: 'idx_wt_priority', fields: ['priority'] },
    { name: 'idx_wt_contract', fields: ['contract_id'] }
  ]
}));

// Relacja N:M urządzenia powiązane ze zgłoszeniem
export const WarrantyTicketDevice = sequelize.define('WarrantyTicketDevice', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  device_id: { type: DataTypes.INTEGER, allowNull: false },
  notes: { type: DataTypes.STRING(255), allowNull: true }
}, common('warranty_ticket_devices'));

// Licznik sekwencji numeracji rocznej / budowy
export const WarrantyCounter = sequelize.define('WarrantyCounter', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  year: { type: DataTypes.INTEGER, allowNull: false },
  construction_number: { type: DataTypes.STRING(60), allowNull: false, defaultValue: 'MAIN' },
  last_seq: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
}, common('warranty_counters', {
  indexes: [{ name: 'idx_wc_year_const', unique: true, fields: ['year', 'construction_number'] }]
}));

// Rejestr zdarzeń i kontaktów (tylko-dopisywana historia)
export const WarrantyEvent = sequelize.define('WarrantyEvent', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING(40), allowNull: false },
  title: { type: DataTypes.STRING(255), allowNull: false },
  details: { type: DataTypes.TEXT, allowNull: true },
  author_id: { type: DataTypes.INTEGER, allowNull: true },
  audience: { type: DataTypes.STRING(30), defaultValue: 'internal' },
  metadata: json('metadata', null)
}, common('warranty_events', { indexes: [{ name: 'idx_we_ticket', fields: ['ticket_id'] }] }));

// Zadania serwisowe / diagnostyczne
export const WarrantyTask = sequelize.define('WarrantyTask', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING(255), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  scope: { type: DataTypes.STRING(30), defaultValue: 'internal' },
  task_type: { type: DataTypes.STRING(40), defaultValue: 'diagnostyka' },
  assignee_id: { type: DataTypes.INTEGER, allowNull: true },
  vendor_id: { type: DataTypes.INTEGER, allowNull: true },
  due_date: { type: DataTypes.DATE, allowNull: true },
  status: { type: DataTypes.STRING(30), defaultValue: 'zaplanowane' },
  completed_at: { type: DataTypes.DATE, allowNull: true },
  result_notes: { type: DataTypes.TEXT, allowNull: true },
  due_at: {
    type: DataTypes.VIRTUAL,
    get() { return this.getDataValue('due_date'); },
    set(v) { this.setDataValue('due_date', v); }
  },
  done_at: {
    type: DataTypes.VIRTUAL,
    get() { return this.getDataValue('completed_at'); },
    set(v) { this.setDataValue('completed_at', v); }
  }
}, common('warranty_tasks', { indexes: [{ name: 'idx_wtk_ticket', fields: ['ticket_id'] }] }));

// Załączniki (protokoły, pomiary, zdjęcia, SHA-256)
export const WarrantyAttachment = sequelize.define('WarrantyAttachment', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  category: { type: DataTypes.STRING(40), defaultValue: 'inny' },
  file_name: { type: DataTypes.STRING(255), allowNull: false },
  original_name: { type: DataTypes.STRING(255), allowNull: false },
  file_path: { type: DataTypes.STRING(500), allowNull: false },
  folder_name: { type: DataTypes.STRING(150), allowNull: true },
  file_size: { type: DataTypes.INTEGER, allowNull: true },
  mime_type: { type: DataTypes.STRING(120), allowNull: true },
  sha256_hash: { type: DataTypes.STRING(64), allowNull: true },
  uploaded_by: { type: DataTypes.INTEGER, allowNull: true },
  description: { type: DataTypes.STRING(255), allowNull: true },
  is_archived: { type: DataTypes.BOOLEAN, defaultValue: false },
  archived_at: { type: DataTypes.DATE, allowNull: true },
  archived_by: { type: DataTypes.INTEGER, allowNull: true },
  archive_reason: { type: DataTypes.STRING(255), allowNull: true },
  kind: {
    type: DataTypes.VIRTUAL,
    get() { return this.getDataValue('category'); }
  }
}, common('warranty_attachments', { indexes: [{ name: 'idx_wa_ticket', fields: ['ticket_id'] }] }));

// Liczniki terminów umownych SLA
export const WarrantyTimer = sequelize.define('WarrantyTimer', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  sla_rule_id: { type: DataTypes.INTEGER, allowNull: true },
  party: { type: DataTypes.STRING(20), defaultValue: 'client' },
  kind: { type: DataTypes.STRING(30), allowNull: false },
  label: { type: DataTypes.STRING(120), allowNull: false },
  notes: { type: DataTypes.TEXT, allowNull: true },
  started_at: { type: DataTypes.DATE, allowNull: false },
  original_due: { type: DataTypes.DATE, allowNull: false },
  current_due: { type: DataTypes.DATE, allowNull: false },
  status: { type: DataTypes.STRING(20), defaultValue: 'running' },
  completed_at: { type: DataTypes.DATE, allowNull: true },
  paused_at: { type: DataTypes.DATE, allowNull: true },
  paused_duration_ms: { type: DataTypes.BIGINT, defaultValue: 0 },
  warning_sent: { type: DataTypes.BOOLEAN, defaultValue: false },
  breach_sent: { type: DataTypes.BOOLEAN, defaultValue: false },
  escalated_at: { type: DataTypes.DATE, allowNull: true },
  warned_thresholds: json('warned_thresholds', []),
  due_at: {
    type: DataTypes.VIRTUAL,
    get() { return this.getDataValue('current_due'); },
    set(v) { this.setDataValue('current_due', v); }
  },
  original_due_at: {
    type: DataTypes.VIRTUAL,
    get() { return this.getDataValue('original_due'); },
    set(v) { this.setDataValue('original_due', v); }
  },
  state: {
    type: DataTypes.VIRTUAL,
    get() {
      const st = this.getDataValue('status');
      const curDue = this.getDataValue('current_due');
      const compAt = this.getDataValue('completed_at');
      if (st === 'paused' || st === 'suspended') return 'suspended';
      if (st === 'completed' || st === 'met' || st === 'met_late') {
        if (compAt && curDue && new Date(compAt) > new Date(curDue)) return 'met_late';
        return 'met';
      }
      if (curDue && new Date(curDue) < new Date()) return 'breached';
      return 'running';
    }
  },
  delay_minutes: {
    type: DataTypes.VIRTUAL,
    get() {
      const curDue = this.getDataValue('current_due');
      const compAt = this.getDataValue('completed_at');
      const st = this.getDataValue('status');
      if (!curDue) return 0;
      const endRef = compAt ? new Date(compAt).getTime() : (st === 'running' ? Date.now() : 0);
      const dueMs = new Date(curDue).getTime();
      if (endRef > dueMs) return Math.round((endRef - dueMs) / 60000);
      return 0;
    }
  }
}, common('warranty_timers', { indexes: [{ name: 'idx_wtm_ticket', fields: ['ticket_id'] }] }));

// Audyt modyfikacji / wstrzymań liczników
export const WarrantyTimerChange = sequelize.define('WarrantyTimerChange', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  timer_id: { type: DataTypes.INTEGER, allowNull: false },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  action: { type: DataTypes.STRING(30), allowNull: false },
  old_due: { type: DataTypes.DATE, allowNull: true },
  new_due: { type: DataTypes.DATE, allowNull: true },
  legal_basis: { type: DataTypes.STRING(255), allowNull: false },
  justification: { type: DataTypes.TEXT, allowNull: false },
  scope: { type: DataTypes.STRING(100), allowNull: false },
  author_id: { type: DataTypes.INTEGER, allowNull: false },
  basis: {
    type: DataTypes.VIRTUAL,
    get() { return this.getDataValue('legal_basis'); }
  },
  old_due_at: {
    type: DataTypes.VIRTUAL,
    get() { return this.getDataValue('old_due'); }
  },
  new_due_at: {
    type: DataTypes.VIRTUAL,
    get() { return this.getDataValue('new_due'); }
  }
}, common('warranty_timer_changes', { indexes: [{ name: 'idx_wtc_timer', fields: ['timer_id'] }] }));

// Szablony oficjalnych pism
export const WarrantyTemplate = sequelize.define('WarrantyTemplate', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  key: { type: DataTypes.STRING(60), allowNull: false, unique: true },
  audience: { type: DataTypes.STRING(20), defaultValue: 'plk' },
  name: { type: DataTypes.STRING(150), allowNull: false },
  subject: { type: DataTypes.STRING(255), allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: false },
  sort_order: { type: DataTypes.INTEGER, defaultValue: 0 },
  is_active: { type: DataTypes.BOOLEAN, defaultValue: true }
}, common('warranty_templates'));

// Projekty pism podlegające akceptacji
export const WarrantyDraft = sequelize.define('WarrantyDraft', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  template_key: { type: DataTypes.STRING(60), allowNull: true },
  recipient_type: { type: DataTypes.STRING(30), defaultValue: 'plk' },
  recipient_email: { type: DataTypes.STRING(255), allowNull: true },
  subject: { type: DataTypes.STRING(255), allowNull: false },
  content: { type: DataTypes.TEXT, allowNull: false },
  status: { type: DataTypes.STRING(30), defaultValue: 'roboczy' },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
  approved_by: { type: DataTypes.INTEGER, allowNull: true },
  approved_at: { type: DataTypes.DATE, allowNull: true },
  sent_at: { type: DataTypes.DATE, allowNull: true },
  attachment_ids: { type: DataTypes.TEXT, allowNull: true },
  smtp_status: { type: DataTypes.STRING(30), allowNull: true },
  smtp_error: { type: DataTypes.TEXT, allowNull: true },
  smtp_message_id: { type: DataTypes.STRING(255), allowNull: true }
}, common('warranty_drafts', { indexes: [{ name: 'idx_wd_ticket', fields: ['ticket_id'] }] }));

// Przypisanie ról użytkowników w module gwarancji
export const WarrantyRole = sequelize.define('WarrantyRole', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true },
  role: { type: DataTypes.STRING(40), allowNull: false },
  assigned_by: { type: DataTypes.INTEGER, allowNull: true }
}, common('warranty_roles'));

// Niemodyfikowalny dziennik audytowy
export const WarrantyAudit = sequelize.define('WarrantyAudit', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: true },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  action: { type: DataTypes.STRING(80), allowNull: false },
  entity: { type: DataTypes.STRING(60), allowNull: false },
  entity_id: { type: DataTypes.INTEGER, allowNull: true },
  details: json('details', null),
  ip_address: { type: DataTypes.STRING(60), allowNull: true },
  changes: {
    type: DataTypes.VIRTUAL,
    get() { return this.get('details') || {}; }
  }
}, common('warranty_audits', { indexes: [{ name: 'idx_waudit_ticket', fields: ['ticket_id'] }] }));

// Dziennik błędów powiadomień / importów
export const WarrantyErrorLog = sequelize.define('WarrantyErrorLog', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  kind: { type: DataTypes.STRING(50), allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: false },
  stack: { type: DataTypes.TEXT, allowNull: true },
  context: json('context', null),
  resolved: { type: DataTypes.BOOLEAN, defaultValue: false },
  resolved_at: { type: DataTypes.DATE, allowNull: true }
}, common('warranty_error_logs'));

// Rejestr zsynchronizowanych wiadomości e-mail (IMAP / SMTP)
export const WarrantyEmailSync = sequelize.define('WarrantyEmailSync', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  uid: { type: DataTypes.STRING(100), allowNull: true },
  message_id: { type: DataTypes.STRING(255), allowNull: true },
  direction: { type: DataTypes.STRING(15), defaultValue: 'in' },
  from_address: { type: DataTypes.STRING(255), allowNull: true },
  to_address: { type: DataTypes.STRING(255), allowNull: true },
  subject: { type: DataTypes.STRING(500), allowNull: true },
  text_body: { type: DataTypes.TEXT('long'), allowNull: true },
  html_body: { type: DataTypes.TEXT('long'), allowNull: true },
  error_message: { type: DataTypes.TEXT, allowNull: true },
  attachments_meta: { type: DataTypes.TEXT, allowNull: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: true },
  ticket_number: { type: DataTypes.STRING(80), allowNull: true },
  action_taken: { type: DataTypes.STRING(60), allowNull: true },
  received_at: { type: DataTypes.DATE, allowNull: true },
  is_hidden: { type: DataTypes.BOOLEAN, defaultValue: false },
  hidden_reason: { type: DataTypes.STRING(255), allowNull: true }
}, common('warranty_email_syncs', { indexes: [{ name: 'idx_wes_uid', fields: ['uid'] }, { name: 'idx_wes_msgid', fields: ['message_id'] }] }));

// Rejestr wymiany komponentów / podzespołów w ramach sprawy gwarancyjnej
export const WarrantyComponentSwap = sequelize.define('WarrantyComponentSwap', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  product_id: { type: DataTypes.INTEGER, allowNull: true },
  device_id: { type: DataTypes.INTEGER, allowNull: true },
  component_id: { type: DataTypes.INTEGER, allowNull: true },
  component_name: { type: DataTypes.STRING(255), allowNull: false },
  index_code: { type: DataTypes.STRING(100), allowNull: true },
  quantity: { type: DataTypes.INTEGER, defaultValue: 1 },
  old_serial_id: { type: DataTypes.INTEGER, allowNull: true },
  old_serial_number: { type: DataTypes.STRING(150), allowNull: true },
  new_serial_id: { type: DataTypes.INTEGER, allowNull: true },
  new_serial_number: { type: DataTypes.STRING(150), allowNull: true },
  old_part_status: { type: DataTypes.STRING(120), defaultValue: 'Wysłano do ekspertyzy producenta (RMA)' },
  swapped_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  swapped_by: { type: DataTypes.INTEGER, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true }
}, common('warranty_component_swaps', { indexes: [{ name: 'idx_wcs_ticket', fields: ['ticket_id'] }] }));

// --- Relacje (wszystkie z constraints: false) -------------------------------------------
const rel = { constraints: false };

WarrantyContract.hasMany(WarrantySlaRule, { foreignKey: 'contract_id', as: 'slaRules', ...rel });
WarrantySlaRule.belongsTo(WarrantyContract, { foreignKey: 'contract_id', as: 'contract', ...rel });

WarrantyContract.hasMany(WarrantyDevice, { foreignKey: 'contract_id', as: 'devices', ...rel });
WarrantyDevice.belongsTo(WarrantyContract, { foreignKey: 'contract_id', as: 'contract', ...rel });
WarrantyDevice.belongsTo(WarrantyVendor, { foreignKey: 'vendor_id', as: 'vendor', ...rel });

WarrantyContract.hasMany(WarrantyVendorGuarantee, { foreignKey: 'contract_id', as: 'vendorGuarantees', ...rel });
WarrantyVendorGuarantee.belongsTo(WarrantyContract, { foreignKey: 'contract_id', as: 'contract', ...rel });

WarrantyVendor.hasMany(WarrantyVendorGuarantee, { foreignKey: 'vendor_id', as: 'guarantees', ...rel });
WarrantyVendorGuarantee.belongsTo(WarrantyVendor, { foreignKey: 'vendor_id', as: 'vendor', ...rel });

WarrantyTicket.belongsTo(WarrantyContract, { foreignKey: 'contract_id', as: 'contract', ...rel });
WarrantyTicket.belongsTo(WarrantyDevice, { foreignKey: 'device_id', as: 'primaryDevice', ...rel });
WarrantyTicket.belongsTo(WarrantyVendor, { foreignKey: 'vendor_id', as: 'vendor', ...rel });
WarrantyTicket.belongsTo(User, { foreignKey: 'owner_id', as: 'owner', ...rel });
WarrantyTicket.belongsTo(User, { foreignKey: 'coordinator_id', as: 'coordinator', ...rel });
WarrantyTicket.belongsTo(User, { foreignKey: 'executor_id', as: 'executor', ...rel });
WarrantyTicket.belongsTo(User, { foreignKey: 'next_action_assignee_id', as: 'nextActionAssignee', ...rel });
WarrantyTicket.belongsTo(User, { foreignKey: 'closed_by', as: 'closedByUser', ...rel });

WarrantyTicket.hasMany(WarrantyTicketDevice, { foreignKey: 'ticket_id', as: 'ticketDevices', ...rel });
WarrantyTicketDevice.belongsTo(WarrantyTicket, { foreignKey: 'ticket_id', as: 'ticket', ...rel });
WarrantyTicketDevice.belongsTo(WarrantyDevice, { foreignKey: 'device_id', as: 'device', ...rel });

WarrantyTicket.hasMany(WarrantyEvent, { foreignKey: 'ticket_id', as: 'events', ...rel });
WarrantyEvent.belongsTo(WarrantyTicket, { foreignKey: 'ticket_id', as: 'ticket', ...rel });
WarrantyEvent.belongsTo(User, { foreignKey: 'author_id', as: 'author', ...rel });

WarrantyTicket.hasMany(WarrantyTask, { foreignKey: 'ticket_id', as: 'tasks', ...rel });
WarrantyTask.belongsTo(WarrantyTicket, { foreignKey: 'ticket_id', as: 'ticket', ...rel });
WarrantyTask.belongsTo(User, { foreignKey: 'assignee_id', as: 'assignee', ...rel });
WarrantyTask.belongsTo(WarrantyVendor, { foreignKey: 'vendor_id', as: 'vendor', ...rel });

WarrantyTicket.hasMany(WarrantyAttachment, { foreignKey: 'ticket_id', as: 'attachments', ...rel });
WarrantyAttachment.belongsTo(User, { foreignKey: 'uploaded_by', as: 'uploader', ...rel });

WarrantyTicket.hasMany(WarrantyTimer, { foreignKey: 'ticket_id', as: 'timers', ...rel });
WarrantyTimer.belongsTo(WarrantyTicket, { foreignKey: 'ticket_id', as: 'ticket', ...rel });
WarrantyTimer.belongsTo(WarrantySlaRule, { foreignKey: 'sla_rule_id', as: 'slaRule', ...rel });

WarrantyTimer.hasMany(WarrantyTimerChange, { foreignKey: 'timer_id', as: 'changes', ...rel });
WarrantyTimerChange.belongsTo(User, { foreignKey: 'author_id', as: 'author', ...rel });

WarrantyTicket.hasMany(WarrantyDraft, { foreignKey: 'ticket_id', as: 'drafts', ...rel });
WarrantyTicket.hasMany(WarrantyAudit, { foreignKey: 'ticket_id', as: 'audit', ...rel });
WarrantyAudit.belongsTo(User, { foreignKey: 'user_id', as: 'user', ...rel });

WarrantyTicket.hasMany(WarrantyComponentSwap, { foreignKey: 'ticket_id', as: 'componentSwaps', ...rel });
WarrantyComponentSwap.belongsTo(WarrantyTicket, { foreignKey: 'ticket_id', as: 'ticket', ...rel });
WarrantyComponentSwap.belongsTo(User, { foreignKey: 'swapped_by', as: 'swapper', ...rel });

// Stan wysłanych przypomnień cyklicznych (nowa, osobna tabela — tworzona automatycznie przez sync()).
// Klucz: (ticket_id, notify_key). fingerprint = stan sprawy, którego dotyczyło przypomnienie
// (np. termin next_action_due albo znacznik ostatniej aktywności). Zmiana stanu => nowe powiadomienie.
export const WarrantyNotifyState = sequelize.define('WarrantyNotifyState', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ticket_id: { type: DataTypes.INTEGER, allowNull: false },
  notify_key: { type: DataTypes.STRING(60), allowNull: false },
  fingerprint: { type: DataTypes.STRING(120), allowNull: true },
  last_sent_at: { type: DataTypes.DATE, allowNull: false },
  sent_count: { type: DataTypes.INTEGER, defaultValue: 1 }
}, common('warranty_notify_states', {
  indexes: [{ name: 'idx_wns_ticket_key', unique: true, fields: ['ticket_id', 'notify_key'] }]
}));

export const allWarrantyModels = [
  WarrantyContract, WarrantySlaRule, WarrantyVendor, WarrantyVendorGuarantee, WarrantyDevice,
  WarrantyTicket, WarrantyTicketDevice, WarrantyCounter, WarrantyEvent, WarrantyTask,
  WarrantyAttachment, WarrantyTimer, WarrantyTimerChange, WarrantyTemplate, WarrantyDraft,
  WarrantyRole, WarrantyAudit, WarrantyErrorLog, WarrantyEmailSync, WarrantyComponentSwap,
  WarrantyNotifyState
];

// Słowniki
export const STATUSES = ['Nowe', 'Przyjęte', 'W diagnostyce', 'W realizacji', 'Do weryfikacji', 'Do zamknięcia', 'Zamknięte'];
export const AUX_FLAGS = ['Oczekiwanie na producenta', 'Wymaga decyzji', 'Spór co do odpowiedzialności', 'Oczekiwanie na dokumenty'];
export const PRIORITIES = { P1: 'P1 / krytyczny', P2: 'P2 / wysoki', P3: 'P3 / standardowy' };
export const LIABILITIES = [
  'Wada objęta gwarancją ETA', 'Wada urządzenia producenta', 'Wada robót podwykonawcy',
  'Uszkodzenie zewnętrzne', 'Nieprawidłowa eksploatacja', 'Przyczyna nieustalona / sporna'
];
export const FAILURE_CAUSES = [
  'Wada fabryczna / materiałowa podzespołu',
  'Przepięcie atmosferyczne / wyładowanie piorunowe',
  'Zanik lub wahania zasilania obiektowego PKP',
  'Uszkodzenie mechaniczne / dewastacja / wandalizm',
  'Błąd oprogramowania / utrata konfiguracji',
  'Utrata komunikacji sieciowej / światłowodowej',
  'Błąd montażowy / wykonawczy na obiekcie',
  'Zużycie eksploatacyjne elementu',
  'Nieprawidłowa obsługa przez personel Zamawiającego',
  'Brak usterki po stronie urządzeń ETA (fałszywy alarm)'
];
export const CHANNELS = ['email', 'pismo', 'telefon', 'inne'];
export const ROLES = {
  administrator: 'Administrator',
  koordynator: 'Koordynator gwarancji',
  kierownik: 'Kierownik kontraktu',
  serwisant: 'Serwisant',
  kierownictwo: 'Kierownictwo',
  brak_dostepu: 'Brak dostępu (zablokowany)'
};
