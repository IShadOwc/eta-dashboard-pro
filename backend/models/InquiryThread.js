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

const InquiryThread = sequelize.define('InquiryThread', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  ticket_number: {
    type: DataTypes.STRING(40),
    allowNull: false,
    unique: true,
  },
  subject: {
    type: DataTypes.TEXT,
    allowNull: false,
    defaultValue: '(Bez tematu)',
    ...encryptedField('subject')
  },
  conversation_id: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING(32),
    allowNull: false,
    defaultValue: 'nowe',
    // nowe | wycena | oferta_wyslana | negocjacje | zamowienie | odrzucone | nie_dotyczy
  },
  priority: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'normalny',
    // niski | normalny | wysoki | pilny
  },
  client_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  sender_email: {
    type: DataTypes.TEXT,
    allowNull: true,
    ...encryptedField('sender_email')
  },
  sender_name: {
    type: DataTypes.TEXT,
    allowNull: true,
    ...encryptedField('sender_name')
  },
  mailbox_address: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  unread_count: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  has_attachments: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  last_message_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  last_message_preview: {
    type: DataTypes.TEXT,
    allowNull: true,
    ...encryptedField('last_message_preview')
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  is_archived: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  }
}, {
  tableName: 'inquiry_threads',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { fields: ['conversation_id'] },
    { fields: ['status'] },
    { fields: ['client_id'] },
    { fields: ['last_message_at'] }
  ]
});

export default InquiryThread;
