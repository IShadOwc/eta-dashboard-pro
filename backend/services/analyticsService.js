import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Issue from '../models/Issue.js';
import Client from '../models/Client.js';
import Component from '../models/Component.js';
import Delivery from '../models/Delivery.js';
import TestExecution from '../models/TestExecution.js';
import TestCaseExecution from '../models/TestCaseExecution.js';
import SoftwareProject from '../models/SoftwareProject.js';
import GanttTask from '../models/GanttTask.js';
import GanttProject from '../models/GanttProject.js';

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

/**
 * Główny generator raportu analitycznego BI
 */
export async function generateAnalyticsReport(startDate, endDate) {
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

    const line = (o.railway_line || 'Brak linii').trim();
    orderLineMap[line] = (orderLineMap[line] || 0) + 1;

    const st = o.status || 'Nowe';
    orderStatusMap[st] = (orderStatusMap[st] || 0) + 1;

    const oMonth = formatMonthStr(o.order_date) || formatMonthStr(o.reception_date) || formatMonthStr(o.created_at) || formatMonthStr(o.createdAt);
    if (oMonth) {
      orderMonthlyMap[oMonth] = (orderMonthlyMap[oMonth] || 0) + 1;
    }

    const doc = o.documentation_status || {};
    const isDoc = !!doc.order_document;
    const isHandover = !!doc.handover_protocol;
    const isType = !!doc.type_declaration;

    if (!isDoc) orderMissingDocs.order_document++;
    if (!isHandover) orderMissingDocs.handover_protocol++;
    if (!isType) orderMissingDocs.type_declaration++;

    if (isDoc && isHandover && isType) {
      orderDocCompleteCount++;
    }
  });

  const totalOrdersCount = filteredOrders.length;
  const ordersByCity = Object.entries(orderCityMap)
    .map(([city, count]) => ({ city, count }))
    .sort((a, b) => b.count - a.count);

  const ordersByLine = Object.entries(orderLineMap)
    .map(([line, count]) => ({ line, count }))
    .sort((a, b) => b.count - a.count);

  const ordersByStatus = Object.entries(orderStatusMap)
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count);

  const upcomingDeadlines = filteredOrders
    .filter(o => o.reception_date && !['zakończone', 'anulowane'].includes((o.status || '').toLowerCase()))
    .map(o => ({
      id: o.id,
      name: o.name || `Zamówienie #${o.id}`,
      order_number: o.order_number,
      reception_date: formatDateStr(o.reception_date),
      city: o.city,
      status: o.status
    }))
    .sort((a, b) => a.reception_date.localeCompare(b.reception_date))
    .slice(0, 10);

  // 3. ANALITYKA KLIENTÓW
  const clientOrderCountMap = {};
  const recipientCountMap = {};
  filteredOrders.forEach(o => {
    if (o.client_id) {
      clientOrderCountMap[o.client_id] = (clientOrderCountMap[o.client_id] || 0) + 1;
    }
    const rec = (o.recipient_name || '').trim();
    if (rec) {
      recipientCountMap[rec] = (recipientCountMap[rec] || 0) + 1;
    }
  });

  const topClients = Object.entries(clientOrderCountMap)
    .map(([cId, count]) => {
      const client = clientsMap.get(Number(cId));
      return {
        id: Number(cId),
        name: client ? client.name : `Klient #${cId}`,
        ordersCount: count,
        city: client?.city || '',
        nip: client?.nip || ''
      };
    })
    .sort((a, b) => b.ordersCount - a.count);

  const topRecipients = Object.entries(recipientCountMap)
    .map(([recipient, count]) => ({ recipient, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // 4. ANALITYKA USTEREK & SERWISU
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
  const criticalStockList = componentsComparison.filter(c => c.is_low).slice(0, 15);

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
  const upcomingDeliveries = deliveries.filter(d => d.status === 'Oczekująca').slice(0, 8).map(d => ({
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
            serial_number: p.serial_number,
            warranty_date: wDate,
            client_name: client ? client.name : 'Nieprzypisany'
          });
        }
      } else {
        expiredWarrantiesCount++;
      }
    }
  });

  // 9. KONTROLA JAKOŚCI & TESTY
  const testStatusMap = {};
  let totalCasesCount = 0;
  let passedCasesCount = 0;
  let failedCasesCount = 0;
  let pendingCasesCount = 0;

  testCaseExecutions.forEach(tc => {
    totalCasesCount++;
    const st = (tc.status || '').toUpperCase();
    if (['PASSED', 'ZALICZONY', 'NIE DOTYCZY', 'N/A'].includes(st) || tc.is_passed === true) {
      passedCasesCount++;
    } else if (['FAILED', 'NIEZALICZONY', 'BŁĄD'].includes(st)) {
      failedCasesCount++;
    } else {
      pendingCasesCount++;
    }
  });

  testExecutions.forEach(te => {
    const st = te.status || 'W toku';
    testStatusMap[st] = (testStatusMap[st] || 0) + 1;
  });

  const testsByStatus = Object.entries(testStatusMap).map(([status, count]) => ({ status, count }));
  const testPassRate = totalCasesCount > 0 ? Math.round((passedCasesCount / totalCasesCount) * 100) : 100;
  const passedTests = testStatusMap['Zakończony'] || testStatusMap['PASSED'] || 0;

  const executionsDetails = testExecutions.slice(0, 10).map(te => {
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
  let regularTasksCount = 0;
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
      groups: [],
      tasks: []
    };
  });

  ganttTasks.forEach(gt => {
    const rawProg = Number(gt.progress) || 0;
    const normProg = rawProg > 0 && rawProg <= 1 ? Math.round(rawProg * 100) : Math.round(rawProg);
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
        groups: [],
        tasks: []
      };
    }
    const pStat = projectStatsMap[pId];

    // Rozróżnienie grup (type === 'project') i pojedynczych zadań
    if (gt.type === 'project') {
      pStat.groups.push({
        id: gt.id,
        name: gt.text || `Grupa #${gt.id}`,
        color: gt.color || '#8b5cf6',
        progress: normProg,
        parent: gt.parent || 0,
        childrenCount: 0,
        completed: 0,
        inProgress: 0,
        planned: 0
      });
    } else {
      regularTasksCount++;
      totalProgressSum += normProg;
      const st = normProg >= 100 || gt.task_status === 'done' ? 'Zakończone' : ((normProg > 0 || gt.task_status === 'in_progress') ? 'W toku' : 'Zaplanowane');
      taskStatusMap[st] = (taskStatusMap[st] || 0) + 1;

      pStat.totalTasks++;
      pStat.progressSum += normProg;
      if (st === 'Zakończone') pStat.completed++;
      else if (st === 'W toku') pStat.inProgress++;
      else pStat.planned++;

      pStat.tasks.push({
        id: gt.id,
        text: gt.text || `Zadanie #${gt.id}`,
        progress: normProg,
        status: st,
        task_status: gt.task_status,
        duration: gt.duration,
        parent: gt.parent || 0,
        start_date: formatDateStr(gt.start_date),
        assigned_to: gt.assigned_to || ''
      });
    }
  });

  // Obliczenie wskaźników dla każdej grupy na podstawie zadań potomnych (parent === group.id)
  Object.values(projectStatsMap).forEach(pStat => {
    pStat.groups.forEach(group => {
      const children = pStat.tasks.filter(t => String(t.parent) === String(group.id));
      group.childrenCount = children.length;
      if (children.length > 0) {
        let progSum = 0;
        children.forEach(c => {
          progSum += c.progress;
          if (c.status === 'Zakończone') group.completed++;
          else if (c.status === 'W toku') group.inProgress++;
          else group.planned++;
        });
        group.avgProgress = Math.round(progSum / children.length);
      } else {
        group.avgProgress = group.progress || 0;
      }
    });
  });

  const tasksByStatus = Object.entries(taskStatusMap).map(([status, count]) => ({ status, count }));
  const avgTaskProgress = regularTasksCount > 0 ? Math.round(totalProgressSum / regularTasksCount) : (ganttTasks.length > 0 ? Math.round(totalProgressSum / ganttTasks.length) : 0);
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

  return {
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
      upcomingDeadlines,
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
  };
}
