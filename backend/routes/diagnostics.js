import express from 'express';
import ClientError from '../models/ClientError.js';
import logger from '../utils/logger.js';
import { createRateLimiter } from '../utils/security.js';

const router = express.Router();

const clientErrorLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Zbyt wiele raportów błędów w krótkim czasie.',
  keyPrefix: 'client_error'
});

// Odbieranie logów z frontendu (zabezpieczone limitem zapytań i długości danych)
router.post('/client-error', clientErrorLimiter, async (req, res) => {
  const { error_message, error_stack, url, user_id } = req.body || {};

  if (!error_message || typeof error_message !== 'string') {
    return res.status(400).json({ message: 'Brak wiadomości o błędzie' });
  }

  try {
    const newError = await ClientError.create({
      error_message: String(error_message).slice(0, 1000),
      error_stack: error_stack ? String(error_stack).slice(0, 4000) : '',
      url: url ? String(url).slice(0, 500) : '',
      user_id: Number.isInteger(Number(user_id)) ? Number(user_id) : null
    });

    logger.error(`Odebrano błąd od klienta: ${String(error_message).slice(0, 200)}`);
    res.status(201).json({ message: 'Błąd został zaraportowany pomyślnie', id: newError.id });
  } catch (err) {
    logger.error('Błąd zapisu błędu klienta: ' + err.message);
    res.status(500).json({ message: 'Błąd serwera przy zapisie loga' });
  }
});

export default router;
