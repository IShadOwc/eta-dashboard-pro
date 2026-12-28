import express from 'express';
import BOMTemplate from '../models/BOMTemplate.js';
import BOMTemplateItem from '../models/BOMTemplateItem.js';
import Component from '../models/Component.js';
import Delivery from '../models/Delivery.js';
import DeliveryItem from '../models/DeliveryItem.js';
import logger from '../utils/logger.js';
import sequelize from '../config/db.js';

const router = express.Router();

// Pobierz wszystkie szablony
router.get('/', async (req, res) => {
  try {
    const templates = await BOMTemplate.findAll({
      order: [['name', 'ASC']],
      include: [{ 
        model: BOMTemplateItem, 
        as: 'items',
        include: [
          { model: Component, as: 'component' },
          { model: BOMTemplate, as: 'sub_template' }
        ]
      }]
    });
    res.json(templates);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Pobierz jeden szablon ze szczegółami
router.get('/:id', async (req, res) => {
  try {
    const template = await BOMTemplate.findByPk(req.params.id, {
      include: [{ 
        model: BOMTemplateItem, 
        as: 'items',
        include: [
          { model: Component, as: 'component' },
          { model: BOMTemplate, as: 'sub_template' }
        ]
      }]
    });
    if (!template) {
      return res.status(404).json({ message: 'Nie znaleziono szablonu' });
    }
    res.json(template);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Pobierz spłaszczoną strukturę komponentów szablonu (np. dla ProductModal)
router.get('/:id/flatten', async (req, res) => {
  try {
    const flattenTemplate = async (templateId, multiplier = 1, visited = new Set()) => {
      if (visited.has(templateId)) {
        logger.warn(`Circular reference detected in BOM templates for template ID: ${templateId}`);
        return [];
      }
      visited.add(templateId);
      
      const t = await BOMTemplate.findByPk(templateId, {
        include: [{ 
          model: BOMTemplateItem, 
          as: 'items'
        }]
      });
      if (!t) return [];
      
      const getQty = (item) => {
        if (!item.parent_item_id) return item.quantity;
        const parent = t.items.find(i => i.id === item.parent_item_id);
        return parent ? item.quantity * getQty(parent) : item.quantity;
      };

      let flatItems = [];
      for (const item of t.items) {
        const currentQty = getQty(item) * multiplier;
        if (item.component_id) {
          flatItems.push({
            component_id: item.component_id,
            quantity: currentQty
          });
        } else if (item.sub_template_id) {
          const subItems = await flattenTemplate(item.sub_template_id, currentQty, new Set(visited));
          flatItems = flatItems.concat(subItems);
        }
      }
      return flatItems;
    };

    const result = await flattenTemplate(req.params.id, 1);
    
    // Agreguj duplikaty
    const aggregated = result.reduce((acc, current) => {
      const existing = acc.find(item => item.component_id === current.component_id);
      if (existing) {
        existing.quantity += current.quantity;
      } else {
        acc.push(current);
      }
      return acc;
    }, []);

    // Fetch component details for the aggregated items
    const componentIds = aggregated.map(a => a.component_id);
    const components = await Component.findAll({
      where: { id: componentIds },
      attributes: ['id', 'name', 'index_code', 'current_stock']
    });

    const finalResult = aggregated.map(a => {
      const comp = components.find(c => c.id === a.component_id);
      return {
        ...a,
        name: comp ? comp.name : 'Nieznany',
        index_code: comp ? comp.index_code : '-',
        stock: comp ? comp.current_stock : 0
      };
    });

    res.json(finalResult);
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera przy spłaszczaniu BOM', error: error.message });
  }
});

// POST /api/bom-templates/calculate-demand
// Zaawansowany kalkulator zapotrzebowania materiałowego (MRP) dla partii produkcyjnej
router.post('/calculate-demand', async (req, res) => {
  try {
    const { plans } = req.body;
    const planList = Array.isArray(plans) 
      ? plans 
      : (req.body.template_id ? [{ template_id: req.body.template_id, quantity: req.body.quantity || 1 }] : []);

    if (planList.length === 0) {
      return res.status(400).json({ message: 'Wymagane jest podanie przynajmniej jednego planu produkcyjnego (szablon BOM oraz ilość)' });
    }

    const flattenTemplate = async (templateId, multiplier = 1, visited = new Set()) => {
      if (visited.has(templateId)) {
        return [];
      }
      visited.add(templateId);

      const t = await BOMTemplate.findByPk(templateId, {
        include: [{ model: BOMTemplateItem, as: 'items' }]
      });
      if (!t) return [];

      const getQty = (item) => {
        if (!item.parent_item_id) return item.quantity;
        const parent = t.items.find(i => i.id === item.parent_item_id);
        return parent ? item.quantity * getQty(parent) : item.quantity;
      };

      let flatItems = [];
      for (const item of t.items) {
        const currentQty = getQty(item) * multiplier;
        if (item.component_id) {
          flatItems.push({
            component_id: item.component_id,
            quantity: currentQty
          });
        } else if (item.sub_template_id) {
          const subItems = await flattenTemplate(item.sub_template_id, currentQty, new Set(visited));
          flatItems = flatItems.concat(subItems);
        }
      }
      return flatItems;
    };

    // Oblicz zagregowane zapotrzebowanie dla wszystkich pozycji planu
    const aggregatedDemand = new Map();
    const planDetails = [];

    for (const p of planList) {
      const templateId = Number(p.template_id);
      const qty = Math.max(1, Number(p.quantity) || 1);
      const template = await BOMTemplate.findByPk(templateId);
      if (template) {
        planDetails.push({
          template_id: template.id,
          template_name: template.name,
          quantity: qty
        });

        const flatItems = await flattenTemplate(template.id, qty);
        flatItems.forEach(item => {
          const current = aggregatedDemand.get(item.component_id) || 0;
          aggregatedDemand.set(item.component_id, current + item.quantity);
        });
      }
    }

    const componentIds = Array.from(aggregatedDemand.keys());
    if (componentIds.length === 0) {
      return res.json({
        summary: {
          total_distinct_components: 0,
          ready_components_count: 0,
          shortage_components_count: 0,
          readiness_percentage: 100,
          can_produce: true
        },
        plans: planDetails,
        items: [],
        shortages: []
      });
    }

    // Pobierz dane komponentów
    const components = await Component.findAll({
      where: { id: componentIds }
    });

    // Pobierz oczekujące dostawy dla tych komponentów
    const pendingDeliveries = await DeliveryItem.findAll({
      where: { component_id: componentIds },
      include: [{
        model: Delivery,
        as: 'delivery',
        where: { status: 'Oczekująca' }
      }]
    });

    const incomingMap = new Map();
    pendingDeliveries.forEach(pi => {
      const cId = pi.component_id;
      incomingMap.set(cId, (incomingMap.get(cId) || 0) + (pi.quantity || 0));
    });

    // Zbuduj szczegółowe pozycje zapotrzebowania
    let readyCount = 0;
    let shortageCount = 0;
    const items = [];
    const shortages = [];

    for (const comp of components) {
      const required = aggregatedDemand.get(comp.id) || 0;
      const currentStock = comp.current_stock ?? 0;
      const minStock = comp.min_stock ?? 0;
      const incoming = incomingMap.get(comp.id) || 0;
      const balance = currentStock - required;
      const deficit = balance < 0 ? Math.abs(balance) : 0;
      const stockAfterProduction = balance;
      const isShortage = deficit > 0;
      const coveredByIncoming = isShortage && incoming >= deficit;

      let status = 'DOSTĘPNE';
      if (isShortage) {
        status = coveredByIncoming ? 'BRAK (W drodze z dostawy)' : 'KRYTYCZNY BRAK';
        shortageCount++;
      } else {
        readyCount++;
        if (stockAfterProduction < minStock) {
          status = 'DOSTĘPNE (Spadek poniżej min)';
        }
      }

      const itemData = {
        component_id: comp.id,
        name: comp.name,
        index_code: comp.index_code || '-',
        category: comp.category || 'Ogólne',
        unit: comp.unit_of_measure || 'szt.',
        required_quantity: required,
        current_stock: currentStock,
        min_stock: minStock,
        incoming_stock: incoming,
        balance: balance,
        deficit: deficit,
        stock_after_production: stockAfterProduction,
        status,
        is_shortage: isShortage,
        covered_by_incoming: coveredByIncoming
      };

      items.push(itemData);
      if (isShortage) {
        shortages.push(itemData);
      }
    }

    // Sortowanie: braki na samej górze
    items.sort((a, b) => b.deficit - a.deficit || a.name.localeCompare(b.name));
    shortages.sort((a, b) => b.deficit - a.deficit);

    const totalDistinct = items.length;
    const readiness = totalDistinct > 0 ? Math.round((readyCount / totalDistinct) * 100) : 100;

    res.json({
      summary: {
        total_distinct_components: totalDistinct,
        ready_components_count: readyCount,
        shortage_components_count: shortageCount,
        readiness_percentage: readiness,
        can_produce: shortageCount === 0
      },
      plans: planDetails,
      items,
      shortages
    });
  } catch (error) {
    logger.error('Błąd kalkulacji zapotrzebowania MRP: ' + error.message);
    res.status(500).json({ message: 'Błąd kalkulacji zapotrzebowania MRP', error: error.message });
  }
});

// Utwórz nowy szablon z pozycjami
router.post('/', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { name, description, items } = req.body;
    
    if (!name) {
      await transaction.rollback();
      return res.status(400).json({ message: 'Nazwa szablonu jest wymagana' });
    }

    const template = await BOMTemplate.create({ name, description }, { transaction });

    if (items && items.length > 0) {
      let idMap = {};
      for (const item of items) {
        const created = await BOMTemplateItem.create({
          template_id: template.id,
          component_id: item.component_id || null,
          sub_template_id: item.sub_template_id || null,
          parent_item_id: item.parent_id ? idMap[item.parent_id] : null,
          quantity: item.quantity || 1
        }, { transaction });
        idMap[item.temp_id || item.id] = created.id;
      }
    }

    await transaction.commit();
    res.status(201).json(template);
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Edytuj szablon
router.put('/:id', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { name, description, items } = req.body;
    
    const template = await BOMTemplate.findByPk(req.params.id);
    if (!template) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Nie znaleziono szablonu' });
    }

    await template.update({ name, description }, { transaction });

    // Wyczyść stare pozycje i wgraj nowe (proste nadpisywanie)
    await BOMTemplateItem.destroy({ where: { template_id: template.id }, transaction });

    if (items && items.length > 0) {
      let idMap = {};
      for (const item of items) {
        const created = await BOMTemplateItem.create({
          template_id: template.id,
          component_id: item.component_id || null,
          sub_template_id: item.sub_template_id || null,
          parent_item_id: item.parent_id ? idMap[item.parent_id] : null,
          quantity: item.quantity || 1
        }, { transaction });
        idMap[item.temp_id || item.id] = created.id;
      }
    }

    await transaction.commit();
    res.json(template);
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

// Usuń szablon
router.delete('/:id', async (req, res) => {
  try {
    const template = await BOMTemplate.findByPk(req.params.id);
    if (!template) {
      return res.status(404).json({ message: 'Nie znaleziono szablonu' });
    }
    
    await template.destroy();
    res.json({ message: 'Szablon usunięty' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera', error: error.message });
  }
});

export default router;
