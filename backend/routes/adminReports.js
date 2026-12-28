import express from 'express';
import jwt from 'jsonwebtoken';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Issue from '../models/Issue.js';
import Client from '../models/Client.js';
import User from '../models/User.js';
import Component from '../models/Component.js';
import Delivery from '../models/Delivery.js';
import TestExecution from '../models/TestExecution.js';
import TestCaseExecution from '../models/TestCaseExecution.js';
import SoftwareProject from '../models/SoftwareProject.js';
import GanttTask from '../models/GanttTask.js';
import GanttProject from '../models/GanttProject.js';
import SystemSetting from '../models/SystemSetting.js';
import { protect } from '../middleware/authMiddleware.js';
import { getJwtSecret } from '../utils/security.js';
import logger from '../utils/logger.js';

const JWT_SECRET = getJwtSecret();
const router = express.Router();

// Pomocnicze funkcje do obsługi dat
const formatDateStr = (val) => {
  if (!val) return null;
  if (typeof val === 'string') {
    return val.substring(0, 10);
  }
  if (val instanceof Date) {
    return val.toISOString().substring(0, 10);
  }
  return null;
};

const formatMonthStr = (val) => {
  if (!val) return null;
  const s = formatDateStr(val);
  return s ? s.substring(0, 7) : null;
};

const isWithinRange = (dateStr, startDate, endDate) => {
  if (!dateStr) return true;
  if (startDate && dateStr < startDate) return false;
  if (endDate && dateStr > endDate) return false;
  return true;
};

// Mapowanie statusów produktów na czytelny tekst
const mapProductStatus = (status) => {
  if (typeof status === 'string' && isNaN(Number(status))) return status;
  const num = Number(status);
  switch (num) {
    case 0: return 'W przygotowaniu';
    case 1: return 'W produkcji';
    case 2: return 'Testy / Kontrola Jakości';
    case 3: return 'Gotowy do wysyłki';
    case 4: return 'Wydany / Na obiekcie';
    default: return 'Aktywny';
  }
};

// Middleware weryfikacji uprawnień administratora
const adminProtect = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (user && user.is_admin) {
      next();
    } else {
      res.status(403).json({ message: 'Brak uprawnień administratora' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Błąd weryfikacji uprawnień' });
  }
};

// Middleware uwierzytelniania dla Microsoft Power BI Feed:
// Wymaga tokenu JWT administratora lub skonfigurowanego klucza kryptograficznego POWERBI_API_KEY
const authenticatePowerBiFeed = async (req, res, next) => {
  try {
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      const token = req.headers.authorization.split(' ')[1];
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        const user = await User.findByPk(decoded.id);
        if (user && user.is_admin) return next();
      } catch {}
    }

    const providedKey = req.headers['x-powerbi-key'] || req.query.apiKey || req.query.key;
    const configuredKey = process.env.POWERBI_API_KEY;
    if (providedKey && configuredKey && configuredKey.length >= 32 && providedKey === configuredKey) {
      return next();
    }

    return res.status(401).json({ message: 'Brak autoryzacji. Wymagany token administratora lub skonfigurowany klucz POWERBI_API_KEY.' });
  } catch (error) {
    return res.status(401).json({ message: 'Błąd autoryzacji Power BI Feed.' });
  }
};

// Obsługa preflight CORS dla Power BI
router.options(['/powerbi-feed', '/', '/powerbi-feed/:table'], (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.sendStatus(200);
});

/**
 * GET /api/admin/reports/analytics (or /api/reports/analytics)
 * Główny agregator danych BI dla kokpitu operacyjnego i raportów
 */
router.get('/analytics', protect, async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    const [
      products, orders, issues, clients, components, deliveries,
      testExecutions, testCaseExecutions, softwareProjects, ganttTasks, ganttProjects
    ] = await Promise.all([
      Product.findAll({ order: [['id', 'DESC']] }),
      Order.findAll({ order: [['id', 'DESC']] }),
      Issue.findAll({ order: [['id', 'DESC']] }),
      Client.findAll({ order: [['id', 'ASC']] }),
      Component.findAll({ order: [['current_stock', 'ASC']] }),
      Delivery.findAll({ order: [['expected_date', 'ASC']] }),
      TestExecution.findAll({
        include: [{ model: TestCaseExecution, as: 'cases' }],
        order: [['id', 'DESC']]
      }),
      TestCaseExecution.findAll({ order: [['id', 'ASC']] }),
      SoftwareProject.findAll({ order: [['id', 'DESC']] }),
      GanttTask.findAll({ order: [['id', 'ASC']] }),
      GanttProject.findAll({ order: [['id', 'ASC']] })
    ]);

    const clientsMap = new Map();
    clients.forEach(c => clientsMap.set(c.id, c));

    const productsMap = new Map();
    products.forEach(p => productsMap.set(p.id, p));

    const ordersMap = new Map();
    orders.forEach(o => ordersMap.set(o.id, o));

    // Filtrowanie produktów wg daty
    const filteredProducts = products.filter(p => {
      const pDate = formatDateStr(p.production_date) || formatDateStr(p.receipt_date) || formatDateStr(p.created_at) || formatDateStr(p.createdAt);
      if (startDate || endDate) {
        if (!pDate) return false;
        return isWithinRange(pDate, startDate, endDate);
      }
      return true;
    });

    // Filtrowanie zamówień wg daty
    const filteredOrders = orders.filter(o => {
      const oDate = formatDateStr(o.order_date) || formatDateStr(o.reception_date) || formatDateStr(o.created_at) || formatDateStr(o.createdAt);
      if (startDate || endDate) {
        if (!oDate) return false;
        return isWithinRange(oDate, startDate, endDate);
      }
      return true;
    });

    // Filtrowanie usterek wg daty
    const filteredIssues = issues.filter(i => {
      const iDate = formatDateStr(i.reported_at) || formatDateStr(i.created_at) || formatDateStr(i.createdAt);
      if (startDate || endDate) {
        if (!iDate) return false;
        return isWithinRange(iDate, startDate, endDate);
      }
      return true;
    });

    // 1. ANALITYKA PRODUKCJI
    const modelCountMap = {};
    const productStatusMap = {};
    const productMonthlyMap = {};
    let prodDocCompleteCount = 0;
    const prodMissingDocs = { fat_protocol: 0, soft_path: 0, conformity_declaration: 0, handover_protocol: 0 };

    filteredProducts.forEach(p => {
      const rawName = (p.name || 'Inne').trim();
      modelCountMap[rawName] = (modelCountMap[rawName] || 0) + 1;

      const statusLabel = mapProductStatus(p.status);
      productStatusMap[statusLabel] = (productStatusMap[statusLabel] || 0) + 1;

      const pMonth = formatMonthStr(p.production_date) || formatMonthStr(p.created_at) || formatMonthStr(p.createdAt);
      if (pMonth) {
        productMonthlyMap[pMonth] = (productMonthlyMap[pMonth] || 0) + 1;
      }

      const doc = p.documentation_status || {};
      const isFat = !!doc.fat_protocol;
      const isSoft = !!doc.soft_path;
      const isDecl = !!doc.conformity_declaration;
      const isHandover = !!doc.handover_protocol;

      if (!isFat) prodMissingDocs.fat_protocol++;
      if (!isSoft) prodMissingDocs.soft_path++;
      if (!isDecl) prodMissingDocs.conformity_declaration++;
      if (!isHandover) prodMissingDocs.handover_protocol++;

      if (isFat && isSoft && isDecl && isHandover) {
        prodDocCompleteCount++;
      }
    });

    const totalProdCount = filteredProducts.length;
    const productionByModel = Object.entries(modelCountMap)
      .map(([model, count]) => ({
        model,
        count,
        percentage: totalProdCount > 0 ? Math.round((count / totalProdCount) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count);

    const productionByStatus = Object.entries(productStatusMap)
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    // 2. ANALITYKA ZAMÓWIEŃ & GEOGRAFIA
    const orderCityMap = {};
    const orderLineMap = {};
    const orderStatusMap = {};
    const orderMonthlyMap = {};
    let orderDocCompleteCount = 0;
    const orderMissingDocs = { order_document: 0, handover_protocol: 0, type_declaration: 0 };

    filteredOrders.forEach(o => {
      const city = (o.city || o.signal_box_abbreviation || 'Brak określonej lokalizacji').trim();
      orderCityMap[city] = (orderCityMap[city] || 0) + 1;

      const line = (o.railway_line_number || 'Brak linii').trim();
      orderLineMap[line] = (orderLineMap[line] || 0) + 1;

      const status = (o.status || 'Otwarty').trim();
      orderStatusMap[status] = (orderStatusMap[status] || 0) + 1;

      const oMonth = formatMonthStr(o.order_date) || formatMonthStr(o.reception_date) || formatMonthStr(o.created_at) || formatMonthStr(o.createdAt);
      if (oMonth) {
        orderMonthlyMap[oMonth] = (orderMonthlyMap[oMonth] || 0) + 1;
      }

      const doc = o.documentation_status || {};
      const isOrderDoc = !!doc.order_document;
      const isHandover = !!doc.handover_protocol;
      const isTypeDec = !!doc.type_declaration;

      if (!isOrderDoc) orderMissingDocs.order_document++;
      if (!isHandover) orderMissingDocs.handover_protocol++;
      if (!isTypeDec) orderMissingDocs.type_declaration++;

      if (isOrderDoc && isHandover && isTypeDec) {
        orderDocCompleteCount++;
      }
    });

    const totalOrdersCount = filteredOrders.length;
    const ordersByCity = Object.entries(orderCityMap)
      .map(([city, count]) => ({
        city,
        count,
        percentage: totalOrdersCount > 0 ? Math.round((count / totalOrdersCount) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count);

    const ordersByLine = Object.entries(orderLineMap)
      .map(([line, count]) => ({ line, count }))
      .sort((a, b) => b.count - a.count);

    const ordersByStatus = Object.entries(orderStatusMap)
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    // 3. ANALITYKA KLIENTÓW
    const clientStatsMap = {};
    const recipientStatsMap = {};

    filteredOrders.forEach(o => {
      if (o.client_id) {
        if (!clientStatsMap[o.client_id]) {
          const c = clientsMap.get(o.client_id);
          clientStatsMap[o.client_id] = {
            id: o.client_id,
            name: c ? (c.company_name || c.name) : `Klient #${o.client_id}`,
            city: c ? c.city || '' : '',
            ordersCount: 0,
            productsCount: 0
          };
        }
        clientStatsMap[o.client_id].ordersCount += 1;
      }

      if (o.recipient_id) {
        const r = clientsMap.get(o.recipient_id);
        const rName = r ? (r.company_name || r.name) : `Odbiorca #${o.recipient_id}`;
        recipientStatsMap[rName] = (recipientStatsMap[rName] || 0) + 1;
      }
    });

    filteredProducts.forEach(p => {
      if (p.client_id) {
        if (!clientStatsMap[p.client_id]) {
          const c = clientsMap.get(p.client_id);
          clientStatsMap[p.client_id] = {
            id: p.client_id,
            name: c ? (c.company_name || c.name) : `Klient #${p.client_id}`,
            city: c ? c.city || '' : '',
            ordersCount: 0,
            productsCount: 0
          };
        }
        clientStatsMap[p.client_id].productsCount += 1;
      }
    });

    const topClients = Object.values(clientStatsMap)
      .sort((a, b) => (b.ordersCount + b.productsCount) - (a.ordersCount + a.productsCount));

    const topRecipients = Object.entries(recipientStatsMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    // 4. ANALITYKA USTEREK / SERWISU
    const issuePriorityMap = { 'Krytyczny': 0, 'Wysoki': 0, 'Normalny': 0, 'Niski': 0 };
    const issueStatusMap = {};
    const issueProductMap = {};
    let resolvedIssuesCount = 0;

    filteredIssues.forEach(i => {
      const prio = i.priority || 'Normalny';
      issuePriorityMap[prio] = (issuePriorityMap[prio] || 0) + 1;

      const st = i.status || 'Nowe zgłoszenie';
      issueStatusMap[st] = (issueStatusMap[st] || 0) + 1;
      if (['Zakończone', 'Zamknięte', 'Rozwiązane'].includes(st)) {
        resolvedIssuesCount++;
      }

      if (i.product_id) {
        const prod = productsMap.get(i.product_id);
        const prodName = prod ? prod.name : `Produkt #${i.product_id}`;
        issueProductMap[prodName] = (issueProductMap[prodName] || 0) + 1;
      }
    });

    const totalIssuesCount = filteredIssues.length;
    const issuesByPriority = Object.entries(issuePriorityMap).map(([priority, count]) => ({ priority, count }));
    const issuesByStatus = Object.entries(issueStatusMap).map(([status, count]) => ({ status, count }));
    const topAffectedProducts = Object.entries(issueProductMap)
      .map(([product, count]) => ({ product, count }))
      .sort((a, b) => b.count - a.count);

    // 5. ZBIORCZA OŚ CZASU
    const allMonths = Array.from(new Set([
      ...Object.keys(productMonthlyMap),
      ...Object.keys(orderMonthlyMap)
    ])).sort();

    const timeline = allMonths.map(month => ({
      month,
      produkty: productMonthlyMap[month] || 0,
      zamowienia: orderMonthlyMap[month] || 0
    }));

    // 6. ANALITYKA MAGAZYNU & KOMPONENTÓW
    let totalStockQty = 0;
    let lowStockCount = 0;
    const componentCategoryMap = {};
    const componentsComparison = components.map(c => {
      const cur = c.current_stock ?? 0;
      const min = c.min_stock ?? 0;
      totalStockQty += cur;
      const isLow = cur <= min;
      if (isLow) lowStockCount++;

      const cat = c.category || 'Ogólne';
      componentCategoryMap[cat] = (componentCategoryMap[cat] || 0) + cur;

      return {
        id: c.id,
        name: c.name,
        index_code: c.index_code,
        current_stock: cur,
        min_stock: min,
        unit: c.unit_of_measure || 'szt.',
        category: cat,
        is_low: isLow,
        is_serialized: !!c.is_serialized
      };
    });

    const componentsByCategory = Object.entries(componentCategoryMap).map(([category, count]) => ({ category, count }));
    const criticalStockList = componentsComparison.filter(c => c.is_low).slice(0, 10);

    // 7. ANALITYKA DOSTAW & ZAOPATRZENIA
    const deliveryStatusMap = { 'Oczekująca': 0, 'Przyjęta': 0, 'Anulowana': 0 };
    const supplierMap = {};
    deliveries.forEach(d => {
      const st = d.status || 'Oczekująca';
      deliveryStatusMap[st] = (deliveryStatusMap[st] || 0) + 1;
      const sup = d.supplier_name || 'Inny dostawca';
      supplierMap[sup] = (supplierMap[sup] || 0) + 1;
    });

    const deliveriesByStatus = Object.entries(deliveryStatusMap).map(([status, count]) => ({ status, count }));
    const topSuppliers = Object.entries(supplierMap).map(([supplier, count]) => ({ supplier, count })).sort((a, b) => b.count - a.count);
    const upcomingDeliveries = deliveries.filter(d => d.status === 'Oczekująca').slice(0, 5).map(d => ({
      id: d.id,
      supplier: d.supplier_name,
      expected_date: formatDateStr(d.expected_date),
      notes: d.notes || ''
    }));

    // 8. CYKL ŻYCIA & GWARANCJE WYROBÓW
    const todayStr = new Date().toISOString().substring(0, 10);
    const in90Days = new Date();
    in90Days.setDate(in90Days.getDate() + 90);
    const in90DaysStr = in90Days.toISOString().substring(0, 10);

    let activeWarrantiesCount = 0;
    let expiredWarrantiesCount = 0;
    const expiringSoonList = [];

    filteredProducts.forEach(p => {
      const wDate = formatDateStr(p.warranty_date);
      if (wDate) {
        if (wDate >= todayStr) {
          activeWarrantiesCount++;
          if (wDate <= in90DaysStr) {
            const client = clientsMap.get(p.client_id);
            expiringSoonList.push({
              id: p.id,
              name: p.name,
              serial: p.serial_number || 'Brak',
              client: client ? (client.company_name || client.name) : 'Brak',
              warranty_date: wDate
            });
          }
        } else {
          expiredWarrantiesCount++;
        }
      }
    });

    // 9. KONTROLA JAKOŚCI & TESTY TECHNICZNE
    const testStatusMap = {};
    let passedTests = 0;
    testExecutions.forEach(t => {
      const st = t.status || 'W TRAKCIE';
      testStatusMap[st] = (testStatusMap[st] || 0) + 1;
      if (['ZAKOŃCZONY', 'Zaliczony', 'PASSED'].includes(st)) {
        passedTests++;
      }
    });
    const testsByStatus = Object.entries(testStatusMap).map(([status, count]) => ({ status, count }));

    // Szczegółowe przypadki testowe
    let totalCasesCount = testCaseExecutions.length;
    let passedCasesCount = 0;
    let pendingCasesCount = 0;
    let failedCasesCount = 0;

    testCaseExecutions.forEach(c => {
      const st = (c.status || '').toUpperCase();
      if (['PASSED', 'ZALICZONY', 'NIE DOTYCZY', 'N/A'].includes(st) || c.is_passed === true) {
        passedCasesCount++;
      } else if (['FAILED', 'BŁĄD', 'NIEZALICZONY', 'ODRZUCONY'].includes(st) || c.is_passed === false) {
        failedCasesCount++;
      } else {
        pendingCasesCount++;
      }
    });

    // Zdawalność: procent zaliczonych punktów / kroków testowych
    const testPassRate = totalCasesCount > 0 
      ? Math.round((passedCasesCount / totalCasesCount) * 100)
      : (testExecutions.length > 0 ? Math.round((passedTests / testExecutions.length) * 100) : 100);

    const executionsDetails = testExecutions.map(te => {
      const cases = te.cases || [];
      const tCases = cases.length;
      const pCases = cases.filter(c => ['PASSED', 'ZALICZONY', 'NIE DOTYCZY', 'N/A'].includes((c.status || '').toUpperCase()) || c.is_passed === true).length;
      const prog = tCases > 0 ? Math.round((pCases / tCases) * 100) : (['ZAKOŃCZONY', 'PASSED'].includes(te.status) ? 100 : 0);
      const prod = productsMap.get(te.product_id);
      return {
        id: te.id,
        name: te.name || `Protokół #${te.id}`,
        productName: prod ? prod.name : 'Urządzenie',
        status: te.status,
        totalCases: tCases,
        passedCases: pCases,
        progress: prog
      };
    });

    // 10. HARMONOGRAMY PROJEKTOWE GANTTA
    let totalProgressSum = 0;
    const taskStatusMap = { 'Zakończone': 0, 'W toku': 0, 'Zaplanowane': 0 };
    const projectStatsMap = {};
    ganttProjects.forEach(gp => {
      projectStatsMap[gp.id] = {
        id: gp.id,
        name: gp.name,
        description: gp.description || '',
        totalTasks: 0,
        progressSum: 0,
        completed: 0,
        inProgress: 0,
        planned: 0,
        tasks: []
      };
    });

    ganttTasks.forEach(gt => {
      const rawProg = Number(gt.progress) || 0;
      // Normalizacja: dhtmlxGantt przechowuje ułamek 0.0 - 1.0 (np. 1 = 100%, 0.35 = 35%)
      const normProg = rawProg > 0 && rawProg <= 1 ? Math.round(rawProg * 100) : Math.round(rawProg);
      totalProgressSum += normProg;
      const st = normProg >= 100 ? 'Zakończone' : (normProg > 0 ? 'W toku' : 'Zaplanowane');
      taskStatusMap[st] = (taskStatusMap[st] || 0) + 1;

      const pId = gt.project_id;
      if (!projectStatsMap[pId]) {
        projectStatsMap[pId] = {
          id: pId,
          name: `Projekt #${pId}`,
          description: '',
          totalTasks: 0,
          progressSum: 0,
          completed: 0,
          inProgress: 0,
          planned: 0,
          tasks: []
        };
      }
      const pStat = projectStatsMap[pId];
      pStat.totalTasks++;
      pStat.progressSum += normProg;
      if (normProg >= 100) pStat.completed++;
      else if (normProg > 0) pStat.inProgress++;
      else pStat.planned++;

      pStat.tasks.push({
        id: gt.id,
        text: gt.text || `Zadanie #${gt.id}`,
        progress: normProg,
        status: st,
        task_status: gt.task_status,
        duration: gt.duration,
        start_date: formatDateStr(gt.start_date),
        assigned_to: gt.assigned_to || ''
      });
    });

    const tasksByStatus = Object.entries(taskStatusMap).map(([status, count]) => ({ status, count }));
    const avgTaskProgress = ganttTasks.length > 0 ? Math.round(totalProgressSum / ganttTasks.length) : 0;
    const projectsBreakdown = Object.values(projectStatsMap).map(p => ({
      ...p,
      avgProgress: p.totalTasks > 0 ? Math.round(p.progressSum / p.totalTasks) : 0
    }));

    // 11. OPROGRAMOWANIE & FIRMWARE
    const softwareList = softwareProjects.map(sp => ({
      id: sp.id,
      name: sp.name,
      version: sp.version || 'v1.0.0',
      tech: sp.tech || 'C/Embedded',
      status: sp.status || 'Gotowy'
    }));

    // Wskaźniki końcowe
    const productDocRate = totalProdCount > 0 ? Math.round((prodDocCompleteCount / totalProdCount) * 100) : 100;
    const orderDocRate = totalOrdersCount > 0 ? Math.round((orderDocCompleteCount / totalOrdersCount) * 100) : 100;
    const overallDocCompliance = Math.round((productDocRate + orderDocRate) / 2);
    const issueResolutionRate = totalIssuesCount > 0 ? Math.round((resolvedIssuesCount / totalIssuesCount) * 100) : 100;

    // Zbiorcze podsumowanie KPI
    const summary = {
      totalProducts: totalProdCount,
      totalOrders: totalOrdersCount,
      totalIssues: totalIssuesCount,
      activeClientsCount: topClients.length,
      resolvedIssuesCount,
      issueResolutionRate,
      productDocRate,
      orderDocRate,
      overallDocCompliance,
      // Nowe metryki
      totalComponents: components.length,
      lowStockCount,
      totalStockQty,
      totalDeliveries: deliveries.length,
      pendingDeliveriesCount: deliveryStatusMap['Oczekująca'] || 0,
      activeWarrantiesCount,
      expiredWarrantiesCount,
      expiringSoonCount: expiringSoonList.length,
      totalTestsCount: testExecutions.length,
      testPassRate,
      totalGanttTasks: ganttTasks.length,
      avgTaskProgress,
      totalSoftwareProjects: softwareProjects.length
    };

    res.json({
      summary,
      dateRange: {
        startDate: startDate || null,
        endDate: endDate || null,
        generatedAt: new Date().toISOString()
      },
      production: {
        byModel: productionByModel,
        byStatus: productionByStatus,
        docCompleteCount: prodDocCompleteCount,
        missingDocs: prodMissingDocs
      },
      orders: {
        byCity: ordersByCity,
        byLine: ordersByLine,
        byStatus: ordersByStatus,
        docCompleteCount: orderDocCompleteCount,
        missingDocs: orderMissingDocs
      },
      clients: {
        topClients,
        topRecipients
      },
      issues: {
        byPriority: issuesByPriority,
        byStatus: issuesByStatus,
        topAffectedProducts,
        resolutionRate: issueResolutionRate
      },
      warehouse: {
        totalComponents: components.length,
        totalStockQty,
        lowStockCount,
        criticalStockList,
        byCategory: componentsByCategory,
        componentsComparison: componentsComparison.slice(0, 15)
      },
      deliveries: {
        byStatus: deliveriesByStatus,
        topSuppliers,
        upcomingDeliveries
      },
      warranties: {
        activeCount: activeWarrantiesCount,
        expiredCount: expiredWarrantiesCount,
        expiringSoonList: expiringSoonList.slice(0, 10)
      },
      quality: {
        byStatus: testsByStatus,
        passRate: testPassRate,
        totalTests: testExecutions.length,
        passedTests,
        casesSummary: {
          totalCases: totalCasesCount,
          passedCases: passedCasesCount,
          pendingCases: pendingCasesCount,
          failedCases: failedCasesCount
        },
        executions: executionsDetails
      },
      projects: {
        totalTasks: ganttTasks.length,
        avgProgress: avgTaskProgress,
        byStatus: tasksByStatus,
        byProject: projectsBreakdown
      },
      software: {
        list: softwareList
      },
      timeline
    });
  } catch (error) {
    logger.error('Błąd generowania raportu analitycznego BI: ' + error.message);
    res.status(500).json({ message: 'Błąd generowania raportu analitycznego', error: error.message });
  }
});

/**
 * GET /api/admin/reports/powerbi-feed (oraz /powerbi-feed/:table)
 * Spłaszczone, relacyjne tabele dla Microsoft Power BI Desktop
 */
router.get(['/powerbi-feed', '/', '/powerbi-feed/:table'], authenticatePowerBiFeed, async (req, res) => {
  res.header('Access-Control-Allow-Origin', '*');
  try {
    const { startDate, endDate, table: queryTable } = req.query;
    const requestedTable = (req.params.table || queryTable || '').toLowerCase();

    const [
      products, orders, issues, clients, components, deliveries,
      testExecutions, testCaseExecutions, softwareProjects, ganttTasks, ganttProjects
    ] = await Promise.all([
      Product.findAll({ order: [['id', 'ASC']] }),
      Order.findAll({ order: [['id', 'ASC']] }),
      Issue.findAll({ order: [['id', 'ASC']] }),
      Client.findAll({ order: [['id', 'ASC']] }),
      Component.findAll({ order: [['id', 'ASC']] }),
      Delivery.findAll({ order: [['id', 'ASC']] }),
      TestExecution.findAll({
        include: [{ model: TestCaseExecution, as: 'cases' }],
        order: [['id', 'ASC']]
      }),
      TestCaseExecution.findAll({ order: [['id', 'ASC']] }),
      SoftwareProject.findAll({ order: [['id', 'ASC']] }),
      GanttTask.findAll({ order: [['id', 'ASC']] }),
      GanttProject.findAll({ order: [['id', 'ASC']] })
    ]);

    const clientsMap = new Map();
    clients.forEach(c => clientsMap.set(c.id, c));

    const ordersMap = new Map();
    orders.forEach(o => ordersMap.set(o.id, o));

    const productsMap = new Map();
    products.forEach(p => productsMap.set(p.id, p));

    const filteredProducts = products.filter(p => {
      const pDate = formatDateStr(p.production_date) || formatDateStr(p.receipt_date) || formatDateStr(p.created_at) || formatDateStr(p.createdAt);
      if (startDate || endDate) {
        if (!pDate) return false;
        return isWithinRange(pDate, startDate, endDate);
      }
      return true;
    });

    const filteredOrders = orders.filter(o => {
      const oDate = formatDateStr(o.order_date) || formatDateStr(o.reception_date) || formatDateStr(o.created_at) || formatDateStr(o.createdAt);
      if (startDate || endDate) {
        if (!oDate) return false;
        return isWithinRange(oDate, startDate, endDate);
      }
      return true;
    });

    const filteredIssues = issues.filter(i => {
      const iDate = formatDateStr(i.reported_at) || formatDateStr(i.created_at) || formatDateStr(i.createdAt);
      if (startDate || endDate) {
        if (!iDate) return false;
        return isWithinRange(iDate, startDate, endDate);
      }
      return true;
    });

    // 1. Tabela: Produkty
    const table_products = filteredProducts.map(p => {
      const client = clientsMap.get(p.client_id);
      const order = ordersMap.get(p.order_id);
      const doc = p.documentation_status || {};
      const isComplete = doc.fat_protocol && doc.soft_path && doc.conformity_declaration && doc.handover_protocol;

      return {
        id_produktu: p.id,
        nazwa_model: p.name,
        numer_seryjny: p.serial_number || 'Brak',
        numer_zamowienia: p.order_number || (order ? order.order_number : 'Brak'),
        data_produkcji: formatDateStr(p.production_date) || formatDateStr(p.created_at) || '',
        data_wysylki: formatDateStr(p.delivery_sent_date) || '',
        data_odbioru: formatDateStr(p.receipt_date) || '',
        data_gwarancji: formatDateStr(p.warranty_date) || '',
        klient: client ? (client.company_name || client.name) : 'Brak',
        miasto_lokalizacja: p.city || (order ? order.city : 'Brak'),
        linia_kolejowa: p.line_number || (order ? order.railway_line_number : 'Brak'),
        status_wyrobu: mapProductStatus(p.status),
        protokol_fat: doc.fat_protocol ? 'TAK' : 'NIE',
        pliki_konfiguracyjne: doc.soft_path ? 'TAK' : 'NIE',
        deklaracja_zgodnosci: doc.conformity_declaration ? 'TAK' : 'NIE',
        protokol_zdawczy: doc.handover_protocol ? 'TAK' : 'NIE',
        kompletnosc_dokumentacji: isComplete ? 'Kompletna' : 'Braki'
      };
    });

    // 2. Tabela: Zamówienia
    const table_orders = filteredOrders.map(o => {
      const client = clientsMap.get(o.client_id);
      const recipient = clientsMap.get(o.recipient_id);
      const doc = o.documentation_status || {};
      const isComplete = doc.order_document && doc.handover_protocol && doc.type_declaration;

      return {
        id_zamowienia: o.id,
        numer_zamowienia: o.order_number,
        nazwa_zadania: o.name,
        klient: client ? (client.company_name || client.name) : 'Brak',
        odbiorca: recipient ? (recipient.company_name || recipient.name) : 'Brak',
        miasto_stacja: o.city || o.signal_box_abbreviation || 'Brak',
        posterunek_skrot: o.signal_box_abbreviation || '',
        linia_kolejowa: o.railway_line_number || '',
        kilometr: o.kilometer || '',
        data_zamowienia: formatDateStr(o.order_date) || formatDateStr(o.created_at) || '',
        data_odbioru: formatDateStr(o.reception_date) || '',
        gwarancja_miesiace: o.warranty_period || 0,
        status_zamowienia: o.status || 'Otwarty',
        dokument_zamowienia: doc.order_document ? 'TAK' : 'NIE',
        protokol_przekazania: doc.handover_protocol ? 'TAK' : 'NIE',
        deklaracja_typu: doc.type_declaration ? 'TAK' : 'NIE',
        kompletnosc_dokumentacji: isComplete ? 'Kompletna' : 'Braki'
      };
    });

    // 3. Tabela: Usterki i Serwis
    const table_issues = filteredIssues.map(i => {
      const prod = productsMap.get(i.product_id);
      const client = clientsMap.get(i.client_id);

      return {
        id_usterki: i.id,
        numer_zgloszenia: i.issue_number || `UST-${i.id}`,
        produkt: prod ? prod.name : 'Brak',
        klient: client ? (client.company_name || client.name) : 'Brak',
        priorytet: i.priority || 'Normalny',
        status_usterki: i.status || 'Nowe zgłoszenie',
        data_zgloszenia: formatDateStr(i.reported_at) || formatDateStr(i.created_at) || '',
        zglaszajacy: i.reported_by || 'Brak',
        przypisany_technik: i.assigned_to || 'Nieprzypisany',
        opis_problemu: (i.description || '').substring(0, 150)
      };
    });

    // 4. Tabela: Klienci
    const table_clients = clients.map(c => {
      const clientOrders = filteredOrders.filter(o => o.client_id === c.id).length;
      const clientProducts = filteredProducts.filter(p => p.client_id === c.id).length;

      return {
        id_klienta: c.id,
        nazwa_podmiotu: c.company_name || c.name,
        miasto: c.city || 'Brak',
        adres: c.address || '',
        nip: c.nip || '',
        typ_podmiotu: c.type || 'klient',
        liczba_zamowien: clientOrders,
        liczba_wyrobow: clientProducts
      };
    });

    // 5. Tabela: Magazyn i Podzespoły
    const table_components = components.map(c => ({
      id_komponentu: c.id,
      nazwa: c.name,
      kod_indeksu: c.index_code,
      kategoria: c.category || 'Ogólne',
      jednostka: c.unit_of_measure || 'szt.',
      stan_obecny: c.current_stock ?? 0,
      stan_minimalny: c.min_stock ?? 0,
      alert_niski_stan: (c.current_stock ?? 0) <= (c.min_stock ?? 0) ? 'ALARM (Niski stan)' : 'Prawidłowy',
      wymaga_numeru_seryjnego: c.is_serialized ? 'TAK' : 'NIE'
    }));

    // 6. Tabela: Dostawy i Zaopatrzenie
    const table_deliveries = deliveries.map(d => ({
      id_dostawy: d.id,
      dostawca: d.supplier_name || 'Brak danych',
      data_oczekiwana: formatDateStr(d.expected_date) || '',
      status_dostawy: d.status || 'Oczekująca',
      uwagi: d.notes || ''
    }));

    const ganttProjectsMap = new Map();
    ganttProjects.forEach(gp => ganttProjectsMap.set(gp.id, gp));

    // 7. Tabela: Kontrola Jakości i Testy
    const table_tests = testExecutions.map(t => {
      const prod = productsMap.get(t.product_id);
      const cases = t.cases || [];
      const totalC = cases.length;
      const passedC = cases.filter(c => ['PASSED', 'ZALICZONY', 'NIE DOTYCZY', 'N/A'].includes((c.status || '').toUpperCase()) || c.is_passed === true).length;
      const prog = totalC > 0 ? Math.round((passedC / totalC) * 100) : (['ZAKOŃCZONY', 'PASSED'].includes(t.status) ? 100 : 0);
      return {
        id_testu: t.id,
        nazwa_testu: t.name || `Protokół #${t.id}`,
        produkt: prod ? prod.name : 'Brak',
        status_wykonania: t.status || 'W TRAKCIE',
        tester: t.started_by || 'Nieznany',
        zaliczonych_krokow: passedC,
        wszystkich_krokow: totalC,
        zdawalnosc_procent: prog,
        data_ukonczenia: formatDateStr(t.completed_at) || ''
      };
    });

    // 8. Tabela: Gwarancje i Cykl Życia
    const today = new Date().toISOString().substring(0, 10);
    const table_warranties = filteredProducts.map(p => {
      const client = clientsMap.get(p.client_id);
      const wDate = formatDateStr(p.warranty_date) || '';
      const isUnderWarranty = wDate && wDate >= today;
      return {
        id_produktu: p.id,
        produkt: p.name,
        numer_seryjny: p.serial_number || 'Brak',
        klient: client ? (client.company_name || client.name) : 'Brak',
        data_gwarancji: wDate,
        status_gwarancji: !wDate ? 'Brak terminu' : (isUnderWarranty ? 'Ważna' : 'Wygasła')
      };
    });

    // 9. Tabela: Harmonogramy Gantta (Zadania)
    const table_gantt = ganttTasks.map(gt => {
      const rawProg = Number(gt.progress) || 0;
      const normProg = rawProg > 0 && rawProg <= 1 ? Math.round(rawProg * 100) : Math.round(rawProg);
      const proj = ganttProjectsMap.get(gt.project_id);
      return {
        id_zadania: gt.id,
        id_projektu: gt.project_id,
        projekt: proj ? proj.name : `Projekt #${gt.project_id}`,
        nazwa_zadania: gt.text || `Zadanie #${gt.id}`,
        postep_procent: normProg,
        status_wykonania: normProg >= 100 ? 'Zakończone' : (normProg > 0 ? 'W toku' : 'Zaplanowane'),
        data_rozpoczecia: formatDateStr(gt.start_date) || '',
        czas_trwania_dni: gt.duration || 1,
        przypisane_do: gt.assigned_to || ''
      };
    });

    // 9b. Tabela: Harmonogramy Projektowe (Projekty zbiorczo)
    const table_gantt_projects = ganttProjects.map(gp => {
      const projTasks = ganttTasks.filter(t => t.project_id === gp.id);
      let pSum = 0;
      let pComp = 0;
      projTasks.forEach(t => {
        const rawP = Number(t.progress) || 0;
        const nP = rawP > 0 && rawP <= 1 ? Math.round(rawP * 100) : Math.round(rawP);
        pSum += nP;
        if (nP >= 100) pComp++;
      });
      const avgP = projTasks.length > 0 ? Math.round(pSum / projTasks.length) : 0;
      return {
        id_projektu: gp.id,
        nazwa_projektu: gp.name,
        opis: gp.description || '',
        liczba_zadan: projTasks.length,
        zakonczonych_zadan: pComp,
        sredni_postep_procent: avgP,
        data_utworzenia: formatDateStr(gp.created_at) || ''
      };
    });

    // 10. Tabela: Oprogramowanie i Firmware
    const table_software = softwareProjects.map(sp => ({
      id_projektu: sp.id,
      nazwa: sp.name,
      wersja: sp.version || 'v1.0.0',
      technologia: sp.tech || 'Embedded/C',
      status: sp.status || 'Gotowy'
    }));

    // Obliczenie wskaźników jakości i gantta
    const totalCasesCountPowerBi = testCaseExecutions.length;
    const passedCasesCountPowerBi = testCaseExecutions.filter(c => ['PASSED', 'ZALICZONY', 'NIE DOTYCZY', 'N/A'].includes((c.status || '').toUpperCase()) || c.is_passed === true).length;
    const testPassRatePowerBi = totalCasesCountPowerBi > 0
      ? Math.round((passedCasesCountPowerBi / totalCasesCountPowerBi) * 100)
      : (testExecutions.length > 0 ? Math.round((testExecutions.filter(t => ['ZAKOŃCZONY', 'Zaliczony', 'PASSED'].includes(t.status)).length / testExecutions.length) * 100) : 100);

    let totalGanttProgSum = 0;
    ganttTasks.forEach(gt => {
      const rawProg = Number(gt.progress) || 0;
      totalGanttProgSum += (rawProg > 0 && rawProg <= 1 ? Math.round(rawProg * 100) : Math.round(rawProg));
    });
    const avgGanttProgPowerBi = ganttTasks.length > 0 ? Math.round(totalGanttProgSum / ganttTasks.length) : 0;

    // Tabela wskaźników KPI
    const table_kpis = [
      { wskaznik: 'Łączna liczba wyprodukowanych wyrobów', wartosc: filteredProducts.length, jednostka: 'szt.' },
      { wskaznik: 'Łączna liczba zamówień', wartosc: filteredOrders.length, jednostka: 'zleceń' },
      { wskaznik: 'Łączna liczba zarejestrowanych usterek', wartosc: filteredIssues.length, jednostka: 'zgłoszeń' },
      { wskaznik: 'Wskaźnik rozwiązania usterek', wartosc: `${filteredIssues.length > 0 ? Math.round((filteredIssues.filter(i => ['Zakończone', 'Zamknięte'].includes(i.status)).length / filteredIssues.length) * 100) : 100}%`, jednostka: '%' },
      { wskaznik: 'Liczba indeksów magazynowych', wartosc: table_components.length, jednostka: 'pozycji' },
      { wskaznik: 'Komponenty o krytycznym stanie magazynowym', wartosc: table_components.filter(c => c.alert_niski_stan.includes('ALARM')).length, jednostka: 'pozycji' },
      { wskaznik: 'Oczekujące dostawy', wartosc: table_deliveries.filter(d => d.status_dostawy === 'Oczekująca').length, jednostka: 'dostaw' },
      { wskaznik: 'Wskaźnik zdawalności testów jakości', wartosc: `${testPassRatePowerBi}%`, jednostka: '%' },
      { wskaznik: 'Średni postęp harmonogramów projektowych Gantta', wartosc: `${avgGanttProgPowerBi}%`, jednostka: '%' },
      { wskaznik: 'Kompletność dokumentacji produktów', wartosc: `${filteredProducts.length > 0 ? Math.round((filteredProducts.filter(p => p.documentation_status?.fat_protocol && p.documentation_status?.soft_path && p.documentation_status?.conformity_declaration && p.documentation_status?.handover_protocol).length / filteredProducts.length) * 100) : 100}%`, jednostka: '%' }
    ];

    // Obsługa pojedynczych tabel
    if (requestedTable === 'produkty' || requestedTable === 'products') return res.json(table_products);
    if (requestedTable === 'zamowienia' || requestedTable === 'orders') return res.json(table_orders);
    if (requestedTable === 'usterki' || requestedTable === 'issues') return res.json(table_issues);
    if (requestedTable === 'klienci' || requestedTable === 'clients') return res.json(table_clients);
    if (requestedTable === 'magazyn' || requestedTable === 'components' || requestedTable === 'komponenty') return res.json(table_components);
    if (requestedTable === 'dostawy' || requestedTable === 'deliveries') return res.json(table_deliveries);
    if (requestedTable === 'testy' || requestedTable === 'tests' || requestedTable === 'jakosc') return res.json(table_tests);
    if (requestedTable === 'gwarancje' || requestedTable === 'warranties') return res.json(table_warranties);
    if (requestedTable === 'gantt' || requestedTable === 'tasks') return res.json(table_gantt);
    if (requestedTable === 'projekty' || requestedTable === 'gantt-projekty') return res.json(table_gantt_projects);
    if (requestedTable === 'software' || requestedTable === 'oprogramowanie') return res.json(table_software);
    if (requestedTable === 'kpi' || requestedTable === 'kpis') return res.json(table_kpis);

    // Domyślna zbiorcza odpowiedź
    res.json({
      dataset_metadata: {
        title: 'System ETA - Zestaw Danych Power BI',
        generated_at: new Date().toISOString(),
        date_filter: {
          od: startDate || 'Początek historii',
          do: endDate || 'Bieżący moment'
        },
        records: {
          produkty: table_products.length,
          zamowienia: table_orders.length,
          usterki: table_issues.length,
          klienci: table_clients.length,
          komponenty: table_components.length,
          dostawy: table_deliveries.length,
          testy: table_tests.length,
          gantt_zadania: table_gantt.length,
          gantt_projekty: table_gantt_projects.length
        }
      },
      tabela_produkty: table_products,
      tabela_zamowienia: table_orders,
      tabela_usterki: table_issues,
      tabela_klienci: table_clients,
      tabela_magazyn_komponenty: table_components,
      tabela_dostawy: table_deliveries,
      tabela_testy_jakosci: table_tests,
      tabela_gwarancje: table_warranties,
      tabela_projekty_gantt: table_gantt,
      tabela_harmonogramy_projekty: table_gantt_projects,
      tabela_oprogramowanie: table_software,
      tabela_kpis: table_kpis
    });
  } catch (error) {
    logger.error('Błąd generowania Power BI Feed: ' + error.message);
    res.status(500).json({ message: 'Błąd generowania Power BI Feed', error: error.message });
  }
});

export default router;
