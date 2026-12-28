import express from 'express';
import Component from '../models/Component.js';
import BOMTemplate from '../models/BOMTemplate.js';
import BOMTemplateItem from '../models/BOMTemplateItem.js';
import ComponentSerial from '../models/ComponentSerial.js';
import OrderBOM from '../models/OrderBOM.js';
import ProductBOM from '../models/ProductBOM.js';
import GanttProject from '../models/GanttProject.js';
import GanttTask from '../models/GanttTask.js';
import GanttLink from '../models/GanttLink.js';
import SoftwareProject from '../models/SoftwareProject.js';
import SoftwareIteration from '../models/SoftwareIteration.js';
import SoftwareFile from '../models/SoftwareFile.js';
import SoftwareComment from '../models/SoftwareComment.js';
import DocumentFolder from '../models/DocumentFolder.js';
import Document from '../models/Document.js';
import DocumentVersion from '../models/DocumentVersion.js';
import DocumentComment from '../models/DocumentComment.js';
import Delivery from '../models/Delivery.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';

const router = express.Router();

router.get('/:entityType/:id', async (req, res) => {
  const { entityType, id } = req.params;
  const impact = [];

  try {
    if (entityType === 'components') {
      const bomItems = await BOMTemplateItem.count({ where: { component_id: id } });
      if (bomItems > 0) impact.push(`Pozycje w szablonach BOM: ${bomItems}`);
      
      const serials = await ComponentSerial.count({ where: { component_id: id } });
      if (serials > 0) impact.push(`Numery seryjne (seriale): ${serials}`);
      
      const orderBoms = await OrderBOM.count({ where: { component_id: id } });
      if (orderBoms > 0) impact.push(`Pozycje w zleceniach: ${orderBoms}`);
      
      const productBoms = await ProductBOM.count({ where: { component_id: id } });
      if (productBoms > 0) impact.push(`Pozycje w wyrobach gotowych: ${productBoms}`);
    } 
    else if (entityType === 'bom-templates') {
      const items = await BOMTemplateItem.count({ where: { template_id: id } });
      if (items > 0) impact.push(`Pozycje w tym szablonie: ${items}`);
      
      const usages = await BOMTemplateItem.count({ where: { sub_template_id: id } });
      if (usages > 0) impact.push(`Użycia jako podszablon w innych szablonach: ${usages}`);
    }
    else if (entityType === 'gantt-projects') {
      const tasks = await GanttTask.count({ where: { project_id: id } });
      if (tasks > 0) impact.push(`Zadania powiązane z tym projektem: ${tasks}`);
    }
    else if (entityType === 'gantt-tasks') {
      const linksSrc = await GanttLink.count({ where: { source: id } });
      const linksTgt = await GanttLink.count({ where: { target: id } });
      if (linksSrc + linksTgt > 0) impact.push(`Zależności (linki) powiązane z tym zadaniem: ${linksSrc + linksTgt}`);
    }
    else if (entityType === 'documents') {
      const versions = await DocumentVersion.count({ where: { document_id: id } });
      if (versions > 0) impact.push(`Wersje tego dokumentu: ${versions}`);
      
      const comments = await DocumentComment.count({ where: { document_id: id } });
      if (comments > 0) impact.push(`Komentarze do dokumentu: ${comments}`);
      
      const doc = await Document.findByPk(id);
      if (doc && doc.parent_document_id) {
        const parentDoc = await Document.findByPk(doc.parent_document_id);
        if (parentDoc) {
          impact.push({
            message: `Ten dokument zostanie odpięty od dokumentu nadrzędnego.`,
            items: [{ name: `${parentDoc.title} (${parentDoc.document_number || 'Brak nr'})`, url: `/documents` }]
          });
        } else {
          impact.push(`Ten dokument jest powiązany jako podrzędny z innym dokumentem nadrzędnym.`);
        }
      }
      
      const childDocsList = await Document.findAll({ where: { parent_document_id: id }, attributes: ['id', 'title', 'document_number'] });
      if (childDocsList.length > 0) {
        impact.push({
          message: `Utrata powiązania dla ${childDocsList.length} dokumentów podrzędnych.`,
          items: childDocsList.map(c => ({
            name: `${c.title} (${c.document_number || 'Brak nr'})`,
            url: `/documents`
          }))
        });
      }
    }
    else if (entityType === 'folders') {
      const subfolders = await DocumentFolder.count({ where: { parent_id: id } });
      if (subfolders > 0) impact.push(`Podkatalogi: ${subfolders}`);
      
      const docs = await Document.count({ where: { folder_id: id } });
      if (docs > 0) impact.push(`Dokumenty w tym katalogu: ${docs}`);
    }
    else if (entityType === 'software-projects') {
      const iterations = await SoftwareIteration.count({ where: { project_id: id } });
      if (iterations > 0) impact.push(`Iteracje / Sprinty: ${iterations}`);
      
      const files = await SoftwareFile.count({ where: { project_id: id } });
      if (files > 0) impact.push(`Pliki i załączniki projektu: ${files}`);
      
      const comments = await SoftwareComment.count({ where: { project_id: id } });
      if (comments > 0) impact.push(`Komentarze do projektu: ${comments}`);
    }
    else if (entityType === 'deliveries') {
      const delivery = await Delivery.findByPk(id);
      if (delivery && delivery.status === 'Przyjęta') {
        impact.push('UWAGA: Ta dostawa została już przyjęta na magazyn. Usunięcie jej spowoduje cofnięcie stanów magazynowych oraz usunięcie wygenerowanych numerów seryjnych.');
      }
    }
    else if (entityType === 'products') {
      const product = await Product.findByPk(id, {
        include: [{ model: Order, as: 'order' }]
      });
      if (product && product.order) {
        impact.push({
          message: `Produkt zostanie odpięty od zamówienia (${product.order.order_number}).`,
          items: [{ name: `Zamówienie: ${product.order.order_number}`, url: `/orders` }]
        });
      } else if (product && product.order_id) {
        impact.push(`Produkt zostanie odpięty od zamówienia (ID: ${product.order_id}).`);
      }
    }
    else if (entityType === 'orders') {
      const linkedProducts = await Product.findAll({ where: { order_id: id }, attributes: ['id', 'name', 'serial_number'] });
      if (linkedProducts.length > 0) {
        impact.push({
          message: `Odpięcie ${linkedProducts.length} produktów powiązanych z tym zamówieniem.`,
          items: linkedProducts.map(p => ({
            name: `${p.name} (SN: ${p.serial_number || '-'})`,
            url: `/products`
          }))
        });
      }
    }

    res.json({ impact });
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera przy sprawdzaniu powiązań', error: error.message });
  }
});

export default router;
