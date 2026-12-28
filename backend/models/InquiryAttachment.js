import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
import { encryptStringGCM, decryptStringGCM } from '../utils/encryption.js';

const InquiryAttachment = sequelize.define('InquiryAttachment', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  thread_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  message_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  original_name: {
    type: DataTypes.TEXT,
    allowNull: false,
    get() {
      return decryptStringGCM(this.getDataValue('original_name'));
    },
    set(val) {
      this.setDataValue('original_name', val === null || val === undefined ? val : encryptStringGCM(val));
    }
  },
  stored_name: {
    type: DataTypes.STRING(500),
    allowNull: false,
  },
  file_path: {
    type: DataTypes.STRING(1000),
    allowNull: false,
  },
  mime_type: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  size_bytes: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  is_encrypted: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  },
  graph_attachment_id: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  content_id: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  is_inline: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  uploaded_by_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  }
}, {
  tableName: 'inquiry_attachments',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { fields: ['thread_id'] },
    { fields: ['message_id'] }
  ]
});

export default InquiryAttachment;
