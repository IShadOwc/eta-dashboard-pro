import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Plus, Trash2, Edit2, Check, ExternalLink, StickyNote, CheckSquare, Table as TableIcon, User as UserIcon, Link as LinkIcon, Clock, Pin, Tag, Bell } from 'lucide-react';
import axios from 'axios';
import API_URL from '../../config';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import GlobalDeleteConfirmationModal from '../GlobalDeleteConfirmationModal';
import TipTapEditor from './TipTapEditor';

const NotesPanel = ({ isOpen, onClose }) => {
  const [notes, setNotes] = useState([]);
  const [sharedData, setSharedData] = useState({ created: [], shared: [], pending: [] });
  const [currentTab, setCurrentTab] = useState('private'); // 'private' or 'shared'
  const [loading, setLoading] = useState(false);
  const [activeNote, setActiveNote] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [commandType, setCommandType] = useState(null); // 'mention' or 'resource'
  
  // Resource Search
  const [resourceSearch, setResourceSearch] = useState('');
  const [resourceSuggestions, setResourceSuggestions] = useState([]);
  const [showCommands, setShowCommands] = useState(false);
  
  // Contacts
  const [contacts, setContacts] = useState([]);
  const [mentionSuggestions, setMentionSuggestions] = useState([]);
  const [mentionSearch, setMentionSearch] = useState('');
  
  const [deleteNoteId, setDeleteNoteId] = useState(null);
  const [showReminder, setShowReminder] = useState(false);

  const textareaRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (isOpen) {
      if (currentTab === 'private') {
        fetchNotes();
      } else {
        fetchSharedNotes();
      }
      fetchContacts();
    }
  }, [isOpen, currentTab]);

  const fetchContacts = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/chat/contacts`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setContacts(data);
    } catch (err) {
      console.error('Błąd pobierania kontaktów', err);
    }
  };

  const fetchNotes = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API_URL}/notes`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setNotes(data.map(n => ({ ...n, is_shared: false })));
    } catch (err) {
      toast.error('Błąd pobierania notatek prywatnych');
    } finally {
      setLoading(false);
    }
  };

  const fetchSharedNotes = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API_URL}/shared-notes`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      // Add is_shared to true for everything
      setSharedData({
        created: data.created.map(n => ({ ...n, is_shared: true, shared_role: 'author' })),
        shared: data.shared.map(n => ({ ...n, is_shared: true, shared_role: 'recipient' })),
        pending: data.pending.map(n => ({ ...n, is_shared: true, shared_role: 'pending' }))
      });
    } catch (err) {
      toast.error('Błąd pobierania notatek udostępnionych');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNote = async () => {
    try {
      const endpoint = currentTab === 'private' ? '/notes' : '/shared-notes';
      const { data } = await axios.post(`${API_URL}${endpoint}`, {
        title: 'Nowa notatka',
        content: '',
        recipients: [] // Puste na start dla udostępnionej
      }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      const newNote = { ...data.note || data, is_shared: currentTab === 'shared', shared_role: 'author', recipients: [] };
      if (currentTab === 'private') {
        setNotes([newNote, ...notes]);
      } else {
        setSharedData(prev => ({ ...prev, created: [newNote, ...prev.created] }));
      }
      setActiveNote(newNote);
      setIsEditing(true);
    } catch (err) {
      toast.error('Błąd tworzenia notatki');
    }
  };

  const confirmDeleteNote = async () => {
    if (!deleteNoteId) return;
    try {
      // Find note to know if it's shared
      const isShared = sharedData.created.some(n => n.id === deleteNoteId) || sharedData.shared.some(n => n.id === deleteNoteId);
      const endpoint = isShared ? `/shared-notes/${deleteNoteId}` : `/notes/${deleteNoteId}`;
      
      await axios.delete(`${API_URL}${endpoint}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      if (isShared) {
        setSharedData(prev => ({
          ...prev,
          created: prev.created.filter(n => n.id !== deleteNoteId),
          shared: prev.shared.filter(n => n.id !== deleteNoteId)
        }));
      } else {
        setNotes(notes.filter(n => n.id !== deleteNoteId));
      }

      if (activeNote?.id === deleteNoteId) {
        setActiveNote(null);
        setIsEditing(false);
      }
      toast.success('Notatka usunięta');
    } catch (err) {
      toast.error('Błąd usuwania notatki');
    } finally {
      setDeleteNoteId(null);
    }
  };

  const handleDeleteNote = (id, e) => {
    if (e) e.stopPropagation();
    setDeleteNoteId(id);
  };

  const handleViewModeCheckboxToggle = async (e) => {
    if (e.target.type !== 'checkbox') return;
    
    // Only author or private notes can be toggled
    if (activeNote.is_shared && activeNote.shared_role !== 'author') {
      e.preventDefault();
      toast.error('Tylko autor może zmieniać status zadań.');
      return;
    }

    const checkboxes = Array.from(e.currentTarget.querySelectorAll('input[type="checkbox"]'));
    const checkboxIndex = checkboxes.indexOf(e.target);
    
    if (checkboxIndex !== -1) {
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = activeNote.content;
      const htmlCheckboxes = tempDiv.querySelectorAll('input[type="checkbox"]');
      
      if (htmlCheckboxes[checkboxIndex]) {
        const isChecked = e.target.checked;
        const li = htmlCheckboxes[checkboxIndex].closest('li');
        
        if (isChecked) {
          htmlCheckboxes[checkboxIndex].setAttribute('checked', 'checked');
          if (li) li.setAttribute('data-checked', 'true');
        } else {
          htmlCheckboxes[checkboxIndex].removeAttribute('checked');
          if (li) li.setAttribute('data-checked', 'false');
        }
        
        const newContent = tempDiv.innerHTML;
        const updatedNote = { ...activeNote, content: newContent };
        setActiveNote(updatedNote);
        
        // Save to backend implicitly
        try {
          const endpoint = activeNote.is_shared ? `/shared-notes/${activeNote.id}` : `/notes/${activeNote.id}`;
          const payload = { 
            title: activeNote.title, 
            content: newContent,
            is_pinned: activeNote.is_pinned,
            tags: activeNote.tags,
            reminder_at: activeNote.reminder_at
          };
          if (activeNote.is_shared) {
            payload.recipients = activeNote.recipients ? activeNote.recipients.map(r => r.user_id || r.id || r) : [];
            payload.recipients_can_edit = activeNote.recipients_can_edit || false;
          }

          const { data } = await axios.put(`${API_URL}${endpoint}`, payload, {
            headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
          });
          
          const savedNote = { ...(data.note || data), is_shared: activeNote.is_shared };
          if (activeNote.is_shared) {
            setSharedData(prev => ({
              ...prev,
              created: prev.created.map(n => n.id === savedNote.id ? savedNote : n),
              shared: prev.shared.map(n => n.id === savedNote.id ? savedNote : n)
            }));
          } else {
            setNotes(notes.map(n => n.id === savedNote.id ? savedNote : n));
          }
        } catch (err) {
          toast.error('Błąd podczas zapisywania checkboxa');
          // Revert on failure (optional)
        }
      }
    }
  };

  const handleSaveNote = async () => {
    if (!activeNote) return;
    try {
      const endpoint = activeNote.is_shared ? `/shared-notes/${activeNote.id}` : `/notes/${activeNote.id}`;
      const payload = {
        title: activeNote.title,
        content: activeNote.content,
        is_pinned: activeNote.is_pinned,
        tags: activeNote.tags,
        reminder_at: activeNote.reminder_at
      };
      if (activeNote.is_shared) {
        payload.recipients = activeNote.recipients ? activeNote.recipients.map(r => r.user_id || r.id || r) : [];
        payload.recipients_can_edit = activeNote.recipients_can_edit || false;
      }

      const { data } = await axios.put(`${API_URL}${endpoint}`, payload, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      const savedNote = { ...(data.note || data), is_shared: activeNote.is_shared };
      if (activeNote.is_shared) {
        setSharedData(prev => ({
          ...prev,
          created: prev.created.map(n => n.id === savedNote.id ? savedNote : n),
          shared: prev.shared.map(n => n.id === savedNote.id ? savedNote : n)
        }));
      } else {
        setNotes(notes.map(n => n.id === savedNote.id ? savedNote : n));
      }
      setIsEditing(false);
      toast.success('Notatka zapisana');
    } catch (err) {
      toast.error('Błąd zapisywania notatki');
    }
  };

  const handleToggleCheckbox = async (note, index, line) => {
    const lines = note.content.split('\n');
    const isChecked = line.startsWith('- [x]') || line.startsWith('- [X]');
    const newLine = isChecked ? line.replace(/- \[[xX]\]/, '- [ ]') : line.replace(/- \[ \]/, '- [x]');
    lines[index] = newLine;
    const newContent = lines.join('\n');
    
    const updatedNote = { ...note, content: newContent };
    if (activeNote?.id === note.id) setActiveNote(updatedNote);
    setNotes(notes.map(n => n.id === note.id ? updatedNote : n));

    try {
      await axios.put(`${API_URL}/notes/${note.id}`, { content: newContent }, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
    } catch (err) {
      toast.error('Błąd zmiany statusu checkboxa');
      fetchNotes();
    }
  };

  const handleUpdateMeta = async (noteId, metaField, value, isShared) => {
    try {
      const endpoint = isShared ? `/shared-notes/${noteId}` : `/notes/${noteId}`;
      const payload = { [metaField]: value };
      
      const { data } = await axios.put(`${API_URL}${endpoint}`, payload, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      const savedNote = { ...(data.note || data), is_shared: isShared };
      
      if (activeNote?.id === noteId) {
        setActiveNote(prev => ({ ...prev, [metaField]: value }));
      }
      
      if (isShared) {
        setSharedData(prev => ({
          ...prev,
          created: prev.created.map(n => n.id === noteId ? { ...n, [metaField]: value } : n),
          shared: prev.shared.map(n => n.id === noteId ? { ...n, [metaField]: value } : n)
        }));
      } else {
        setNotes(prev => prev.map(n => n.id === noteId ? { ...n, [metaField]: value } : n));
      }
    } catch (err) {
      toast.error('Błąd aktualizacji notatki');
    }
  };

  useEffect(() => {
    if (!resourceSearch || resourceSearch.length < 2) {
      setResourceSuggestions([]);
      return;
    }

    const fetchResults = async () => {
      try {
        const { data } = await axios.get(`${API_URL}/search?q=${encodeURIComponent(resourceSearch)}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        
        const flatResults = [
          ...(data.documents || []).map(d => ({ ...d, _type: 'document' })),
          ...(data.issues || []).map(i => ({ ...i, _type: 'issue' })),
          ...(data.clients || []).map(c => ({ ...c, _type: 'client' })),
          ...(data.orders || []).map(o => ({ ...o, _type: 'order' })),
          ...(data.products || []).map(p => ({ ...p, _type: 'product' })),
        ];
        
        setResourceSuggestions(flatResults.slice(0, 10));
      } catch (err) {
        console.error('Błąd wyszukiwania zasobów:', err);
      }
    };

    const debounce = setTimeout(fetchResults, 300);
    return () => clearTimeout(debounce);
  }, [resourceSearch]);

  useEffect(() => {
    if (commandType === 'mention') {
      const search = mentionSearch.toLowerCase();
      const filtered = contacts.filter(
        c => c.username.toLowerCase().includes(search) || 
             (c.full_name && c.full_name.toLowerCase().includes(search))
      );
      setMentionSuggestions(filtered);
    }
  }, [mentionSearch, contacts, commandType]);

  const handleContentChange = (html) => {
    setActiveNote({ ...activeNote, content: html });
    // In rich text, we rely on toolbar buttons for mentions and resources
    // because parsing inline html for cursor position is complex in a quick implementation.
  };

  const insertTextAtCursor = (text) => {
    if (!textareaRef.current) return;
    textareaRef.current.chain().focus().insertContent(text).run();
  };

  const insertHtmlAtCursor = (html) => {
    if (!textareaRef.current) return;
    textareaRef.current.chain().focus().insertContent(html).run();
  };

  const insertMention = (user) => {
    if (!textareaRef.current) return;
    textareaRef.current.chain().focus().insertContent([
      {
        type: 'text',
        marks: [{ type: 'link', attrs: { href: `/contacts?search=${user.username}` } }],
        text: `@${user.username}`
      },
      { type: 'text', text: ' ' }
    ]).run();
    setShowCommands(false);
    setCommandType(null);
    setMentionSearch('');
    setMentionSuggestions([]);
  };

  const insertResourceLink = (res) => {
    let linkPath = '';
    let linkText = '';
    
    switch(res._type) {
      case 'issue':
        linkPath = `/issues?search=${res.issue_number}`;
        linkText = res.issue_number;
        break;
      case 'document':
        linkPath = `/documents/${res.id}`;
        linkText = res.document_number || res.title;
        break;
      case 'client':
        linkPath = `/clients?search=${encodeURIComponent(res.short_name || res.full_name)}`;
        linkText = res.short_name || res.full_name;
        break;
      case 'order':
        linkPath = `/orders?search=${encodeURIComponent(res.order_number)}`;
        linkText = res.order_number;
        break;
      case 'product':
        linkPath = `/products?search=${encodeURIComponent(res.serial_number || res.name)}`;
        linkText = res.serial_number || res.name;
        break;
      default: return;
    }

    if (!textareaRef.current) return;
    textareaRef.current.chain().focus().insertContent([
      {
        type: 'text',
        marks: [{ type: 'link', attrs: { href: linkPath } }],
        text: linkText
      },
      { type: 'text', text: ' ' }
    ]).run();
    setShowCommands(false);
    setCommandType(null);
    setResourceSearch('');
    setResourceSuggestions([]);
  };

  const parseContentWithLinksAndCheckboxes = (content, note) => {
    if (!content) return null;
    const lines = content.split('\n');
    const elements = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Check for table
      if (line.trim().startsWith('|') && i + 1 < lines.length && lines[i+1].trim().startsWith('|---')) {
        const tableLines = [];
        tableLines.push(line);
        tableLines.push(lines[i+1]);
        i += 2;
        while(i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i]);
          i++;
        }
        
        const headers = tableLines[0].split('|').slice(1, -1).map(s => s.trim());
        const rows = tableLines.slice(2).map(r => r.split('|').slice(1, -1).map(s => s.trim()));

        elements.push(
          <div key={`table-${i}`} className="my-3 w-full overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-800">
                <tr>
                  {headers.map((h, hi) => (
                    <th key={hi} className="px-3 py-2 border-b border-neutral-200 dark:border-neutral-700 font-semibold text-neutral-900 dark:text-neutral-100">{renderLinksInText(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri} className="border-b border-neutral-100 dark:border-neutral-800 last:border-0 hover:bg-neutral-50/50 dark:hover:bg-neutral-800/50">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 text-neutral-700 dark:text-neutral-300">{renderLinksInText(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Checkbox
      const checkboxMatch = line.match(/^(- \[[ xX]\]) (.*)/);
      if (checkboxMatch) {
        const isChecked = checkboxMatch[1].includes('x') || checkboxMatch[1].includes('X');
        elements.push(
          <div key={`line-${i}`} className="flex items-start gap-2 my-1">
            <input 
              type="checkbox" 
              checked={isChecked}
              onChange={() => handleToggleCheckbox(note, i, line)}
              className="mt-1 w-4 h-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
            />
            <span className={`text-sm ${isChecked ? 'line-through text-neutral-400' : 'text-neutral-700 dark:text-neutral-300'}`}>
              {renderLinksInText(checkboxMatch[2])}
            </span>
          </div>
        );
        i++;
        continue;
      }

      // Normal line
      elements.push(
        <div key={`line-${i}`} className="min-h-[1.2rem] text-sm text-neutral-700 dark:text-neutral-300">
          {renderLinksInText(line)}
        </div>
      );
      i++;
    }

    return elements;
  };

  const renderMentionsInText = (text) => {
    if (typeof text !== 'string') return text;
    const mentionRegex = /@([a-zA-Z0-9_.-]+)/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = mentionRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(<span key={`mtext-${lastIndex}`}>{text.slice(lastIndex, match.index)}</span>);
      }
      parts.push(
        <span key={`mention-${match.index}`} className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium text-xs mx-0.5">
          @{match[1]}
        </span>
      );
      lastIndex = mentionRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      parts.push(<span key={`mtext-${lastIndex}`}>{text.slice(lastIndex)}</span>);
    }
    
    return parts.length > 0 ? parts : text;
  };

  const renderLinksInText = (text) => {
    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = linkRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        const textBefore = text.slice(lastIndex, match.index);
        parts.push(<span key={`text-${lastIndex}`}>{renderMentionsInText(textBefore)}</span>);
      }
      parts.push(
        <span 
          key={`link-${match.index}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClose();
            navigate(match[2]);
          }}
          className="text-primary-600 dark:text-primary-400 hover:underline cursor-pointer font-medium"
        >
          {match[1]}
        </span>
      );
      lastIndex = linkRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      parts.push(<span key={`text-${lastIndex}`}>{renderMentionsInText(text.slice(lastIndex))}</span>);
    }

    return parts.length > 0 ? parts : renderMentionsInText(text);
  };

  const activeList = currentTab === 'private' 
    ? notes 
    : [...(sharedData.created || []), ...(sharedData.shared || []), ...(sharedData.pending || [])];

  const filteredNotes = activeList.filter(n => 
    (n.title && n.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
    (n.content && n.content.toLowerCase().includes(searchQuery.toLowerCase()))
  ).sort((a, b) => {
    if (a.is_pinned && !b.is_pinned) return -1;
    if (!a.is_pinned && b.is_pinned) return 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-neutral-900/50 backdrop-blur-sm z-40"
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed right-0 top-0 h-full w-full sm:w-[400px] bg-white dark:bg-neutral-800 shadow-2xl z-50 flex flex-col"
          >
            <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/50">
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${currentTab === 'private' ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400' : 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'}`}>
                  {currentTab === 'private' ? <StickyNote size={18} /> : <UserIcon size={18} />}
                </div>
                <div>
                  <h2 className="font-bold text-neutral-900 dark:text-white">
                    {currentTab === 'private' ? 'Prywatne Notatki' : 'Udostępnione Notatki'}
                  </h2>
                  <p className="text-xs text-neutral-500">
                    {currentTab === 'private' ? 'Zaszyfrowane end-to-end' : 'Szyfrowane kluczem systemowym'}
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Tabs */}
            {!activeNote && (
              <div className="flex p-2 gap-1 bg-neutral-100 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-700">
                <button
                  onClick={() => setCurrentTab('private')}
                  className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors ${currentTab === 'private' ? 'bg-white dark:bg-neutral-800 text-primary-600 shadow-sm' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
                >
                  Moje (Prywatne)
                </button>
                <button
                  onClick={() => setCurrentTab('shared')}
                  className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors ${currentTab === 'shared' ? 'bg-white dark:bg-neutral-800 text-primary-600 shadow-sm' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
                >
                  Spotkania / Inne
                </button>
              </div>
            )}

            <div className="flex-1 overflow-hidden flex flex-col">
              {activeNote ? (
                <div className="flex-1 flex flex-col h-full overflow-hidden">
                  <div className="p-4 border-b border-neutral-200 dark:border-neutral-700 flex justify-between items-center bg-white dark:bg-neutral-800">
                    <button 
                      onClick={() => { setActiveNote(null); setIsEditing(false); }}
                      className="text-xs font-semibold uppercase text-neutral-500 hover:text-primary-600 transition-colors"
                    >
                      &larr; Wróć
                    </button>
                    <div className="flex gap-2 items-center">
                      {(!activeNote.is_shared || activeNote.shared_role === 'author') && (
                        <div className="relative">
                          <button 
                            onClick={() => setShowReminder(!showReminder)}
                            className="p-1.5 text-neutral-400 hover:text-primary-500 rounded bg-neutral-100 dark:bg-neutral-700 flex items-center gap-1"
                          >
                            <Bell size={16} className={activeNote.reminder_at ? "fill-primary-500 text-primary-500" : ""} />
                          </button>
                          {showReminder && (
                            <div className="absolute right-0 top-full mt-1 w-48 p-2 bg-white dark:bg-neutral-800 rounded-lg shadow-xl border border-neutral-200 dark:border-neutral-700 z-10">
                              <label className="text-xs font-semibold text-neutral-500 mb-1 block">Przypomnienie</label>
                              <input 
                                type="datetime-local" 
                                value={activeNote.reminder_at ? activeNote.reminder_at.slice(0, 16) : ''}
                                onChange={(e) => {
                                  const val = e.target.value || null;
                                  setActiveNote({...activeNote, reminder_at: val});
                                  handleUpdateMeta(activeNote.id, 'reminder_at', val, activeNote.is_shared);
                                }}
                                className="w-full text-xs px-2 py-1.5 border border-neutral-200 dark:border-neutral-700 rounded bg-neutral-50 dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100"
                              />
                            </div>
                          )}
                        </div>
                      )}
                      
                      {(!activeNote.is_shared || activeNote.shared_role === 'author') && (
                        <>
                          <button 
                            onClick={(e) => handleDeleteNote(activeNote.id, e)}
                            className="p-1.5 text-neutral-400 hover:text-red-500 rounded bg-neutral-100 dark:bg-neutral-700"
                            title="Usuń notatkę"
                          >
                            <Trash2 size={16} />
                          </button>
                          <button 
                            onClick={() => {
                              if (isEditing) handleSaveNote();
                              else setIsEditing(true);
                            }}
                            className={`p-1.5 rounded ${isEditing ? 'bg-primary-100 text-primary-600' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300'}`}
                            title={isEditing ? 'Zapisz' : 'Edytuj'}
                          >
                            {isEditing ? <Check size={16} /> : <Edit2 size={16} />}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 relative">
                    {isEditing ? (
                      <div className="flex flex-col h-full gap-4 relative">
                        <input
                          type="text"
                          value={activeNote.title || ''}
                          onChange={(e) => setActiveNote({...activeNote, title: e.target.value})}
                          placeholder="Tytuł notatki..."
                          className="w-full text-lg font-bold bg-transparent border-none focus:ring-0 p-0 text-neutral-900 dark:text-white placeholder-neutral-400 mb-2"
                        />
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          {activeNote.tags && JSON.parse(activeNote.tags).map(tag => (
                            <span key={tag} className="flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                              <Tag size={12} />
                              {tag}
                              <button 
                                onClick={() => {
                                  const newTagsStr = JSON.stringify(JSON.parse(activeNote.tags).filter(t => t !== tag));
                                  setActiveNote({...activeNote, tags: newTagsStr});
                                  handleUpdateMeta(activeNote.id, 'tags', newTagsStr, activeNote.is_shared);
                                }}
                                className="hover:text-red-500 ml-1"
                              >
                                <X size={12} />
                              </button>
                            </span>
                          ))}
                          
                          <input 
                            type="text" 
                            placeholder="Dodaj tag i wciśnij Enter..."
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && e.target.value.trim() !== '') {
                                e.preventDefault();
                                let newTag = e.target.value.trim();
                                if (!newTag.startsWith('#')) newTag = '#' + newTag;
                                const currentTags = activeNote.tags ? JSON.parse(activeNote.tags) : [];
                                if (!currentTags.includes(newTag)) {
                                  const newTagsStr = JSON.stringify([...currentTags, newTag]);
                                  setActiveNote({...activeNote, tags: newTagsStr});
                                  handleUpdateMeta(activeNote.id, 'tags', newTagsStr, activeNote.is_shared);
                                }
                                e.target.value = '';
                              }
                            }}
                            className="text-xs bg-transparent border border-dashed border-neutral-300 dark:border-neutral-600 rounded px-2 py-1 text-neutral-600 dark:text-neutral-300 focus:outline-none focus:border-primary-500 min-w-[150px]"
                          />
                        </div>


                        {activeNote.is_shared && activeNote.shared_role === 'author' && (
                          <div className="flex flex-col gap-1 mb-2">
                            <label className="text-xs font-semibold text-neutral-500 uppercase">Udostępnij dla:</label>
                            <div className="flex flex-wrap gap-1">
                              {contacts.map(c => {
                                const isSelected = activeNote.recipients && activeNote.recipients.some(r => (r.user_id || r.id || r) === c.id);
                                return (
                                  <button
                                    key={c.id}
                                    onClick={() => {
                                      const recips = activeNote.recipients ? [...activeNote.recipients] : [];
                                      if (isSelected) {
                                        setActiveNote({ ...activeNote, recipients: recips.filter(r => (r.user_id || r.id || r) !== c.id) });
                                      } else {
                                        setActiveNote({ ...activeNote, recipients: [...recips, { user_id: c.id, user: c }] });
                                      }
                                    }}
                                    className={`px-2 py-1 text-xs rounded-full border transition-colors ${isSelected ? 'bg-primary-100 border-primary-300 text-primary-700 dark:bg-primary-900/30 dark:border-primary-700 dark:text-primary-300' : 'bg-neutral-50 border-neutral-200 text-neutral-600 hover:bg-neutral-100 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-700'}`}
                                  >
                                    {c.full_name || c.username}
                                  </button>
                                );
                              })}
                            </div>
                            
                            <label className="flex items-center gap-2 mt-2 cursor-pointer group">
                              <div className="relative flex items-center justify-center">
                                <input
                                  type="checkbox"
                                  checked={activeNote.recipients_can_edit || false}
                                  onChange={(e) => setActiveNote({...activeNote, recipients_can_edit: e.target.checked})}
                                  className="peer appearance-none w-4 h-4 rounded border-2 border-neutral-300 dark:border-neutral-600 checked:bg-primary-500 checked:border-primary-500 transition-colors focus:ring-0 focus:outline-none"
                                />
                                <Check size={12} strokeWidth={4} className="absolute text-white opacity-0 peer-checked:opacity-100 pointer-events-none transition-opacity" />
                              </div>
                              <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-neutral-200 transition-colors">
                                Zezwalaj odbiorcom na edycję notatki
                              </span>
                            </label>
                          </div>
                        )}

                        <div className="flex flex-col flex-1 h-full">
                          <div className="flex flex-wrap gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-700">
                            <button 
                              onMouseDown={(e) => {
                                e.preventDefault();
                                if (textareaRef.current) {
                                  textareaRef.current.chain().focus().toggleTaskList().run();
                                }
                              }}
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-medium transition-colors border border-transparent hover:border-neutral-200 dark:hover:border-neutral-600 shadow-sm"
                              title="Dodaj zadanie (To-Do)"
                            >
                              <CheckSquare size={14} /> Zadanie
                            </button>
                            
                            <button 
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setShowCommands(true);
                                setCommandType('mention');
                                setMentionSearch('');
                                setMentionSuggestions(contacts);
                                setResourceSuggestions([]);
                              }}
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-medium transition-colors border border-transparent hover:border-neutral-200 dark:hover:border-neutral-600 shadow-sm"
                              title="Oznacz osobę do zadania"
                            >
                              <UserIcon size={14} /> Osoba
                            </button>

                            <button 
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setShowCommands(true);
                                setCommandType('resource');
                                setResourceSearch('');
                                setMentionSuggestions([]);
                                setResourceSuggestions([]);
                              }}
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-medium transition-colors border border-transparent hover:border-neutral-200 dark:hover:border-neutral-600 shadow-sm"
                              title="Zlinkuj element (Usterka, Klient, Dokument)"
                            >
                              <LinkIcon size={14} /> Zasób
                            </button>

                            <button 
                              onMouseDown={(e) => {
                                e.preventDefault();
                                if (textareaRef.current) {
                                  textareaRef.current.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
                                }
                              }}
                              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-medium transition-colors border border-transparent hover:border-neutral-200 dark:hover:border-neutral-600 shadow-sm"
                              title="Wstaw tabelę"
                            >
                              <TableIcon size={14} /> Tabela
                            </button>
                          </div>

                          <div className="flex-1 overflow-y-auto mt-2 pb-20 relative">
                            <TipTapEditor 
                              content={activeNote.content} 
                              onChange={handleContentChange} 
                              editorRef={textareaRef} 
                            />
                          </div>
                        </div>

                        <AnimatePresence>
                          {showCommands && (
                            <motion.div
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: 10 }}
                              className="absolute bottom-4 left-0 right-0 bg-white dark:bg-neutral-900 rounded-xl shadow-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden z-10 flex flex-col max-h-[300px]"
                            >
                              <div className="p-2 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700 flex items-center justify-between">
                                <input
                                  type="text"
                                  autoFocus
                                  placeholder={commandType === 'mention' ? "Szukaj osoby..." : "Szukaj zasobu (np. numer usterki)..."}
                                  value={commandType === 'mention' ? mentionSearch : resourceSearch}
                                  onChange={(e) => commandType === 'mention' ? setMentionSearch(e.target.value) : setResourceSearch(e.target.value)}
                                  className="w-full bg-transparent border-none focus:ring-0 text-sm px-2 py-1 text-neutral-900 dark:text-white"
                                />
                                <button onClick={() => setShowCommands(false)} className="text-neutral-400 hover:text-neutral-600 p-1">
                                  <X size={14} />
                                </button>
                              </div>
                              <div className="overflow-y-auto p-1">
                                {commandType === 'resource' && resourceSuggestions.map((res, i) => (
                                  <button
                                    key={i}
                                    onMouseDown={(e) => { e.preventDefault(); insertResourceLink(res); }}
                                    className="w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-2"
                                  >
                                    <ExternalLink size={14} className="text-primary-500 shrink-0" />
                                    <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">
                                      {res.issue_number || res.document_number || res.order_number || res.serial_number || res.short_name || res.title || res.name}
                                    </span>
                                    <span className="text-xs text-neutral-500 ml-auto uppercase shrink-0">{res._type}</span>
                                  </button>
                                ))}
                                {commandType === 'resource' && resourceSuggestions.length === 0 && resourceSearch.length > 0 && (
                                  <div className="px-3 py-4 text-center text-sm text-neutral-500">Brak wyników</div>
                                )}
                                {commandType === 'resource' && resourceSuggestions.length === 0 && resourceSearch.length === 0 && (
                                  <div className="px-3 py-4 text-center text-sm text-neutral-500">Wpisz frazę aby wyszukać</div>
                                )}
                                
                                {commandType === 'mention' && mentionSuggestions.map((user, i) => (
                                  <button
                                    key={i}
                                    onMouseDown={(e) => { e.preventDefault(); insertMention(user); }}
                                    className="w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-2"
                                  >
                                    <UserIcon size={14} className="text-primary-500 shrink-0" />
                                    <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">
                                      {user.full_name || user.username}
                                    </span>
                                    <span className="text-xs text-neutral-500 ml-auto uppercase shrink-0">@{user.username}</span>
                                  </button>
                                ))}
                                {commandType === 'mention' && mentionSuggestions.length === 0 && (
                                  <div className="px-3 py-4 text-center text-sm text-neutral-500">Brak osób do oznaczenia</div>
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    ) : (
                      <div className="h-full">
                        <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">{activeNote.title}</h3>
                        {activeNote.is_shared && activeNote.recipients?.length > 0 && (
                          <div className="flex flex-wrap gap-1 mb-4">
                            {activeNote.recipients.map((r, i) => {
                              const StatusIcon = r.status === 'accepted' ? Check : r.status === 'rejected' ? X : Clock;
                              const statusColor = r.status === 'accepted' ? 'text-green-500 bg-green-100 dark:bg-green-900/30' : r.status === 'rejected' ? 'text-red-500 bg-red-100 dark:bg-red-900/30' : 'text-yellow-500 bg-yellow-100 dark:bg-yellow-900/30';
                              return (
                                <span key={i} className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 font-medium border border-neutral-200 dark:border-neutral-700 shadow-sm">
                                  <UserIcon size={12} className="text-neutral-400" />
                                  {r.user?.full_name || r.user?.username || 'Ktoś'} 
                                  <div className={`flex items-center justify-center p-0.5 rounded-full ${statusColor}`} title={r.status}>
                                    <StatusIcon size={10} strokeWidth={3} />
                                  </div>
                                </span>
                              );
                            })}
                          </div>
                        )}
                        
                        {activeNote.is_shared && activeNote.shared_role === 'pending' && (
                          <div className="bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-200 dark:border-yellow-700 p-3 rounded-xl mb-4 flex flex-col gap-2">
                            <p className="text-sm text-yellow-800 dark:text-yellow-200 font-medium">Ktoś udostępnił Ci tę notatkę. Czy chcesz ją zaakceptować?</p>
                            <div className="flex gap-2">
                              <button
                                onClick={async () => {
                                  try {
                                    await axios.put(`${API_URL}/shared-notes/respond/${activeNote.recipient_id}`, { status: 'accepted' }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }});
                                    toast.success('Notatka zaakceptowana');
                                    fetchSharedNotes();
                                    setActiveNote(null);
                                  } catch (err) { toast.error('Błąd akceptacji'); }
                                }}
                                className="px-3 py-1.5 bg-green-500 hover:bg-green-600 text-white text-sm font-medium rounded-lg"
                              >
                                Akceptuj
                              </button>
                              <button
                                onClick={async () => {
                                  try {
                                    await axios.put(`${API_URL}/shared-notes/respond/${activeNote.recipient_id}`, { status: 'rejected' }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }});
                                    toast.success('Notatka odrzucona');
                                    fetchSharedNotes();
                                    setActiveNote(null);
                                  } catch (err) { toast.error('Błąd odrzucenia'); }
                                }}
                                className="px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white text-sm font-medium rounded-lg"
                              >
                                Odrzuć
                              </button>
                            </div>
                          </div>
                        )}
                        {activeNote.content ? (
                          <div 
                            onClick={handleViewModeCheckboxToggle}
                            className="tiptap prose prose-sm dark:prose-invert max-w-none"
                            dangerouslySetInnerHTML={{ __html: activeNote.content }}
                          />
                        ) : (
                          <div className="text-sm text-neutral-500 italic">Pusta notatka</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col h-full">
                  <div className="p-4">
                    <button
                      onClick={handleCreateNote}
                      className="w-full py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg flex items-center justify-center gap-2 font-medium transition-colors shadow-sm"
                    >
                      <Plus size={18} />
                      Utwórz Notatkę
                    </button>
                  </div>
                  
                  <div className="px-4 pb-4">
                    <input
                      type="text"
                      placeholder="Szukaj w notatkach..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full px-3 py-2 bg-neutral-100 dark:bg-neutral-900 border-none rounded-lg text-sm text-neutral-900 dark:text-white focus:ring-2 focus:ring-primary-500"
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto px-4 pb-4">
                    {loading ? (
                      <div className="text-center py-8 text-neutral-500 text-sm">Ładowanie...</div>
                    ) : filteredNotes.length === 0 ? (
                      <div className="text-center py-8 text-neutral-500 text-sm">
                        {searchQuery ? 'Brak wyników wyszukiwania.' : 'Nie masz jeszcze żadnych notatek.'}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredNotes.map(note => (
                          <div 
                            key={note.id}
                            onClick={() => setActiveNote(note)}
                            className="p-3 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl hover:border-primary-300 dark:hover:border-primary-700 cursor-pointer transition-all group shadow-sm"
                          >
                            <div className="flex justify-between items-start mb-1 gap-2">
                              <h4 className="font-semibold text-sm text-neutral-900 dark:text-white truncate pr-4 flex items-center gap-1.5">
                                {note.title || 'Bez tytułu'}
                              </h4>
                              {note.is_shared && note.shared_role === 'pending' && (
                                <span className="shrink-0 px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 text-[10px] font-bold uppercase">Nowa</span>
                              )}
                              {note.is_shared && note.shared_role === 'recipient' && (
                                <span className="shrink-0 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold uppercase">Od: {note.author?.username || 'Kogoś'}</span>
                              )}
                              {(!note.is_shared || note.shared_role === 'author') && (
                                <div className="flex items-center">
                                  <button 
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleUpdateMeta(note.id, 'is_pinned', !note.is_pinned, note.is_shared);
                                    }}
                                    className={`p-1 transition-opacity ${note.is_pinned ? 'text-primary-500 opacity-100' : 'text-neutral-400 opacity-0 group-hover:opacity-100 hover:text-primary-500'}`}
                                    title={note.is_pinned ? "Odepnij notatkę" : "Przypnij notatkę"}
                                  >
                                    <Pin size={14} className={note.is_pinned ? "fill-primary-500" : ""} />
                                  </button>
                                  <button 
                                    onClick={(e) => handleDeleteNote(note.id, e)}
                                    className="opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-red-500 transition-opacity p-1"
                                    title="Usuń notatkę"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              )}
                            </div>
                            <p className="text-xs text-neutral-500 line-clamp-2 mb-2">
                              {note.content?.replace(/<[^>]*>?/gm, '') || 'Brak treści'}
                            </p>
                            {note.tags && JSON.parse(note.tags).length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {JSON.parse(note.tags).map((tag, idx) => (
                                  <span key={idx} className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-400">
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
          
          <GlobalDeleteConfirmationModal 
            isOpen={!!deleteNoteId}
            onClose={() => setDeleteNoteId(null)}
            onConfirm={confirmDeleteNote}
            title="Usuwanie notatki"
            itemName="Wybrana notatka"
            entityType="notes"
            entityId={deleteNoteId}
          />
        </>
      )}
    </AnimatePresence>
  );
};

export default NotesPanel;
