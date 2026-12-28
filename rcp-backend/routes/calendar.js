import express from 'express';
import Holiday from '../models/Holiday.js';
import WorkEntry from '../models/WorkEntry.js';
import Project from '../models/Project.js';
import { Op } from 'sequelize';
import { protect } from '../middleware/authMiddleware.js';
import User from '../models/User.js';

const router = express.Router();

// GET /api/rcp/calendar?month=&year=&userId=
router.get('/', protect, async (req, res) => {
  try {
    const { month, year, userId } = req.query;
    const now = new Date();
    const targetMonth = month ? parseInt(month) : now.getMonth() + 1;
    const targetYear = year ? parseInt(year) : now.getFullYear();

    const monthStart = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
    const lastDay = new Date(targetYear, targetMonth, 0).getDate();
    const monthEnd = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    let whereClause = { date: { [Op.between]: [monthStart, monthEnd] } };

    if (userId === 'all') {
      // Allow everyone in the small team to see all vacations
    } else {
      const targetUserId = (req.user.role !== 'admin' || !userId)
        ? req.user.id
        : parseInt(userId);
      whereClause.user_id = targetUserId;
    }

    // Wpisy godzin
    const entries = await WorkEntry.findAll({
      where: whereClause,
      include: [
        { model: Project, as: 'project', attributes: ['id', 'name', 'code', 'color'] },
        { model: User, as: 'user', attributes: ['id', 'full_name', 'username'] }
      ],
      order: [['date', 'ASC']],
    });

    // Święta
    const holidays = await Holiday.findAll({
      where: { date: { [Op.between]: [monthStart, monthEnd] } },
      order: [['date', 'ASC']],
    });

    // Grupuj wpisy per dzień
    const byDay = {};
    for (const entry of entries) {
      const dateKey = entry.date;
      if (!byDay[dateKey]) byDay[dateKey] = { date: dateKey, totalHours: 0, entries: [] };
      byDay[dateKey].entries.push({
        id: entry.id,
        workMode: entry.work_mode,
        projectName: entry.project?.name || 'Nieznany',
        projectColor: entry.project?.color || '#6366f1',
        userName: entry.user?.full_name || entry.user?.username || 'Nieznany',
        userId: entry.user_id,
        hours: parseFloat(entry.hours),
        note: entry.note,
      });
      byDay[dateKey].totalHours += parseFloat(entry.hours);
    }

    res.json({
      month: targetMonth,
      year: targetYear,
      days: Object.values(byDay),
      holidays: holidays.map(h => ({ date: h.date, name: h.name })),
    });
  } catch (error) {
    res.status(500).json({ message: 'Błąd kalendarza: ' + error.message });
  }
});

export default router;
