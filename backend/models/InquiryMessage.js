import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import { encryptStringGCM, decryptStringGCM } from '../utils/encryption.js';

const encryptedField = (fieldName) => ({
  get() {
    return decryptStringGCM(this.getDataValue(fieldName));
  },
  set(val) {
    this.setDataValue(fieldName, val === null || val === undefined ? val : encryptStringGCM(val));
  }
});

const InquiryMessage = sequelize.define('InquiryMessage', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  thread_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  direction: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'inbound',
    // inbound | outbound | internal_note
  },
  graph_message_id: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  internet_message_id: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  in_reply_to: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  from_email: {
    type: DataTypes.TEXT,
    allowNull: true,
    ...encryptedField('from_email')
  },
  from_name: {
    type: DataTypes.TEXT,
    allowNull: true,
    ...encryptedField('from_name')
  },
  to_emails: {
    type: DataTypes.TEXT,
    allowNull: true,
    get() {
      const raw = decryptStringGCM(this.getDataValue('to_emails'));
      if (!raw) return [];
      try { return JSON.parse(raw); } catch { return []; }
    },
    set(val) {
      const serialized = Array.isArray(val) ? JSON.stringify(val) : (val || '[]');
      this.setDataValue('to_emails', encryptStringGCM(serialized));
    }
  },
  cc_emails: {
    type: DataTypes.TEXT,
    allowNull: true,
    get() {
      const raw = decryptStringGCM(this.getDataValue('cc_emails'));
      if (!raw) return [];
      try { return JSON.parse(raw); } catch { return []; }
    },
    set(val) {
      const serialized = Array.isArray(val) ? JSON.stringify(val) : (val || '[]');
      this.setDataValue('cc_emails', encryptStringGCM(serialized));
    }
  },
  reply_as_mode: {
    type: DataTypes.STRING(30),
    allowNull: true,
    // mailbox | user_signature | user_mailbox
  },
  sent_by_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  subject: {
    type: DataTypes.TEXT,
    allowNull: true,
    ...encryptedField('subject')
  },
  body_html: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    ...encryptedField('body_html')
  },
  body_text: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    ...encryptedField('body_text')
  },
  sent_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
  delivery_status: {
    type: DataTypes.STRING(30),
    allowNull: false,
    defaultValue: 'received',
    // received | sent | local_only | failed | note
  },
  delivery_error: {
    type: DataTypes.TEXT,
    allowNull: true,
  }
}, {
  tableName: 'inquiry_messages',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { fields: ['thread_id'] },
    { fields: ['graph_message_id'] },
    { fields: ['sent_at'] }
  ]
});

export default InquiryMessage;
