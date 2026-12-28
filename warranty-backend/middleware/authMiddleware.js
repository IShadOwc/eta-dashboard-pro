import jwt from 'jsonwebtoken';
import { MainUser } from '../models/MainHelpers.js';
import { getJwtSecret, parseCookies } from '../utils/security.js';

const JWT_SECRET = getJwtSecret();

export const protect = async (req, res, next) => {
  let token = null;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else {
    const cookies = parseCookies(req);
    if (cookies.eta_token) {
      token = cookies.eta_token;
    } else if (cookies.eta_rcp_token) {
      token = cookies.eta_rcp_token;
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Brak tokenu autoryzacji.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (decoded.purpose === '2fa_challenge') {
      return res.status(401).json({ message: 'Wymagana weryfikacja dwuskładnikowa (2FA).' });
    }

    let user = null;
    try {
      user = await MainUser.findByPk(decoded.id, {
        attributes: ['id', 'username', 'full_name', 'email', 'is_admin', 'token_version']
      });
      if ((!user || (decoded.username && user.username !== decoded.username)) && decoded.username) {
        user = await MainUser.findOne({
          where: { username: decoded.username },
          attributes: ['id', 'username', 'full_name', 'email', 'is_admin', 'token_version']
        });
      }
    } catch (dbErr) {
      return res.status(503).json({ message: 'Baza autoryzacji jest chwilowo niedostępna. Spróbuj ponownie za chwilę.' });
    }

    if (!user) {
      return res.status(401).json({ message: 'Użytkownik nie istnieje w systemie.' });
    }

    if (
      decoded.tv !== undefined &&
      user.token_version !== undefined &&
      user.token_version !== null &&
      Number(decoded.tv) !== Number(user.token_version)
    ) {
      return res.status(401).json({ message: 'Sesja została unieważniona. Zaloguj się ponownie.' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Token nieważny lub wygasł.' });
  }
};
