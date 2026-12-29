/**
 * Helper zwracający listę użytkowników widocznych na listach wyboru
 * w określonym module na podstawie ustawienia systemowego `module_visible_users`.
 * Jeśli dla danego modułu nie wybrano żadnego użytkownika (lub brak wpisu),
 * zwraca wszystkich użytkowników (domyślne zachowanie).
 */
import User from '../models/User.js';
import SystemSetting from '../models/SystemSetting.js';

export const getVisibleUsersForModule = async (moduleKey = '') => {
  const allUsers = await User.findAll({
    attributes: ['id', 'username', 'full_name'],
    order: [['full_name', 'ASC'], ['username', 'ASC']],
    raw: true,
  });
  if (!moduleKey) return allUsers;

  try {
    const setting = await SystemSetting.findOne({ where: { key: 'module_visible_users' }, raw: true });
    if (!setting?.value) return allUsers;
    const map = JSON.parse(setting.value);
    const allowedIds = Array.isArray(map?.[moduleKey]) ? map[moduleKey].map(Number).filter(Boolean) : [];
    if (!allowedIds.length) return allUsers;
    const allowedSet = new Set(allowedIds);
    return allUsers.filter((u) => allowedSet.has(Number(u.id)));
  } catch {
    return allUsers;
  }
};
