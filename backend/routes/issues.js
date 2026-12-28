import express from 'express';
import { Op } from 'sequelize';
import Issue from '../models/Issue.js';
import IssueVisit from '../models/IssueVisit.js';
import IssueAttachment from '../models/IssueAttachment.js';
import Product from '../models/Product.js';
import Client from '../models/Client.js';
import Component from '../models/Component.js';
import ComponentSerial from '../models/ComponentSerial.js';
import User from '../models/User.js';
import { sendNotification } from '../services/notificationService.js';

const router = express.Router();

// GET /api/issues - lista zgłoszeń
router.get('/', async (req, res) => {
  try {
    const { search, status, priority, marker, clientId, productId } = req.query;
    const where = {};

    if (status && status !== 'all') {
      where.status = status;
    }
    if (priority && priority !== 'all') {
      where.priority = priority;
    }
    if (marker && marker !== 'all') {
      where.marker = marker;
    }
    if (clientId && clientId !== 'all') {
      where.client_id = clientId;
    }
    if (productId && productId !== 'all') {
      where.product_id = productId;
    }

    if (search) {
      const s = `%${search}%`;
      where[Op.or] = [
        { issue_number: { [Op.like]: s } },
        { description: { [Op.like]: s } },
        { reported_by: { [Op.like]: s } },
        { assigned_to: { [Op.like]: s } },
        { location: { [Op.like]: s } },
        { marker: { [Op.like]: s } }
      ];
    }

    const issues = await Issue.findAll({
      where,
      include: [
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'serial_number', 'marker', 'city', 'address', 'client_id']
        },
        {
          model: Client,
          as: 'client',
          attributes: ['id', 'name', 'company_name', 'city', 'phone', 'email']
        },
        {
          model: Component,
          as: 'component',
          attributes: ['id', 'name', 'index_code', 'category']
        },
        {
          model: ComponentSerial,
          as: 'serial',
          attributes: ['id', 'serial_number', 'status']
        },
        {
          model: ComponentSerial,
          as: 'replacement_serial',
          attributes: ['id', 'serial_number', 'status']
        },
        {
          model: IssueVisit,
          as: 'visits'
        },
        {
          model: IssueAttachment,
          as: 'attachments'
        }
      ],
      order: [['created_at', 'DESC']]
    });

    res.json(issues);
  } catch (error) {
    console.error('Błąd pobierania usterek:', error);
    res.status(500).json({ error: 'Błąd pobierania listy usterek: ' + error.message });
  }
});

// GET /api/issues/stats - statystyki KPI dla panelu
router.get('/stats', async (req, res) => {
  try {
    const total = await Issue.count();
    const active = await Issue.count({
      where: {
        status: { [Op.notIn]: ['Zakończone', 'Zamknięte'] }
      }
    });
    const critical = await Issue.count({
      where: {
        priority: 'Krytyczny',
        status: { [Op.notIn]: ['Zakończone', 'Zamknięte'] }
      }
    });
    const inRepair = await Issue.count({
      where: {
        status: 'W trakcie naprawy'
      }
    });
    const planned = await Issue.count({
      where: {
        planned_visit_date: { [Op.ne]: null },
        status: { [Op.notIn]: ['Zakończone', 'Zamknięte'] }
      }
    });
    const closed = await Issue.count({
      where: {
        status: { [Op.in]: ['Zakończone', 'Zamknięte'] }
      }
    });

    res.json({
      total,
      active,
      critical,
      inRepair,
      planned,
      closed
    });
  } catch (error) {
    console.error('Błąd pobierania statystyk usterek:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/issues/:id - szczegóły pojedynczej usterki
router.get('/:id', async (req, res) => {
  try {
    const issue = await Issue.findByPk(req.params.id, {
      include: [
        {
          model: Product,
          as: 'product'
        },
        {
          model: Client,
          as: 'client'
        },
        {
          model: Component,
          as: 'component'
        },
        {
          model: ComponentSerial,
          as: 'serial'
        },
        {
          model: ComponentSerial,
          as: 'replacement_serial'
        },
        {
          model: IssueVisit,
          as: 'visits'
        },
        {
          model: IssueAttachment,
          as: 'attachments'
        }
      ]
    });

    if (!issue) {
      return res.status(404).json({ error: 'Nie znaleziono usterki o podanym ID' });
    }

    res.json(issue);
  } catch (error) {
    console.error('Błąd pobierania usterki:', error);
    res.status(500).json({ error: error.message });
  }
});

// Helper do generowania numeru zgłoszenia
export const generateIssueNumber = async () => {
  const currentYear = new Date().getFullYear();
  const count = await Issue.count();
  const padded = String(count + 1).padStart(4, '0');
  return `UST-${currentYear}-${padded}`;
};

// Helper do bezpiecznego czyszczenia dat i ID (zapobiega błędom 'Invalid date' / '' w MySQL)
const sanitizeIssueData = (data) => {
  const sanitizeDate = (val) => {
    if (!val || val === '' || val === 'Invalid date' || val === 'Invalid Date' || val === '0000-00-00') {
      return null;
    }
    const d = new Date(val);
    if (isNaN(d.getTime())) return null;
    return typeof val === 'string' && val.includes('T') ? val.split('T')[0] : val;
  };

  const sanitizeInt = (val) => {
    if (val === '' || val === null || val === undefined || isNaN(Number(val))) return null;
    return parseInt(val, 10);
  };

  ['product_id', 'client_id', 'component_id', 'component_serial_id', 'replacement_serial_id', 'assigned_to_id'].forEach(field => {
    if (field in data) {
      data[field] = sanitizeInt(data[field]);
    }
  });

  ['repair_date', 'planned_visit_date'].forEach(field => {
    if (field in data) {
      data[field] = sanitizeDate(data[field]);
    }
  });

  if ('reported_at' in data) {
    data.reported_at = sanitizeDate(data.reported_at) || new Date();
  }

  return data;
};

// POST /api/issues - nowe zgłoszenie usterki
router.post('/', async (req, res) => {
  try {
    const data = sanitizeIssueData({ ...req.body });

    if (!data.issue_number) {
      data.issue_number = await generateIssueNumber();
    }

    // Jeśli podano product_id, a brakuje klienta/markera/lokalizacji, uzupełnij z produktu
    if (data.product_id) {
      const product = await Product.findByPk(data.product_id);
      if (product) {
        if (!data.client_id && product.client_id) data.client_id = product.client_id;
        if (!data.marker && product.marker) data.marker = product.marker;
        if (!data.location && (product.city || product.address)) {
          data.location = [product.city, product.address].filter(Boolean).join(', ');
        }

        // Automatyczna zmiana statusu urządzenia na "Serwis"
        const isClosed = ['Zakończone', 'Zamknięte'].includes(data.status);
        if (!isClosed && data.set_product_service_status !== false) {
          if (product.status !== 'Serwis') {
            await product.update({ status: 'Serwis' });
          }
        }
      }
    }

    const issue = await Issue.create(data);
    
    // Powiadomienia
    const allUsers = await User.findAll();
    for (const u of allUsers) {
      if (issue.assigned_to_id && String(u.id) === String(issue.assigned_to_id)) {
        // Powiadomienie dla przypisanej osoby
        sendNotification(
          u.id, 
          'issues', 
          null, 
          'Nowe przypisanie do usterki', 
          `Zostałeś przypisany do nowej usterki: ${issue.issue_number}`,
          `/issues`
        );
      } else if (String(u.id) !== String(req.user.id)) {
        // Powiadomienie dla wszystkich innych o nowej usterce (oprócz twórcy)
        sendNotification(
          u.id,
          'issues',
          null,
          'Nowa usterka',
          `Zgłoszono nową usterkę: ${issue.issue_number}`,
          `/issues`
        );
      }
    }

    res.status(201).json(issue);
  } catch (error) {
    console.error('Błąd tworzenia usterki:', error);
    res.status(500).json({ error: 'Błąd tworzenia usterki: ' + error.message });
  }
});

// PUT /api/issues/:id - aktualizacja usterki
router.put('/:id', async (req, res) => {
  try {
    const issue = await Issue.findByPk(req.params.id);
    if (!issue) {
      return res.status(404).json({ error: 'Nie znaleziono usterki o podanym ID' });
    }

    const data = sanitizeIssueData({ ...req.body });

    // Auto data zamknięcia/naprawy jeśli zmieniono status na zamknięte/zakończone
    const isNowClosing = ['Zakończone', 'Zamknięte'].includes(data.status) && !['Zakończone', 'Zamknięte'].includes(issue.status);
    if (['Zakończone', 'Zamknięte'].includes(data.status)) {
      if (!data.repair_date && !issue.repair_date) {
        data.repair_date = new Date().toISOString().split('T')[0];
      }
      if (!issue.closed_at) {
        data.closed_at = new Date();
      }
    }

    // Automatyczne przywrócenie statusu urządzenia przy zamknięciu usterki
    if (isNowClosing && issue.product_id && data.restore_product_status !== false) {
      try {
        const product = await Product.findByPk(issue.product_id);
        if (product && product.status === 'Serwis') {
          const otherActiveCount = await Issue.count({
            where: {
              product_id: issue.product_id,
              id: { [Op.ne]: issue.id },
              status: { [Op.notIn]: ['Zakończone', 'Zamknięte'] }
            }
          });
          if (otherActiveCount === 0) {
            const targetStatus = typeof data.restore_product_status === 'string' ? data.restore_product_status : 'Zainstalowane';
            await product.update({ status: targetStatus });
          }
        }
      } catch (err) {
        console.warn('Nie udało się zaktualizować statusu produktu przy zamknięciu usterki:', err.message);
      }
    }

    // Jeśli wskazano nowy numer seryjny zamienny, możemy zaktualizować status w ComponentSerial
    if (data.replacement_serial_id && data.replacement_serial_id !== issue.replacement_serial_id) {
      await ComponentSerial.update(
        { status: 'zużyty', notes: `Zamontowano w ramach zgłoszenia ${issue.issue_number || issue.id}` },
        { where: { id: data.replacement_serial_id } }
      );
    }

    const previousAssignedToId = issue.assigned_to_id;
    const previousStatus = issue.status;
    await issue.update(data);
    
    // Powiadomienie jeśli przypisanie się zmieniło lub nowo przypisano
    if (data.assigned_to_id && String(data.assigned_to_id) !== String(previousAssignedToId) && String(data.assigned_to_id) !== String(req.user.id)) {
      sendNotification(
        data.assigned_to_id, 
        'issues', 
        null, 
        'Przypisano usterkę', 
        `Zostałeś przypisany do usterki: ${issue.issue_number}`,
        `/issues`
      );
    }

    // Powiadomienie o zmianie statusu
    if (data.status && data.status !== previousStatus && issue.assigned_to_id && String(issue.assigned_to_id) !== String(req.user.id)) {
      sendNotification(
        issue.assigned_to_id,
        'issues',
        null,
        'Zmiana statusu usterki',
        `Usterka ${issue.issue_number || issue.id} zmieniła status na: ${data.status}`,
        `/issues`
      );
    }
    res.json(issue);
  } catch (error) {
    console.error('Błąd aktualizacji usterki:', error);
    res.status(500).json({ error: 'Błąd aktualizacji usterki: ' + error.message });
  }
});

// DELETE /api/issues/:id - usunięcie usterki
router.delete('/:id', async (req, res) => {
  try {
    const issue = await Issue.findByPk(req.params.id);
    if (!issue) {
      return res.status(404).json({ error: 'Nie znaleziono usterki' });
    }

    await IssueVisit.destroy({ where: { issue_id: issue.id } });
    await IssueAttachment.destroy({ where: { issue_id: issue.id } });
    await issue.destroy();

    res.json({ message: 'Zgłoszenie zostało pomyślnie usunięte' });
  } catch (error) {
    console.error('Błąd usuwania usterki:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/issues/:id/visits - dodanie wizyty
router.post('/:id/visits', async (req, res) => {
  try {
    const issue = await Issue.findByPk(req.params.id);
    if (!issue) return res.status(404).json({ error: 'Nie znaleziono usterki' });

    const visit = await IssueVisit.create({
      issue_id: issue.id,
      ...req.body
    });

    // Jeśli data wizyty jest ustawiona, możemy zaktualizować planned_visit_date w usterce
    if (req.body.visit_date) {
      await issue.update({ planned_visit_date: req.body.visit_date });
    }

    res.status(201).json(visit);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/issues/:id/visits/:visitId - usunięcie wizyty
router.delete('/:id/visits/:visitId', async (req, res) => {
  try {
    const visit = await IssueVisit.findOne({
      where: { id: req.params.visitId, issue_id: req.params.id }
    });
    if (!visit) return res.status(404).json({ error: 'Nie znaleziono wizyty' });

    await visit.destroy();
    res.json({ message: 'Wizyta usunięta' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/issues/:id/attachments - dodanie załącznika
router.post('/:id/attachments', async (req, res) => {
  try {
    const issue = await Issue.findByPk(req.params.id);
    if (!issue) return res.status(404).json({ error: 'Nie znaleziono usterki' });

    const attachment = await IssueAttachment.create({
      issue_id: issue.id,
      ...req.body
    });

    res.status(201).json(attachment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/issues/:id/attachments/:attId - usunięcie załącznika
router.delete('/:id/attachments/:attId', async (req, res) => {
  try {
    const attachment = await IssueAttachment.findOne({
      where: { id: req.params.attId, issue_id: req.params.id }
    });
    if (!attachment) return res.status(404).json({ error: 'Nie znaleziono załącznika' });

    await attachment.destroy();
    res.json({ message: 'Załącznik usunięty' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
