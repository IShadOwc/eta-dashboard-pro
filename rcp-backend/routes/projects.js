import express from 'express';
import Project from '../models/Project.js';
import ProjectRequest from '../models/ProjectRequest.js';
import User from '../models/User.js';
import AppNotification from '../models/AppNotification.js';
import { protect, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

// GET /api/rcp/projects
router.get('/', protect, async (req, res) => {
  try {
    const { status } = req.query;
    const where = {};
    if (status) where.status = status;
    else where.status = ['aktywny', 'zakończony']; // default - exclude wycofany for users
    
    const projects = await Project.findAll({
      where,
      order: [['name', 'ASC']],
    });
    res.json(projects);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania projektów: ' + error.message });
  }
});

// GET /api/rcp/projects/all (admin - wszystkie)
router.get('/all', protect, requireAdmin, async (req, res) => {
  try {
    const projects = await Project.findAll({ order: [['name', 'ASC']] });
    
    // Pobierz sumę godzin dla każdego projektu
    const { default: sequelize } = await import('../config/db.js');
    const { default: WorkEntry } = await import('../models/WorkEntry.js');
    
    const workEntries = await WorkEntry.findAll({
      attributes: ['project_id', [sequelize.fn('SUM', sequelize.col('hours')), 'total_hours']],
      group: ['project_id'],
      raw: true,
    });
    
    const hoursMap = {};
    workEntries.forEach(entry => {
      if (entry.project_id) {
        hoursMap[entry.project_id] = parseFloat(entry.total_hours);
      }
    });

    const projectsWithHours = projects.map(p => {
      const pJson = p.toJSON();
      pJson.total_hours = hoursMap[p.id] || 0;
      return pJson;
    });

    res.json(projectsWithHours);
  } catch (error) {
    res.status(500).json({ message: 'Błąd: ' + error.message });
  }
});

// --- PROJECT CREATION REQUESTS ---

// GET /api/rcp/projects/requests (admin: wszystkie, pracownik: własne)
router.get('/requests', protect, async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin' || req.user.is_admin;
    const where = isAdmin ? {} : { user_id: req.user.id };

    const requests = await ProjectRequest.findAll({
      where,
      include: [
        { model: User, as: 'requester', attributes: ['id', 'full_name', 'username'] },
        { model: User, as: 'reviewer', attributes: ['id', 'full_name', 'username'] },
      ],
      order: [['created_at', 'DESC']],
    });

    // Put pending ('oczekuje') first for admin convenience
    const sorted = requests.sort((a, b) => {
      if (a.status === 'oczekuje' && b.status !== 'oczekuje') return -1;
      if (a.status !== 'oczekuje' && b.status === 'oczekuje') return 1;
      return new Date(b.created_at) - new Date(a.created_at);
    });

    res.json(sorted);
  } catch (error) {
    res.status(500).json({ message: 'Błąd pobierania próśb o projekty: ' + error.message });
  }
});

// POST /api/rcp/projects/requests (każdy zalogowany pracownik)
router.post('/requests', protect, async (req, res) => {
  try {
    const { name, code, client, description, color } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Nazwa projektu jest wymagana.' });
    }

    const request = await ProjectRequest.create({
      user_id: req.user.id,
      name: name.trim(),
      code: code && code.trim() ? code.trim() : null,
      client: client && client.trim() ? client.trim() : null,
      description: description && description.trim() ? description.trim() : null,
      color: color || '#3b82f6',
      status: 'oczekuje',
    });

    const admins = await User.findAll({ where: { role: 'admin', is_active: 1 } });
    const requesterName = req.user.full_name || req.user.username;
    const notifications = admins
      .filter(a => a.id !== req.user.id)
      .map(a => ({
        user_id: a.id,
        title: 'Prośba o utworzenie projektu RCP',
        message: `${requesterName} prosi o utworzenie projektu: ${request.name}`,
        module_type: 'rcp',
        link: '/rcp/admin/projects?tab=requests',
      }));
    if (notifications.length > 0) {
      await AppNotification.bulkCreate(notifications).catch(e => console.error('Notif error', e));
    }

    const fullRequest = await ProjectRequest.findByPk(request.id, {
      include: [{ model: User, as: 'requester', attributes: ['id', 'full_name', 'username'] }],
    });

    res.status(201).json(fullRequest);
  } catch (error) {
    res.status(500).json({ message: 'Błąd wysyłania prośby o projekt: ' + error.message });
  }
});

// POST /api/rcp/projects/requests/:id/approve (admin)
router.post('/requests/:id/approve', protect, requireAdmin, async (req, res) => {
  try {
    const pr = await ProjectRequest.findByPk(req.params.id);
    if (!pr) return res.status(404).json({ message: 'Prośba nie znaleziona' });
    if (pr.status !== 'oczekuje') {
      return res.status(400).json({ message: 'Ta prośba została już rozpatrzona.' });
    }

    const name = req.body.name?.trim() || pr.name;
    const code = req.body.code !== undefined ? (req.body.code?.trim() || null) : pr.code;
    const client = req.body.client !== undefined ? (req.body.client?.trim() || null) : pr.client;
    const description = req.body.description !== undefined ? (req.body.description?.trim() || null) : pr.description;
    const color = req.body.color || pr.color || '#3b82f6';

    const project = await Project.create({
      name,
      code,
      client,
      description,
      color,
      status: 'aktywny',
    });

    await pr.update({
      status: 'zatwierdzony',
      reviewed_by: req.user.id,
      reviewed_at: new Date(),
      created_project_id: project.id,
    });

    // Notify requester
    await AppNotification.create({
      user_id: pr.user_id,
      title: 'Projekt RCP utworzony',
      message: `Twoja prośba o projekt "${project.name}" została zaakceptowana. Możesz już wpisywać na niego godziny.`,
      module_type: 'rcp',
      link: '/rcp/entries',
    }).catch(e => console.error('Notif error', e));

    // Notify other active users
    const users = await User.findAll({ where: { is_active: 1 } });
    const otherNotifications = users
      .filter(u => u.id !== req.user.id && u.id !== pr.user_id)
      .map(u => ({
        user_id: u.id,
        title: 'Nowy Projekt RCP',
        message: `Dodano nowy projekt: ${project.name}`,
        module_type: 'rcp',
        link: '/rcp/entries',
      }));
    if (otherNotifications.length > 0) {
      await AppNotification.bulkCreate(otherNotifications).catch(e => console.error('Notif error', e));
    }

    res.json({ message: 'Projekt został utworzony', project, request: pr });
  } catch (error) {
    res.status(500).json({ message: 'Błąd zatwierdzania prośby: ' + error.message });
  }
});

// POST /api/rcp/projects/requests/:id/reject (admin)
router.post('/requests/:id/reject', protect, requireAdmin, async (req, res) => {
  try {
    const pr = await ProjectRequest.findByPk(req.params.id);
    if (!pr) return res.status(404).json({ message: 'Prośba nie znaleziona' });
    if (pr.status !== 'oczekuje') {
      return res.status(400).json({ message: 'Ta prośba została już rozpatrzona.' });
    }

    const reason = req.body.reason?.trim() || null;
    await pr.update({
      status: 'odrzucony',
      reviewed_by: req.user.id,
      reviewed_at: new Date(),
      rejection_reason: reason,
    });

    await AppNotification.create({
      user_id: pr.user_id,
      title: 'Prośba o projekt RCP odrzucona',
      message: reason
        ? `Prośba o projekt "${pr.name}" została odrzucona. Powód: ${reason}`
        : `Prośba o projekt "${pr.name}" została odrzucona.`,
      module_type: 'rcp',
      link: '/rcp/entries',
    }).catch(e => console.error('Notif error', e));

    res.json({ message: 'Prośba została odrzucona', request: pr });
  } catch (error) {
    res.status(500).json({ message: 'Błąd odrzucania prośby: ' + error.message });
  }
});

// POST /api/rcp/projects (admin)
router.post('/', protect, requireAdmin, async (req, res) => {
  try {
    const { name, code, description, status, color, client } = req.body;
    const project = await Project.create({ name, code, description, status: status || 'aktywny', color, client });
    
    // Create notifications for other active users
    const users = await User.findAll({ where: { is_active: 1 } });
    const notifications = users
      .filter(u => u.id !== req.user.id)
      .map(u => ({
        user_id: u.id,
        title: 'Nowy Projekt RCP',
        message: `Dodano nowy projekt: ${project.name}`,
        module_type: 'rcp',
        link: '/rcp/dashboard'
      }));
    if (notifications.length > 0) {
      await AppNotification.bulkCreate(notifications).catch(e => console.error('Notif error', e));
    }

    res.status(201).json(project);
  } catch (error) {
    res.status(500).json({ message: 'Błąd tworzenia projektu: ' + error.message });
  }
});

// PUT /api/rcp/projects/:id (admin)
router.put('/:id', protect, requireAdmin, async (req, res) => {
  try {
    const project = await Project.findByPk(req.params.id);
    if (!project) return res.status(404).json({ message: 'Projekt nie znaleziony' });
    
    const oldStatus = project.status;
    await project.update(req.body);

    if (oldStatus !== project.status) {
      const users = await User.findAll({ where: { is_active: 1 } });
      const notifications = users
        .filter(u => u.id !== req.user.id)
        .map(u => ({
          user_id: u.id,
          title: 'Zmiana statusu projektu RCP',
          message: `Projekt "${project.name}" zmienił status z "${oldStatus}" na "${project.status}".`,
          module_type: 'rcp',
          link: '/rcp/dashboard'
        }));
      if (notifications.length > 0) {
        await AppNotification.bulkCreate(notifications).catch(e => console.error('Notif error', e));
      }
    }

    res.json(project);
  } catch (error) {
    res.status(500).json({ message: 'Błąd aktualizacji: ' + error.message });
  }
});

// DELETE /api/rcp/projects/:id (admin)
router.delete('/:id', protect, requireAdmin, async (req, res) => {
  try {
    const project = await Project.findByPk(req.params.id);
    if (!project) return res.status(404).json({ message: 'Projekt nie znaleziony' });
    const projectName = project.name;
    
    await project.destroy();

    const users = await User.findAll({ where: { is_active: 1 } });
    const notifications = users
      .filter(u => u.id !== req.user.id)
      .map(u => ({
        user_id: u.id,
        title: 'Usunięto Projekt RCP',
        message: `Projekt "${projectName}" został usunięty.`,
        module_type: 'rcp',
        link: '/rcp/dashboard'
      }));
    if (notifications.length > 0) {
      await AppNotification.bulkCreate(notifications).catch(e => console.error('Notif error', e));
    }

    res.json({ message: 'Projekt usunięty' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd usuwania projektu: ' + error.message });
  }
});

export default router;
