import express from 'express';
import { Op } from 'sequelize';
import Issue from '../models/Issue.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Component from '../models/Component.js';
import Delivery from '../models/Delivery.js';
import Document from '../models/Document.js';
import DocumentVersion from '../models/DocumentVersion.js';
import DocumentComment from '../models/DocumentComment.js';
import Client from '../models/Client.js';
import TestExecution from '../models/TestExecution.js';
import TestCaseExecution from '../models/TestCaseExecution.js';
import SoftwareProject from '../models/SoftwareProject.js';
import SoftwareIteration from '../models/SoftwareIteration.js';
import { protect } from '../middleware/authMiddleware.js';
import sequelize from '../config/db.js';
import { generateAnalyticsReport } from '../services/analyticsService.js';

const router = express.Router();

// GET /api/dashboard/analytics - Pełny model analityczny BI dla głównego kokpitu
router.get('/analytics', protect, async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const analytics = await generateAnalyticsReport(startDate, endDate);
    res.json(analytics);
  } catch (error) {
    console.error('Błąd pobierania analityki dla głównego dashboardu:', error);
    res.status(500).json({ message: 'Błąd generowania analityki', error: error.message });
  }
});

// GET /api/dashboard/summary
router.get('/summary', protect, async (req, res) => {
  try {
    // 1. Zgłoszenia (Issues)
    const activeIssuesCount = await Issue.count({
      where: { status: { [Op.ne]: 'Zakończone' } }
    });
    const highPriorityIssuesCount = await Issue.count({
      where: { status: { [Op.ne]: 'Zakończone' }, priority: 'Wysoki' }
    });
    const recentIssues = await Issue.findAll({
      where: { status: { [Op.ne]: 'Zakończone' } },
      order: [['created_at', 'DESC']],
      limit: 5,
      attributes: ['id', 'issue_number', 'description', 'priority', 'status', 'created_at']
    });

    // 2. Zamówienia (Orders)
    const activeOrdersCount = await Order.count({
      where: { status: { [Op.notIn]: ['zakończone', 'anulowane'] } }
    });
    const upcomingOrders = await Order.findAll({
      where: { 
        status: { [Op.notIn]: ['zakończone', 'anulowane'] },
        reception_date: { [Op.ne]: null }
      },
      order: [['reception_date', 'ASC']],
      limit: 5,
      attributes: ['id', 'name', 'order_number', 'reception_date', 'status']
    });

    // 2b. Produkty (Products)
    const activeProductsCount = await Product.count({
      where: { status: { [Op.notIn]: ['Wydane', 'Anulowane'] } }
    });

    // 3. Klienci (Clients)
    const totalClientsCount = await Client.count();

    // 4. Magazyn (Components & Deliveries)
    const allComponents = await Component.findAll({ attributes: ['id', 'current_stock', 'min_stock'] });
    const lowStockCount = allComponents.filter(c => c.current_stock <= c.min_stock).length;
    
    const pendingDeliveries = await Delivery.findAll({
      where: { status: 'Oczekująca' },
      order: [['expected_date', 'ASC']],
      limit: 5,
      attributes: ['id', 'supplier_name', 'expected_date']
    });

    // 5. Dokumenty (Documents)
    // Moje akcje: dokumenty, gdzie currentUser jest weryfikatorem lub zatwierdzającym
    let myActionDocuments = await Document.findAll({
      where: {
        [Op.or]: [
          { reviewer_id: req.user.id, status: 'ZGŁOSZONO DO WERYFIKACJI' },
          { approver_id: req.user.id, status: 'ZWERYFIKOWANY' }
        ]
      },
      attributes: ['id', 'title', 'current_version', 'status', 'createdAt']
    });
    
    // Jeśli użytkownik jest adminem, dodajemy też dokumenty oczekujące na korektę
    if (req.user.is_admin) {
      const pendingVersions = await DocumentVersion.findAll({
        where: { status: 'pending_correction' },
        include: [{ model: Document, as: 'document', attributes: ['id', 'title'] }]
      });
      const correctionDocs = pendingVersions.filter(v => v.document).map(v => ({
        id: v.document.id,
        title: v.document.title,
        current_version: v.version_string,
        status: 'Korekta oczekująca',
        createdAt: v.createdAt,
        is_correction: true
      }));
      // Filtrujemy by nie dodać podwójnie
      const existingIds = new Set(myActionDocuments.map(d => d.id));
      for (const cd of correctionDocs) {
        if (!existingIds.has(cd.id)) {
          myActionDocuments.push(cd);
        }
      }
    }

    const recentDocuments = await Document.findAll({
      order: [['createdAt', 'DESC']],
      limit: 5,
      attributes: ['id', 'title', 'current_version', 'createdAt', 'status']
    });

    // 6. Testy (Test Executions)
    const activeTestsRaw = await TestExecution.findAll({
      where: { status: 'W TRAKCIE' },
      include: [
        { model: Product, as: 'product', attributes: ['name'] },
        { model: TestCaseExecution, as: 'cases', attributes: ['status'] }
      ],
      attributes: ['id', 'status', 'createdAt']
    });

    const activeTests = activeTestsRaw.map(test => {
      const totalCases = test.cases ? test.cases.length : 0;
      const completedCases = test.cases ? test.cases.filter(c => ['ZALICZONY', 'Zaliczony', 'Nie Dotyczy', 'PASSED', 'N/A'].includes(c.status)).length : 0;
      const progress = totalCases > 0 ? Math.round((completedCases / totalCases) * 100) : 0;
      return {
        id: test.id,
        status: test.status,
        createdAt: test.createdAt,
        product: test.product,
        progress
      };
    });

    // 7. Oprogramowanie (Software)
    const pendingSoftware = await SoftwareProject.findAll({
      where: { status: 'Czeka na zatwierdzenie' },
      attributes: ['id', 'version', 'status', 'createdAt']
    });

    // 8. Komentarze Dokumentów (Document Comments)
    const recentComments = await DocumentComment.findAll({
      where: { status: { [Op.notIn]: ['ZAKOŃCZONE', 'ZATWIERDZONE', 'ZREALIZOWANE', 'Zamknięte', 'Zakończone'] } },
      include: [{ 
        model: Document, 
        as: 'document', 
        attributes: ['id', 'document_number', 'creator_id'],
        where: { creator_id: req.user.id }
      }],
      order: [['created_at', 'DESC']],
      limit: 20,
    });

    // 9. Dane do wykresów (Charts Data)
    const orderStatusCounts = await Order.findAll({
      attributes: ['status', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
      group: ['status']
    });
    
    const issuePriorityCounts = await Issue.findAll({
      attributes: ['priority', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
      group: ['priority']
    });

    // 10. Wykres trendu zamówień (ostatnie 12 miesięcy)
    const today = new Date();
    const twelveMonthsAgo = new Date();
    twelveMonthsAgo.setMonth(today.getMonth() - 11);
    twelveMonthsAgo.setDate(1); // od pierwszego dnia miesiąca 12 msc temu

    const orderTrendRaw = await Order.findAll({
      attributes: [
        [sequelize.fn('DATE_FORMAT', sequelize.col('reception_date'), '%Y-%m'), 'month'],
        [sequelize.fn('COUNT', sequelize.col('id')), 'count']
      ],
      where: {
        reception_date: {
          [Op.gte]: twelveMonthsAgo
        }
      },
      group: [sequelize.fn('DATE_FORMAT', sequelize.col('reception_date'), '%Y-%m')],
      order: [[sequelize.fn('DATE_FORMAT', sequelize.col('reception_date'), '%Y-%m'), 'ASC']]
    });

    const orderTrendMap = new Map();
    orderTrendRaw.forEach(t => orderTrendMap.set(t.get('month'), parseInt(t.get('count'), 10)));
    
    const orderTrend = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const mFormat = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      orderTrend.push({ month: mFormat, count: orderTrendMap.get(mFormat) || 0 });
    }

    // 11. Top Kategorie Zamawianych Produktów (używamy pola name z Product)
    const topCategoriesRaw = await Product.findAll({
      attributes: [
        'name',
        [sequelize.fn('COUNT', sequelize.col('id')), 'count']
      ],
      where: {
        order_id: { [Op.ne]: null }
      },
      group: ['name'],
      order: [[sequelize.literal('count'), 'DESC']],
      limit: 5
    });

    const topCategories = topCategoriesRaw.map(t => ({ name: t.name, count: parseInt(t.get('count'), 10) }));

    res.json({
      issues: {
        active: activeIssuesCount,
        highPriority: highPriorityIssuesCount,
        recent: recentIssues
      },
      orders: {
        active: activeOrdersCount,
        upcoming: upcomingOrders
      },
      products: {
        active: activeProductsCount
      },
      clients: {
        total: totalClientsCount
      },
      inventory: {
        lowStock: lowStockCount,
        totalItems: allComponents.length,
        pendingDeliveries
      },
      documents: {
        recent: recentDocuments,
        myActions: myActionDocuments
      },
      tests: {
        active: activeTests
      },
      software: {
        pending: pendingSoftware
      },
      documentComments: {
        recent: recentComments
      },
      charts: {
        orderStatuses: orderStatusCounts,
        issuePriorities: issuePriorityCounts,
        orderTrend: orderTrend,
        topCategories: topCategories
      }
    });
  } catch (error) {
    console.error('Błąd pobierania statystyk dashboardu:', error);
    res.status(500).json({ message: 'Błąd pobierania statystyk dashboardu', error: error.message });
  }
});

export default router;
