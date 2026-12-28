import express from 'express';
import RCPUser from '../models/User.js';
import bcrypt from 'bcrypt';
import { protect, requireAdmin } from '../middleware/authMiddleware.js';
import { syncUserToDashboard } from '../services/userSyncService.js';

const router = express.Router();

// GET /api/rcp/users (admin only)
router.get('/', protect, requireAdmin, async (req, res) => {
  try {
    const users = await RCPUser.findAll({
      attributes: { exclude: ['password_hash'] },
      order: [['full_name', 'ASC'], ['username', 'ASC']],
    });
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: 'Błąd: ' + error.message });
  }
});

// PUT /api/rcp/users/:id (admin - zmiana harmonogramu / danych)
router.put('/:id', protect, requireAdmin, async (req, res) => {
  try {
    const user = await RCPUser.findByPk(req.params.id);
    if (!user) return res.status(404).json({ message: 'Użytkownik nie znaleziony' });

    const { username, full_name, email, max_hours_per_day, holiday_hours, employment_start, is_active, password, role, permissions } = req.body;
    
    const updateData = {};
    if (username !== undefined) updateData.username = username;
    if (full_name !== undefined) updateData.full_name = full_name;
    if (email !== undefined) updateData.email = email;
    if (max_hours_per_day !== undefined) updateData.max_hours_per_day = max_hours_per_day;
    if (holiday_hours !== undefined) updateData.holiday_hours = holiday_hours;
    if (employment_start !== undefined) updateData.employment_start = employment_start;
    if (is_active !== undefined) updateData.is_active = is_active;
    if (role !== undefined) updateData.role = role;
    if (permissions !== undefined) updateData.permissions = permissions;
    if (password) updateData.password_hash = await bcrypt.hash(password, 10);

    await user.update(updateData);

    // Sync do Dashboard
    try {
      await syncUserToDashboard({
        username: user.username,
        password_hash: user.password_hash,
        full_name: user.full_name,
        email: user.email,
        preferences: user.preferences,
        role: user.role
      });
    } catch (err) {}

    const updated = await RCPUser.findByPk(user.id, { attributes: { exclude: ['password_hash'] } });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: 'Błąd aktualizacji: ' + error.message });
  }
});

// POST /api/rcp/users (admin - dodaj użytkownika)
router.post('/', protect, requireAdmin, async (req, res) => {
  try {
    const { username, full_name, email, password, role, max_hours_per_day, holiday_hours, permissions } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ message: 'Wymagane: username, password' });
    }

    const existing = await RCPUser.findOne({ where: { username } });
    if (existing) return res.status(400).json({ message: 'Użytkownik już istnieje' });

    const hash = await bcrypt.hash(password, 10);
    const user = await RCPUser.create({
      username, full_name, email,
      password_hash: hash,
      role: role || 'user',
      permissions: permissions || {},
      max_hours_per_day: max_hours_per_day || 8,
      holiday_hours: holiday_hours || 0,
    });

    // Sync do Dashboard
    try {
      await syncUserToDashboard({
        username: user.username,
        password_hash: hash,
        full_name: user.full_name,
        email: user.email,
        preferences: {},
        role: user.role
      });
    } catch (err) {}

    const newUser = await RCPUser.findByPk(user.id, { attributes: { exclude: ['password_hash'] } });
    res.status(201).json(newUser);
  } catch (error) {
    res.status(500).json({ message: 'Błąd tworzenia użytkownika: ' + error.message });
  }
});

// DELETE /api/rcp/users/:id (admin - usuń użytkownika)
router.delete('/:id', protect, requireAdmin, async (req, res) => {
  try {
    const user = await RCPUser.findByPk(req.params.id);
    if (!user) return res.status(404).json({ message: 'Użytkownik nie znaleziony' });
    await user.destroy();
    res.json({ message: 'Usunięto użytkownika' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd usuwania użytkownika: ' + error.message });
  }
});

// GET /api/rcp/users/me/schedule (aktualny user - swój harmonogram)
router.get('/me/schedule', protect, async (req, res) => {
  try {
    const user = await RCPUser.findByPk(req.user.id, {
      attributes: ['id', 'username', 'full_name', 'max_hours_per_day', 'holiday_hours', 'employment_start']
    });
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: 'Błąd: ' + error.message });
  }
});

export default router;
