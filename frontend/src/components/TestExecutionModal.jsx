import React, { useState, useRef } from 'react';

import useAuthStore from '../store/authStore';
import { X, CheckSquare, AlertTriangle, AlertCircle, Save, FileText, Link as LinkIcon, ExternalLink, Upload, Trash2, Bug } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../api/axios';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';

const TestExecutionModal = ({ isOpen, onClose, execution, onToggleCase, onUpdateField, documents, users, onAttachDocument, onUploadAttachment, onDeleteAttachment, onReportIssue, onUploadFAT, onDeleteExecution, onUpdateStatus, isReadOnly = false }) => {
  const [issuePopover, setIssuePopover] = useState(null); // { caseId: number }
  const [issueForm, setIssueForm] = useState({ assigned_to: '', description: '' });
  const [uploadingFAT, setUploadingFAT] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  
  const linkedDocument = documents?.find(d => d.id === execution?.document_id);
  
  const totalCases = execution?.cases?.length || 0;
  const completedCases = execution?.cases?.filter(c => c.status !== 'PENDING').length || 0;
  const progressPercent = totalCases === 0 ? 0 : Math.round((completedCases / totalCases) * 100);

  return (
    <AnimatePresence>
      {(isOpen && execution) && (
      <motion.div 
        key="test-execution-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" 
        onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}
      >
        <motion.div onClick={(e) => e.stopPropagation()} 
          initial={{ opacity: 0, scale: 0.95 }} 
          animate={{ opacity: 1, scale: 1 }} 
          exit={{ opacity: 0, scale: 0.95 }} 
          className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl p-6 w-full max-w-4xl border border-neutral-200 dark:border-neutral-700 max-h-[90vh] flex flex-col"
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b border-neutral-200 dark:border-neutral-700 pb-4 mb-4">
            <div className="w-full pr-4">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-xl font-semibold text-neutral-900 dark:text-white">
                  Realizacja Testu: {execution.name || execution.template?.name}
                </h2>
                {onUpdateStatus && !isReadOnly ? (
                  <select
                    value={execution.status}
                    onChange={(e) => onUpdateStatus(execution.id, e.target.value)}
                    className={`text-xs px-2.5 py-1 rounded font-bold cursor-pointer border text-white transition-colors ${
                      execution.status === 'ZAKOŃCZONY' ? 'bg-emerald-600 border-emerald-500' : 
                      execution.status === 'ZAKOŃCZONY BŁĘDEM' ? 'bg-red-600 border-red-500' : 'bg-blue-600 border-blue-500'
                    }`}
                  >
                    <option value="W TRAKCIE" className="bg-neutral-800 text-white">W TRAKCIE</option>
                    <option value="ZAKOŃCZONY" className="bg-neutral-800 text-white">ZAKOŃCZONY</option>
                    <option value="ZAKOŃCZONY BŁĘDEM" className="bg-neutral-800 text-white">ZAKOŃCZONY BŁĘDEM</option>
                  </select>
                ) : (
                  <span className={`text-xs px-2 py-1 rounded-full text-white font-bold ${
                    execution.status === 'ZAKOŃCZONY' ? 'bg-emerald-500' : 
                    execution.status === 'ZAKOŃCZONY BŁĘDEM' ? 'bg-red-500' : 'bg-blue-500'
                  }`}>
                    {execution.status}
                  </span>
                )}
              </div>
              <div className="text-sm text-neutral-500 dark:text-neutral-400 mt-1 mb-3">
                Produkt: {execution.product?.name} (SN: {execution.product?.serial_number || 'Brak'}) | Wykonuje: {execution.started_by}
              </div>
              
              {/* Progress Bar */}
              <div className="w-full bg-neutral-200 dark:bg-neutral-700 rounded-full h-2.5 mb-1">
                <div 
                  className={`h-2.5 rounded-full transition-all duration-500 ${progressPercent === 100 ? (execution.status === 'ZAKOŃCZONY BŁĘDEM' ? 'bg-red-500' : 'bg-emerald-500') : 'bg-blue-500'}`} 
                  style={{ width: `${progressPercent}%` }}
                ></div>
              </div>
              <div className="text-xs text-neutral-500 font-medium">Postęp: {progressPercent}% ({completedCases} / {totalCases} kroków)</div>
            </div>
            
            <div className="flex items-center gap-1 shrink-0">
              {onDeleteExecution && !isReadOnly && (
                <button 
                  onClick={() => setShowDeleteModal(true)} 
                  className="p-2 rounded hover:bg-red-50 dark:hover:bg-red-900/30 text-neutral-400 hover:text-red-500 transition-colors"
                  title="Usuń ten test"
                >
                  <Trash2 size={18} />
                </button>
              )}
              <button onClick={onClose} className="p-2 rounded hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors">
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Cases List */}
          <div className="flex-1 overflow-y-auto pr-2 space-y-4">
            {execution.cases?.map((c, idx) => (
              <div key={c.id} className="bg-neutral-50 dark:bg-[#2d2d2d] border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 flex flex-col md:flex-row gap-4">
                
                <div className="flex-1">
                  <div className="font-medium text-neutral-900 dark:text-neutral-100 mb-1">
                    {idx + 1}. {c.title}
                  </div>
                  {c.expected_result && (
                    <div className="text-sm text-neutral-600 dark:text-neutral-400 mb-3">
                      <span className="font-semibold">Oczekiwany wynik:</span> {c.expected_result}
                    </div>
                  )}
                  
                  <div>
                    <label className="text-xs font-medium text-neutral-500 mb-1 block">Ogólne uwagi:</label>
                    <input 
                      type="text" 
                      placeholder={isReadOnly ? "Brak uwag" : "Uwagi wykonawcy/ogólne... (zapis po kliknięciu poza polem)"} 
                      defaultValue={c.notes || ''}
                      disabled={isReadOnly}
                      onBlur={(e) => onUpdateField(execution.id, c.id, { notes: e.target.value })}
                      className="w-full text-sm px-3 py-2 bg-white dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-600 rounded text-neutral-800 dark:text-neutral-200 outline-none focus:border-emerald-500 mb-3"
                    />
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white dark:bg-[#1f1f1f] border border-neutral-200 dark:border-neutral-700 p-3 rounded mt-2">
                    <div>
                      <label className="text-xs font-medium text-neutral-500 mb-1 block">Przypisana osoba do naprawy/uwagi:</label>
                      <select
                        value={c.assigned_to || ''}
                        onChange={(e) => onUpdateField(execution.id, c.id, { assigned_to: e.target.value ? parseInt(e.target.value) : null })}
                        disabled={isReadOnly}
                        className="w-full text-sm px-2 py-1.5 bg-neutral-50 dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-600 rounded text-neutral-800 dark:text-neutral-200"
                      >
                        <option value="">-- Brak --</option>
                        {users?.map(u => (
                          <option key={u.id} value={u.id}>{u.full_name || u.username}</option>
                        ))}
                      </select>
                      
                      <label className="flex items-center gap-2 mt-3 cursor-pointer text-sm text-neutral-700 dark:text-neutral-300 font-medium">
                        <input
                          type="checkbox"
                          checked={c.is_fixed || false}
                          onChange={(e) => onUpdateField(execution.id, c.id, { is_fixed: e.target.checked })}
                          disabled={isReadOnly}
                          className="rounded border-neutral-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                        Osoba naprawiła / Poprawione
                      </label>
                    </div>
                    
                    <div>
                      <label className="text-xs font-medium text-neutral-500 mb-1 block">Uwagi testera:</label>
                      <textarea 
                        placeholder={isReadOnly ? "Brak uwag testera" : "Uwagi testera... (zapis po odkliknięciu)"} 
                        defaultValue={c.tester_notes || ''}
                        disabled={isReadOnly}
                        rows={3}
                        onBlur={(e) => onUpdateField(execution.id, c.id, { tester_notes: e.target.value })}
                        className="w-full text-sm px-3 py-2 bg-neutral-50 dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-600 rounded text-neutral-800 dark:text-neutral-200 outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {c.tested_by && (
                    <div className="text-xs text-neutral-400 mt-2">
                      Zatwierdzone przez: {c.tested_by}
                    </div>
                  )}

                  {/* Attachments Section */}
                  <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-700/50">
                    <div className="flex items-center gap-4 mb-2">
                      <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">Załączniki ({c.attachments?.length || 0})</span>
                      {!isReadOnly && (
                        <label className="cursor-pointer flex items-center gap-1 text-xs font-medium text-emerald-600 hover:text-emerald-500 transition-colors">
                          <Upload size={14} /> Wgraj plik
                          <input 
                            type="file" 
                            className="hidden" 
                            onChange={(e) => {
                              if (e.target.files && e.target.files[0]) {
                                onUploadAttachment(execution.id, c.id, e.target.files[0]);
                                e.target.value = null; // reset
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                    {c.attachments && c.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {c.attachments.map(att => (
                          <div key={att.id} className="flex items-center gap-2 bg-white dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700 px-2 py-1 rounded">
                            <button 
                              onClick={async () => {
                                try {
                                  const res = await api.get(`/tests/executions/${execution.id}/cases/${c.id}/attachments/${att.id}/download`, {
                                    responseType: 'blob'
                                  });
                                  const blobUrl = window.URL.createObjectURL(res.data);
                                  const a = document.createElement('a');
                                  a.href = blobUrl;
                                  a.download = att.file_name || 'zalacznik';
                                  document.body.appendChild(a);
                                  a.click();
                                  a.remove();
                                  setTimeout(() => window.URL.revokeObjectURL(blobUrl), 5000);
                                } catch {
                                  window.open(`${api.defaults.baseURL}/tests/executions/${execution.id}/cases/${c.id}/attachments/${att.id}/download`, '_blank');
                                }
                              }}
                              className="text-xs text-blue-600 dark:text-blue-400 hover:underline truncate max-w-[150px]"
                              title={att.file_name}
                            >
                              {att.file_name}
                            </button>
                            {!isReadOnly && (
                              <button 
                                onClick={() => onDeleteAttachment(execution.id, c.id, att.id)}
                                className="text-neutral-400 hover:text-red-500 transition-colors"
                                title="Usuń na zawsze"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-row md:flex-col gap-2 shrink-0 border-t md:border-t-0 md:border-l border-neutral-200 dark:border-neutral-700 pt-4 md:pt-0 md:pl-4 justify-center relative">
                  <button 
                    onClick={() => { if (!isReadOnly) onToggleCase(execution.id, c.id, 'PASSED'); }}
                    disabled={isReadOnly}
                    className={`flex items-center justify-center gap-2 px-3 py-2 rounded text-sm font-medium transition-colors ${
                      c.status === 'PASSED' 
                        ? 'bg-emerald-500 text-white border border-emerald-500 shadow-sm' 
                        : 'bg-white dark:bg-[#242424] text-neutral-600 dark:text-neutral-400 border border-neutral-300 dark:border-neutral-600 hover:border-emerald-500 hover:text-emerald-500'
                    } ${isReadOnly && c.status !== 'PASSED' ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <CheckSquare size={16} /> Zaliczony
                  </button>
                  
                  <button 
                    onClick={() => { if (!isReadOnly) onToggleCase(execution.id, c.id, 'FAILED'); }}
                    disabled={isReadOnly}
                    className={`flex items-center justify-center gap-2 px-3 py-2 rounded text-sm font-medium transition-colors ${
                      c.status === 'FAILED' 
                        ? 'bg-orange-500 text-white border border-orange-500 shadow-sm' 
                        : 'bg-white dark:bg-[#242424] text-neutral-600 dark:text-neutral-400 border border-neutral-300 dark:border-neutral-600 hover:border-orange-500 hover:text-orange-500'
                    } ${isReadOnly && c.status !== 'FAILED' ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <AlertTriangle size={16} /> Niezaliczony
                  </button>
                  
                  <button 
                    onClick={() => { if (!isReadOnly) onToggleCase(execution.id, c.id, 'ERROR'); }}
                    disabled={isReadOnly}
                    className={`flex items-center justify-center gap-2 px-3 py-2 rounded text-sm font-medium transition-colors ${
                      c.status === 'ERROR' 
                        ? 'bg-red-600 text-white border border-red-600 shadow-sm' 
                        : 'bg-white dark:bg-[#242424] text-neutral-600 dark:text-neutral-400 border border-neutral-300 dark:border-neutral-600 hover:border-red-500 hover:text-red-500'
                    } ${isReadOnly && c.status !== 'ERROR' ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <AlertCircle size={16} /> Błąd
                  </button>
                  
                  {/* Zgłoś Usterkę Button */}
                  <div className="mt-auto pt-4 md:pt-2 flex flex-col gap-2">
                    {!isReadOnly && (
                      <button 
                        onClick={() => setIssuePopover(issuePopover === c.id ? null : c.id)}
                        className="flex items-center justify-center gap-2 px-3 py-1.5 rounded text-xs font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors border border-neutral-200 dark:border-neutral-700"
                      >
                        <Bug size={14} /> Zgłoś Usterkę
                      </button>
                    )}
                    
                    {issuePopover === c.id && (
                      <div className="absolute top-full right-0 mt-2 w-64 bg-white dark:bg-[#2d2d2d] border border-neutral-200 dark:border-neutral-600 rounded-lg shadow-xl p-3 z-10">
                        <div className="text-xs font-semibold mb-2 text-neutral-700 dark:text-neutral-300">Zgłoś nową usterkę</div>
                        <select 
                          className="w-full text-xs px-2 py-1.5 mb-2 bg-neutral-50 dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-600 rounded text-neutral-800 dark:text-neutral-200"
                          value={issueForm.assigned_to}
                          onChange={(e) => setIssueForm({...issueForm, assigned_to: e.target.value})}
                        >
                          <option value="">-- Przypisz do (opcjonalnie) --</option>
                          {users?.map(u => (
                            <option key={u.id} value={u.username}>{u.full_name || u.username}</option>
                          ))}
                        </select>
                        <textarea 
                          className="w-full text-xs px-2 py-1.5 mb-2 bg-neutral-50 dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-600 rounded text-neutral-800 dark:text-neutral-200"
                          placeholder="Dodatkowy opis usterki..."
                          rows={2}
                          value={issueForm.description}
                          onChange={(e) => setIssueForm({...issueForm, description: e.target.value})}
                        />
                        <div className="flex justify-end gap-2">
                          <button onClick={() => setIssuePopover(null)} className="text-xs text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300">Anuluj</button>
                          <button 
                            onClick={() => {
                              onReportIssue(execution.id, c.id, issueForm);
                              setIssuePopover(null);
                              setIssueForm({ assigned_to: '', description: '' });
                            }} 
                            className="text-xs bg-red-600 hover:bg-red-500 text-white px-3 py-1 rounded font-medium"
                          >
                            Zgłoś
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                </div>

              </div>
            ))}
          </div>

          <div className="border-t border-neutral-200 dark:border-neutral-700 mt-4 pt-4 flex flex-col md:flex-row items-center justify-between gap-4">
            
            <div className="flex-1 w-full md:w-auto bg-neutral-50 dark:bg-[#2d2d2d] p-3 rounded-lg border border-neutral-200 dark:border-neutral-700">
              {linkedDocument ? (
                <div className="flex items-center gap-3">
                  <div className="bg-blue-100 dark:bg-blue-900/30 p-2 rounded text-blue-600 dark:text-blue-400">
                    <FileText size={20} />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-medium text-neutral-900 dark:text-white">Załączony dokument:</div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{linkedDocument.title}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => window.open(`/documents?openDoc=${linkedDocument.id}`, '_blank')}
                      className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded transition-colors shadow-sm"
                      title="Otwórz szczegóły, podgląd i pobieranie dokumentu w nowej karcie"
                    >
                      <ExternalLink size={16} /> Otwórz Dokument
                    </button>
                    {onAttachDocument && !isReadOnly && (
                      <button 
                        onClick={() => {
                          if (window.confirm('Czy na pewno chcesz odłączyć ten dokument od testu?')) {
                            onAttachDocument(execution.id, null);
                          }
                        }}
                        className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors"
                        title="Odłącz dokument"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="bg-neutral-200 dark:bg-neutral-700 p-2 rounded text-neutral-500">
                    <LinkIcon size={20} />
                  </div>
                  <div className="flex-1">
                    <select 
                      onChange={(e) => {
                        if(e.target.value && !isReadOnly) onAttachDocument(execution.id, parseInt(e.target.value));
                      }}
                      disabled={isReadOnly}
                      className="w-full text-sm px-3 py-1.5 bg-white dark:bg-[#1a1a1a] border border-neutral-300 dark:border-neutral-600 rounded text-neutral-800 dark:text-neutral-200 outline-none focus:border-emerald-500 disabled:opacity-70 disabled:cursor-not-allowed"
                    >
                      <option value="">-- Powiąż z istniejącym dokumentem --</option>
                      {documents?.map(doc => (
                        <option key={doc.id} value={doc.id}>{doc.title}</option>
                      ))}
                    </select>
                  </div>
                  {(execution.status === 'ZAKOŃCZONY' || execution.status === 'ZAKOŃCZONY BŁĘDEM') && !isReadOnly && (
                    <div className="flex-1 border-l border-neutral-300 dark:border-neutral-600 pl-3">
                      <label className="cursor-pointer w-full flex items-center justify-center gap-2 text-sm px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded transition-colors shadow-sm">
                        <Upload size={16} /> {uploadingFAT ? 'Wgrywanie...' : 'Wgraj i przypisz gotowy Protokół FAT'}
                        <input 
                          type="file" 
                          className="hidden" 
                          disabled={uploadingFAT}
                          onChange={async (e) => {
                            if (e.target.files && e.target.files[0]) {
                              setUploadingFAT(true);
                              await onUploadFAT(execution.id, execution.product_id, e.target.files[0]);
                              setUploadingFAT(false);
                            }
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>

            <button onClick={onClose} className="px-6 py-2 bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 dark:hover:bg-neutral-600 text-neutral-800 dark:text-white font-medium rounded transition-colors w-full md:w-auto">
              Zamknij
            </button>
          </div>
        </motion.div>
      </motion.div>
      )}
      
      {execution && (
        <GlobalDeleteConfirmationModal
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          onConfirm={() => {
            onDeleteExecution(execution.id);
            onClose();
          }}
          title="Usuwanie testu"
          itemName={execution.name || execution.template?.name || 'Wybrany test'}
          entityType="test-executions"
          entityId={execution.id}
        />
      )}
    </AnimatePresence>
  );
};

export default TestExecutionModal;
