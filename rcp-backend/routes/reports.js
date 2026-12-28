import express from 'express';
import path from 'path';
import fs from 'fs';
import { Op, fn, col, literal } from 'sequelize';
import ExcelJS from 'exceljs';
import sequelize from '../config/db.js';
import WorkEntry from '../models/WorkEntry.js';
import Project from '../models/Project.js';
import RCPUser from '../models/User.js';
import Holiday from '../models/Holiday.js';
import MonthStatus from '../models/MonthStatus.js';
import { protect, requireAdmin, hasReportsPermission, requireReportsAccess } from '../middleware/authMiddleware.js';
import { scanUpload, uploadDir } from '../config/upload.js';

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

    const weekHolidays = await Holiday.findAll({
      where: { date: { [Op.between]: [weekStartStr, weekEndStr] } }
    });
    const weekHolidayDates = new Set(weekHolidays.map(h => h.date));
    let weekWorkDays = 0;
    for (let d = new Date(weekStartStr); d <= new Date(weekEndStr); d.setDate(d.getDate() + 1)) {
      const day = d.getDay();
      const dateStr = d.toISOString().split('T')[0];
      if (day !== 0 && day !== 6 && !weekHolidayDates.has(dateStr)) weekWorkDays++;
    }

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
      weekPlanned: weekWorkDays * (user?.max_hours_per_day || 8),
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

// GET /api/rcp/reports/monthly?month=&year= (admin / manager / kadry - wszyscy pracownicy)
router.get('/monthly', protect, requireReportsAccess, async (req, res) => {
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
    
    // Statusy miesiąca dla użytkowników
    const monthStatuses = await MonthStatus.findAll({
      where: { month: targetMonth, year: targetYear }
    });
    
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
      const statusObj = monthStatuses.find(s => parseInt(s.user_id) === parseInt(user.id));
      
      return {
        userId: user.id,
        username: user.username,
        fullName: user.full_name || user.username,
        email: user.email,
        totalHours: parseFloat(totalHours.toFixed(2)),
        plannedHours,
        difference: parseFloat((totalHours - plannedHours).toFixed(2)),
        status: statusObj ? statusObj.status : 'oczekuje',
        approvalStatus: statusObj ? (statusObj.approval_status || 'oczekuje') : 'oczekuje',
        approvedAt: statusObj ? statusObj.approved_at : null,
        approvedBy: statusObj ? statusObj.approved_by : null,
        approvedByName: statusObj ? statusObj.approved_by_name : null,
        payoutNote: statusObj ? statusObj.payout_note : null,
        scan: (statusObj && statusObj.scan_file_path) ? {
          filePath: statusObj.scan_file_path,
          fileName: statusObj.scan_file_name || 'podpisany_skan.pdf',
          uploadedAt: statusObj.scan_uploaded_at,
          uploadedBy: statusObj.scan_uploaded_by,
        } : null,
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

// GET /api/rcp/reports/monthly/excel?month=&year= (Zbiorczy eksport Excel dla miesiąca)
router.get('/monthly/excel', protect, requireReportsAccess, async (req, res) => {
  try {
    const { month, year } = req.query;
    const now = new Date();
    const targetMonth = month ? parseInt(month) : now.getMonth() + 1;
    const targetYear = year ? parseInt(year) : now.getFullYear();

    const monthStart = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
    const lastDay = new Date(targetYear, targetMonth, 0).getDate();
    const monthEnd = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${lastDay}`;

    const users = await RCPUser.findAll({
      where: { is_active: 1 },
      attributes: { exclude: ['password_hash'] },
      order: [['full_name', 'ASC'], ['username', 'ASC']],
    });

    const entries = await WorkEntry.findAll({
      attributes: ['user_id', [fn('SUM', col('hours')), 'total_hours']],
      where: { date: { [Op.between]: [monthStart, monthEnd] } },
      group: ['user_id'],
    });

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

    const monthStatuses = await MonthStatus.findAll({
      where: { month: targetMonth, year: targetYear }
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'RCP System';
    const ws = workbook.addWorksheet('Zestawienie Miesięczne', {
      pageSetup: {
        paperSize: 9, // A4
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        horizontalCentered: true,
        margins: {
          left: 0.4,
          right: 0.4,
          top: 0.5,
          bottom: 0.5,
          header: 0.3,
          footer: 0.3,
        },
      },
    });

    const thinBorder = {
      top:    { style: 'thin', color: { argb: 'FF000000' } },
      left:   { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
      right:  { style: 'thin', color: { argb: 'FF000000' } },
    };
    const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC0C0C0' } };

    ws.columns = [
      { width: 5 },  // Lp.
      { width: 28 }, // Pracownik
      { width: 16 }, // Login
      { width: 14 }, // Godziny
      { width: 14 }, // Norma
      { width: 14 }, // Różnica
      { width: 18 }, // Status
      { width: 25 }, // Podpisany skan
    ];

    ws.mergeCells('A1:H1');
    const titleCell = ws.getCell('A1');
    titleCell.value = `Zestawienie czasu pracy - Miesiąc ${targetMonth}/${targetYear} (Dni roboczych: ${workDays})`;
    titleCell.font = { size: 14, bold: true, name: 'Calibri' };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 28;

    const headerRow = ws.addRow(['Lp.', 'Pracownik', 'Login', 'Godziny', 'Norma', 'Różnica', 'Status raportu', 'Podpisany skan']);
    headerRow.height = 22;
    for (let c = 1; c <= 8; c++) {
      const cell = headerRow.getCell(c);
      cell.font = { bold: true, name: 'Calibri', size: 11 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = headerFill;
      cell.border = thinBorder;
    }

    let sumHours = 0;
    let sumPlanned = 0;

    users.forEach((u, idx) => {
      const userEntry = entries.find(e => e.user_id === u.id);
      const hours = userEntry ? parseFloat(userEntry.dataValues.total_hours) : 0;
      const planned = workDays * (u.max_hours_per_day || 8);
      const diff = parseFloat((hours - planned).toFixed(2));
      const statusObj = monthStatuses.find(s => parseInt(s.user_id) === parseInt(u.id));
      const statusStr = statusObj?.status === 'rozliczony' ? 'Rozliczony (Zdany)' : 'Oczekuje';
      const scanStr = statusObj?.scan_file_path ? `Wgrany (${statusObj.scan_file_name || 'plik'})` : 'Brak skanu';

      sumHours += hours;
      sumPlanned += planned;

      const row = ws.addRow([
        idx + 1,
        u.full_name || u.username,
        u.username,
        parseFloat(hours.toFixed(2)),
        planned,
        diff,
        statusStr,
        scanStr
      ]);
      row.height = 19;
      for (let c = 1; c <= 8; c++) {
        const cell = row.getCell(c);
        cell.border = thinBorder;
        cell.font = { name: 'Calibri', size: 10 };
        if ([1, 4, 5, 6, 7, 8].includes(c)) {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        }
      }
    });

    const sumRow = ws.addRow(['', 'SUMA ŁĄCZNA:', '', parseFloat(sumHours.toFixed(2)), sumPlanned, parseFloat((sumHours - sumPlanned).toFixed(2)), '', '']);
    sumRow.height = 22;
    for (let c = 1; c <= 8; c++) {
      const cell = sumRow.getCell(c);
      cell.font = { bold: true, name: 'Calibri', size: 11 };
      cell.border = thinBorder;
      if ([4, 5, 6].includes(c)) cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=zestawienie_rcp_${targetMonth}_${targetYear}.xlsx`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error(error);
    res.status(500).send('Błąd eksportu zestawienia miesięcznego: ' + error.message);
  }
});

// GET /api/rcp/reports/worker/:id?startDate=&endDate= (szczegółowy raport pracownika)
router.get('/worker/:id', protect, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    
    // User może widzieć swój raport, a osoba z rolą admin / manager / kadry każdego
    const canAccess = hasReportsPermission(req.user) || req.user.id === targetId;
    if (!canAccess) {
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

    const monthStatuses = await MonthStatus.findAll({
      where: { user_id: targetId, year: targetYear }
    });

    // Kalkulacja plannedHours i dodanie statusu oraz skanu do każdego z 12 miesięcy
    const processedByMonth = Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      const y = targetYear;
      const monthEntry = byMonth.find(e => parseInt(e.dataValues.month) === m && parseInt(e.dataValues.year) === y);
      const hours = monthEntry ? parseFloat(monthEntry.dataValues.total_hours) : 0;
      
      const mStart = `${y}-${String(m).padStart(2, '0')}-01`;
      const lastDay = new Date(y, m, 0).getDate();
      const mEnd = `${y}-${String(m).padStart(2, '0')}-${lastDay}`;
      
      const holDates = new Set(holidays.filter(h => h.date >= mStart && h.date <= mEnd).map(h => h.date));
      let workDays = 0;
      for (let d = new Date(mStart); d <= new Date(mEnd); d.setDate(d.getDate() + 1)) {
        const day = d.getDay();
        const dateStr = d.toISOString().split('T')[0];
        if (day !== 0 && day !== 6 && !holDates.has(dateStr)) workDays++;
      }
      const plannedHours = workDays * (user.max_hours_per_day || 8);
      const statusObj = monthStatuses.find(s => parseInt(s.month) === m && parseInt(s.year) === y);

      return {
        year: y,
        month: m,
        hours: parseFloat(hours.toFixed(2)),
        plannedHours: plannedHours,
        status: statusObj ? statusObj.status : 'oczekuje',
        approvalStatus: statusObj ? (statusObj.approval_status || 'oczekuje') : 'oczekuje',
        approvedAt: statusObj ? statusObj.approved_at : null,
        approvedBy: statusObj ? statusObj.approved_by : null,
        approvedByName: statusObj ? statusObj.approved_by_name : null,
        payoutNote: statusObj ? statusObj.payout_note : null,
        scan: (statusObj && statusObj.scan_file_path) ? {
          filePath: statusObj.scan_file_path,
          fileName: statusObj.scan_file_name || 'podpisany_skan.pdf',
          uploadedAt: statusObj.scan_uploaded_at,
          uploadedBy: statusObj.scan_uploaded_by,
        } : null
      };
    });

    res.json({
      user: { ...user.toJSON(), is_admin: user.role === 'admin' },
      byMonth: processedByMonth,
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

// POST /api/rcp/reports/worker/:id/status
router.post('/worker/:id/status', protect, async (req, res) => {
  try {
    const { month, year, status } = req.body;
    const userId = parseInt(req.params.id);
    const canModify = hasReportsPermission(req.user) || req.user.id === userId;
    if (!canModify) {
      return res.status(403).json({ message: 'Brak uprawnień' });
    }
    let ms = await MonthStatus.findOne({ where: { user_id: userId, month: parseInt(month), year: parseInt(year) } });
    if (ms) {
      ms.status = status;
      await ms.save();
    } else {
      ms = await MonthStatus.create({ user_id: userId, month, year, status });
    }
    res.json(ms);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Błąd zmiany statusu' });
  }
});

// POST /api/rcp/reports/worker/:id/approval (zatwierdzenie / cofnięcie zatwierdzenia raportu do wypłaty)
router.post('/worker/:id/approval', protect, requireReportsAccess, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    const { month, year, approvalStatus, payoutNote } = req.body;
    if (!month || !year) {
      return res.status(400).json({ message: 'Wymagany miesiąc i rok' });
    }

    const isApproving = approvalStatus === 'zatwierdzony';
    const roleLabel = req.user.role === 'kadry' ? 'Kadry' : (req.user.role === 'manager' || req.user.role === 'kierownik') ? 'Kierownik' : 'Admin';
    const approverName = `${req.user.full_name || req.user.username} (${roleLabel})`;

    let ms = await MonthStatus.findOne({
      where: { user_id: targetId, month: parseInt(month), year: parseInt(year) }
    });

    if (ms) {
      ms.approval_status = isApproving ? 'zatwierdzony' : 'oczekuje';
      if (isApproving) {
        ms.approved_at = new Date();
        ms.approved_by = req.user.id;
        ms.approved_by_name = approverName;
        ms.status = 'rozliczony';
        if (payoutNote !== undefined) ms.payout_note = payoutNote;
      } else {
        ms.approved_at = null;
        ms.approved_by = null;
        ms.approved_by_name = null;
        if (payoutNote !== undefined) ms.payout_note = payoutNote;
      }
      await ms.save();
    } else {
      ms = await MonthStatus.create({
        user_id: targetId,
        month: parseInt(month),
        year: parseInt(year),
        status: isApproving ? 'rozliczony' : 'oczekuje',
        approval_status: isApproving ? 'zatwierdzony' : 'oczekuje',
        approved_at: isApproving ? new Date() : null,
        approved_by: isApproving ? req.user.id : null,
        approved_by_name: isApproving ? approverName : null,
        payout_note: payoutNote || null
      });
    }

    res.json({
      message: isApproving 
        ? 'Raport pracownika został zatwierdzony i przekazany do wypłaty' 
        : 'Cofnięto zatwierdzenie raportu do wypłaty',
      monthStatus: ms
    });
  } catch (error) {
    console.error('Błąd zatwierdzania raportu:', error);
    res.status(500).json({ message: 'Błąd zatwierdzania raportu: ' + error.message });
  }
});

// POST /api/rcp/reports/monthly/batch-approve (zbiorcze zatwierdzenie do wypłaty dla wielu pracowników)
router.post('/monthly/batch-approve', protect, requireReportsAccess, async (req, res) => {
  try {
    const { userIds, month, year, payoutNote } = req.body;
    if (!month || !year || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: 'Wymagany miesiąc, rok oraz lista userIds' });
    }

    const roleLabel = req.user.role === 'kadry' ? 'Kadry' : (req.user.role === 'manager' || req.user.role === 'kierownik') ? 'Kierownik' : 'Admin';
    const approverName = `${req.user.full_name || req.user.username} (${roleLabel})`;
    const now = new Date();

    for (const uid of userIds) {
      let ms = await MonthStatus.findOne({ where: { user_id: uid, month: parseInt(month), year: parseInt(year) } });
      if (ms) {
        ms.approval_status = 'zatwierdzony';
        ms.status = 'rozliczony';
        ms.approved_at = now;
        ms.approved_by = req.user.id;
        ms.approved_by_name = approverName;
        if (payoutNote !== undefined) ms.payout_note = payoutNote;
        await ms.save();
      } else {
        await MonthStatus.create({
          user_id: uid,
          month: parseInt(month),
          year: parseInt(year),
          status: 'rozliczony',
          approval_status: 'zatwierdzony',
          approved_at: now,
          approved_by: req.user.id,
          approved_by_name: approverName,
          payout_note: payoutNote || null
        });
      }
    }

    res.json({ message: `Pomyślnie zatwierdzono raporty do wypłaty dla ${userIds.length} pracowników.` });
  } catch (error) {
    console.error('Błąd zbiorczego zatwierdzania:', error);
    res.status(500).json({ message: 'Błąd zbiorczego zatwierdzania: ' + error.message });
  }
});

// GET /api/rcp/reports/worker/:id/excel?month=&year= (Eksport Excel)
router.get('/worker/:id/excel', protect, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    const canExport = hasReportsPermission(req.user) || req.user.id === targetId;
    if (!canExport) {
      return res.status(403).json({ message: 'Brak uprawnień' });
    }

    const { month, year } = req.query;
    const targetYear = year ? parseInt(year) : new Date().getFullYear();
    const isWholeYear = month === 'all';
    const targetMonth = !isWholeYear && month ? parseInt(month) : new Date().getMonth() + 1;

    let periodStart, periodEnd;
    if (isWholeYear) {
      periodStart = `${targetYear}-01-01`;
      periodEnd = `${targetYear}-12-31`;
    } else {
      periodStart = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
      const lastDay = new Date(targetYear, targetMonth, 0).getDate();
      periodEnd = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${lastDay}`;
    }

    const user = await RCPUser.findByPk(targetId);
    if (!user) return res.status(404).send('Brak pracownika');

    const entries = await WorkEntry.findAll({
      where: { user_id: targetId, date: { [Op.between]: [periodStart, periodEnd] } },
      order: [['date', 'ASC']],
    });

    const holidays = await Holiday.findAll({
      where: { date: { [Op.between]: [periodStart, periodEnd] } }
    });
    const holidayDates = new Map(holidays.map(h => [typeof h.date === 'string' ? h.date : h.date.toISOString().split('T')[0], h.name]));

    const dailyData = {};
    for (const e of entries) {
      const dateKey = typeof e.date === 'string' ? e.date : e.date.toISOString().split('T')[0];
      if (!dailyData[dateKey]) {
        dailyData[dateKey] = { hours: 0, modes: new Set(), notes: new Set(), startTimes: new Set(), customRanges: new Set(), locations: new Set() };
      }
      dailyData[dateKey].hours += parseFloat(e.hours);
      dailyData[dateKey].modes.add(e.work_mode);
      if (e.work_mode === 'praca') {
        const loc = e.location && e.location.trim() ? e.location.trim() : 'Gliwice';
        dailyData[dateKey].locations.add(loc);
      }
      if (e.note) dailyData[dateKey].notes.add(e.note);
      if (e.start_time) dailyData[dateKey].startTimes.add(e.start_time);
      if (e.end_time) {
        dailyData[dateKey].customRanges.add(`${e.start_time || '07:00'} - ${e.end_time}`);
      }
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'RCP System';
    const ws = workbook.addWorksheet('Raport', {
      pageSetup: {
        paperSize: 9, // A4
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: isWholeYear ? 0 : 1,
        horizontalCentered: true,
        margins: {
          left: 0.4,
          right: 0.4,
          top: 0.5,
          bottom: 0.5,
          header: 0.3,
          footer: 0.3,
        },
      },
    });

    const thinBorder = {
      top:    { style: 'thin', color: { argb: 'FF000000' } },
      left:   { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
      right:  { style: 'thin', color: { argb: 'FF000000' } },
    };
    const weekendFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD0D0D0' } };
    const headerFill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC0C0C0' } };
    const sumFill     = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' } };

    ws.getColumn(1).width = 20;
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

    const loopStart = new Date(periodStart);
    const loopEnd = new Date(periodEnd);

    for (let d = new Date(loopStart); d <= loopEnd; d.setDate(d.getDate() + 1)) {
      const dateStr = d.toISOString().split('T')[0];
      const dow = d.getDay();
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
        if (mode === 'praca') {
          totalWork += hours;
          totalOvertime += nadgodziny;
          if (isWeekend) totalWeekendOvertime += hours;
          const locs = Array.from(dayData.locations);
          locVal = locs.length > 0 ? locs.join(', ') : 'Gliwice';
        }
        else if (mode === 'urlop') { totalUrlop += hours; }
        else if (mode === 'L4') { totalL4 += hours; }

        typVal = modeLabel[mode] || mode;
        const customRanges = [...dayData.customRanges];
        if (customRanges.length > 0) {
          rangeVal = customRanges.join(', ');
        } else {
          const allStarts = [...dayData.startTimes];
          const nonDefaultStart = allStarts.find(t => t && t !== '07:00');
          const startT = nonDefaultStart || allStarts[0] || '07:00';
          if (hours > 0) {
            const [sH, sM] = startT.split(':').map(Number);
            const totalMins = sH * 60 + sM + Math.round(hours * 60);
            rangeVal = `${startT} - ${String(Math.floor(totalMins/60)).padStart(2,'0')}:${String(totalMins%60).padStart(2,'0')}`;
          }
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

// POST /api/rcp/reports/worker/:id/scan (Wgranie podpisanego skanu raportu RCP)
router.post('/worker/:id/scan', protect, scanUpload.single('file'), async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    const canManage = hasReportsPermission(req.user) || req.user.id === targetId;
    if (!canManage) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ message: 'Brak uprawnień do wgrywania skanu' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Nie przesłano pliku ze skanem.' });
    }

    const { month, year } = req.body;
    if (!month || !year) {
      fs.unlink(req.file.path, () => {});
      return res.status(400).json({ message: 'Wymagany miesiąc i rok' });
    }

    const targetMonth = parseInt(month);
    const targetYear = parseInt(year);

    let ms = await MonthStatus.findOne({
      where: { user_id: targetId, month: targetMonth, year: targetYear }
    });

    // Jeśli był poprzedni plik, usuń go
    if (ms && ms.scan_file_path) {
      const oldFilePath = path.resolve(uploadDir, ms.scan_file_path.replace(/^\/uploads\//, ''));
      if (fs.existsSync(oldFilePath)) {
        try { fs.unlinkSync(oldFilePath); } catch (e) {}
      }
    }

    const relativePath = `/uploads/rcp_scans/${req.file.filename}`;
    const now = new Date();

    if (ms) {
      ms.scan_file_path = relativePath;
      ms.scan_file_name = req.file.originalname;
      ms.scan_uploaded_at = now;
      ms.scan_uploaded_by = req.user.id;
      ms.status = 'rozliczony';
      await ms.save();
    } else {
      ms = await MonthStatus.create({
        user_id: targetId,
        month: targetMonth,
        year: targetYear,
        status: 'rozliczony',
        scan_file_path: relativePath,
        scan_file_name: req.file.originalname,
        scan_uploaded_at: now,
        scan_uploaded_by: req.user.id
      });
    }

    res.json({
      message: 'Podpisany skan raportu został pomyślnie wgrany.',
      monthStatus: ms,
      scan: {
        filePath: ms.scan_file_path,
        fileName: ms.scan_file_name,
        uploadedAt: ms.scan_uploaded_at,
        uploadedBy: ms.scan_uploaded_by
      }
    });
  } catch (error) {
    if (req.file) fs.unlink(req.file.path, () => {});
    console.error('Błąd wgrywania skanu:', error);
    res.status(500).json({ message: 'Błąd wgrywania skanu: ' + error.message });
  }
});

// GET /api/rcp/reports/worker/:id/scan?month=&year=&inline= (Pobranie / podgląd skanu)
router.get('/worker/:id/scan', protect, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    const canAccess = hasReportsPermission(req.user) || req.user.id === targetId;
    if (!canAccess) {
      return res.status(403).json({ message: 'Brak uprawnień do pobrania skanu' });
    }

    const { month, year, inline } = req.query;
    if (!month || !year) {
      return res.status(400).json({ message: 'Wymagany miesiąc i rok' });
    }

    const ms = await MonthStatus.findOne({
      where: { user_id: targetId, month: parseInt(month), year: parseInt(year) }
    });

    if (!ms || !ms.scan_file_path) {
      return res.status(404).json({ message: 'Brak wgranego skanu dla tego okresu' });
    }

    const absPath = path.resolve(uploadDir, ms.scan_file_path.replace(/^\/uploads\//, ''));
    if (!fs.existsSync(absPath)) {
      return res.status(404).json({ message: 'Plik skanu nie istnieje na serwerze' });
    }

    if (inline === '1' || inline === 'true') {
      res.sendFile(absPath);
    } else {
      res.download(absPath, ms.scan_file_name || 'skan_raportu.pdf');
    }
  } catch (error) {
    console.error('Błąd pobierania skanu:', error);
    res.status(500).json({ message: 'Błąd pobierania skanu: ' + error.message });
  }
});

// DELETE /api/rcp/reports/worker/:id/scan (Usunięcie skanu)
router.delete('/worker/:id/scan', protect, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id);
    const canManage = hasReportsPermission(req.user) || req.user.id === targetId;
    if (!canManage) {
      return res.status(403).json({ message: 'Brak uprawnień do usunięcia skanu' });
    }

    const { month, year } = req.body.month ? req.body : req.query;
    if (!month || !year) {
      return res.status(400).json({ message: 'Wymagany miesiąc i rok' });
    }

    const ms = await MonthStatus.findOne({
      where: { user_id: targetId, month: parseInt(month), year: parseInt(year) }
    });

    if (ms && ms.scan_file_path) {
      const absPath = path.resolve(uploadDir, ms.scan_file_path.replace(/^\/uploads\//, ''));
      if (fs.existsSync(absPath)) {
        try { fs.unlinkSync(absPath); } catch (e) {}
      }
      ms.scan_file_path = null;
      ms.scan_file_name = null;
      ms.scan_uploaded_at = null;
      ms.scan_uploaded_by = null;
      await ms.save();
    }

    res.json({ message: 'Skan został usunięty' });
  } catch (error) {
    console.error('Błąd usuwania skanu:', error);
    res.status(500).json({ message: 'Błąd usuwania skanu: ' + error.message });
  }
});

export default router;

