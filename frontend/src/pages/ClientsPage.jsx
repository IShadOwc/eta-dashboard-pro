import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Search, Plus, Edit2, Trash2, Users, Copy, FileText, ShoppingCart, Mail, Send, Lock, MapPin } from 'lucide-react';
import api from '../api/axios';
import useAuthStore from '../store/authStore';
import toast from 'react-hot-toast';
import ClientModal from '../components/ClientModal';
import GlobalDeleteConfirmationModal from '../components/GlobalDeleteConfirmationModal';
import ClientDetailsDrawer from '../components/ClientDetailsDrawer';

const ClientsPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const [detailsClient, setDetailsClient] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const { isMaintenanceMode, user } = useAuthStore();
  const isLocked = isMaintenanceMode && !user?.is_admin;

  const fetchClients = async () => {
    setLoading(true);
    try {
      const response = await api.get('/clients');
      setClients(response.data);
    } catch (error) {
      toast.error('Błąd pobierania klientów');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClients();
  }, []);

  const handleAdd = () => {
    setSelectedClient(null);
    setIsModalOpen(true);
  };

  const handleEdit = (client) => {
    setSelectedClient(client);
    setIsModalOpen(true);
  };

  const handleDelete = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/clients/${showDeleteModal}`);
      toast.success('Klient usunięty');
      fetchClients();
    } catch (error) {
      toast.error('Błąd usuwania klienta');
    } finally {
      setShowDeleteModal(null);
    }
  };

  useEffect(() => {
    const clientIdParam = searchParams.get('clientId');
    if (clientIdParam && clients.length > 0) {
      const found = clients.find(c => String(c.id) === clientIdParam);
      if (found) {
        setDetailsClient(found);
        setIsDetailsOpen(true);
      }
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('clientId');
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, clients, setSearchParams]);

  const handleRowClick = (client) => {
    setDetailsClient(client);
    setIsDetailsOpen(true);
  };

  const handleClientSaved = () => {
    fetchClients();
    if (detailsClient) {
      api.get(`/clients/${detailsClient.id}`)
        .then(res => setDetailsClient(res.data))
        .catch(() => {});
    }
  };

  const filteredClients = clients.filter(client => {
    const term = search.toLowerCase();
    return (
      (client.name && client.name.toLowerCase().includes(term)) ||
      (client.company_name && client.company_name.toLowerCase().includes(term)) ||
      (client.nip && client.nip.toLowerCase().includes(term)) ||
      (client.email && client.email.toLowerCase().includes(term))
    );
  });

  const handleContextMenu = (e, client) => {
    e.preventDefault();
    setContextMenu({
      mouseX: e.clientX - 2,
      mouseY: e.clientY - 4,
      client
    });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  useEffect(() => {
    window.addEventListener('click', handleCloseContextMenu);
    return () => window.removeEventListener('click', handleCloseContextMenu);
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <Users className="text-primary-500" />
            Klienci
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">Zarządzaj bazą klientów i odbiorców</p>
        </div>
        
        <button
          onClick={isLocked ? undefined : handleAdd}
          disabled={isLocked}
          title={isLocked ? "Tryb konserwacji: Zablokowane" : ""}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors shadow-sm ${
            isLocked
              ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500'
              : 'bg-primary-600 hover:bg-primary-700 text-white'
          }`}
        >
          {isLocked ? <Lock size={20} /> : <Plus size={20} />}
          Dodaj Klienta
        </button>
      </div>

      <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700 overflow-hidden">
        <div className="p-4 border-b border-neutral-200 dark:border-neutral-700">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={20} />
            <input
              type="text"
              placeholder="Szukaj po nazwie, firmie, NIP lub emailu..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-neutral-600 dark:text-neutral-400">
            <thead className="text-xs text-neutral-500 dark:text-neutral-400 uppercase bg-neutral-50 dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                <th className="px-6 py-4 font-semibold">Nazwa / Firma</th>
                <th className="px-6 py-4 font-semibold">Kontakt</th>
                <th className="px-6 py-4 font-semibold">Adres</th>
                <th className="px-6 py-4 font-semibold">NIP</th>
                <th className="px-6 py-4 font-semibold">Typ</th>
                <th className="px-6 py-4 font-semibold text-center">Zamówienia</th>
                <th className="px-6 py-4 font-semibold text-right">Akcje</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" className="px-6 py-8 text-center text-neutral-500">
                    Ładowanie danych...
                  </td>
                </tr>
              ) : filteredClients.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-6 py-8 text-center text-neutral-500">
                    Brak klientów do wyświetlenia
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => (
                  <tr 
                    key={client.id} 
                    onClick={() => handleRowClick(client)}
                    onContextMenu={(e) => handleContextMenu(e, client)}
                    className="border-b border-neutral-100 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors cursor-pointer group"
                  >
                    <td className="px-6 py-4">
                      <div className="font-medium text-neutral-900 dark:text-neutral-100 group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">{client.name}</div>
                      {client.company_name && <div className="text-xs text-neutral-500">{client.company_name}</div>}
                    </td>
                    <td className="px-6 py-4">
                      <div>{client.email || '-'}</div>
                      <div className="text-xs">{client.phone || '-'}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div>{client.city || '-'}</div>
                      <div className="text-xs">{client.address || '-'}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {client.nip || '-'}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                        client.type === 'klient' 
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' 
                          : 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400'
                      }`}>
                        {client.type.charAt(0).toUpperCase() + client.type.slice(1)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[2rem] h-6 px-2 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 text-xs font-bold shadow-sm">
                        {client.orderCount || 0}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                        {client.coordinate_x != null && client.coordinate_y != null ? (
                          <button
                            onClick={() => navigate('/map', { state: { focusClientId: client.id } })}
                            className="p-1.5 rounded transition-colors text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/30"
                            title="Pokaż na mapie"
                          >
                            <MapPin size={18} />
                          </button>
                        ) : (
                          <button
                            onClick={() => navigate('/map', { state: { placeClientId: client.id } })}
                            className="p-1.5 rounded transition-colors text-neutral-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"
                            title="Ustaw znacznik na mapie"
                          >
                            <MapPin size={18} />
                          </button>
                        )}
                        <button
                          onClick={() => { if (!isLocked) handleEdit(client); }}
                          disabled={isLocked}
                          className={`p-1.5 rounded transition-colors ${
                            isLocked ? 'text-neutral-300 cursor-not-allowed dark:text-neutral-600' : 'text-neutral-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30'
                          }`}
                          title={isLocked ? "Zablokowane" : "Edytuj"}
                        >
                          {isLocked ? <Lock size={18} /> : <Edit2 size={18} />}
                        </button>
                        <button
                          onClick={() => { if (!isLocked) setShowDeleteModal(client.id); }}
                          disabled={isLocked}
                          className={`p-1.5 rounded transition-colors ${
                            isLocked ? 'text-red-200 cursor-not-allowed dark:text-red-900/30' : 'text-neutral-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30'
                          }`}
                          title={isLocked ? "Zablokowane" : "Usuń"}
                        >
                          {isLocked ? <Lock size={18} /> : <Trash2 size={18} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <ClientModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          client={selectedClient}
          onSuccess={handleClientSaved}
        />
      )}

      {isDetailsOpen && detailsClient && (
        <ClientDetailsDrawer
          isOpen={isDetailsOpen}
          onClose={() => {
            setIsDetailsOpen(false);
            setDetailsClient(null);
          }}
          client={detailsClient}
          onEdit={(c) => handleEdit(c)}
          onDelete={(id) => setShowDeleteModal(id)}
        />
      )}

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDelete}
        title="Usuwanie klienta"
        itemName={clients.find(c => c.id === showDeleteModal)?.name || "Wybrany klient"}
        entityType="clients"
        entityId={showDeleteModal}
      />

      {contextMenu !== null && (
        <div 
          className="fixed z-50 bg-white dark:bg-neutral-800 shadow-xl rounded-lg py-1 border border-neutral-200 dark:border-neutral-700 w-48 text-sm"
          style={{ top: contextMenu.mouseY, left: contextMenu.mouseX }}
          onClick={handleCloseContextMenu}
        >
          <button
            className={`w-full text-left px-4 py-2 flex items-center gap-2 ${
              isLocked ? 'text-neutral-400 cursor-not-allowed' : 'text-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 dark:text-neutral-300'
            }`}
            onClick={() => { if (!isLocked) handleEdit(contextMenu.client); }}
            disabled={isLocked}
          >
            {isLocked ? <Lock size={16} /> : <Edit2 size={16} />} Edytuj
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => handleRowClick(contextMenu.client)}
          >
            <ShoppingCart size={16} /> Zamówienia
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-emerald-600 dark:text-emerald-400"
            onClick={() => {
              const hasCoords = contextMenu.client.coordinate_x != null && contextMenu.client.coordinate_y != null;
              navigate('/map', {
                state: hasCoords
                  ? { focusClientId: contextMenu.client.id }
                  : { placeClientId: contextMenu.client.id }
              });
            }}
          >
            <MapPin size={16} /> {contextMenu.client.coordinate_x != null && contextMenu.client.coordinate_y != null ? 'Pokaż na mapie' : 'Ustaw na mapie'}
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => {
              navigator.clipboard.writeText(contextMenu.client.company_name || contextMenu.client.name);
              toast.success('Skopiowano nazwę klienta');
            }}
          >
            <Copy size={16} /> Kopiuj Nazwę/Firmę
          </button>
          <button
            className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => {
              const nip = contextMenu.client.nip || '-';
              navigator.clipboard.writeText(nip);
              toast.success('Skopiowano NIP');
            }}
          >
            <Copy size={16} /> Kopiuj NIP
          </button>
          <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
          {contextMenu.client.email && (
            <>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => {
                  navigator.clipboard.writeText(contextMenu.client.email);
                  toast.success('Skopiowano adres e-mail');
                }}
              >
                <Mail size={16} /> Kopiuj E-mail
              </button>
              <button
                className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
                onClick={() => {
                  window.location.href = `mailto:${contextMenu.client.email}`;
                }}
              >
                <Send size={16} /> Napisz wiadomość
              </button>
              <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
            </>
          )}
          <button
            className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400'}`}
            onClick={() => { if (!isLocked) setShowDeleteModal(contextMenu.client.id); }}
            disabled={isLocked}
          >
            {isLocked ? <Lock size={16} /> : <Trash2 size={16} />} Usuń
          </button>
        </div>
      )}
    </div>
  );
};

export default ClientsPage;
