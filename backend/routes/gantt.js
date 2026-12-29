import express from 'express';
import GanttProject from '../models/GanttProject.js';
import GanttTask from '../models/GanttTask.js';
import GanttLink from '../models/GanttLink.js';
import Document from '../models/Document.js';
import User from '../models/User.js';
import { getVisibleUsersForModule } from '../utils/moduleUsersHelper.js';
import { trashGanttTask, trashGanttProject } from '../services/trashService.js';

const router = express.Router();

// GET all projects
router.get('/projects', async (req, res) => {
  try {
    const projects = await GanttProject.findAll({ order: [['created_at', 'DESC']] });
    res.json(projects);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania projektów: ' + error.message });
  }
});

// GET all tasks (for global calendar)
router.get('/all-tasks', async (req, res) => {
  try {
    const tasks = await GanttTask.findAll({
      order: [['start_date', 'ASC']]
    });
    // Możemy ewentualnie dociągnąć nazwę projektu, jeśli to potrzebne, 
    // ale na razie samo findAll wystarczy.
    res.json(tasks);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania wszystkich zadań: ' + error.message });
  }
});

// CREATE project
router.post('/projects', async (req, res) => {
  try {
    const { name, description } = req.body;
    const project = await GanttProject.create({ name, description, created_by: req.user.id });
    res.status(201).json(project);
  } catch (error) {
    res.status(500).json({ message: 'Błąd tworzenia projektu: ' + error.message });
  }
});

// DELETE project
router.delete('/projects/:id', async (req, res) => {
  try {
    await trashGanttProject(req.params.id, req.user);
    res.json({ message: 'Projekt przeniesiony do kosza' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd usuwania projektu: ' + error.message });
  }
});

// GET gantt data for project
router.get('/data/:projectId', async (req, res) => {
  try {
    const projectId = req.params.projectId;
    const tasks = await GanttTask.findAll({ where: { project_id: projectId }, order: [['sort_order', 'ASC'], ['id', 'ASC']] });
    const links = await GanttLink.findAll({ where: { project_id: projectId } });
    
    res.json({
      data: tasks.map(t => ({
        id: t.id,
        text: t.text,
        start_date: t.start_date.toISOString().replace('T', ' ').substring(0, 16),
        duration: t.duration,
        progress: t.progress,
        parent: t.parent,
        assigned_to: t.assigned_to,
        document_id: t.document_id,
        author_id: t.author_id,
        reviewer_id: t.reviewer_id,
        approver_id: t.approver_id,
        pm_id: t.pm_id,
        validator_id: t.validator_id,
        designer_id: t.designer_id,
        verificator_id: t.verificator_id,
        rqm_id: t.rqm_id,
        implementer_id: t.implementer_id,
        tester_id: t.tester_id,
        cm_id: t.cm_id,
        task_status: t.task_status || 'todo',
        status_note: t.status_note,
        type: t.type,
        color: t.color
      })),
      links: links.map(l => ({
        id: l.id,
        source: l.source,
        target: l.target,
        type: l.type
      }))
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania danych: ' + error.message });
  }
});

// POST task
router.post('/task', async (req, res) => {
  try {
    const {
      project_id, text, start_date, duration, progress, parent, assigned_to, document_id,
      author_id, reviewer_id, approver_id, pm_id,
      validator_id, designer_id, verificator_id, rqm_id, implementer_id, tester_id, cm_id,
      task_status, status_note, type, color
    } = req.body;
    const task = await GanttTask.create({
      project_id,
      text: text || 'Nowe zadanie',
      start_date: start_date || new Date(),
      duration: parseInt(duration) || 1,
      progress: parseFloat(progress) || 0,
      parent: parseInt(parent) || 0,
      assigned_to: assigned_to || '',
      document_id: document_id || null,
      author_id: author_id || null,
      reviewer_id: reviewer_id || null,
      approver_id: approver_id || null,
      pm_id: pm_id || null,
      validator_id: validator_id || null,
      designer_id: designer_id || null,
      verificator_id: verificator_id || null,
      rqm_id: rqm_id || null,
      implementer_id: implementer_id || null,
      tester_id: tester_id || null,
      cm_id: cm_id || null,
      task_status: task_status || 'todo',
      status_note: status_note || '',
      type: type || 'task',
      color: color || null
    });
    res.json({ action: "inserted", tid: task.id });
  } catch (error) {
    res.status(500).json({ action: "error", error: error.message });
  }
});

// PUT task
router.put('/task/:id', async (req, res) => {
  try {
    const {
      text, start_date, duration, progress, parent, assigned_to, document_id,
      author_id, reviewer_id, approver_id, pm_id,
      validator_id, designer_id, verificator_id, rqm_id, implementer_id, tester_id, cm_id,
      task_status, status_note, type, color
    } = req.body;
    await GanttTask.update({
      text,
      start_date,
      duration: parseInt(duration),
      progress: parseFloat(progress),
      parent: parseInt(parent),
      assigned_to,
      document_id: document_id || null,
      author_id: author_id || null,
      reviewer_id: reviewer_id || null,
      approver_id: approver_id || null,
      pm_id: pm_id || null,
      validator_id: validator_id || null,
      designer_id: designer_id || null,
      verificator_id: verificator_id || null,
      rqm_id: rqm_id || null,
      implementer_id: implementer_id || null,
      tester_id: tester_id || null,
      cm_id: cm_id || null,
      task_status: task_status || 'todo',
      status_note: status_note || '',
      type: type || 'task',
      color: color || null
    }, { where: { id: req.params.id } });
    res.json({ action: "updated" });
  } catch (error) {
    res.status(500).json({ action: "error", error: error.message });
  }
});

// DELETE task
router.delete('/task/:id', async (req, res) => {
  try {
    await trashGanttTask(req.params.id, req.user);
    res.json({ action: "deleted" });
  } catch (error) {
    res.status(500).json({ action: "error", error: error.message });
  }
});

// POST link
router.post('/link', async (req, res) => {
  try {
    const { project_id, source, target, type } = req.body;
    const link = await GanttLink.create({ project_id, source, target, type: type || '0' });
    res.json({ action: "inserted", tid: link.id });
  } catch (error) {
    res.status(500).json({ action: "error", error: error.message });
  }
});

// PUT link
router.put('/link/:id', async (req, res) => {
  try {
    const { source, target, type } = req.body;
    await GanttLink.update({ source, target, type }, { where: { id: req.params.id } });
    res.json({ action: "updated" });
  } catch (error) {
    res.status(500).json({ action: "error", error: error.message });
  }
});

// DELETE link
router.delete('/link/:id', async (req, res) => {
  try {
    await GanttLink.destroy({ where: { id: req.params.id } });
    res.json({ action: "deleted" });
  } catch (error) {
    res.status(500).json({ action: "error", error: error.message });
  }
});

// GET all users (for assignment)
router.get('/users', async (req, res) => {
  try {
    const users = await getVisibleUsersForModule('gantt');
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: 'Błąd: ' + error.message });
  }
});

// GET all documents (for association)
router.get('/documents', async (req, res) => {
  try {
    const docs = await Document.findAll({
      attributes: ['id', 'document_number', 'title', 'document_type', 'project_scope', 'status', 'current_version', 'parent_document_id'],
      include: [
        {
          model: Document,
          as: 'parent',
          attributes: ['id', 'document_number', 'title'],
          required: false
        },
        {
          model: Document,
          as: 'children',
          attributes: ['id', 'document_number', 'title'],
          required: false
        }
      ],
      order: [['document_number', 'ASC']]
    });
    res.json(docs);
  } catch (error) {
    res.status(500).json({ message: 'Błąd: ' + error.message });
  }
});

export default router;
