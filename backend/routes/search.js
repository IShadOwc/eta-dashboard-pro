import express from 'express';
import { Op } from 'sequelize';
import Client from '../models/Client.js';
import Order from '../models/Order.js';
import Document from '../models/Document.js';
import Product from '../models/Product.js';
import SoftwareProject from '../models/SoftwareProject.js';
import SoftwareFile from '../models/SoftwareFile.js';
import Issue from '../models/Issue.js';
import Component from '../models/Component.js';
import ComponentSerial from '../models/ComponentSerial.js';
import Delivery from '../models/Delivery.js';
import Cabinet from '../models/Cabinet.js';
import ComponentLocation from '../models/ComponentLocation.js';
import TestTemplate from '../models/TestTemplate.js';
import TestExecution from '../models/TestExecution.js';
import GanttProject from '../models/GanttProject.js';
import logger from '../utils/logger.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect);

router.get('/', async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.length < 2) {
      return res.json({ clients: [], orders: [], documents: [], products: [], software: [], issues: [], components: [], deliveries: [], tests: [], gantt: [] });
    }

    const queryStr = `%${q}%`;

    const clients = await Client.findAll({
      where: {
        [Op.or]: [
          { name: { [Op.like]: queryStr } },
          { company_name: { [Op.like]: queryStr } },
          { nip: { [Op.like]: queryStr } },
          { city: { [Op.like]: queryStr } },
          { phone: { [Op.like]: queryStr } },
          { email: { [Op.like]: queryStr } }
        ],
        active: true
      },
      limit: 6
    });

    const orders = await Order.findAll({
      where: {
        [Op.or]: [
          { name: { [Op.like]: queryStr } },
          { order_number: { [Op.like]: queryStr } },
          { commission_number: { [Op.like]: queryStr } },
          { status: { [Op.like]: queryStr } }
        ]
      },
      include: [
        { model: Client, as: 'client', attributes: ['id', 'company_name', 'name'], required: false }
      ],
      limit: 6
    });

    const documents = await Document.findAll({
      where: {
        [Op.or]: [
          { title: { [Op.like]: queryStr } },
          { document_number: { [Op.like]: queryStr } },
          { document_type: { [Op.like]: queryStr } },
          { project_scope: { [Op.like]: queryStr } }
        ]
      },
      order: [['updatedAt', 'DESC']],
      limit: 8
    });

    const products = await Product.findAll({
      where: {
        [Op.or]: [
          { name: { [Op.like]: queryStr } },
          { serial_number: { [Op.like]: queryStr } },
          { order_number: { [Op.like]: queryStr } },
          { city: { [Op.like]: queryStr } },
          { address: { [Op.like]: queryStr } },
          { status: { [Op.like]: queryStr } }
        ]
      },
      limit: 8
    });

    const software = await SoftwareProject.findAll({
      where: {
        [Op.or]: [
          { name: { [Op.like]: queryStr } },
          { version: { [Op.like]: queryStr } },
          { type: { [Op.like]: queryStr } },
          { tech: { [Op.like]: queryStr } },
          { description: { [Op.like]: queryStr } }
        ]
      },
      limit: 10
    });

    try {
      const softwareFiles = await SoftwareFile.findAll({
        where: {
          [Op.or]: [
            { original_name: { [Op.like]: queryStr } },
            { description: { [Op.like]: queryStr } }
          ]
        },
        include: [{ model: SoftwareProject, as: 'project' }],
        limit: 5
      });

      const softwareIds = new Set(software.map(s => s.id));
      softwareFiles.forEach(sf => {
        if (sf.project && !softwareIds.has(sf.project.id)) {
          const proj = sf.project.toJSON ? sf.project.toJSON() : { ...sf.project };
          proj._matchingFile = sf.original_name;
          software.push(proj);
          softwareIds.add(proj.id);
        }
      });

      const qLower = q.toLowerCase();
      if ('oprogramowanie'.includes(qLower) || 'software'.includes(qLower) || qLower.startsWith('soft')) {
        const recentSoftware = await SoftwareProject.findAll({
          limit: 10,
          order: [['updatedAt', 'DESC']]
        });
        recentSoftware.forEach(s => {
          if (!softwareIds.has(s.id)) {
            software.push(s);
            softwareIds.add(s.id);
          }
        });
      }
    } catch (err) {
      logger.warn('Software files/keywords search warning: ' + err.message);
    }

    const issues = await Issue.findAll({
      where: {
        [Op.or]: [
          { issue_number: { [Op.like]: queryStr } },
          { description: { [Op.like]: queryStr } },
          { reported_by: { [Op.like]: queryStr } },
          { location: { [Op.like]: queryStr } },
          { marker: { [Op.like]: queryStr } },
          { status: { [Op.like]: queryStr } }
        ]
      },
      include: [
        { model: Product, as: 'product', attributes: ['id', 'name', 'serial_number'] }
      ],
      limit: 6
    });

    const components = await Component.findAll({
      where: {
        [Op.or]: [
          { name: { [Op.like]: queryStr } },
          { index_code: { [Op.like]: queryStr } },
          { manufacturer_code: { [Op.like]: queryStr } }
        ]
      },
      limit: 5
    });

    const serials = await ComponentSerial.findAll({
      where: {
        serial_number: { [Op.like]: queryStr }
      },
      include: [{ model: Component, as: 'component' }],
      limit: 5
    });

    // Merge components found via serials
    const componentIds = new Set(components.map(c => c.id));
    serials.forEach(s => {
      if (s.component && !componentIds.has(s.component.id)) {
        const comp = s.component.toJSON();
        comp._matchingSerial = s.serial_number;
        components.push(comp);
        componentIds.add(comp.id);
      }
    });

    const deliveries = await Delivery.findAll({
      where: { supplier_name: { [Op.like]: queryStr } },
      limit: 5
    });

    const cabinets = await Cabinet.findAll({
      where: { name: { [Op.like]: queryStr } },
      limit: 5
    });

    const cabinetIds = new Set(cabinets.map(c => c.id));
    const locationIds = serials.filter(s => s.location_id).map(s => s.location_id);

    if (locationIds.length > 0) {
      const locations = await ComponentLocation.findAll({
        where: { id: { [Op.in]: locationIds } },
        include: [{ model: Cabinet, as: 'cabinet' }]
      });

      locations.forEach(loc => {
        if (loc.cabinet && !cabinetIds.has(loc.cabinet.id)) {
          const cabJson = loc.cabinet.toJSON();
          cabJson._matchingReason = 'Zawiera pasujący numer seryjny';
          cabinets.push(cabJson);
          cabinetIds.add(loc.cabinet.id);
        }
      });
    }

    const tests = await TestTemplate.findAll({
      where: { name: { [Op.like]: queryStr } },
      limit: 5
    });

    const testExecutions = await TestExecution.findAll({
      where: { name: { [Op.like]: queryStr } },
      limit: 5
    });

    const gantt = await GanttProject.findAll({
      where: { name: { [Op.like]: queryStr } },
      limit: 5
    });

    res.json({
      clients,
      orders,
      documents,
      products,
      software,
      issues,
      components,
      deliveries,
      cabinets,
      tests,
      testExecutions,
      gantt
    });

  } catch (error) {
    logger.error('Search error: ' + error.message);
    res.status(500).json({ message: 'Błąd podczas wyszukiwania' });
  }
});

export default router;
