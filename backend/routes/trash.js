import express from 'express';
import { Op, fn, col } from 'sequelize';
import TrashItem from '../models/TrashItem.js';
import logger from '../utils/logger.js';
import {
  TRASH_ENTITY_LABELS,
  restoreTrashItem,
  purgeTrashItem,
  getRetentionDays,
  setRetentionDays,
} from '../services/trashService.js';

// Router montowany w server.js pod /api/admin/trash z middleware protect + adminProtect
const router = express.Router();

const withExpiry = (item, retentionDays) => {
  const json = item.toJSON();
  json.type_label = TRASH_ENTITY_LABELS[json.entity_type] || json.entity_type;

  let files = json.files;
  if (typeof files === 'string') {
    try { files = JSON.parse(files); } catch { files = []; }
  }
  json.file_count = Array.isArray(files) ? files.length : 0;
  delete json.files;

  let summary = json.summary;
  if (typeof summary === 'string') {
    try { summary = JSON.parse(summary); } catch { summary = {}; }
  }
  json.summary = (summary && typeof summary === 'object') ? summary : {};

  json.expires_at = retentionDays
    ? new Date(new Date(json.createdAt).getTime() + retentionDays * 24 * 60 * 60 * 1000)
    : null;
  return json;
};

// Lista elementów kosza
router.get('/', async (req, res) => {
  try {
    const { type, search } = req.query;
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 200);

    const where = {};
    if (type && type !== 'all') where.entity_type = type;
    if (search) {
      where[Op.or] = [
        { title: { [Op.like]: `%${search}%` } },
        { subtitle: { [Op.like]: `%${search}%` } },
        { deleted_by: { [Op.like]: `%${search}%` } },
      ];
    }

    const retentionDays = await getRetentionDays();

    const { rows, count } = await TrashItem.findAndCountAll({
      where,
      attributes: { exclude: ['snapshot'] },
      order: [['createdAt', 'DESC']],
      limit,
      offset: (page - 1) * limit,
    });

    const countsRaw = await TrashItem.findAll({
      attributes: ['entity_type', [fn('COUNT', col('id')), 'cnt']],
      group: ['entity_type'],
      raw: true,
    });
    const counts = {};
    let totalAll = 0;
    countsRaw.forEach((c) => {
      counts[c.entity_type] = Number(c.cnt);
      totalAll += Number(c.cnt);
    });
    counts.all = totalAll;

    const totalSize = (await TrashItem.sum('total_size')) || 0;

    res.json({
      items: rows.map((r) => withExpiry(r, retentionDays)),
      total: count,
      page,
      totalPages: Math.max(Math.ceil(count / limit), 1),
      counts,
      total_size: Number(totalSize),
      retention_days: retentionDays,
      type_labels: TRASH_ENTITY_LABELS,
    });
  } catch (error) {
    logger.error('[Trash] Błąd pobierania kosza: ' + error.message);
    res.status(500).json({ message: 'Błąd pobierania kosza', error: error.message });
  }
});

// Zmiana czasu retencji (0 = bez automatycznego usuwania)
router.put('/settings', async (req, res) => {
  try {
    const days = parseInt(req.body.retention_days, 10);
    if (Number.isNaN(days) || days < 0 || days > 3650) {
      return res.status(400).json({ message: 'Nieprawidłowa liczba dni (0-3650)' });
    }
    await setRetentionDays(days);
    res.json({ retention_days: days });
  } catch (error) {
    res.status(500).json({ message: 'Błąd zapisu ustawień kosza', error: error.message });
  }
});

// Opróżnienie kosza (opcjonalnie tylko dla danego typu)
router.post('/empty', async (req, res) => {
  try {
    const where = req.body?.type && req.body.type !== 'all' ? { entity_type: req.body.type } : {};
    const items = await TrashItem.findAll({ where, attributes: ['id'] });
    let purged = 0;
    for (const it of items) {
      try {
        await purgeTrashItem(it.id);
        purged++;
      } catch (e) {
        logger.error(`[Trash] Błąd usuwania #${it.id}: ${e.message}`);
      }
    }
    logger.warn(`[Trash] ${req.user?.username} opróżnił kosz (${purged} elementów)`);
    res.json({ message: 'Kosz opróżniony', purged });
  } catch (error) {
    res.status(500).json({ message: 'Błąd opróżniania kosza', error: error.message });
  }
});

// Przywrócenie wielu elementów naraz
router.post('/restore-many', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const results = { restored: 0, failed: [] };
  for (const id of ids) {
    try {
      await restoreTrashItem(id);
      results.restored++;
    } catch (e) {
      results.failed.push({ id, message: e.message });
    }
  }
  res.json(results);
});

// Przywrócenie pojedynczego elementu
router.post('/:id/restore', async (req, res) => {
  try {
    const { item, restored, missing } = await restoreTrashItem(req.params.id);
    res.json({
      message: `Przywrócono: ${item.title}`,
      files_restored: restored,
      files_missing: missing,
    });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
});

// Trwałe usunięcie pojedynczego elementu
router.delete('/:id', async (req, res) => {
  try {
    const item = await purgeTrashItem(req.params.id);
    logger.warn(`[Trash] ${req.user?.username} trwale usunął: ${item.entity_type} "${item.title}"`);
    res.json({ message: 'Usunięto trwale' });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
});

export default router;
