import React, { useState, useEffect } from 'react';
import { Search, Plus, Edit2, Trash2, FileText, Layers, Lock, ChevronDown, ChevronRight, Eye, Calculator } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import BOMTemplateModal from './BOMTemplateModal';
import BOMTemplatePreviewModal from './BOMTemplatePreviewModal';
import ComponentModal from './ComponentModal';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';

const TreeRenderer = ({ items, allTemplates, parentId, depth, setViewComponent }) => {
  if (!items) return null;
  const children = items.filter(i => i.parent_item_id === parentId);
  if (children.length === 0) return null;
  
  return children.map((item, idx) => (
    <TreeNode 
      key={item.id} 
      item={item} 
      templateItems={items} 
      allTemplates={allTemplates} 
      depth={depth} 
      isFirst={idx === 0}
      isLast={idx === children.length - 1}
      setViewComponent={setViewComponent} 
    />
  ));
};

const TreeNode = ({ item, templateItems, allTemplates, depth, isFirst, isLast, setViewComponent }) => {
  const [expanded, setExpanded] = useState(false);
  
  const directChildren = templateItems.filter(i => i.parent_item_id === item.id);
  const isSubTemplate = !!item.sub_template;
  const subTemplateDef = isSubTemplate ? allTemplates.find(t => t.id === item.sub_template.id) : null;
  const hasSubTemplateChildren = subTemplateDef && subTemplateDef.items && subTemplateDef.items.length > 0;

  return (
    <div className="relative mt-2">
      
      {/* Vertical Line Segment */}
      {depth > 0 && (
        <div className="absolute w-[2px] bg-neutral-200 dark:bg-neutral-700" 
             style={{ 
               left: '-20px', 
               top: isFirst ? '-16px' : '-8px', 
               bottom: isLast ? 'auto' : '-8px',
               height: isLast ? (isFirst ? '36px' : '28px') : 'auto',
               zIndex: 0
             }}></div>
      )}

      {/* Horizontal Line */}
      {depth > 0 && (
        <div className="absolute h-[2px] bg-neutral-200 dark:bg-neutral-700" 
             style={{ left: '-20px', width: '20px', top: '19px', zIndex: 0 }}></div>
      )}

      {/* Node Circle */}
      {depth > 0 && (
        <div className="absolute w-2 h-2 rounded-full bg-white dark:bg-neutral-800 border-2 border-primary-400 dark:border-primary-500 z-10 transition-colors shadow-sm" 
             style={{ left: '-23px', top: '16px' }}></div>
      )}

      <div className="flex items-center gap-3 relative text-sm group/item">
        <div 
          onClick={(e) => { 
            e.stopPropagation(); 
            if (isSubTemplate) {
              setExpanded(!expanded);
            } else if (item.component) {
              setViewComponent(item.component); 
            }
          }}
          className={`flex-1 min-w-0 bg-neutral-50/80 dark:bg-neutral-900/40 border border-neutral-100 dark:border-neutral-800 px-3 py-2 rounded-lg flex items-center gap-3 ${isSubTemplate || item.component ? 'cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 group-hover/item:border-primary-200 dark:group-hover/item:border-primary-800/50' : ''} transition-colors`}
          title={isSubTemplate ? (expanded ? "Zwiń szablon" : "Rozwiń szablon") : "Kliknij, aby otworzyć szczegóły komponentu"}
        >
          {isSubTemplate && (
            <div className="text-orange-500 flex-shrink-0">
              {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </div>
          )}
          <span className={`truncate flex-1 font-medium transition-colors ${item.sub_template ? 'text-orange-600 dark:text-orange-400 group-hover/item:text-orange-700 dark:group-hover/item:text-orange-300' : 'text-neutral-700 dark:text-neutral-300 group-hover/item:text-primary-700 dark:group-hover/item:text-primary-300'}`}>
            {item.sub_template ? `[ZŁOŻENIE] ${item.sub_template.name}` : (item.component?.name || 'Nieznany element')}
          </span>
          <span className="text-[11px] font-bold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20 px-2 py-0.5 rounded-md shrink-0">
            x{item.quantity}
          </span>
        </div>
      </div>
      
      {(directChildren.length > 0 || (expanded && isSubTemplate)) && (
        <div className="relative mt-2 ml-8">
          {directChildren.length > 0 && (
            <TreeRenderer items={templateItems} allTemplates={allTemplates} parentId={item.id} depth={depth + 1} setViewComponent={setViewComponent} />
          )}
          {expanded && isSubTemplate && subTemplateDef && (
            <div className="mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/50">
              <span className="text-[10px] uppercase font-bold tracking-wider text-orange-500/80 mb-2 block">Zawartość szablonu: {subTemplateDef.name}</span>
              <TreeRenderer items={subTemplateDef.items} allTemplates={allTemplates} parentId={null} depth={depth + 1} setViewComponent={setViewComponent} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const BOMTemplatesTab = ({ onOpenCalculator }) => {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [viewComponent, setViewComponent] = useState(null);

  const { isMaintenanceMode, user, hasPermission } = useAuthStore();
  const isLocked = isMaintenanceMode && !user?.is_admin;
  const canWrite = hasPermission('products', 'write');

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const response = await api.get('/bom-templates');
      setTemplates(response.data);
    } catch (error) {
      toast.error('Błąd pobierania szablonów BOM');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const handleAdd = () => {
    setSelectedTemplate(null);
    setIsModalOpen(true);
  };

  const handleEdit = (template) => {
    setSelectedTemplate(template);
    setIsModalOpen(true);
    setContextMenu(null);
  };

  const handleContextMenu = (e, template) => {
    e.preventDefault();
    setContextMenu({ mouseX: e.clientX, mouseY: e.clientY, template });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  const handleDelete = async () => {
    if (!showDeleteModal) return;
    try {
      await api.delete(`/bom-templates/${showDeleteModal.id}`);
      toast.success('Szablon został usunięty');
      fetchTemplates();
    } catch (error) {
      toast.error('Błąd usuwania szablonu');
    } finally {
      setShowDeleteModal(null);
    }
  };

  const filteredTemplates = templates.filter(t => 
    t.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    (t.description && t.description.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-lg font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
            <Layers className="text-primary-500" /> Szablony BOM
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">Zarządzaj wzorcami komponentów dla nowych urządzeń</p>
        </div>
        {canWrite && (
          <button
            onClick={isLocked ? undefined : handleAdd}
            disabled={isLocked}
            title={isLocked ? "Tryb konserwacji: Zablokowane" : ""}
            className={`px-4 py-2 rounded-xl flex items-center gap-2 transition-all shadow-lg ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500 shadow-none' : 'bg-primary-600 hover:bg-primary-700 text-white shadow-primary-500/30'}`}
          >
            {isLocked ? <Lock size={20} /> : <Plus size={20} />}
            <span>Nowy Szablon</span>
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-neutral-800 p-4 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-700">
        <div className="relative max-w-md mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={20} />
          <input
            type="text"
            placeholder="Szukaj szablonu..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 outline-none transition-all"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {loading ? (
            <div className="col-span-full p-8 text-center text-neutral-500">Ładowanie szablonów...</div>
          ) : filteredTemplates.length === 0 ? (
            <div className="col-span-full p-12 text-center text-neutral-500 flex flex-col items-center justify-center gap-4 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl">
              <FileText size={48} className="text-neutral-300 dark:text-neutral-600" />
              <p className="text-lg font-medium">Brak szablonów BOM</p>
              <p className="text-sm">Dodaj pierwszy szablon, aby szybko budować strukturę powtarzalnych urządzeń.</p>
            </div>
          ) : (
            filteredTemplates.map(template => (
              <div 
                key={template.id}
                onContextMenu={(e) => handleContextMenu(e, template)}
                className="group relative bg-white dark:bg-neutral-800 rounded-3xl p-6 border border-neutral-200/60 dark:border-neutral-700/60 shadow-lg shadow-neutral-200/20 dark:shadow-none hover:shadow-xl hover:border-primary-300 dark:hover:border-primary-800/80 transition-all flex flex-col h-full overflow-hidden"
              >
                {/* Subtle Grid Background for technical feel */}
                <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGRlZnM+PHBhdHRlcm4gaWQ9ImdyaWQiIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCIgcGF0dGVyblVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHBhdGggZD0iTSAwIDQwIEwgMCAwIDQwIDAiIGZpbGw9Im5vbmUiIHN0cm9rZT0icmdiYSgwLCAwLCAwLCAwLjAzKSIgc3Ryb2tlLXdpZHRoPSIxIi8+PC9wYXR0ZXJuPjwvZGVmcz48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSJ1cmwoI2dyaWQpIi8+PC9zdmc+')] opacity-50 pointer-events-none"></div>

                <div className="absolute top-4 right-4 flex opacity-0 group-hover:opacity-100 transition-opacity gap-1.5 z-20">
                  {onOpenCalculator && (
                    <button
                      onClick={() => onOpenCalculator(template.id)}
                      className="p-2 rounded-xl transition-all bg-white/80 dark:bg-neutral-800/80 backdrop-blur-sm text-neutral-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 shadow-sm border border-neutral-200/50 dark:border-neutral-700/50"
                      title="Przelicz zapotrzebowanie MRP"
                    >
                      <Calculator size={16} />
                    </button>
                  )}
                  {canWrite && (
                    <>
                      <button
                        onClick={() => { if(!isLocked) setPreviewTemplate(template); }}
                        className="p-2 rounded-xl transition-all bg-white/80 dark:bg-neutral-800/80 backdrop-blur-sm text-neutral-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 shadow-sm border border-neutral-200/50 dark:border-neutral-700/50"
                        title="Podgląd / BOM"
                      >
                        <Eye size={16} />
                      </button>
                    <button
                      onClick={() => { if(!isLocked) handleEdit(template); }}
                      disabled={isLocked}
                      className={`p-2 rounded-xl transition-all ${isLocked ? 'text-neutral-400 cursor-not-allowed bg-neutral-100 dark:bg-neutral-800' : 'bg-white/80 dark:bg-neutral-800/80 backdrop-blur-sm text-neutral-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30 shadow-sm border border-neutral-200/50 dark:border-neutral-700/50'}`}
                      title={isLocked ? "Zablokowane" : "Edytuj"}
                    >
                      {isLocked ? <Lock size={16} /> : <Edit2 size={16} />}
                    </button>
                    <button
                      onClick={() => { if(!isLocked) setShowDeleteModal(template); }}
                      disabled={isLocked}
                      className={`p-2 rounded-xl transition-all ${isLocked ? 'text-neutral-300 cursor-not-allowed bg-neutral-100 dark:bg-neutral-800' : 'bg-white/80 dark:bg-neutral-800/80 backdrop-blur-sm text-neutral-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 shadow-sm border border-neutral-200/50 dark:border-neutral-700/50'}`}
                      title={isLocked ? "Zablokowane" : "Usuń"}
                    >
                      {isLocked ? <Lock size={16} /> : <Trash2 size={16} />}
                    </button>
                    </>
                  )}
                </div>
                
                <div className="relative z-10 flex items-center gap-3 mb-4 cursor-pointer group/title" onClick={() => setPreviewTemplate(template)}>
                  <div className="p-2.5 bg-primary-600 rounded-xl shadow-sm text-white transition-transform group-hover/title:scale-105">
                    <Layers size={20} strokeWidth={2.5} />
                  </div>
                  <h3 className="font-extrabold text-xl text-neutral-900 dark:text-white tracking-tight group-hover/title:text-primary-500 transition-colors">
                    {template.name}
                  </h3>
                </div>
                
                <p className="text-sm text-neutral-500 dark:text-neutral-400 line-clamp-2 mb-4 relative z-10 leading-relaxed">
                  {template.description || <span className="italic opacity-40">Brak dodatkowego opisu dla tego szablonu.</span>}
                </p>

                {/* Drzewo struktury BOM */}
                <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 relative z-10">
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-[11px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-widest">
                      Struktura Komponentów (Główne)
                    </span>
                    <span className="text-xs font-semibold px-2.5 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 rounded-lg">
                      {template.items?.length || 0} ele. całkowicie
                    </span>
                  </div>

                  <div className="ml-2 pl-4 border-l-2 border-neutral-200 dark:border-neutral-700 space-y-3 relative">
                    {(!template.items || template.items.length === 0) ? (
                      <span className="text-xs text-neutral-400 py-2 block italic">Węzeł główny pusty (brak przypisanych części)</span>
                    ) : (
                      <TreeRenderer items={template.items} allTemplates={templates} parentId={null} depth={0} setViewComponent={setViewComponent} />
                    )}
                  </div>

                  {onOpenCalculator && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenCalculator(template.id);
                      }}
                      className="mt-5 w-full py-2.5 px-3 rounded-xl bg-neutral-50 hover:bg-primary-50 dark:bg-neutral-900/60 dark:hover:bg-primary-900/30 text-xs font-semibold text-neutral-700 hover:text-primary-700 dark:text-neutral-200 dark:hover:text-primary-300 border border-neutral-200/80 dark:border-neutral-700/80 hover:border-primary-300 dark:hover:border-primary-700 transition-all flex items-center justify-center gap-2 group/btn shadow-xs cursor-pointer"
                    >
                      <Calculator size={15} className="text-primary-600 dark:text-primary-400 group-hover/btn:scale-110 transition-transform" />
                      Przelicz dostępność w MRP
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <BOMTemplateModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        templateData={selectedTemplate}
        onSuccess={fetchTemplates}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal !== null}
        onClose={() => setShowDeleteModal(null)}
        onConfirm={handleDelete}
        title="Usuwanie szablonu"
        itemName={showDeleteModal?.name || "Wybrany szablon"}
        entityType="bom-templates"
        entityId={showDeleteModal?.id}
      />

      {contextMenu !== null && (
        <div 
          className="fixed z-[100] bg-white dark:bg-neutral-800 shadow-xl rounded-lg py-1 border border-neutral-200 dark:border-neutral-700 w-48 text-sm"
          style={{ top: contextMenu.mouseY, left: contextMenu.mouseX }}
          onClick={handleCloseContextMenu}
        >
          {onOpenCalculator && (
            <button
              className="w-full text-left px-4 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-700 flex items-center gap-2 text-neutral-700 dark:text-neutral-300"
              onClick={() => onOpenCalculator(contextMenu.template.id)}
            >
              <Calculator size={16} className="text-primary-500" /> Przelicz zapotrzebowanie (MRP)
            </button>
          )}
          {canWrite && (
            <button
              className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'}`}
              onClick={() => { if (!isLocked) handleEdit(contextMenu.template); }}
              disabled={isLocked}
            >
              {isLocked ? <Lock size={16} /> : <Edit2 size={16} />} Edytuj
            </button>
          )}
          {canWrite && (
            <>
              <div className="h-px bg-neutral-200 dark:bg-neutral-700 my-1"></div>
              <button
                className={`w-full text-left px-4 py-2 flex items-center gap-2 ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400'}`}
                onClick={() => { if (!isLocked) setShowDeleteModal(contextMenu.template); }}
                disabled={isLocked}
              >
                {isLocked ? <Lock size={16} /> : <Trash2 size={16} />} Usuń
              </button>
            </>
          )}
        </div>
      )}

      {viewComponent && (
        <ComponentModal
          isOpen={!!viewComponent}
          onClose={() => setViewComponent(null)}
          componentData={viewComponent}
          isReadOnly={true}
        />
      )}

      <BOMTemplatePreviewModal
        isOpen={!!previewTemplate}
        onClose={() => setPreviewTemplate(null)}
        templateData={previewTemplate}
        allTemplates={templates}
      />
    </div>
  );
};

export default BOMTemplatesTab;
