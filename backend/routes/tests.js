import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { multerFileFilter } from '../utils/security.js';
import TestTemplate from '../models/TestTemplate.js';
import TestCaseTemplate from '../models/TestCaseTemplate.js';
import TestExecution from '../models/TestExecution.js';
import TestCaseExecution from '../models/TestCaseExecution.js';
import TestCaseAttachment from '../models/TestCaseAttachment.js';
import Product from '../models/Product.js';
import Issue from '../models/Issue.js';
import User from '../models/User.js';
import { protect } from '../middleware/authMiddleware.js';
import { sendEmail } from '../utils/mailer.js';
import { generateIssueNumber } from './issues.js';
import qaRoutes from './qa.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Nowy moduł QA (przebieg testów, rejestr defektów, wersje PLC, raport .docx)
router.use('/qa', qaRoutes);

const TESTS_UPLOADS_DIR = path.resolve(__dirname, '../uploads/tests');
if (!fs.existsSync(TESTS_UPLOADS_DIR)) {
  fs.mkdirSync(TESTS_UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, TESTS_UPLOADS_DIR);
  },
  filename(req, file, cb) {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1E6)}`;
    const ext = path.extname(file.originalname);
    const baseName = path.basename(file.originalname, ext).replace(/\s+/g, '_');
    cb(null, `${uniqueSuffix}-${baseName}${ext}`);
  }
});
const upload = multer({ storage, fileFilter: multerFileFilter, limits: { fileSize: 100 * 1024 * 1024 } });


// ========================
// TEMPLATES
// ========================

// Get all templates
router.get('/templates', protect, async (req, res) => {
  try {
    const templates = await TestTemplate.findAll({
      include: [{ model: TestCaseTemplate, as: 'cases' }],
      order: [['createdAt', 'DESC']]
    });
    res.json(templates);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Create a template
router.post('/templates', protect, async (req, res) => {
  try {
    const { name, description, target_type, target_value, cases } = req.body;
    
    const template = await TestTemplate.create({
      name,
      description,
      target_type,
      target_value,
      created_by: req.user.full_name || req.user.username
    });

    if (cases && cases.length > 0) {
      const casesToCreate = cases.map((c, index) => ({
        template_id: template.id,
        title: c.title,
        description: c.description,
        expected_result: c.expected_result,
        order_index: index
      }));
      await TestCaseTemplate.bulkCreate(casesToCreate);
    }

    const createdTemplate = await TestTemplate.findByPk(template.id, {
      include: [{ model: TestCaseTemplate, as: 'cases' }]
    });

    res.status(201).json(createdTemplate);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete template
router.delete('/templates/:id', protect, async (req, res) => {
  try {
    const template = await TestTemplate.findByPk(req.params.id);
    if (!template) {
      return res.status(404).json({ message: 'Template not found' });
    }

    // 1. Delete associated case templates
    await TestCaseTemplate.destroy({ where: { template_id: template.id } });

    // 2. Unlink executions that reference this template (template_id is nullable)
    await TestExecution.update({ template_id: null }, { where: { template_id: template.id } });

    // 3. Destroy the template
    await template.destroy();
    res.json({ message: 'Template removed' });
  } catch (error) {
    console.error('Error deleting template:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Update template
router.put('/templates/:id', protect, async (req, res) => {
  try {
    const { name, description, target_type, target_value, cases } = req.body;
    const template = await TestTemplate.findByPk(req.params.id);
    if (!template) {
      return res.status(404).json({ message: 'Template not found' });
    }
    
    if (name !== undefined) template.name = name;
    if (description !== undefined) template.description = description;
    if (target_type !== undefined) template.target_type = target_type;
    if (target_value !== undefined) template.target_value = target_value;
    
    await template.save();

    if (cases && Array.isArray(cases)) {
      await TestCaseTemplate.destroy({ where: { template_id: template.id } });
      const casesToCreate = cases.map((c, index) => ({
        template_id: template.id,
        title: c.title,
        description: c.description || '',
        expected_result: c.expected_result || '',
        order_index: index
      }));
      await TestCaseTemplate.bulkCreate(casesToCreate);
    }

    const updated = await TestTemplate.findByPk(template.id, {
      include: [{ model: TestCaseTemplate, as: 'cases' }]
    });

    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// ========================
// EXECUTIONS
// ========================

// Get history
router.get('/executions', protect, async (req, res) => {
  try {
    const executions = await TestExecution.findAll({
      include: [
        { model: Product, as: 'product', attributes: ['id', 'name', 'serial_number', 'marker'] },
        { model: TestTemplate, as: 'template', attributes: ['id', 'name', 'target_type'] },
        { 
          model: TestCaseExecution, 
          as: 'cases',
          include: [{ model: TestCaseAttachment, as: 'attachments' }]
        }
      ],
      order: [['createdAt', 'DESC']]
    });
    res.json(executions);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get single execution
router.get('/executions/:id', protect, async (req, res) => {
  try {
    const execution = await TestExecution.findByPk(req.params.id, {
      include: [
        { model: Product, as: 'product' },
        { model: TestTemplate, as: 'template' },
        { 
          model: TestCaseExecution, 
          as: 'cases',
          include: [{ model: TestCaseAttachment, as: 'attachments' }]
        }
      ]
    });
    if (!execution) return res.status(404).json({ message: 'Execution not found' });
    
    // Sort cases by order_index
    if (execution.cases) {
      execution.cases.sort((a, b) => a.order_index - b.order_index);
    }
    
    res.json(execution);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Start new execution
router.post('/executions', protect, async (req, res) => {
  try {
    const { product_id, template_id, name } = req.body;
    
    const product = await Product.findByPk(product_id);
    if (!product) return res.status(404).json({ message: 'Product not found' });
    
    const template = await TestTemplate.findByPk(template_id, {
      include: [{ model: TestCaseTemplate, as: 'cases' }]
    });
    if (!template) return res.status(404).json({ message: 'Template not found' });

    const execution = await TestExecution.create({
      name,
      product_id,
      template_id,
      started_by: req.user.full_name || req.user.username,
      status: 'W TRAKCIE'
    });

    if (template.cases && template.cases.length > 0) {
      const casesToCreate = template.cases.map(c => ({
        execution_id: execution.id,
        case_template_id: c.id,
        title: c.title,
        description: c.description,
        expected_result: c.expected_result,
        order_index: c.order_index
      }));
      await TestCaseExecution.bulkCreate(casesToCreate);
    }

    res.status(201).json(execution);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.put('/executions/:id/cases/:caseId', protect, async (req, res) => {
  try {
    const { status, notes, assigned_to, is_fixed, tester_notes } = req.body;
    
    const testCase = await TestCaseExecution.findOne({
      where: { id: req.params.caseId, execution_id: req.params.id }
    });
    
    if (!testCase) return res.status(404).json({ message: 'Test case not found' });
    
    if (status !== undefined) testCase.status = status;
    if (notes !== undefined) testCase.notes = notes;
    if (assigned_to !== undefined) testCase.assigned_to = assigned_to || null;
    if (is_fixed !== undefined) testCase.is_fixed = is_fixed;
    if (tester_notes !== undefined) testCase.tester_notes = tester_notes;
    
    testCase.tested_by = req.user.full_name || req.user.username;
    
    await testCase.save();
    
    // Check if all cases are done to potentially auto-complete
    const allCases = await TestCaseExecution.findAll({ where: { execution_id: req.params.id } });
    const allDone = allCases.every(c => c.status !== 'PENDING');
    
    if (allDone) {
      const execution = await TestExecution.findByPk(req.params.id);
      if (execution.status === 'W TRAKCIE') {
        const hasFailed = allCases.some(c => c.status === 'FAILED' || c.status === 'ERROR');
        execution.status = hasFailed ? 'ZAKOŃCZONY BŁĘDEM' : 'ZAKOŃCZONY';
        execution.completed_at = new Date();
        await execution.save();
      }
    }
    
    res.json(testCase);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Finish execution manually (if needed)
router.put('/executions/:id/finish', protect, async (req, res) => {
  try {
    const { status, document_id, notes } = req.body;
    const execution = await TestExecution.findByPk(req.params.id);
    if (!execution) return res.status(404).json({ message: 'Execution not found' });
    
    execution.status = status || 'ZAKOŃCZONY';
    execution.completed_at = new Date();
    if (document_id) execution.document_id = document_id;
    if (notes) execution.notes = notes;
    
    await execution.save();
    
    res.json(execution);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update execution (status, notes, product_id)
router.put('/executions/:id', protect, async (req, res) => {
  try {
    const { status, notes, product_id } = req.body;
    const execution = await TestExecution.findByPk(req.params.id);
    if (!execution) return res.status(404).json({ message: 'Execution not found' });
    
    if (status !== undefined) execution.status = status;
    if (notes !== undefined) execution.notes = notes;
    if (product_id !== undefined) execution.product_id = product_id;
    await execution.save();
    
    res.json(execution);
  } catch (error) {
    console.error('Error updating execution:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Delete execution
router.delete('/executions/:id', protect, async (req, res) => {
  try {
    const execution = await TestExecution.findByPk(req.params.id);
    if (!execution) return res.status(404).json({ message: 'Execution not found' });

    // 1. Find all case executions for this test
    const cases = await TestCaseExecution.findAll({ where: { execution_id: req.params.id } });
    if (cases && cases.length > 0) {
      const caseIds = cases.map(c => c.id);
      
      // 2. Find and delete physical attachment files from disk
      const attachments = await TestCaseAttachment.findAll({ where: { execution_case_id: caseIds } });
      for (const att of attachments) {
        if (att.file_path) {
          const fullPath = path.resolve(__dirname, '..', att.file_path.replace(/^\//, ''));
          if (fs.existsSync(fullPath)) {
            try { fs.unlinkSync(fullPath); } catch (e) {}
          }
        }
      }
      
      // 3. Delete attachments in DB
      await TestCaseAttachment.destroy({ where: { execution_case_id: caseIds } });
      
      // 4. Delete case executions
      await TestCaseExecution.destroy({ where: { execution_id: req.params.id } });
    }

    // 5. Delete the execution record
    await execution.destroy();
    res.json({ message: 'Execution removed' });
  } catch (error) {
    console.error('Error deleting execution:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Upload attachment to a test case
router.post('/executions/:id/cases/:caseId/attachments', protect, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file provided' });

    const attachment = await TestCaseAttachment.create({
      execution_case_id: req.params.caseId,
      file_name: req.file.originalname,
      file_path: req.file.filename,
      uploaded_by: req.user.full_name || req.user.username
    });

    res.status(201).json(attachment);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete attachment
router.delete('/executions/:id/cases/:caseId/attachments/:attachmentId', protect, async (req, res) => {
  try {
    const attachment = await TestCaseAttachment.findOne({
      where: { id: req.params.attachmentId, execution_case_id: req.params.caseId }
    });

    if (!attachment) return res.status(404).json({ message: 'Attachment not found' });

    // Remove file from disk
    const filePath = path.join(TESTS_UPLOADS_DIR, attachment.file_path);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await attachment.destroy();
    res.json({ message: 'Attachment deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Download attachment
router.get('/executions/:id/cases/:caseId/attachments/:attachmentId/download', async (req, res) => {
  try {
    const attachment = await TestCaseAttachment.findOne({
      where: { id: req.params.attachmentId, execution_case_id: req.params.caseId }
    });

    if (!attachment) return res.status(404).json({ message: 'Attachment not found' });

    const filePath = path.join(TESTS_UPLOADS_DIR, attachment.file_path);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'File not found on disk' });
    }

    res.download(filePath, attachment.file_name);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Create Issue from a test case
router.post('/executions/:id/cases/:caseId/issue', protect, async (req, res) => {
  try {
    const { assigned_to, description } = req.body;
    
    const execution = await TestExecution.findByPk(req.params.id, {
      include: [{ model: Product, as: 'product' }]
    });
    
    if (!execution) return res.status(404).json({ message: 'Execution not found' });
    
    const testCase = await TestCaseExecution.findOne({
      where: { id: req.params.caseId, execution_id: req.params.id }
    });
    
    if (!testCase) return res.status(404).json({ message: 'Test case not found' });

    const issueNumber = await generateIssueNumber();
    const issueDescription = `Zgłoszenie z testu weryfikacyjnego: ${testCase.title}\n\nOczekiwany wynik: ${testCase.expected_result || 'Brak'}\n\nUwagi zgłaszającego: ${description || 'Brak'}`;

    const newIssue = await Issue.create({
      issue_number: issueNumber,
      product_id: execution.product_id,
      description: issueDescription,
      reported_by: req.user.full_name || req.user.username,
      assigned_to: assigned_to || null,
      status: 'Nowe zgłoszenie',
      priority: 'Wysoki'
    });

    // Send email notification if assigned_to is provided
    if (assigned_to) {
      const assignedUser = await User.findOne({ where: { username: assigned_to } });
      // Construct email, default to username@etagliwice.pl if no email column exists or if it lacks @
      let emailAddress = assignedUser?.email;
      if (!emailAddress && assigned_to.includes('@')) emailAddress = assigned_to;
      if (!emailAddress && !assigned_to.includes('@')) emailAddress = `${assigned_to}@etagliwice.pl`;

      if (emailAddress) {
        const subject = `Nowa Usterka z Testu: ${execution.product?.name}`;
        const html = `
          <h2>Zgłoszenie Usterki - Dashboard ETA</h2>
          <p>Witaj,</p>
          <p>Użytkownik <b>${req.user.full_name || req.user.username}</b> zgłosił usterkę z poziomu testu weryfikacyjnego i przypisał ją do Ciebie.</p>
          <br/>
          <table border="1" cellpadding="8" cellspacing="0" style="border-collapse: collapse;">
            <tr><th>Testowany Produkt</th><td>${execution.product?.name} (SN: ${execution.product?.serial_number || '-'})</td></tr>
            <tr><th>Krok testowy</th><td>${testCase.title}</td></tr>
            <tr><th>Zgłaszający</th><td>${req.user.full_name || req.user.username}</td></tr>
          </table>
          <br/>
          <h3>Opis usterki:</h3>
          <p>${description || 'Brak dodatkowego opisu'}</p>
          <p><a href="${process.env.APP_URL || 'http://192.168.2.18:8000'}/issues">Przejdź do systemu Dashboard ETA</a></p>
        `;
        // Nie blokujemy odpowiedzi API wysyłaniem maila
        sendEmail(emailAddress, subject, html).catch(err => console.error('Błąd wysyłki asynchronicznego maila:', err));
      }
    }

    res.status(201).json(newIssue);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
