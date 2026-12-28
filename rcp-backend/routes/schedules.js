import express from 'express';
import { protect as authenticateRCP, requireAdmin as authorizeAdmin } from '../middleware/authMiddleware.js';
import User from '../models/User.js';
import EmployeeSchedule from '../models/EmployeeSchedule.js';
import EmployeeScheduleOverride from '../models/EmployeeScheduleOverride.js';
import { Op } from 'sequelize';

const router = express.Router();

// Get schedule for a specific user and week
router.get('/:userId', authenticateRCP, async (req, res) => {
  try {
    const { userId } = req.params;
    const { week_start } = req.query; // YYYY-MM-DD (Monday)

    // Verify permissions: user can view own, admin can view all
    if (req.user.id !== parseInt(userId) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Brak dostępu' });
    }

    const user = await User.findByPk(userId);
    if (!user) return res.status(404).json({ error: 'Nie znaleziono użytkownika' });

    let userPrefs = user.preferences;
    if (typeof userPrefs === 'string') {
      try { userPrefs = JSON.parse(userPrefs); } catch (e) { userPrefs = {}; }
    }

    // 1. Get base schedule
    const baseSchedule = await EmployeeSchedule.findAll({
      where: { user_id: userId },
      order: [['day_of_week', 'ASC']]
    });

    let overrides = [];
    if (week_start) {
      overrides = await EmployeeScheduleOverride.findAll({
        where: { user_id: userId, week_start }
      });
    }

    const defaultDayHours = user.max_hours_per_day ? parseFloat(user.max_hours_per_day) : 8.0;

    // Build effective schedule
    const schedule = [];
    for (let i = 1; i <= 7; i++) {
      const override = overrides.find(o => o.day_of_week === i);
      if (override) {
        schedule.push({ 
          day_of_week: i, 
          hours: parseFloat(override.hours), 
          is_remote: !!override.is_remote,
          location: override.location || (override.is_remote ? 'Zdalna' : 'Gliwice'),
          type: 'override' 
        });
      } else {
        const base = baseSchedule.find(b => b.day_of_week === i);
        if (base) {
          schedule.push({ 
            day_of_week: i, 
            hours: parseFloat(base.hours), 
            is_remote: !!base.is_remote,
            location: base.location || (base.is_remote ? 'Zdalna' : 'Gliwice'),
            type: 'base' 
          });
        } else {
          schedule.push({ 
            day_of_week: i, 
            hours: i <= 5 ? defaultDayHours : 0, 
            is_remote: false,
            location: 'Gliwice',
            type: 'default' 
          });
        }
      }
    }

    res.json({
      user: {
        id: user.id,
        full_name: user.full_name,
        username: user.username,
        email: user.email,
        role: user.role,
        max_hours_per_day: defaultDayHours,
        preferences: userPrefs || {}
      },
      hasOverride: overrides.length > 0,
      baseSchedule: baseSchedule.map(b => ({ 
        day_of_week: b.day_of_week, 
        hours: parseFloat(b.hours),
        is_remote: !!b.is_remote,
        location: b.location || (b.is_remote ? 'Zdalna' : 'Gliwice')
      })),
      overrides: overrides.map(o => ({ 
        day_of_week: o.day_of_week, 
        hours: parseFloat(o.hours),
        is_remote: !!o.is_remote,
        location: o.location || (o.is_remote ? 'Zdalna' : 'Gliwice')
      })),
      effectiveSchedule: schedule
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Błąd pobierania harmonogramu' });
  }
});

// Update base schedule (Admin or user editing own schedule)
router.post('/:userId/base', authenticateRCP, async (req, res) => {
  try {
    const { userId } = req.params;
    if (req.user.id !== parseInt(userId) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Brak uprawnień do edycji tego harmonogramu' });
    }

    const { schedule } = req.body; // Array of {day_of_week: 1-7, hours: number, is_remote?: boolean, location?: string}

    await EmployeeSchedule.destroy({ where: { user_id: userId } });
    
    const newSchedule = schedule.map(s => {
      const isRemote = !!s.is_remote;
      const loc = isRemote ? 'Zdalna' : (s.location && s.location.trim() ? s.location.trim() : 'Gliwice');
      return {
        user_id: userId,
        day_of_week: s.day_of_week,
        hours: parseFloat(s.hours) || 0,
        is_remote: isRemote,
        location: loc
      };
    });

    await EmployeeSchedule.bulkCreate(newSchedule);

    res.json({ message: 'Zaktualizowano podstawowy harmonogram' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Błąd podczas zapisywania harmonogramu' });
  }
});

// Update schedule override for a specific week (Admin or user editing own schedule)
router.post('/:userId/override', authenticateRCP, async (req, res) => {
  try {
    const { userId } = req.params;
    if (req.user.id !== parseInt(userId) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Brak uprawnień do edycji tego harmonogramu' });
    }

    const { week_start, schedule } = req.body; // Array of {day_of_week: 1-7, hours: number, is_remote?: boolean, location?: string}

    await EmployeeScheduleOverride.destroy({ 
      where: { user_id: userId, week_start } 
    });
    
    const newOverrides = schedule.map(s => {
      const isRemote = !!s.is_remote;
      const loc = isRemote ? 'Zdalna' : (s.location && s.location.trim() ? s.location.trim() : 'Gliwice');
      return {
        user_id: userId,
        week_start,
        day_of_week: s.day_of_week,
        hours: parseFloat(s.hours) || 0,
        is_remote: isRemote,
        location: loc
      };
    });

    await EmployeeScheduleOverride.bulkCreate(newOverrides);

    res.json({ message: 'Zaktualizowano nadpisanie harmonogramu' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Błąd podczas zapisywania nadpisania' });
  }
});

// Remove override for a week (Admin or user editing own schedule)
router.delete('/:userId/override', authenticateRCP, async (req, res) => {
  try {
    const { userId } = req.params;
    if (req.user.id !== parseInt(userId) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Brak uprawnień do usunięcia tego nadpisania' });
    }

    const { week_start } = req.query;

    await EmployeeScheduleOverride.destroy({ 
      where: { user_id: userId, week_start } 
    });

    res.json({ message: 'Usunięto nadpisanie harmonogramu' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Błąd podczas usuwania nadpisania' });
  }
});

export default router;
