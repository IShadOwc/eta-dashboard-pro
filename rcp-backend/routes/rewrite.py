import os

content = """import express from 'express';
import { Op, fn, col, literal } from 'sequelize';
import ExcelJS from 'exceljs';
import sequelize from '../config/db.js';
import WorkEntry from '../models/WorkEntry.js';
import Project from '../models/Project.js';
import RCPUser from '../models/User.js';
import Holiday from '../models/Holiday.js';
import { protect, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

// GET /api/rcp/reports/summary?userId=&month=&year=
// Dashboard KPI dla zalogowanego usera (lub admin widzi każdego)
router.get('/summary', protect, async (req, res) => {
  try {
    const { userId, month, year } = req.query;
    const targetUserId = (req.user.role !== 'admin' || !userId)
      ? req.user.id
      : parseInt(userId);

    const now = new Date();
    const targetMonth = month ? parseInt(month) : now.getMonth() + 1;
    const targetYear = year ? parseInt(year) : now.getFullYear();

    // Zakres miesiąca
    const monthStart = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
    const lastDay = new Date(targetYear, targetMonth, 0).getDate();
    const monthEnd = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${lastDay}`;

    // Bieżący tydzień (pon-nd)
    const today = new Date();
    const dow = today.getDay() === 0 ? 6 : today.getDay() - 1;
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - dow);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    const weekStartStr = weekStart.toISOString().split('T')[0];
    const weekEndStr = weekEnd.toISOString().split('T')[0];

    // Godziny w tym tygodniu
    const weekHours = await WorkEntry.sum('hours', {
      where: { user_id: targetUserId, date: { [Op.between]: [weekStartStr, weekEndStr] } }
    }) || 0;

    // Godziny w tym miesiącu
    const monthHours = await WorkEntry.sum('hours', {
      where: { user_id: targetUserId, date: { [Op.between]: [monthStart, monthEnd] } }
    }) || 0;

    const byProject = await WorkEntry.findAll({
      attributes: ['project_id', 'work_mode', [fn('SUM', col('hours')), 'total_hours']],
      where: { user_id: targetUserId, date: { [Op.between]: [monthStart, monthEnd] } },
      include: [{ model: Project, as: 'project', attributes: ['id', 'name', 'code', 'color'] }],
      group: ['project_id', 'work_mode', 'project.id'],
      order: [[literal('total_hours'), 'DESC']],
    });

    // Godziny per dzień w tym miesiącu (dla wykresu liniowego)
    const byDay = await WorkEntry.findAll({
      attributes: ['date', [fn('SUM', col('hours')), 'total_hours']],
      where: { user_id: targetUserId, date: { [Op.between]: [monthStart, monthEnd] } },
      group: ['date'],
      order: [['date', 'ASC']],
    });

    // Plan godzin (dni robocze w miesiącu * max_hours_per_day)
    const user = await RCPUser.findByPk(targetUserId);
    const holidays = await Holiday.findAll({
      where: { date: { [Op.between]: [monthStart, monthEnd] } }
    });
    
    const holidayDates = new Set(holidays.map(h => h.date));
    let workDays = 0;
    for (let d = new Date(monthStart); d <= new Date(monthEnd); d.setDate(d.getDate() + 1)) {
      const day = d.getDay();
      const dateStr = d.toISOString().split('T')[0];
      if (day !== 0 && day !== 6 && !holidayDates.has(dateStr)) workDays++;
    }
    const plannedHours = workDays * (user?.max_hours_per_day || 8);

    res.json({
      weekHours: parseFloat(weekHours.toFixed(2)),
      weekPlanned: 5 * (user?.max_hours_per_day || 8),
      monthHours: parseFloat(monthHours.toFixed(2)),
      monthPlanned: plannedHours,
      workDays,
      byProject: byProject.map(e => {
        let name = e.project?.name;
        let color = e.project?.color;
        if (!name) {
          if (e.work_mode === 'urlop') { name = 'Urlop'; color = '#10b981'; }
          else if (e.work_mode === 'L4') { name = 'L4'; color = '#ef4444'; }
          else if (e.work_mode === 'opieka') { name = 'Opieka'; color = '#f59e0b'; }
          else if (e.work_mode === 'wyłączony') { name = 'Wyłączony'; color = '#6b7280'; }
          else { name = 'Nieznany'; color = null; }
        }
        return {
          projectId: e.project_id || e.work_mode,
          projectName: name,
          projectColor: color,
          hours: parseFloat(e.dataValues.total_hours),
        };
      }),
      byDay: byDay.map(e => ({
        date: e.date,
        hours: parseFloat(e.dataValues.total_hours),
      })),
      month: targetMonth,
      year: targetYear,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Błąd raportu: ' + error.message });
  }
});

// GET /api/rcp/reports/monthly?month=&year= (admin - wszyscy pracownicy)
router.get('/monthly', protect, requireAdmin, async (req, res) => {
  try {
    const { month, year } = req.query;
    const now = new Date();
    const targetMonth = month ? parseInt(month) : now.getMonth() + 1;
    const targetYear = year ? parseInt(year) : now.getFullYear();

    const monthStart = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
    const lastDay = new Date(targetYear, targetMonth, 0).getDate();
    const monthEnd = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${lastDay}`;

    // Wszyscy aktywni pracownicy
    const users = await RCPUser.findAll({
      where: { is_active: 1 },
      attributes: { exclude: ['password_hash'] },
      order: [['full_name', 'ASC'], ['username', 'ASC']],
    });

    // Godziny per user per projekt
    const entries = await WorkEntry.findAll({
      attributes: ['user_id', 'project_id', 'work_mode', [fn('SUM', col('hours')), 'total_hours']],
      where: { date: { [Op.between]: [monthStart, monthEnd] } },
      include: [{ model: Project, as: 'project', attributes: ['id', 'name', 'code', 'color'] }],
      group: ['user_id', 'project_id', 'work_mode', 'project.id'],
    });

    // Święta w miesiącu
    const holidays = await Holiday.findAll({
      where: { date: { [Op.between]: [monthStart, monthEnd] } }
    });
    const holidayDates = new Set(holidays.map(h => h.date));
    
    let workDays = 0;
    for (let d = new Date(monthStart); d <= new Date(monthEnd); d.setDate(d.getDate() + 1)) {
      const day = d.getDay();
      const dateStr = d.toISOString().split('T')[0];
      if (day !== 0 && day !== 6 && !holidayDates.has(dateStr)) workDays++;
    }

    // Buduj odpowiedź per user
    const result = users.map(user => {
      const userEntries = entries.filter(e => e.user_id === user.id);
      const totalHours = userEntries.reduce((sum, e) => sum + parseFloat(e.dataValues.total_hours), 0);
      const plannedHours = workDays * (user.max_hours_per_day || 8);
      
      return {
        userId: user.id,
        username: user.username,
        fullName: user.full_name || user.username,
        email: user.email,
        totalHours: parseFloat(totalHours.toFixed(2)),
        plannedHours,
        difference: parseFloat((totalHours - plannedHours).toFixed(2)),
          byProject: userEntries.map(e => {
          let name = e.project?.name;
          let color = e.project?.color;
          if (!name) {
            if (e.work_mode === 'urlop') { name = 'Urlop'; color = '#10b981'; }
            else if (e.work_mode === 'L4') { name = 'L4'; color = '#ef4444'; }
            else if (e.work_mode === 'opieka') { name = 'Opieka'; color = '#f59e0b'; }
            else if (e.work_mode === 'wyłączony') { name = 'Wyłączony'; color = '#6b7280'; }
            else { name = 'Nieznany'; color = null; }
          }
          return {
            projectId: e.project_id || e.work_mode,
            projectName: name,
            projectColor: color,
            hours: parseFloat(e.dataValues.total_hours),
          };
        }),
      };
    });

    res.json({
      month: targetMonth,
      year: targetYear,
      workDays,
      users: result,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Błąd raportu miesięcznego: ' + error.message });
  }
});

// GET /api/rcp/reports/worker/:id?startDate=&endDate= (szczegółowy raport pracownika)
router.get('/worker/:id', protect, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    
    // User może widzieć tylko swój raport, admin wszystkich
    if (req.user.role !== 'admin' && req.user.id !== targetId) {
      return res.status(403).json({ message: 'Brak uprawnień' });
    }

    const { startDate, endDate, year } = req.query;
    const targetYear = year ? parseInt(year) : new Date().getFullYear();
    const yearStart = startDate || `${targetYear}-01-01`;
    const yearEnd = endDate || `${targetYear}-12-31`;

    const user = await RCPUser.findByPk(targetId, {
      attributes: { exclude: ['password_hash'] }
    });
    if (!user) return res.status(404).json({ message: 'Użytkownik nie znaleziony' });

    // Godziny per miesiąc
    const byMonth = await WorkEntry.findAll({
      attributes: [
        [fn('YEAR', col('date')), 'year'],
        [fn('MONTH', col('date')), 'month'],
        [fn('SUM', col('hours')), 'total_hours']
      ],
      where: { user_id: targetId, date: { [Op.between]: [yearStart, yearEnd] } },
      group: [fn('YEAR', col('date')), fn('MONTH', col('date'))],
      order: [[fn('YEAR', col('date')), 'ASC'], [fn('MONTH', col('date')), 'ASC']],
    });

    // Godziny per projekt (cały okres)
    const byProject = await WorkEntry.findAll({
      attributes: ['project_id', 'work_mode', [fn('SUM', col('hours')), 'total_hours']],
      where: { user_id: targetId, date: { [Op.between]: [yearStart, yearEnd] } },
      include: [{ model: Project, as: 'project', attributes: ['id', 'name', 'code', 'color'] }],
      group: ['project_id', 'work_mode', 'project.id'],
      order: [[literal('total_hours'), 'DESC']],
    });

    // Wszystkie wpisy (do tabeli)
    const holidays = await Holiday.findAll({
      where: { date: { [Op.between]: [yearStart, yearEnd] } }
    });

    const allEntries = await WorkEntry.findAll({
      where: { user_id: targetId, date: { [Op.between]: [yearStart, yearEnd] } },
      include: [{ model: Project, as: 'project', attributes: ['id', 'name', 'code', 'color'] }],
      order: [['date', 'DESC']],
    });

    res.json({
      user: { ...user.toJSON(), is_admin: user.role === 'admin' },
      byMonth: byMonth.map(e => ({
        year: e.dataValues.year,
        month: e.dataValues.month,
        hours: parseFloat(e.dataValues.total_hours),
      })),
      byProject: byProject.map(e => {
        let name = e.project?.name;
        let color = e.project?.color;
        if (!name) {
          if (e.work_mode === 'urlop') { name = 'Urlop'; color = '#10b981'; }
          else if (e.work_mode === 'L4') { name = 'L4'; color = '#ef4444'; }
          else if (e.work_mode === 'opieka') { name = 'Opieka'; color = '#f59e0b'; }
          else if (e.work_mode === 'wyłączony') { name = 'Wyłączony'; color = '#6b7280'; }
          else { name = 'Nieznany'; color = null; }
        }
        return {
          projectId: e.project_id || e.work_mode,
          projectName: name,
          projectColor: color,
          hours: parseFloat(e.dataValues.total_hours),
        };
      }),
      entries: allEntries,
      holidays,
      totalHours: allEntries.reduce((s, e) => s + parseFloat(e.hours), 0),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Błąd raportu pracownika: ' + error.message });
  }
});

// GET /api/rcp/reports/worker/:id/excel?month=&year= (Eksport Excel)
router.get('/worker/:id/excel', protect, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    if (req.user.role !== 'admin' && req.user.id !== targetId) {
      return res.status(403).json({ message: 'Brak uprawnień' });
    }

    const { month, year } = req.query;
    const targetMonth = month ? parseInt(month) : new Date().getMonth() + 1;
    const targetYear = year ? parseInt(year) : new Date().getFullYear();

    const monthStart = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
    const lastDay = new Date(targetYear, targetMonth, 0).getDate();
    const monthEnd = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${lastDay}`;

    const user = await RCPUser.findByPk(targetId);
    if (!user) return res.status(404).send('Brak pracownika');

    const entries = await WorkEntry.findAll({
      where: { user_id: targetId, date: { [Op.between]: [monthStart, monthEnd] } },
      order: [['date', 'ASC']],
    });

    const holidays = await Holiday.findAll({
      where: { date: { [Op.between]: [monthStart, monthEnd] } }
    });
    const holidayDates = new Map(holidays.map(h => [typeof h.date === 'string' ? h.date : h.date.toISOString().split('T')[0], h.name]));

    const dailyData = {};
    for (const e of entries) {
      const dateKey = typeof e.date === 'string' ? e.date : e.date.toISOString().split('T')[0];
      if (!dailyData[dateKey]) {
        dailyData[dateKey] = { hours: 0, modes: new Set(), notes: new Set(), startTimes: new Set() };
      }
      dailyData[dateKey].hours += parseFloat(e.hours);
      dailyData[dateKey].modes.add(e.work_mode);
      if (e.note) dailyData[dateKey].notes.add(e.note);
      if (e.start_time) dailyData[dateKey].startTimes.add(e.start_time);
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'RCP System';
    const ws = workbook.addWorksheet('Raport');

    const thinBorder = {
      top:    { style: 'thin', color: { argb: 'FF000000' } },
      left:   { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
      right:  { style: 'thin', color: { argb: 'FF000000' } },
    };
    const weekendFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD0D0D0' } };
    const headerFill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC0C0C0' } };
    const sumFill     = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' } };

    ws.getColumn(1).width = 15;
    ws.getColumn(2).width = 25;
    ws.getColumn(3).width = 15;
    ws.getColumn(4).width = 12;
    ws.getColumn(5).width = 15;
    ws.getColumn(6).width = 20;
    ws.getColumn(7).width = 40;

    ws.mergeCells('A1:G1');
    const titleCell = ws.getCell('A1');
    titleCell.value = `Raport czasu pracy - ${user.full_name || user.username}`;
    titleCell.font = { size: 14, bold: true, name: 'Calibri' };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 30;

    const headerRow = ws.addRow(['Lokalizacja', 'Typ dnia', 'Data', 'Godziny', 'Nadgodziny', 'Zakres godzin', 'Informacje']);
    headerRow.height = 20;
    for (let c = 1; c <= 7; c++) {
      const cell = headerRow.getCell(c);
      cell.font = { bold: true, name: 'Calibri', size: 11 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = headerFill;
      cell.border = thinBorder;
    }

    let totalWork = 0, totalOvertime = 0, totalWeekendOvertime = 0, totalUrlop = 0, totalL4 = 0;
    const maxH = parseFloat(user.max_hours_per_day) || 8;
    const modeLabel = { praca: 'Praca', urlop: 'Urlop', L4: 'L4', opieka: 'Opieka', 'wyłączony': 'Dzień wyłączony z normy' };

    for (let d = 1; d <= lastDay; d++) {
      const dateStr = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(dateStr).getDay();
      const isHoliday = holidayDates.has(dateStr);
      const isWeekend = dow === 0 || dow === 6 || isHoliday;
      const dayData = dailyData[dateStr];

      let locVal = null, typVal = null, hoursVal = null, overtimeVal = null, rangeVal = null, notesVal = null;

      if (dayData) {
        const hours = dayData.hours;
        let mode = 'praca';
        if (dayData.modes.has('L4')) mode = 'L4';
        else if (dayData.modes.has('urlop')) mode = 'urlop';
        else if (dayData.modes.has('opieka')) mode = 'opieka';
        else if (dayData.modes.has('wyłączony')) mode = 'wyłączony';

        const nadgodziny = mode === 'praca' ? Math.max(0, hours - maxH) : 0;
        if (mode === 'praca') { totalWork += hours; totalOvertime += nadgodziny; if (isWeekend) totalWeekendOvertime += hours; locVal = 'Gliwice'; }
        else if (mode === 'urlop') { totalUrlop += hours; }
        else if (mode === 'L4') { totalL4 += hours; }

        typVal = modeLabel[mode] || mode;
        const startT = dayData.startTimes.size > 0 ? [...dayData.startTimes][0] : '07:00';
        if (hours > 0) {
          const [sH, sM] = startT.split(':').map(Number);
          const totalMins = sH * 60 + sM + Math.round(hours * 60);
          rangeVal = `${startT} - ${String(Math.floor(totalMins/60)).padStart(2,'0')}:${String(totalMins%60).padStart(2,'0')}`;
        }
        hoursVal = hours > 0 ? hours : null;
        overtimeVal = mode === 'praca' && nadgodziny > 0 ? nadgodziny : null;
        
        const existingNotes = Array.from(dayData.notes).join(' | ');
        notesVal = isHoliday ? (existingNotes ? `${holidayDates.get(dateStr)} | ${existingNotes}` : holidayDates.get(dateStr)) : (existingNotes || null);
      } else if (isHoliday) {
        typVal = 'Święto';
        notesVal = holidayDates.get(dateStr);
      }

      const row = ws.addRow([locVal, typVal, dateStr, hoursVal, overtimeVal, rangeVal, notesVal]);
      row.height = 18;
      for (let c = 1; c <= 7; c++) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.font = { name: 'Calibri', size: 10 };
        if (isWeekend) cell.fill = weekendFill;
        if (c >= 3 && c <= 6) cell.alignment = { horizontal: 'center' };
      }
    }

    ws.addRow([]);

    const sumDefs = [
      { label: 'Suma godzin pracy:', val: Math.round(totalWork * 100) / 100 },
      { label: 'Suma nadgodzin:', val: Math.round(totalOvertime * 100) / 100 },
      { label: 'Suma nadgodzin weekendowych:', val: Math.round(totalWeekendOvertime * 100) / 100 },
      { label: 'Suma godzin urlopu:', val: Math.round(totalUrlop * 100) / 100 },
      { label: 'Suma godzin L4:', val: Math.round(totalL4 * 100) / 100 },
    ];

    sumDefs.forEach((def, idx) => {
      const row = ws.addRow([null, null, null, null, null, null, null]);
      row.height = 18;
      const rn = row.number;
      ws.mergeCells(`A${rn}:C${rn}`);
      const labelCell = row.getCell(1);
      labelCell.value = def.label;
      labelCell.font = { bold: true, name: 'Calibri', size: 11 };
      labelCell.alignment = { horizontal: 'right', vertical: 'middle' };
      labelCell.fill = sumFill; labelCell.border = thinBorder;
      
      const c = row.getCell(4);
      c.value = def.val;
      c.font = { bold: true, name: 'Calibri', size: 11 };
      c.alignment = { horizontal: 'center' };
      c.fill = sumFill;
      c.border = thinBorder;

      if (idx === sumDefs.length - 1) {
        ws.mergeCells(`F${rn}:G${rn}`);
        const sigCell = row.getCell(6);
        sigCell.value = 'Podpis pracownika: ........................................';
        sigCell.font = { name: 'Calibri', size: 11 };
        sigCell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=raport_rcp_${user.username}_${targetMonth}_${targetYear}.xlsx`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error(error);
    res.status(500).send('Błąd eksportu Excel: ' + error.message);
  }
});

export default router;
"""

with open(r'c:\Users\Jakub Kuchorz\Desktop\dashboardeta\Updated dashboardeta\rcp-backend\routes\reports.js', 'w', encoding='utf-8') as f:
    f.write(content)
print("File restored")
