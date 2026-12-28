import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Layers, List, CornerDownRight, ChevronRight, ChevronDown } from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';

const TreeRenderer = ({ items, allTemplates, parentId, depth }) => {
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
    />
  ));
};

const TreeNode = ({ item, templateItems, allTemplates, depth, isFirst, isLast }) => {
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
            if (isSubTemplate) setExpanded(!expanded);
          }}
          className={`flex-1 min-w-0 bg-neutral-50/80 dark:bg-neutral-900/40 border border-neutral-100 dark:border-neutral-800 px-3 py-2 rounded-lg flex items-center gap-3 ${isSubTemplate ? 'cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 group-hover/item:border-primary-200 dark:group-hover/item:border-primary-800/50' : ''} transition-colors`}
        >
          {isSubTemplate && (
            <div className="text-orange-500 flex-shrink-0">
              {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </div>
          )}
          <span className={`truncate flex-1 font-medium transition-colors ${item.sub_template ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-700 dark:text-neutral-300'}`}>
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
            <TreeRenderer items={templateItems} allTemplates={allTemplates} parentId={item.id} depth={depth + 1} />
          )}
          {expanded && isSubTemplate && subTemplateDef && (
            <div className="mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/50">
              <span className="text-[10px] uppercase font-bold tracking-wider text-orange-500/80 mb-2 block">Zawartość szablonu: {subTemplateDef.name}</span>
              <TreeRenderer items={subTemplateDef.items} allTemplates={allTemplates} parentId={null} depth={depth + 1} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const BOMTemplatePreviewModal = ({ isOpen, onClose, templateData, allTemplates }) => {
  const [activeTab, setActiveTab] = useState('structure'); // 'structure' or 'flat_bom'
  const [flatBom, setFlatBom] = useState([]);
  const [loadingBom, setLoadingBom] = useState(false);

  useEffect(() => {
    if (isOpen && templateData && activeTab === 'flat_bom') {
      fetchFlatBom();
    }
  }, [isOpen, templateData, activeTab]);

  const fetchFlatBom = async () => {
    if (!templateData) return;
    setLoadingBom(true);
    try {
      const response = await api.get(`/bom-templates/${templateData.id}/flatten`);
      setFlatBom(response.data);
    } catch (error) {
      toast.error('Błąd pobierania listy zbiorczej (BOM)');
    } finally {
      setLoadingBom(false);
    }
  };

  if (!isOpen || !templateData) return null;

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/60 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div 
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center bg-white dark:bg-neutral-900 z-10">
            <div>
              <h2 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Layers className="text-primary-500" /> Podgląd Szablonu: {templateData.name}
              </h2>
              {templateData.description && (
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">{templateData.description}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors text-neutral-500"
            >
              <X size={20} />
            </button>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-neutral-200 dark:border-neutral-800 px-6 bg-neutral-50/50 dark:bg-neutral-900/50">
            <button
              onClick={() => setActiveTab('structure')}
              className={`px-4 py-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'structure' 
                  ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
                  : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              <Layers size={16} /> Drzewo Struktury
            </button>
            <button
              onClick={() => setActiveTab('flat_bom')}
              className={`px-4 py-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
                activeTab === 'flat_bom' 
                  ? 'border-primary-500 text-primary-600 dark:text-primary-400' 
                  : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              <List size={16} /> Sumaryczny BOM (Lista)
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 bg-neutral-50/30 dark:bg-neutral-900/30">
            {activeTab === 'structure' && (
              <div className="ml-2 pl-4 border-l-2 border-neutral-200 dark:border-neutral-700 space-y-3 relative max-w-2xl mx-auto">
                {(!templateData.items || templateData.items.length === 0) ? (
                  <div className="text-center p-8 text-neutral-500">Szablon nie ma jeszcze dodanych pozycji.</div>
                ) : (
                  <TreeRenderer items={templateData.items} allTemplates={allTemplates} parentId={null} depth={0} />
                )}
              </div>
            )}

            {activeTab === 'flat_bom' && (
              <div className="max-w-4xl mx-auto">
                {loadingBom ? (
                  <div className="text-center p-8 text-neutral-500">Obliczanie listy zbiorczej...</div>
                ) : flatBom.length === 0 ? (
                  <div className="text-center p-8 text-neutral-500">Brak komponentów w tym szablonie.</div>
                ) : (
                  <div className="bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-neutral-50 dark:bg-neutral-900/50 text-neutral-500 dark:text-neutral-400">
                        <tr>
                          <th className="px-6 py-3 font-semibold">Indeks</th>
                          <th className="px-6 py-3 font-semibold">Nazwa komponentu</th>
                          <th className="px-6 py-3 font-semibold">Stan magazynowy</th>
                          <th className="px-6 py-3 font-semibold text-right">Wymagana ilość</th>
                          <th className="px-6 py-3 font-semibold text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/50">
                        {flatBom.map((item, idx) => {
                          const isShortage = item.stock < item.quantity;
                          const difference = item.stock - item.quantity;
                          
                          return (
                          <tr key={idx} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/50 transition-colors">
                            <td className="px-6 py-3 text-neutral-600 dark:text-neutral-300">{item.index_code}</td>
                            <td className="px-6 py-3 font-medium text-neutral-900 dark:text-white">{item.name}</td>
                            <td className="px-6 py-3">
                              <span className="px-2.5 py-1 rounded-lg font-bold bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                                {item.stock} szt.
                              </span>
                            </td>
                            <td className="px-6 py-3 text-right">
                              <span className="bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 px-2.5 py-1 rounded-lg font-bold">
                                {item.quantity} szt.
                              </span>
                            </td>
                            <td className="px-6 py-3 text-right">
                              {isShortage ? (
                                <span className="text-red-600 dark:text-red-400 font-bold bg-red-50 dark:bg-red-900/20 px-2.5 py-1 rounded-lg">
                                  Brakuje {Math.abs(difference)} szt.
                                </span>
                              ) : (
                                <span className="text-green-600 dark:text-green-400 font-bold bg-green-50 dark:bg-green-900/20 px-2.5 py-1 rounded-lg">
                                  Zapas: {difference} szt.
                                </span>
                              )}
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default BOMTemplatePreviewModal;
