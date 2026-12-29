import express from 'express';
import cors from 'cors';
import { connectDB } from './config/db.js';
import logger from './utils/logger.js';
import authRoutes from './routes/auth.js';
import documentsRoutes from './routes/documents.js';
import clientsRoutes from './routes/clients.js';
import productsRoutes from './routes/products.js';
import uploadRoutes from './routes/upload.js';
import deletionImpactRoutes from './routes/deletion-impact.js';
import ordersRoutes from './routes/orders.js';
import componentsRoutes from './routes/components.js';
import notificationsRoutes from './routes/notifications.js';
import dashboardRoutes from './routes/dashboard.js';
import notesRoutes from './routes/notes.js';
import calendarEventsRoutes from './routes/calendarEvents.js';
import changelogRoutes from './routes/changelog.js';
import migrationAuditRoutes from './routes/migrationAudit.js';
import executiveRoutes from './routes/executive.js';
import { ensureExecutiveSchema } from './middleware/executiveMiddleware.js';
import path from 'path';
import bcrypt from 'bcrypt';
import { organizeAllMisplacedUploads, findPhysicalFileForDbPath } from './utils/fileStorageHelper.js';
import { securityHeadersMiddleware, buildCorsOptions } from './utils/security.js';
import { createProtectedUploadsMiddleware } from './middleware/protectedUploadsMiddleware.js';

import { Op } from 'sequelize';
import sequelize from './config/db.js';
import Component from './models/Component.js';
import ComponentSerial from './models/ComponentSerial.js';
import ComponentBatch from './models/ComponentBatch.js';
import Delivery from './models/Delivery.js';
import DeliveryItem from './models/DeliveryItem.js';
import Product from './models/Product.js';
import Order from './models/Order.js';
import ProductBOM from './models/ProductBOM.js';
import OrderBOM from './models/OrderBOM.js';
import BOMTemplate from './models/BOMTemplate.js';
import BOMTemplateItem from './models/BOMTemplateItem.js';
import Client from './models/Client.js';
import Issue from './models/Issue.js';
import IssueVisit from './models/IssueVisit.js';
import IssueAttachment from './models/IssueAttachment.js';
import Document from './models/Document.js';
import DocumentFolder from './models/DocumentFolder.js';
import DocumentVersion from './models/DocumentVersion.js';
import DocumentLog from './models/DocumentLog.js';
import DocumentComment from './models/DocumentComment.js';
import User from './models/User.js';
import TestTemplate from './models/TestTemplate.js';
import TestCaseTemplate from './models/TestCaseTemplate.js';
import TestExecution from './models/TestExecution.js';
import TestCaseExecution from './models/TestCaseExecution.js';
import TestCaseAttachment from './models/TestCaseAttachment.js';
import { syncQaModels } from './models/QaModels.js';
import { seedSowaIfNeeded } from './services/qaSeedService.js';
import AuditLog from './models/AuditLog.js';
import ClientError from './models/ClientError.js';
import SystemSetting from './models/SystemSetting.js';
import SoftwareProject from './models/SoftwareProject.js';
import SoftwareIteration from './models/SoftwareIteration.js';
import SoftwareFile from './models/SoftwareFile.js';
import SoftwareComment from './models/SoftwareComment.js';
import SoftwareLog from './models/SoftwareLog.js';
import GanttProject from './models/GanttProject.js';
import GanttTask from './models/GanttTask.js';
import GanttLink from './models/GanttLink.js';
import Cabinet from './models/Cabinet.js';
import ComponentLocation from './models/ComponentLocation.js';

import LoginHistory from './models/LoginHistory.js';
import AppNotification from './models/AppNotification.js';
import ChatMessage from './models/ChatMessage.js';
import Note from './models/Note.js';
import SharedNote from './models/SharedNote.js';
import SharedNoteRecipient from './models/SharedNoteRecipient.js';
import CalendarEvent from './models/CalendarEvent.js';
import CalendarEventRecipient from './models/CalendarEventRecipient.js';
import ChatReceipt from './models/ChatReceipt.js';
import EmailLog from './models/EmailLog.js';
import TrashItem from './models/TrashItem.js';
import InquiryThread from './models/InquiryThread.js';
import InquiryMessage from './models/InquiryMessage.js';
import InquiryAttachment from './models/InquiryAttachment.js';
import InquiryOrderLink from './models/InquiryOrderLink.js';
import InquiryDeviceTag from './models/InquiryDeviceTag.js';
import InquiryParticipant from './models/InquiryParticipant.js';
import InquiryDeviceRule from './models/InquiryDeviceRule.js';
import inquiriesRoutes from './routes/inquiries.js';
import { startInquirySyncCron } from './services/inquirySyncService.js';

// Synchronizacja modeli opcjonalnych na starcie (jeÄąâ€şli to tu, albo w startServer)
LoginHistory.sync({ alter: true }).catch(err => console.error(err));
AppNotification.sync({ alter: true }).catch(err => console.error(err));
SoftwareComment.sync({ alter: true }).catch(err => console.error(err));
ChatMessage.sync({ alter: true }).catch(err => console.error(err));
ChatReceipt.sync({ alter: true }).catch(err => console.error(err));
ComponentBatch.sync({ alter: true }).catch(err => console.error(err));
EmailLog.sync().catch(err => console.error(err));
TrashItem.sync({ alter: true }).catch(err => console.error(err));

// Migracja kolumn dokumentacji i preferencji
sequelize.query('ALTER TABLE eta_products ADD COLUMN documentation_status TEXT').catch(() => {});
sequelize.query('ALTER TABLE eta_products ADD COLUMN circuit_names TEXT').catch(() => {});
sequelize.query('ALTER TABLE eta_products MODIFY COLUMN status VARCHAR(50) NULL').catch(() => {});
sequelize.query('ALTER TABLE eta_orders ADD COLUMN documentation_status TEXT').catch(() => {});
sequelize.query('ALTER TABLE eta_orders ADD COLUMN warranty_period INT DEFAULT NULL').catch(() => {});
sequelize.query('ALTER TABLE users ADD COLUMN preferences TEXT').catch(() => {});
sequelize.query('ALTER TABLE users ADD COLUMN is_chat_enabled TINYINT(1) DEFAULT 1').catch(() => {});
sequelize.query('ALTER TABLE users ADD COLUMN failed_login_attempts INT DEFAULT 0').catch(() => {});
sequelize.query('ALTER TABLE users ADD COLUMN locked_until DATETIME DEFAULT NULL').catch(() => {});
sequelize.query('ALTER TABLE users ADD COLUMN token_version INT DEFAULT 0').catch(() => {});
sequelize.query('ALTER TABLE users ADD COLUMN two_factor_enabled TINYINT(1) DEFAULT 0').catch(() => {});
sequelize.query('ALTER TABLE users ADD COLUMN two_factor_secret VARCHAR(255) DEFAULT NULL').catch(() => {});
sequelize.query("ALTER TABLE login_history ADD COLUMN status VARCHAR(30) DEFAULT 'SUCCESS'").catch(() => {});
sequelize.query('ALTER TABLE login_history ADD COLUMN username_attempted VARCHAR(100) DEFAULT NULL').catch(() => {});
sequelize.query('ALTER TABLE software_files ADD COLUMN is_deleted TINYINT(1) DEFAULT 0').catch(() => {});
sequelize.query('ALTER TABLE software_files ADD COLUMN deleted_at DATETIME DEFAULT NULL').catch(() => {});
sequelize.query('ALTER TABLE software_iterations ADD COLUMN is_deleted TINYINT(1) DEFAULT 0').catch(() => {});
sequelize.query('ALTER TABLE software_iterations ADD COLUMN deleted_at DATETIME DEFAULT NULL').catch(() => {});
sequelize.query('ALTER TABLE clients ADD COLUMN coordinate_x DECIMAL(10,6) DEFAULT NULL').catch(() => {});
sequelize.query('ALTER TABLE clients ADD COLUMN coordinate_y DECIMAL(10,6) DEFAULT NULL').catch(() => {});

// Automatyczna synchronizacja statusów produktów i dat z powiązanych zamówień dla istniejących rekordów
async function syncExistingProductsFromOrders() {
  try {
    // 1. Uzupełnij brakujące daty odbioru, gwarancji oraz numery zamówień w produktach
    await sequelize.query(`
      UPDATE eta_products p
      JOIN eta_orders o ON p.order_id = o.id
      SET 
        p.receipt_date = COALESCE(NULLIF(p.receipt_date, '0000-00-00'), NULLIF(o.reception_date, '0000-00-00')),
        p.warranty_date = COALESCE(NULLIF(p.warranty_date, '0000-00-00'), NULLIF(o.warranty_date, '0000-00-00')),
        p.client_id = COALESCE(p.client_id, o.client_id),
        p.order_number = COALESCE(NULLIF(p.order_number, ''), o.order_number),
        p.order_item_number = COALESCE(NULLIF(p.order_item_number, ''), o.commission_number),
        p.line_number = COALESCE(NULLIF(p.line_number, ''), o.railway_line_number),
        p.kilometer = COALESCE(p.kilometer, o.kilometer)
      WHERE p.order_id IS NOT NULL;
    `);

    // 2. Zmapuj status produktów na podstawie statusu zamówienia i dat odbioru
    await sequelize.query(`
      UPDATE eta_products p
      JOIN eta_orders o ON p.order_id = o.id
      SET p.status = CASE
        WHEN (p.receipt_date IS NOT NULL AND p.receipt_date != '0000-00-00') OR (o.reception_date IS NOT NULL AND o.reception_date != '0000-00-00') THEN 'Zainstalowane'
        WHEN o.status IN ('8', 'Zakończony') THEN 'Zakończony'
        WHEN o.status IN ('6', 'Dostarczone') THEN 'Zainstalowane'
        WHEN (p.delivery_sent_date IS NOT NULL AND p.delivery_sent_date != '0000-00-00') OR o.status IN ('5', 'Wysłano') THEN 'Wysłano'
        WHEN o.status IN ('4', 'Wyprodukowany') OR p.stock > 0 THEN 'Wyprodukowany'
        WHEN o.status IN ('3', 'W trakcie realizacji') THEN 'W trakcie realizacji'
        WHEN o.status IN ('2', 'Potwierdzony') THEN 'Potwierdzony'
        WHEN o.status IN ('1', 'Otwarty') THEN 'Otwarty'
        WHEN o.status IN ('7', 'Anulowany') THEN 'Anulowany'
        ELSE COALESCE(NULLIF(o.status, ''), 'W trakcie realizacji')
      END;
    `);

    // 3. Konwersja ewentualnych starych wartości numerycznych na nazwy tekstowe
    await sequelize.query(`
      UPDATE eta_products
      SET status = CASE status
        WHEN '1' THEN 'W trakcie realizacji'
        WHEN '2' THEN 'Potwierdzony'
        WHEN '3' THEN 'W trakcie realizacji'
        WHEN '4' THEN 'Wyprodukowany'
        WHEN '5' THEN 'Wysłano'
        WHEN '6' THEN 'Dostarczone'
        WHEN '7' THEN 'Anulowany'
        WHEN '8' THEN 'Zakończony'
        ELSE status
      END
      WHERE status IN ('1', '2', '3', '4', '5', '6', '7', '8');
    `);

    // 4. Dla produktów bez zamówienia, jeśli status jest pusty:
    await sequelize.query(`
      UPDATE eta_products
      SET status = CASE
        WHEN receipt_date IS NOT NULL AND receipt_date != '0000-00-00' THEN 'Zainstalowane'
        WHEN delivery_sent_date IS NOT NULL AND delivery_sent_date != '0000-00-00' THEN 'Wysłano'
        WHEN stock > 0 THEN 'Wyprodukowany'
        ELSE 'W trakcie realizacji'
      END
      WHERE status IS NULL OR status = '' OR status = '0';
    `);

    // 5. Automatyczne uporządkowanie plików wrzuconych luzem do /uploads/ (zamówienia, produkty, usterki, soft)
    await organizeAllMisplacedUploads({
      Order,
      Product,
      IssueAttachment,
      SoftwareFile,
      SoftwareProject
    });
  } catch (err) {
    // ignoruj jeśli tabele jeszcze nie istnieją
  }
}
setTimeout(syncExistingProductsFromOrders, 3000);

// ChatMessage relations
ChatMessage.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
User.hasMany(ChatMessage, { foreignKey: 'user_id', as: 'sent_messages' });

// Shared Notes relations
SharedNote.belongsTo(User, { foreignKey: 'author_id', as: 'author' });
User.hasMany(SharedNote, { foreignKey: 'author_id', as: 'created_shared_notes' });

SharedNote.hasMany(SharedNoteRecipient, { foreignKey: 'shared_note_id', as: 'recipients', onDelete: 'CASCADE' });
SharedNoteRecipient.belongsTo(SharedNote, { foreignKey: 'shared_note_id', as: 'note' });

SharedNoteRecipient.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
User.hasMany(SharedNoteRecipient, { foreignKey: 'user_id', as: 'shared_notes_received' });

CalendarEvent.belongsTo(User, { as: 'author', foreignKey: 'created_by' });
User.hasMany(CalendarEvent, { as: 'created_events', foreignKey: 'created_by' });

CalendarEvent.hasMany(CalendarEventRecipient, { as: 'recipients', foreignKey: 'event_id', onDelete: 'CASCADE' });
CalendarEventRecipient.belongsTo(CalendarEvent, { as: 'event', foreignKey: 'event_id' });

CalendarEventRecipient.belongsTo(User, { as: 'user', foreignKey: 'user_id' });
User.hasMany(CalendarEventRecipient, { as: 'received_events', foreignKey: 'user_id' });

ChatMessage.belongsTo(User, { foreignKey: 'receiver_id', as: 'receiver' });
User.hasMany(ChatMessage, { foreignKey: 'receiver_id', as: 'received_messages' });

Component.hasMany(ComponentSerial, { foreignKey: 'component_id', as: 'serials' });
ComponentSerial.belongsTo(Component, { foreignKey: 'component_id', as: 'component' });

Component.hasMany(ComponentBatch, { foreignKey: 'component_id', as: 'batches', onDelete: 'CASCADE' });
ComponentBatch.belongsTo(Component, { foreignKey: 'component_id', as: 'component' });

Delivery.hasMany(DeliveryItem, { foreignKey: 'delivery_id', as: 'items', onDelete: 'CASCADE' });
DeliveryItem.belongsTo(Delivery, { foreignKey: 'delivery_id', as: 'delivery' });

Component.hasMany(DeliveryItem, { foreignKey: 'component_id', as: 'delivery_items' });
DeliveryItem.belongsTo(Component, { foreignKey: 'component_id', as: 'component' });

Product.hasMany(ProductBOM, { foreignKey: 'product_id', as: 'bom_items', onDelete: 'CASCADE' });
ProductBOM.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });

Component.hasMany(ProductBOM, { foreignKey: 'component_id', as: 'product_bom_items' });
ProductBOM.belongsTo(Component, { foreignKey: 'component_id', as: 'component' });

// Cabinet relationships
Cabinet.hasMany(ComponentLocation, { foreignKey: 'cabinet_id', as: 'locations', onDelete: 'CASCADE' });
ComponentLocation.belongsTo(Cabinet, { foreignKey: 'cabinet_id', as: 'cabinet' });

Component.hasMany(ComponentLocation, { foreignKey: 'component_id', as: 'locations', onDelete: 'CASCADE' });
ComponentLocation.belongsTo(Component, { foreignKey: 'component_id', as: 'component' });

ComponentLocation.hasMany(ComponentSerial, { foreignKey: 'location_id', as: 'serials' });
ComponentSerial.belongsTo(ComponentLocation, { foreignKey: 'location_id', as: 'location' });

Order.hasMany(OrderBOM, { foreignKey: 'order_id', as: 'bom_items', onDelete: 'CASCADE' });
OrderBOM.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });

Component.hasMany(OrderBOM, { foreignKey: 'component_id', as: 'order_bom_items' });
OrderBOM.belongsTo(Component, { foreignKey: 'component_id', as: 'component' });

ComponentSerial.hasMany(OrderBOM, { foreignKey: 'component_serial_id', as: 'order_usages' });
OrderBOM.belongsTo(ComponentSerial, { foreignKey: 'component_serial_id', as: 'serial' });

ComponentSerial.hasMany(ProductBOM, { foreignKey: 'component_serial_id', as: 'product_usages' });
ProductBOM.belongsTo(ComponentSerial, { foreignKey: 'component_serial_id', as: 'serial' });

BOMTemplate.hasMany(BOMTemplateItem, { foreignKey: 'template_id', as: 'items', onDelete: 'CASCADE' });
BOMTemplateItem.belongsTo(BOMTemplate, { foreignKey: 'template_id', as: 'template' });

Component.hasMany(BOMTemplateItem, { foreignKey: 'component_id', as: 'template_items' });
BOMTemplateItem.belongsTo(Component, { foreignKey: 'component_id', as: 'component' });

BOMTemplate.hasMany(BOMTemplateItem, { foreignKey: 'sub_template_id', as: 'parent_items' });
BOMTemplateItem.belongsTo(BOMTemplate, { foreignKey: 'sub_template_id', as: 'sub_template' });

BOMTemplateItem.hasMany(BOMTemplateItem, { foreignKey: 'parent_item_id', as: 'children' });
BOMTemplateItem.belongsTo(BOMTemplateItem, { foreignKey: 'parent_item_id', as: 'parent_item' });

// Product, Order and Client relationships
if (!Product.associations.order) {
  Product.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
}
if (!Order.associations.products) {
  Order.hasMany(Product, { foreignKey: 'order_id', as: 'products' });
}

if (!Product.associations.client) {
  Product.belongsTo(Client, { foreignKey: 'client_id', as: 'client' });
}
if (!Client.associations.products) {
  Client.hasMany(Product, { foreignKey: 'client_id', as: 'products' });
}

if (!Order.associations.client) {
  Order.belongsTo(Client, { foreignKey: 'client_id', as: 'client' });
}
if (!Order.associations.recipient) {
  Order.belongsTo(Client, { foreignKey: 'recipient_id', as: 'recipient' });
}
if (!Client.associations.orders) {
  Client.hasMany(Order, { foreignKey: 'client_id', as: 'orders' });
}

// Issues relationships
Product.hasMany(Issue, { foreignKey: 'product_id', as: 'issues' });
Issue.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });

Client.hasMany(Issue, { foreignKey: 'client_id', as: 'issues' });
Issue.belongsTo(Client, { foreignKey: 'client_id', as: 'client' });

Component.hasMany(Issue, { foreignKey: 'component_id', as: 'issues' });
Issue.belongsTo(Component, { foreignKey: 'component_id', as: 'component' });

Issue.belongsTo(ComponentSerial, { foreignKey: 'component_serial_id', as: 'serial' });
Issue.belongsTo(ComponentSerial, { foreignKey: 'replacement_serial_id', as: 'replacement_serial' });

Issue.hasMany(IssueVisit, { foreignKey: 'issue_id', as: 'visits', onDelete: 'CASCADE' });
IssueVisit.belongsTo(Issue, { foreignKey: 'issue_id', as: 'issue' });

Issue.hasMany(IssueAttachment, { foreignKey: 'issue_id', as: 'attachments', onDelete: 'CASCADE' });
IssueAttachment.belongsTo(Issue, { foreignKey: 'issue_id', as: 'issue' });

IssueVisit.hasMany(IssueAttachment, { foreignKey: 'visit_id', as: 'attachments', onDelete: 'SET NULL' });
IssueAttachment.belongsTo(IssueVisit, { foreignKey: 'visit_id', as: 'visit' });

// Documents relationships
DocumentFolder.hasMany(Document, { foreignKey: 'folder_id', as: 'documents', onDelete: 'SET NULL' });
Document.belongsTo(DocumentFolder, { foreignKey: 'folder_id', as: 'folder' });

DocumentFolder.hasMany(DocumentFolder, { foreignKey: 'parent_id', as: 'subfolders' });
DocumentFolder.belongsTo(DocumentFolder, { foreignKey: 'parent_id', as: 'parent' });

Document.hasMany(DocumentVersion, { foreignKey: 'document_id', as: 'versions', onDelete: 'CASCADE' });
DocumentVersion.belongsTo(Document, { foreignKey: 'document_id', as: 'document' });

Document.hasMany(DocumentLog, { foreignKey: 'document_id', as: 'logs', onDelete: 'CASCADE' });
DocumentLog.belongsTo(Document, { foreignKey: 'document_id', as: 'document' });

Document.hasMany(Document, { foreignKey: 'parent_document_id', as: 'children' });
Document.belongsTo(Document, { foreignKey: 'parent_document_id', as: 'parent' });

// Comments and replies relationships
Document.hasMany(DocumentComment, { foreignKey: 'document_id', as: 'comments', constraints: false });
DocumentComment.belongsTo(Document, { foreignKey: 'document_id', as: 'document', constraints: false });

DocumentComment.hasMany(DocumentComment, { foreignKey: 'parent_id', as: 'replies', constraints: false });
DocumentComment.belongsTo(DocumentComment, { foreignKey: 'parent_id', as: 'parent', constraints: false });

DocumentComment.belongsTo(User, { foreignKey: 'user_id', as: 'user', constraints: false });

// User relations for AppNotification
User.hasMany(AppNotification, { foreignKey: 'user_id', as: 'notifications' });
AppNotification.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasMany(Document, { foreignKey: 'reviewer_id', as: 'reviewed_documents' });
Document.belongsTo(User, { foreignKey: 'reviewer_id', as: 'reviewer' });

User.hasMany(Document, { foreignKey: 'approver_id', as: 'approved_documents' });
Document.belongsTo(User, { foreignKey: 'approver_id', as: 'approver' });

import deliveriesRoutes from './routes/deliveries.js';
import bomTemplatesRoutes from './routes/bom-templates.js';
import issuesRoutes from './routes/issues.js';
import testsRoutes from './routes/tests.js';
import serverRoutes from './routes/server.js';
import adminRoutes from './routes/admin.js';
import adminReportsRouter from './routes/adminReports.js';
import diagnosticsRoutes from './routes/diagnostics.js';
import softwareRoutes from './routes/software.js';
import ganttRoutes from './routes/gantt.js';
import searchRoutes from './routes/search.js';
import cabinetsRoutes from './routes/cabinets.js';
import chatRoutes from './routes/chat.js';
import sharedNotesRoutes from './routes/sharedNotes.js';
import { protect } from './middleware/authMiddleware.js';
import { requirePermission } from './middleware/permissionsMiddleware.js';
import { startStatsCollector } from './services/statsService.js';
import { startCronBackup } from './services/backupService.js';
import { startNotesReminderCron } from './services/notesCronService.js';
import { startTrashCron } from './services/trashService.js';
import trashRoutes from './routes/trash.js';
import { adminProtect } from './routes/admin.js';
import http from 'http';
import { initSocket, getIO } from './utils/socket.js';

// Test relationships
TestTemplate.hasMany(TestCaseTemplate, { foreignKey: 'template_id', as: 'cases', onDelete: 'CASCADE' });
TestCaseTemplate.belongsTo(TestTemplate, { foreignKey: 'template_id', as: 'template' });

TestExecution.belongsTo(TestTemplate, { foreignKey: 'template_id', as: 'template' });
TestTemplate.hasMany(TestExecution, { foreignKey: 'template_id', as: 'executions' });

TestExecution.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });
Product.hasMany(TestExecution, { foreignKey: 'product_id', as: 'test_executions' });

TestExecution.belongsTo(Document, { foreignKey: 'document_id', as: 'document' });
Document.hasMany(TestExecution, { foreignKey: 'document_id', as: 'test_executions' });

TestExecution.hasMany(TestCaseExecution, { foreignKey: 'execution_id', as: 'cases', onDelete: 'CASCADE' });
TestCaseExecution.belongsTo(TestExecution, { foreignKey: 'execution_id', as: 'execution' });

TestCaseExecution.belongsTo(TestCaseTemplate, { foreignKey: 'case_template_id', as: 'template_case' });

// ZaĂ„Ä…Ă˘â‚¬ĹˇÄ‚â€žĂ˘â‚¬Â¦czniki do przypadkĂ„â€šÄąâ€šw testowych
TestCaseExecution.hasMany(TestCaseAttachment, { foreignKey: 'execution_case_id', as: 'attachments', onDelete: 'CASCADE' });
TestCaseAttachment.belongsTo(TestCaseExecution, { foreignKey: 'execution_case_id' });

// Software Projects relationships
SoftwareProject.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
User.hasMany(SoftwareProject, { foreignKey: 'created_by' });

SoftwareProject.belongsTo(User, { foreignKey: 'verifier_id', as: 'verifier' });
SoftwareProject.belongsTo(User, { foreignKey: 'approver_id', as: 'approver' });

SoftwareProject.hasMany(SoftwareIteration, { foreignKey: 'project_id', as: 'iterations', onDelete: 'CASCADE' });
SoftwareIteration.belongsTo(SoftwareProject, { foreignKey: 'project_id', as: 'project' });

SoftwareIteration.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });

SoftwareProject.hasMany(SoftwareFile, { foreignKey: 'project_id', as: 'files', onDelete: 'CASCADE' });
SoftwareFile.belongsTo(SoftwareProject, { foreignKey: 'project_id', as: 'project' });

SoftwareIteration.hasMany(SoftwareFile, { foreignKey: 'iteration_id', as: 'files', onDelete: 'CASCADE' });
SoftwareFile.belongsTo(SoftwareIteration, { foreignKey: 'iteration_id', as: 'iteration' });

SoftwareIteration.hasMany(SoftwareComment, { foreignKey: 'iteration_id', as: 'comments', onDelete: 'CASCADE' });
SoftwareComment.belongsTo(SoftwareIteration, { foreignKey: 'iteration_id', as: 'iteration' });

SoftwareFile.belongsTo(User, { foreignKey: 'uploader_id', as: 'uploader' });

SoftwareProject.hasMany(SoftwareLog, { foreignKey: 'project_id', as: 'logs', onDelete: 'CASCADE' });
SoftwareLog.belongsTo(SoftwareProject, { foreignKey: 'project_id', as: 'project' });
SoftwareLog.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// Inquiries (Zapytania Ofertowe) relationships
InquiryThread.belongsTo(Client, { foreignKey: 'client_id', as: 'client', constraints: false });
Client.hasMany(InquiryThread, { foreignKey: 'client_id', as: 'inquiry_threads', constraints: false });

InquiryThread.hasMany(InquiryMessage, { foreignKey: 'thread_id', as: 'messages', onDelete: 'CASCADE', constraints: false });
InquiryMessage.belongsTo(InquiryThread, { foreignKey: 'thread_id', as: 'thread', constraints: false });
InquiryMessage.belongsTo(User, { foreignKey: 'sent_by_user_id', as: 'sender_user', constraints: false });

InquiryThread.hasMany(InquiryAttachment, { foreignKey: 'thread_id', as: 'attachments', onDelete: 'CASCADE', constraints: false });
InquiryAttachment.belongsTo(InquiryThread, { foreignKey: 'thread_id', as: 'thread', constraints: false });
InquiryMessage.hasMany(InquiryAttachment, { foreignKey: 'message_id', as: 'attachments', onDelete: 'CASCADE', constraints: false });
InquiryAttachment.belongsTo(InquiryMessage, { foreignKey: 'message_id', as: 'message', constraints: false });

InquiryThread.hasMany(InquiryDeviceTag, { foreignKey: 'thread_id', as: 'device_tags', onDelete: 'CASCADE', constraints: false });
InquiryDeviceTag.belongsTo(InquiryThread, { foreignKey: 'thread_id', as: 'thread', constraints: false });

InquiryThread.hasMany(InquiryParticipant, { foreignKey: 'thread_id', as: 'participants', onDelete: 'CASCADE', constraints: false });
InquiryParticipant.belongsTo(InquiryThread, { foreignKey: 'thread_id', as: 'thread', constraints: false });
InquiryParticipant.belongsTo(User, { foreignKey: 'user_id', as: 'user', constraints: false });

InquiryThread.hasMany(InquiryOrderLink, { foreignKey: 'thread_id', as: 'order_links', onDelete: 'CASCADE', constraints: false });
InquiryOrderLink.belongsTo(InquiryThread, { foreignKey: 'thread_id', as: 'thread', constraints: false });
InquiryOrderLink.belongsTo(Order, { foreignKey: 'order_id', as: 'order', constraints: false });
Order.hasMany(InquiryOrderLink, { foreignKey: 'order_id', as: 'inquiry_links', constraints: false });

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(cors(buildCorsOptions()));
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use('/uploads', protect, createProtectedUploadsMiddleware(path.join(process.cwd(), 'uploads')));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', protect, (req, res, next) => { req.url = '/users'; authRoutes(req, res, next); });
app.use('/api/documents', protect, documentsRoutes);
app.use('/api/clients', protect, clientsRoutes);
app.use('/api/products', protect, requirePermission('products'), productsRoutes);
app.use('/api/upload', protect, uploadRoutes);
app.use('/api/orders', protect, ordersRoutes);
app.use('/api/inquiries', protect, inquiriesRoutes);
app.use('/api/components', protect, requirePermission('components'), componentsRoutes);
app.use('/api/deliveries', protect, requirePermission('deliveries'), deliveriesRoutes);
app.use('/api/bom-templates', protect, bomTemplatesRoutes);
app.use('/api/issues', protect, requirePermission('issues'), issuesRoutes);
app.use('/api/tests', protect, requirePermission('tests'), testsRoutes);
app.use('/api/server', protect, serverRoutes);
app.use('/api/admin/reports', adminReportsRouter);
app.use('/api/reports', adminReportsRouter);
app.use('/api/admin/trash', protect, adminProtect, trashRoutes); // Kosz systemowy (musi być przed /api/admin)
app.use('/api/admin', protect, adminRoutes);
app.use('/api/software', protect, requirePermission('software'), softwareRoutes);
app.use('/api/gantt', protect, ganttRoutes);
app.use('/api/search', protect, searchRoutes);
app.use('/api/cabinets', protect, cabinetsRoutes);
app.use('/api/dashboard', dashboardRoutes); // Enhanced with live analytics BI model
app.use('/api/notifications', protect, notificationsRoutes);
app.use('/api/chat', protect, chatRoutes);
app.use('/api/notes', protect, notesRoutes);
app.use('/api/shared-notes', protect, sharedNotesRoutes);
app.use('/api/calendar', protect, calendarEventsRoutes);
app.use('/api/deletion-impact', protect, deletionImpactRoutes);
app.use('/api/changelog', protect, changelogRoutes);
app.use('/api/migration', migrationAuditRoutes);
app.use('/api/executive', executiveRoutes);
app.use('/api/diagnostics', diagnosticsRoutes); // Diagnostyka publiczna dla bÄąâ€šĂ„â„˘dÄ‚Ĺ‚w klienta

// Fallback reverse-proxy dla mikroserwisu ETA Baza (port 5003) na wypadek braku reguły w zewnętrznym Apache/Nginx
app.use('/api/baza', (req, res) => {
  const targetPort = Number(process.env.BAZA_BACKEND_PORT) || 5003;
  const options = {
    hostname: '127.0.0.1',
    port: targetPort,
    path: req.originalUrl,
    method: req.method,
    headers: { ...req.headers, host: `127.0.0.1:${targetPort}` }
  };

  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
    proxyRes.pipe(res);
  });

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.status(503).json({ message: 'Mikroserwis ETA Baza (port 5003) jest obecnie niedostępny.' });
    }
  });

  if (req.readable && req.method !== 'GET' && req.method !== 'HEAD' && req.headers['content-type']?.includes('multipart/form-data')) {
    req.pipe(proxyReq);
  } else if (req.body && Object.keys(req.body).length > 0) {
    const bodyStr = JSON.stringify(req.body);
    proxyReq.setHeader('Content-Type', 'application/json');
    proxyReq.setHeader('Content-Length', Buffer.byteLength(bodyStr));
    proxyReq.write(bodyStr);
    proxyReq.end();
  } else {
    proxyReq.end();
  }
});

// Publiczne śledzenie otwarć i kliknięć wiadomości e-mail
const handleEmailOpened = async (rawTrackingId) => {
  try {
    const trackingId = (rawTrackingId || '').replace(/\.png$/i, '');
    if (!trackingId) return;
    const log = await EmailLog.findOne({ where: { tracking_id: trackingId } });
    if (log && log.status !== 'FAILED') {
      if (!log.opened_at) {
        log.opened_at = new Date();
      }
      log.status = 'OPENED';
      await log.save();
      logger.info(`[Email Tracking] Wiadomość #${log.id} "${log.subject}" zarejestrowana jako ODCZYTANA (odbiorca: ${log.recipient_email})`);
    }
  } catch (err) {
    logger.error('[Email Tracking] Błąd zapisu otwarcia: ' + err.message);
  }
};

app.get(['/api/public/email-track/:trackingId.png', '/api/public/email-track/:trackingId'], async (req, res) => {
  await handleEmailOpened(req.params.trackingId);
  const pixel = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  res.writeHead(200, {
    'Content-Type': 'image/gif',
    'Content-Length': pixel.length,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0'
  });
  res.end(pixel);
});

app.get('/api/public/email-click/:trackingId', async (req, res) => {
  await handleEmailOpened(req.params.trackingId);
  const rawRedirect = String(req.query.redirect || '/');
  const appUrl = (process.env.APP_URL || 'http://192.168.2.18:8000').replace(/\/+$/, '');
  let finalUrl = `${appUrl}/`;
  if (rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')) {
    finalUrl = `${appUrl}${rawRedirect}`;
  } else if (rawRedirect.startsWith(appUrl + '/') || rawRedirect === appUrl) {
    finalUrl = rawRedirect;
  }
  res.redirect(finalUrl);
});

app.get('/', (req, res) => {
  res.send('API is running...');
});

// System version & update detection
const SERVER_START_TIME = new Date().toISOString();

app.get('/api/system/version', (req, res) => {
  res.json({
    version: '1.2.0',
    serverStartTime: SERVER_START_TIME,
    timestamp: new Date().toISOString()
  });
});

app.post('/api/system/broadcast-update', protect, adminProtect, (req, res) => {
  try {
    const io = getIO();
    if (io) {
      io.emit('system_update', {
        serverStartTime: SERVER_START_TIME,
        updatedBy: req.user?.username || 'admin',
        message: req.body?.message || 'Wdrożono aktualizację systemu',
        timestamp: new Date().toISOString()
      });
    }
    res.json({ success: true, message: 'Wysłano powiadomienie o aktualizacji do wszystkich aktywnych użytkowników.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Globalny handler błędów (np. odrzucony plik z multerFileFilter lub przekroczony rozmiar)
app.use((err, req, res, next) => {
  if (err) {
    logger.error(`[HTTP Error] ${req.method} ${req.originalUrl}: ${err.message}`);
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        message: 'Plik jest zbyt duży (przekroczono maksymalny dozwolony rozmiar).'
      });
    }
    const status = err.status || (err.message?.includes('Niedozwolony typ pliku') ? 400 : 500);
    return res.status(status).json({
      message: status === 400 ? err.message : 'Wystąpił błąd podczas przetwarzania żądania.'
    });
  }
  next();
});

const startServer = async () => {
  await connectDB();
  
  // Synchronize database to ensure new tables exist
  try {
    // Avoid alter: true on the whole DB due to max 64 keys bug in MySQL
    await SoftwareProject.sync({ alter: true });
    await SoftwareIteration.sync({ alter: true });
    await SoftwareFile.sync({ alter: true });
    await SoftwareLog.sync({ alter: true });
    await TestCaseExecution.sync({ alter: true });
    await syncQaModels()
      .then(() => seedSowaIfNeeded())
      .catch((e) => logger.warn('[QA sync/seed] ' + e.message));
    await Document.sync({ alter: true });
    await GanttProject.sync({ alter: true });
    await GanttTask.sync({ alter: true });
    await GanttLink.sync({ alter: true });
    await Cabinet.sync({ alter: true });
    await ComponentLocation.sync({ alter: true });
    await ComponentSerial.sync({ alter: true });
    await Note.sync({ alter: true });
    await SharedNote.sync({ alter: true });
    await SharedNoteRecipient.sync({ alter: true });
    await CalendarEvent.sync({ alter: true });
    await CalendarEventRecipient.sync({ alter: true });
    await EmailLog.sync({ alter: true });
    for (const m of [InquiryThread, InquiryMessage, InquiryAttachment, InquiryOrderLink, InquiryDeviceTag, InquiryParticipant, InquiryDeviceRule]) {
      await m.sync().catch((e) => logger.warn(`[Inquiries sync] ${m.name}: ${e.message}`));
    }
    try {
      await sequelize.query('ALTER TABLE document_logs ADD COLUMN file_path TEXT NULL');
    } catch (e) {}
    try {
      await sequelize.query('ALTER TABLE document_logs ADD COLUMN file_name VARCHAR(255) NULL');
    } catch (e) {}
    try {
      await sequelize.query('CREATE TABLE IF NOT EXISTS document_relations (id INT AUTO_INCREMENT PRIMARY KEY, parent_id INT NOT NULL, child_id INT NOT NULL, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, UNIQUE KEY unique_parent_child (parent_id, child_id), INDEX idx_parent (parent_id), INDEX idx_child (child_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
      await sequelize.query('INSERT IGNORE INTO document_relations (parent_id, child_id, createdAt, updatedAt) SELECT parent_document_id, id, NOW(), NOW() FROM documents WHERE parent_document_id IS NOT NULL AND parent_document_id > 0');
      await sequelize.query('ALTER TABLE documents ADD COLUMN parent_document_ids TEXT NULL');
    } catch (e) {}

    // Automatyczna migracja ewentualnych starych haseł plaintextowych na bcrypt (ISO 27001 A.8.24)
    try {
      const allUsers = await User.findAll();
      let upgradedCount = 0;
      for (const u of allUsers) {
        if (u.password_hash && !/^\$2[aby]\$\d{2}\$/.test(u.password_hash)) {
          u.password_hash = await bcrypt.hash(u.password_hash, 10);
          await u.save();
          upgradedCount++;
        }
      }
      if (upgradedCount > 0) {
        logger.success(`[Security Migration] Zaszyfrowano bcryptem ${upgradedCount} starych haseł w bazie głównej.`);
      }
    } catch (migErr) {
      logger.warn('[Security Migration Warning] ' + migErr.message);
    }

    await ensureExecutiveSchema().catch((e) => logger.warn('[Executive Schema] ' + e.message));
    logger.success('Database models synchronized successfully.');

    // Scheduler for calendar reminders
    setInterval(async () => {
      try {
        const now = new Date();
        const events = await CalendarEvent.findAll({
          where: {
            reminder_minutes: { [Op.gt]: 0 },
            reminder_sent: false
          },
          include: [{ model: CalendarEventRecipient, as: 'recipients' }]
        });

        for (const ev of events) {
          const startTime = new Date(ev.start_time);
          const diffMin = (startTime.getTime() - now.getTime()) / 60000;
          if (diffMin > 0 && diffMin <= ev.reminder_minutes) {
            // Need to send reminder
            const usersToNotify = [ev.created_by];
            if (!ev.is_private && ev.recipients) {
              ev.recipients.forEach(r => usersToNotify.push(r.user_id));
            }
            
            for (const uid of new Set(usersToNotify)) {
              await AppNotification.create({
                user_id: uid,
                title: 'Przypomnienie o wydarzeniu',
                message: `Wydarzenie "${ev.title}" zaczyna się za mniej niż ${ev.reminder_minutes} min.`,
                type: 'info',
                link: '/calendar'
              });
            }
            ev.reminder_sent = true;
            await ev.save();
          }
        }
      } catch (err) {
        logger.error('Error in reminder scheduler: ' + err.message);
      }
    }, 60000); // co minutę
  } catch (err) {
    logger.error('Error synchronizing database: ' + err.message);
  }

  const server = http.createServer(app);
  server.timeout = 1800000;
  server.requestTimeout = 1800000;
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 125000;
  initSocket(server);

  server.listen(PORT, () => {
    logger.success(`Server running on port ${PORT}`);
    startStatsCollector();
    startCronBackup();
    startNotesReminderCron();
    startTrashCron();
    startInquirySyncCron();
    logger.success('Server stats collector started');
  });
};

startServer();
