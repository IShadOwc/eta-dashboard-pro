import express from 'express';
import Cabinet from '../models/Cabinet.js';
import ComponentLocation from '../models/ComponentLocation.js';
import Component from '../models/Component.js';
import ComponentSerial from '../models/ComponentSerial.js';
import sequelize from '../config/db.js';

const router = express.Router();

// Pobierz wszystkie szafki wraz z ich zawartością
router.get('/', async (req, res) => {
  try {
    const cabinets = await Cabinet.findAll({
      include: [
        {
          model: ComponentLocation,
          as: 'locations',
          include: [
            { model: Component, as: 'component' },
            { model: ComponentSerial, as: 'serials' }
          ]
        }
      ]
    });
    res.json(cabinets);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Dodaj nową szafkę
router.post('/', async (req, res) => {
  try {
    const { name, rows, columns } = req.body;
    const cabinet = await Cabinet.create({ name, rows, columns });
    // Fetch with empty locations just to match the GET format
    const createdCabinet = await Cabinet.findByPk(cabinet.id, {
      include: [
        {
          model: ComponentLocation,
          as: 'locations',
          include: [
            { model: Component, as: 'component' },
            { model: ComponentSerial, as: 'serials' }
          ]
        }
      ]
    });
    res.status(201).json(createdCabinet);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Błąd podczas tworzenia szafki' });
  }
});

// Edytuj szafkę (np. zmiana rozmiaru siatki)
router.put('/:id', async (req, res) => {
  try {
    const cabinet = await Cabinet.findByPk(req.params.id);
    if (!cabinet) return res.status(404).json({ message: 'Nie znaleziono szafki' });

    await cabinet.update(req.body);
    
    const updatedCabinet = await Cabinet.findByPk(cabinet.id, {
      include: [
        {
          model: ComponentLocation,
          as: 'locations',
          include: [
            { model: Component, as: 'component' },
            { model: ComponentSerial, as: 'serials' }
          ]
        }
      ]
    });
    res.json(updatedCabinet);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Błąd podczas aktualizacji' });
  }
});

// Usuń szafkę
router.delete('/:id', async (req, res) => {
  try {
    const cabinet = await Cabinet.findByPk(req.params.id);
    if (!cabinet) return res.status(404).json({ message: 'Nie znaleziono' });

    await cabinet.destroy();
    res.json({ message: 'Szafka usunięta' });
  } catch (error) {
    res.status(500).json({ message: 'Błąd serwera' });
  }
});

// Zwraca dostępne numery seryjne (nieprzypisane do żadnej szafki)
router.get('/components/:compId/available-serials', async (req, res) => {
  try {
    const serials = await ComponentSerial.findAll({
      where: {
        component_id: req.params.compId,
        location_id: null,
        status: 'w magazynie'
      }
    });
    res.json(serials);
  } catch(error) {
    res.status(500).json({message: 'Błąd'});
  }
});

// Aktualizuj lub dodaj lokalizację komponentu w siatce (row/col)
router.post('/:id/locations', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { row, column, component_id, quantity, serialIds } = req.body;

    if (quantity <= 0) {
      // Usuń komponent z tej lokalizacji jeśli ilość to 0
      const loc = await ComponentLocation.findOne({ where: { cabinet_id: id, row, column, component_id }});
      if (loc) {
        await ComponentSerial.update({ location_id: null }, { where: { location_id: loc.id }, transaction });
        await loc.destroy({ transaction });
      }
      await transaction.commit();
      return res.json({ message: 'Usunięto z lokalizacji' });
    }

    // Upsert (aktualizuj jeśli istnieje, stwórz jeśli nie)
    const [location, created] = await ComponentLocation.findOrCreate({
      where: { cabinet_id: id, row, column, component_id },
      defaults: { quantity },
      transaction
    });

    if (!created) {
      await location.update({ quantity }, { transaction });
    }

    // Update serials if provided
    if (serialIds && Array.isArray(serialIds)) {
      // First, clear any serials currently assigned to this location
      await ComponentSerial.update(
        { location_id: null },
        { 
          where: { location_id: location.id }, 
          transaction 
        }
      );
      // Then, set location_id for the provided serials
      if (serialIds.length > 0) {
        await ComponentSerial.update(
          { location_id: location.id },
          { where: { id: serialIds }, transaction }
        );
      }
    }

    await transaction.commit();
    res.json({ message: 'Zaktualizowano lokalizację', location });
  } catch (error) {
    await transaction.rollback();
    console.error(error);
    res.status(500).json({ message: 'Błąd podczas przypisywania' });
  }
});

// Usuń wszystkie przypisania z danej "komórki" szafki
router.delete('/:id/locations/:row/:column', async (req, res) => {
  try {
    const { id, row, column } = req.params;
    const transaction = await sequelize.transaction();
    try {
      const locations = await ComponentLocation.findAll({ where: { cabinet_id: id, row, column } });
      for(const loc of locations) {
        await ComponentSerial.update({ location_id: null }, { where: { location_id: loc.id }, transaction });
        await loc.destroy({ transaction });
      }
      await transaction.commit();
      res.json({ message: 'Wyczyszczono komórkę' });
    } catch(err) {
      await transaction.rollback();
      throw err;
    }
  } catch (error) {
    res.status(500).json({ message: 'Błąd' });
  }
});

export default router;
