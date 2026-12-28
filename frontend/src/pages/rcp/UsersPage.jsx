import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Users, Edit2, Save, X, Search, Shield, Clock, Plus, Trash2 } from 'lucide-react';
import rcpApi from '../../api/rcpAxios';
import toast from 'react-hot-toast';

const UsersPage = () => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [editingId, setEditingId] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [editForm, setEditForm] = useState({
    username: '',
    full_name: '',
    email: '',
    max_hours_per_day: 8,
    is_active: 1,
    role: 'worker',
    password: ''
  });

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await rcpApi.get('/users');
      setUsers(res.data);
    } catch (error) {
      toast.error('Błąd pobierania użytkowników');
    } finally {
      setLoading(false);
    }
  };

  const startCreate = () => {
    setIsCreating(true);
    setEditingId(null);
    setEditForm({
      username: '',
      full_name: '',
      email: '',
      max_hours_per_day: 8,
      is_active: 1,
      role: 'worker',
      password: ''
    });
  };

  const startEdit = (user) => {
    setIsCreating(false);
    setEditingId(user.id);
    setEditForm({
      username: user.username || '',
      full_name: user.full_name || '',
      email: user.email || '',
      max_hours_per_day: user.max_hours_per_day || 8,
      is_active: user.is_active === undefined ? 1 : user.is_active,
      role: user.role || 'worker',
      password: ''
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setIsCreating(false);
  };

  const saveEdit = async () => {
    if (!editForm.username) return toast.error('Login jest wymagany');
    if (isCreating && !editForm.password) return toast.error('Hasło jest wymagane dla nowego użytkownika');
    
    try {
      if (isCreating) {
        await rcpApi.post('/users', editForm);
        toast.success('Utworzono użytkownika');
      } else {
        await rcpApi.put(`/users/${editingId}`, editForm);
        toast.success('Zapisano ustawienia użytkownika');
      }
      setEditingId(null);
      setIsCreating(false);
      fetchUsers();
    } catch (error) {
      toast.error('Błąd zapisywania: ' + (error.response?.data?.message || error.message));
    }
  };

  const deleteUser = async (id) => {
    if (!window.confirm('Czy na pewno chcesz usunąć tego użytkownika? Tej operacji nie można cofnąć.')) return;
    try {
      await rcpApi.delete(`/users/${id}`);
      toast.success('Usunięto użytkownika');
      fetchUsers();
    } catch (error) {
      toast.error('Błąd usuwania: ' + (error.response?.data?.message || error.message));
    }
  };

  const filteredUsers = users.filter(u => 
    u.username.toLowerCase().includes(searchTerm.toLowerCase()) || 
    (u.full_name && u.full_name.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const cardClasses = "bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-sm";

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-1">Pracownicy (RCP)</h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm">Zarządzaj dostępem, normami godzinowymi oraz hasłami pracowników</p>
        </div>
        <button onClick={startCreate} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg transition-colors flex items-center gap-2 shadow-sm whitespace-nowrap">
          <Plus size={16} /> Nowy pracownik
        </button>
      </div>

      <div className={`${cardClasses} overflow-hidden`}>
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <input
              type="text"
              placeholder="Szukaj pracownika..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg pl-9 pr-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
            />
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          </div>
        </div>
        
        {loading ? (
          <div className="h-48 flex items-center justify-center">
            <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-700">
                  <th className="px-6 py-4 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Pracownik</th>
                  <th className="px-6 py-4 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Email</th>
                  <th className="px-6 py-4 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Norma (h/dzień)</th>
                  <th className="px-6 py-4 text-xs font-semibold text-neutral-500 uppercase tracking-wider">Status / Rola</th>
                  <th className="px-6 py-4 text-xs font-semibold text-neutral-500 uppercase tracking-wider text-right">Akcje</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                {isCreating && (
                  <tr className="bg-blue-50/30 dark:bg-blue-900/10">
                    <td colSpan="5" className="p-6">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
                        {/* Dane podstawowe */}
                        <div className="lg:col-span-2 space-y-4">
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Login (Username)</label>
                              <input
                                type="text"
                                value={editForm.username}
                                onChange={e => setEditForm({...editForm, username: e.target.value})}
                                className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                                placeholder="Login pracownika"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Imię i nazwisko</label>
                              <input
                                type="text"
                                value={editForm.full_name}
                                onChange={e => setEditForm({...editForm, full_name: e.target.value})}
                                className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                                placeholder="Imię i nazwisko"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Email</label>
                            <input
                              type="email"
                              value={editForm.email}
                              onChange={e => setEditForm({...editForm, email: e.target.value})}
                              className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                              placeholder="adres@email.com"
                            />
                          </div>
                        </div>
                        
                        {/* Parametry techniczne */}
                        <div className="lg:col-span-2 space-y-4">
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1"><Shield size={12} /> Rola</label>
                              <select 
                                value={editForm.role}
                                onChange={e => setEditForm({...editForm, role: e.target.value})}
                                className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                              >
                                <option value="worker">Pracownik</option>
                                <option value="manager">Kierownik / Manager (Raporty)</option>
                                <option value="kadry">Kadry / HR (Raporty)</option>
                                <option value="admin">Administrator RCP</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1"><Clock size={12} /> Norma godzin</label>
                              <input
                                type="number"
                                min="1" max="24"
                                value={editForm.max_hours_per_day}
                                onChange={e => setEditForm({...editForm, max_hours_per_day: e.target.value})}
                                className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Hasło {isCreating ? '(wymagane)' : ''}</label>
                            <input
                              type="text"
                              value={editForm.password}
                              onChange={e => setEditForm({...editForm, password: e.target.value})}
                              placeholder="Wpisz nowe hasło..."
                              className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                            />
                            {!isCreating && <p className="text-[10px] text-neutral-500 mt-1">Pozostaw puste, aby nie zmieniać hasła tego użytkownika.</p>}
                          </div>
                        </div>

                        {/* Akcje */}
                        <div className="flex flex-col justify-end gap-2 lg:col-span-1">
                          <button onClick={saveEdit} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2 shadow-sm">
                            <Save size={16} />
                            Utwórz
                          </button>
                          <button onClick={cancelEdit} className="w-full py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2">
                            <X size={16} />
                            Anuluj
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
                {filteredUsers.map((user) => (
                  <React.Fragment key={user.id}>
                    {editingId === user.id ? (
                      <tr className="bg-blue-50/30 dark:bg-blue-900/10">
                        <td colSpan="5" className="p-6">
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
                            {/* Dane podstawowe */}
                            <div className="lg:col-span-2 space-y-4">
                              <div className="grid grid-cols-2 gap-4">
                                <div>
                                  <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Login (Username)</label>
                                  <input
                                    type="text"
                                    value={editForm.username}
                                    onChange={e => setEditForm({...editForm, username: e.target.value})}
                                    className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                                    placeholder="Login pracownika"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Imię i nazwisko</label>
                                  <input
                                    type="text"
                                    value={editForm.full_name}
                                    onChange={e => setEditForm({...editForm, full_name: e.target.value})}
                                    className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                                    placeholder="Imię i nazwisko"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Email</label>
                                <input
                                  type="email"
                                  value={editForm.email}
                                  onChange={e => setEditForm({...editForm, email: e.target.value})}
                                  className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                                  placeholder="adres@email.com"
                                />
                              </div>
                            </div>
                            
                            {/* Parametry techniczne */}
                            <div className="lg:col-span-2 space-y-4">
                              <div className="grid grid-cols-2 gap-4">
                                <div>
                                  <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1"><Shield size={12} /> Rola</label>
                                  <select 
                                    value={editForm.role}
                                    onChange={e => setEditForm({...editForm, role: e.target.value})}
                                    className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                                  >
                                    <option value="worker">Pracownik</option>
                                    <option value="manager">Kierownik / Manager (Raporty)</option>
                                    <option value="kadry">Kadry / HR (Raporty)</option>
                                    <option value="admin">Administrator RCP</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1"><Clock size={12} /> Norma godzin</label>
                                  <input
                                    type="number"
                                    min="1" max="24"
                                    value={editForm.max_hours_per_day}
                                    onChange={e => setEditForm({...editForm, max_hours_per_day: e.target.value})}
                                    className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Resetuj hasło (opcjonalnie)</label>
                                <input
                                  type="text"
                                  value={editForm.password}
                                  onChange={e => setEditForm({...editForm, password: e.target.value})}
                                  placeholder="Wpisz nowe hasło..."
                                  className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-lg text-sm text-neutral-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                                />
                                <p className="text-[10px] text-neutral-500 mt-1">Pozostaw puste, aby nie zmieniać hasła tego użytkownika.</p>
                              </div>
                            </div>

                            {/* Akcje */}
                            <div className="flex flex-col justify-end gap-2 lg:col-span-1">
                              <button onClick={saveEdit} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2 shadow-sm">
                                <Save size={16} />
                                Zapisz
                              </button>
                              <button onClick={cancelEdit} className="w-full py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2">
                                <X size={16} />
                                Anuluj
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors group">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold text-sm shadow-sm border border-blue-200 dark:border-blue-800">
                              {(user.full_name || user.username).charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="text-sm font-semibold text-neutral-900 dark:text-white">{user.full_name || user.username}</div>
                              <div className="text-xs text-neutral-500 dark:text-neutral-400">@{user.username}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-neutral-600 dark:text-neutral-400 font-medium">
                          {user.email || '—'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-neutral-900 dark:text-white">
                          <div className="flex items-center gap-1.5">
                            <Clock size={14} className="text-neutral-400" />
                            <span className="font-semibold">{user.max_hours_per_day || 8}h</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {(() => {
                            if (user.role === 'admin') {
                              return (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wider border bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/20 dark:text-purple-400 dark:border-purple-800/50">
                                  <Shield size={12} /> Admin RCP
                                </span>
                              );
                            }
                            if (user.role === 'manager' || user.role === 'kierownik') {
                              return (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wider border bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-800/50">
                                  <Shield size={12} /> Kierownik (Raporty)
                                </span>
                              );
                            }
                            if (user.role === 'kadry') {
                              return (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wider border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800/50">
                                  <Shield size={12} /> Kadry / HR
                                </span>
                              );
                            }
                            return (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium uppercase tracking-wider border bg-neutral-50 text-neutral-600 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700">
                                Pracownik
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <div className="flex items-center justify-end gap-2">
                            <button onClick={() => startEdit(user)} className="inline-flex items-center gap-2 px-3 py-1.5 text-blue-600 bg-blue-50 hover:bg-blue-100 dark:text-blue-400 dark:bg-blue-900/20 dark:hover:bg-blue-900/40 rounded-lg transition-colors border border-blue-200 dark:border-blue-800/50">
                              <Edit2 size={14} />
                              Edytuj
                            </button>
                            <button onClick={() => deleteUser(user.id)} className="p-2 text-red-500 bg-red-50 hover:bg-red-100 dark:text-red-400 dark:bg-red-900/20 dark:hover:bg-red-900/40 rounded-lg transition-colors border border-red-200 dark:border-red-800/50" title="Usuń pracownika">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
                
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan="5" className="px-6 py-12 text-center">
                      <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 mb-3">
                        <Search size={24} className="text-neutral-400" />
                      </div>
                      <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">Brak wyników</h3>
                      <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">Nie znaleziono pracowników spełniających kryteria.</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default UsersPage;
