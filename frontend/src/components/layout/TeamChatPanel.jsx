import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Send, MessageSquare, ChevronLeft, Users, User as UserIcon, Link as LinkIcon, Hash, Plus, Trash2, Code, FileText, Wrench, ShoppingCart, Package, HardDrive } from 'lucide-react';
import { Link } from 'react-router-dom';
import useAuthStore from '../../store/authStore';
import axios from 'axios';
import API_URL from '../../config';
import { confirmSingleFileReplace } from '../SingleFileReplaceModal';

const getResourceMeta = (type) => {
  switch (type) {
    case 'software':
      return { label: 'Oprogramowanie', icon: <Code size={14} className="text-indigo-500" />, badgeColor: 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800' };
    case 'document':
      return { label: 'Dokument', icon: <FileText size={14} className="text-blue-500" />, badgeColor: 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800' };
    case 'issue':
      return { label: 'Zgłoszenie', icon: <Wrench size={14} className="text-red-500" />, badgeColor: 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800' };
    case 'order':
      return { label: 'Zamówienie', icon: <ShoppingCart size={14} className="text-amber-500" />, badgeColor: 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800' };
    case 'product':
      return { label: 'Produkt', icon: <Package size={14} className="text-emerald-500" />, badgeColor: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800' };
    case 'client':
      return { label: 'Klient', icon: <Users size={14} className="text-purple-500" />, badgeColor: 'bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-800' };
    case 'component':
      return { label: 'Komponent', icon: <HardDrive size={14} className="text-cyan-500" />, badgeColor: 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-600 dark:text-cyan-400 border-cyan-200 dark:border-cyan-800' };
    default:
      return { label: type, icon: <LinkIcon size={14} className="text-neutral-500" />, badgeColor: 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-600' };
  }
};

const renderMessage = (text, onClose) => {
  const regex = /\[\[([a-zA-Z0-9_]+):([0-9]+):([^\]]+)\]\]/g;
  const parts = [];
  let lastIndex = 0;
  let match;
  
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    const type = match[1];
    const id = match[2];
    const name = match[3];
    
    let to = '#';
    let typeName = type;
    if (type === 'client') { to = `/clients?clientId=${id}`; typeName = 'Klient'; }
    if (type === 'order') { to = `/orders`; typeName = 'Zamówienie'; }
    if (type === 'document') { to = `/documents?docId=${id}`; typeName = 'Dokument'; }
    if (type === 'product') { to = `/products/${id}`; typeName = 'Produkt'; }
    if (type === 'software') { to = `/software?projectId=${id}`; typeName = 'Oprogramowanie'; }
    if (type === 'issue') { to = `/issues?issueId=${id}`; typeName = 'Zgłoszenie'; }
    if (type === 'component') { to = `/components`; typeName = 'Komponent'; }
    if (type === 'inquiry') { to = `/inquiries`; typeName = 'Zapytanie'; }
    if (type === 'warranty_ticket') { to = `/warranty/tickets/${id}`; typeName = 'Gwarancja'; }
    if (type === 'fleet_vehicle') { to = `/baza/fleet/${id}`; typeName = 'Pojazd'; }
    if (type === 'rcp_project') { to = `/rcp/reports`; typeName = 'Projekt RCP'; }
    
    parts.push(
      <Link 
        key={match.index} 
        to={to} 
        onClick={onClose}
        state={type === 'order' ? { openOrderId: parseInt(id) } : {}}
        className="inline-flex items-center gap-1 font-semibold text-xs px-2 py-0.5 rounded mx-1 align-baseline bg-black/15 dark:bg-white/10 hover:bg-black/25 dark:hover:bg-white/20 text-inherit underline underline-offset-2 border border-current/20 transition-colors"
      >
        {type === 'software' ? <Code size={11} className="shrink-0" /> : <LinkIcon size={11} className="shrink-0" />}
        {name}
      </Link>
    );
    lastIndex = regex.lastIndex;
  }
  
  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }
  
  return parts.length > 0 ? parts : text;
};

const TeamChatPanel = ({ isOpen, onClose }) => {
  const { user, socket } = useAuthStore();
  const [activeChat, setActiveChat] = useState(null); // null (list), 'team', or userId
  const [contacts, setContacts] = useState([]);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [mentionSuggestions, setMentionSuggestions] = useState([]);
  const [mentionSearch, setMentionSearch] = useState('');
  const [resourceSuggestions, setResourceSuggestions] = useState([]);
  const [resourceSearch, setResourceSearch] = useState('');
  const [showCommands, setShowCommands] = useState(false);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [typingUsers, setTypingUsers] = useState({});
  const [receipts, setReceipts] = useState({});
  const typingTimeoutRef = useRef(null);
  const isTypingRef = useRef(false);
  
  const [attachment, setAttachment] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState(null);
  const [fullscreenImage, setFullscreenImage] = useState(null);
  const [imageScale, setImageScale] = useState(1);
  const [showTeamMembers, setShowTeamMembers] = useState(false);

  const isOnline = (lastActive) => {
    if (!lastActive) return false;
    return (new Date() - new Date(lastActive)) < 5 * 60 * 1000; // 5 minut
  };

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);

  const fetchContacts = async () => {
    try {
      const { data } = await axios.get(`${API_URL}/chat/contacts`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setContacts(data);
    } catch (error) {
      console.error('Failed to fetch contacts:', error);
    }
  };

  const fetchMessages = async () => {
    if (!activeChat) return;
    try {
      const endpoint = activeChat === 'team' ? `${API_URL}/chat` : `${API_URL}/chat/private/${activeChat}`;
      const { data } = await axios.get(endpoint, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setMessages(data);

      const receiptsEndpoint = activeChat === 'team' ? `${API_URL}/chat/receipts/team` : `${API_URL}/chat/receipts/private?chatWith=${activeChat}`;
      const { data: receiptsData } = await axios.get(receiptsEndpoint, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      const receiptsMap = {};
      receiptsData.forEach(r => {
        receiptsMap[r.user_id] = r.last_read_message_id;
      });
      setReceipts(receiptsMap);

      if (data.length > 0 && socket) {
        const lastMsg = data[data.length - 1];
        socket.emit('mark_read', { 
          chatType: activeChat === 'team' ? 'team' : 'private', 
          chatWith: activeChat === 'team' ? null : activeChat, 
          messageId: lastMsg.id 
        });
      }

      if (activeChat !== 'team') {
        fetchContacts();
      }
    } catch (error) {
      console.error('Failed to fetch chat messages or receipts:', error);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (!activeChat) {
        fetchContacts();
      } else {
        fetchMessages();
      }
      
      const interval = setInterval(() => {
        if (!activeChat) fetchContacts();
        // Zmniejszamy polling, bo mamy WebSockets
      }, 60000); 
      
      return () => clearInterval(interval);
    }
  }, [isOpen, activeChat]);

  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg) => {
      // Jeśli jesteśmy w odpowiednim czacie
      const isTeamChat = msg.receiver_id === null;
      const isMyPrivateChat = msg.receiver_id == user?.id && msg.user_id == activeChat;
      const isMeSendingPrivate = msg.user_id == user?.id && msg.receiver_id == activeChat;

      if ((activeChat === 'team' && isTeamChat) || (activeChat !== 'team' && (isMyPrivateChat || isMeSendingPrivate))) {
        setMessages(prev => {
          if (!prev.find(m => m.id === msg.id)) {
            return [...prev, msg];
          }
          return prev;
        });
        
        // Zaznacz jako odczytane od razu jak jesteśmy w tym oknie
        socket.emit('mark_read', { 
          chatType: activeChat === 'team' ? 'team' : 'private', 
          chatWith: activeChat === 'team' ? null : activeChat, 
          messageId: msg.id 
        });
      } else {
        fetchContacts(); // odśwież kontakty i wskaźniki nieprzeczytanych wiadomości
      }
    };

    const handleDeleteMessage = ({ id }) => {
      setMessages(prev => prev.filter(m => m.id !== id));
    };

    const handleTyping = ({ senderId, isTyping, chatType }) => {
      if (senderId == user.id) return;
      
      // Filter out typing events that don't belong to the current chat
      if (chatType === 'team' && activeChat !== 'team') return;
      if (chatType === 'private' && activeChat != senderId) return;

      setTypingUsers(prev => {
        const next = { ...prev };
        if (isTyping) {
          if (next[senderId]) clearTimeout(next[senderId]);
          next[senderId] = setTimeout(() => {
            setTypingUsers(current => {
              const updated = { ...current };
              delete updated[senderId];
              return updated;
            });
          }, 3000);
        } else {
          if (next[senderId]) clearTimeout(next[senderId]);
          delete next[senderId];
        }
        return next;
      });
    };

    const handleReceiptUpdate = ({ userId, chatType, chatWith, lastReadMessageId }) => {
      // Filtracja, żeby aktualizować tylko bieżący czat
      if (chatType === 'team' && activeChat !== 'team') return;
      if (chatType === 'private' && activeChat != userId && activeChat != chatWith) return;

      setReceipts(prev => ({ ...prev, [userId]: lastReadMessageId }));
    };

    const handleUserUpdated = (updatedUser) => {
      setContacts(prev => prev.map(c => c.id === updatedUser.id ? { ...c, ...updatedUser } : c));
      
      setMessages(prev => prev.map(m => {
        if (m.user_id === updatedUser.id) {
          return { ...m, user: { ...m.user, ...updatedUser } };
        }
        return m;
      }));
    };

    socket.on('new_message', handleNewMessage);
    socket.on('delete_message', handleDeleteMessage);
    socket.on('typing', handleTyping);
    socket.on('receipt_update', handleReceiptUpdate);
    socket.on('user_updated', handleUserUpdated);

    return () => {
      socket.off('new_message', handleNewMessage);
      socket.off('delete_message', handleDeleteMessage);
      socket.off('typing', handleTyping);
      socket.off('receipt_update', handleReceiptUpdate);
      socket.off('user_updated', handleUserUpdated);
    };
  }, [socket, activeChat, user.id]);

  useEffect(() => {
    if (messagesEndRef.current && activeChat) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeChat]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() && !attachment) return;

    setLoading(true);
    try {
      const formData = new FormData();
      if (newMessage.trim()) formData.append('message', newMessage);
      if (activeChat && activeChat !== 'team') formData.append('receiver_id', activeChat);
      if (attachment) formData.append('attachment', attachment);
      
      const { data } = await axios.post(`${API_URL}/chat`, formData, {
        headers: { 
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'multipart/form-data'
        }
      });
      setMessages(prev => prev.find(m => m.id === data.id) ? prev : [...prev, data]);
      setNewMessage('');
      setAttachment(null);
      setAttachmentPreview(null);
      setMentionSuggestions([]);
      setResourceSuggestions([]);
      setShowCommands(false);
    } catch (error) {
      console.error('Failed to send message:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteMessage = async (id) => {
    try {
      await axios.delete(`${API_URL}/chat/${id}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      setMessages(messages.filter(m => m.id !== id));
    } catch (error) {
      console.error('Failed to delete message:', error);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      if (attachment) {
        const confirmed = await confirmSingleFileReplace({
          existingFile: attachment,
          newFile: file,
          fieldLabel: 'Załącznik do wiadomości czatu'
        });
        if (!confirmed) {
          e.target.value = '';
          return;
        }
      }
      setAttachment(file);
      const url = URL.createObjectURL(file);
      setAttachmentPreview(url);
      e.target.value = '';
    }
  };

  const handlePaste = async (e) => {
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (attachment) {
          const confirmed = await confirmSingleFileReplace({
            existingFile: attachment,
            newFile: file,
            fieldLabel: 'Załącznik do wiadomości czatu'
          });
          if (!confirmed) return;
        }
        setAttachment(file);
        const url = URL.createObjectURL(file);
        setAttachmentPreview(url);
        break;
      }
    }
  };

  useEffect(() => {
    return () => {
      if (attachmentPreview) URL.revokeObjectURL(attachmentPreview);
    };
  }, [attachmentPreview]);

  useEffect(() => {
    if (!resourceSearch || resourceSearch.length < 2) {
      setResourceSuggestions(prev => prev.length > 0 && prev[0]._type === 'hint' ? prev : []);
      return;
    }

    const fetchResults = async () => {
      try {
        const { data } = await axios.get(`${API_URL}/search?q=${encodeURIComponent(resourceSearch)}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        
        const softwareItems = (data.software || []).map(s => ({ ...s, _type: 'software' }));
        const documentItems = (data.documents || []).map(d => ({ ...d, _type: 'document' }));
        const issueItems = (data.issues || []).map(i => ({ ...i, _type: 'issue' }));
        const clientItems = (data.clients || []).map(c => ({ ...c, _type: 'client' })),
              orderItems = (data.orders || []).map(o => ({ ...o, _type: 'order' })),
              productItems = (data.products || []).map(p => ({ ...p, _type: 'product' })),
              componentItems = (data.components || []).map(c => ({ ...c, _type: 'component' }));

        const sLower = resourceSearch.toLowerCase();
        const isSoftwarePriority = sLower.includes('soft') || sLower.includes('prog') || sLower.includes('firm') || sLower.includes('kod');

        const flatResults = isSoftwarePriority
          ? [
              ...softwareItems,
              ...documentItems,
              ...productItems,
              ...issueItems,
              ...orderItems,
              ...clientItems,
              ...componentItems,
            ]
          : [
              ...softwareItems,
              ...productItems,
              ...orderItems,
              ...documentItems,
              ...issueItems,
              ...clientItems,
              ...componentItems,
            ];
        
        if (flatResults.length === 0) {
          setResourceSuggestions([{ _type: 'hint', name: `Brak wyników dla "${resourceSearch}". Możesz wyszukiwać oprogramowanie, dokumenty, zgłoszenia...` }]);
        } else {
          setResourceSuggestions(flatResults.slice(0, 20));
        }
      } catch (err) {
        console.error('Błąd wyszukiwania zasobów:', err);
      }
    };

    const debounce = setTimeout(fetchResults, 300);
    return () => clearTimeout(debounce);
  }, [resourceSearch]);

  const triggerSearch = (val, cursorPos) => {
    if (val === '/') {
      setShowCommands(true);
      setMentionSuggestions([]);
      setResourceSuggestions([]);
      return;
    } else {
      setShowCommands(false);
    }

    const textBeforeCursor = val.slice(0, cursorPos);
    const words = textBeforeCursor.split(/\s/);
    const lastWord = words[words.length - 1];

    if (lastWord.startsWith('@')) {
      setResourceSuggestions([]);
      setResourceSearch('');
      const search = lastWord.slice(1).toLowerCase();
      setMentionSearch(search);
      let filtered = contacts.filter(
        c => c.username.toLowerCase().includes(search) || 
             (c.full_name && c.full_name.toLowerCase().includes(search))
      );
      
      if (activeChat !== 'team') {
        filtered = filtered.filter(c => c.id == activeChat);
      }
      
      setMentionSuggestions(filtered);
    } else if (lastWord.startsWith('#')) {
      setMentionSuggestions([]);
      setMentionSearch('');
      const search = lastWord.slice(1);
      setResourceSearch(search);
      if (search.length < 2) {
        setResourceSuggestions([{ _type: 'hint', name: 'Wpisz min. 2 znaki (np. nazwę oprogramowania, dokumentu, nr zlecenia)...' }]);
      }
    } else {
      setMentionSuggestions([]);
      setResourceSuggestions([]);
    }
  };

  const handleInputChange = (e) => {
    const value = e.target.value;
    const pos = e.target.selectionStart;
    setNewMessage(value);
    setCursorPosition(pos);
    triggerSearch(value, pos);

    if (socket && activeChat) {
      socket.emit('typing', { 
        receiverId: activeChat === 'team' ? null : activeChat, 
        isTyping: true 
      });

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('typing', { 
          receiverId: activeChat === 'team' ? null : activeChat, 
          isTyping: false 
        });
      }, 3000);
    }
  };

  const insertShortcut = (char) => {
    const textBeforeCursor = newMessage.slice(0, cursorPosition);
    const textAfterCursor = newMessage.slice(cursorPosition);
    const space = (textBeforeCursor.endsWith(' ') || textBeforeCursor === '') ? '' : ' ';
    const newText = textBeforeCursor + space + char + textAfterCursor;
    const newPos = textBeforeCursor.length + space.length + 1;
    
    setNewMessage(newText);
    setCursorPosition(newPos);
    triggerSearch(newText, newPos);
    
    if (inputRef.current) {
      inputRef.current.focus();
      setTimeout(() => inputRef.current.setSelectionRange(newPos, newPos), 0);
    }
  };

  const insertMention = (username) => {
    const textBeforeCursor = newMessage.slice(0, cursorPosition);
    const textAfterCursor = newMessage.slice(cursorPosition);
    
    const wordsBefore = textBeforeCursor.split(/\s/);
    wordsBefore.pop();
    
    const newTextBefore = wordsBefore.join(' ') + (wordsBefore.length > 0 ? ' ' : '') + `@${username} `;
    
    setNewMessage(newTextBefore + textAfterCursor);
    setMentionSuggestions([]);
    if (inputRef.current) inputRef.current.focus();
  };

  const insertResource = (item) => {
    if (item._type === 'hint') return;
    const textBeforeCursor = newMessage.slice(0, cursorPosition);
    const textAfterCursor = newMessage.slice(cursorPosition);
    
    const wordsBefore = textBeforeCursor.split(/\s/);
    wordsBefore.pop();
    
    let name = item.name || item.title || item.issue_number || item.symbol || item.full_name || item.id;
    if (item._type === 'software') {
      const parts = [item.name];
      if (item.version) parts.push(`v${item.version}`);
      if (item._matchingFile) parts.push(`plik: ${item._matchingFile}`);
      name = parts.join(' - ');
    }
    const newTextBefore = wordsBefore.join(' ') + (wordsBefore.length > 0 ? ' ' : '') + `[[${item._type}:${item.id}:${name}]] `;
    
    setNewMessage(newTextBefore + textAfterCursor);
    setResourceSuggestions([]);
    if (inputRef.current) inputRef.current.focus();
  };

  const activeContact = activeChat && activeChat !== 'team' 
    ? contacts.find(c => c.id === activeChat)
    : null;

  const activeContactName = activeContact 
    ? (activeContact.full_name || activeContact.username)
    : (activeChat === 'team' ? 'Czat Zespołu' : 'Wiadomości');

  const sortedContacts = [...contacts].sort((a, b) => {
    const unreadA = a.unreadCount || 0;
    const unreadB = b.unreadCount || 0;
    if (unreadA !== unreadB) return unreadB - unreadA;
    const onlineA = isOnline(a.last_active);
    const onlineB = isOnline(b.last_active);
    if (onlineA !== onlineB) return onlineB ? 1 : -1;
    return (a.full_name || a.username || '').localeCompare(b.full_name || b.username || '');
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
            className="fixed inset-0 bg-black/20 dark:bg-black/40 z-[60] backdrop-blur-sm"
          />
          <motion.div
            initial={{ x: '100%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed top-0 right-0 w-full sm:w-[400px] h-full bg-white dark:bg-[#121212] border-l border-neutral-200 dark:border-neutral-800 z-[70] shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between p-3.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-[#181818] backdrop-blur-sm">
              <div className="flex items-center gap-2.5 text-neutral-800 dark:text-white min-w-0">
                {activeChat ? (
                  <button 
                    onClick={() => { setActiveChat(null); setMessages([]); setNewMessage(''); }} 
                    className="p-1.5 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors flex-shrink-0 text-neutral-600 dark:text-neutral-300"
                    title="Wróć do kontaktów"
                  >
                    <ChevronLeft size={20} />
                  </button>
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 flex items-center justify-center flex-shrink-0">
                    <MessageSquare size={18} />
                  </div>
                )}
                
                {activeContact ? (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative flex-shrink-0">
                      <div 
                        className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs uppercase overflow-hidden border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"
                        style={activeContact.preferences?.avatar_color ? { backgroundColor: activeContact.preferences.avatar_color, color: 'white' } : {}}
                      >
                        {activeContact.preferences?.avatar_url ? (
                          <img src={`${API_URL.replace('/api', '')}${activeContact.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                        ) : (
                          activeContact.full_name ? activeContact.full_name.charAt(0) : activeContact.username.charAt(0)
                        )}
                      </div>
                      <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#181818] ${isOnline(activeContact.last_active) ? 'bg-emerald-500' : 'bg-neutral-400'}`} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-bold text-sm truncate leading-tight">
                        {activeContactName}
                      </h2>
                      <span className="text-[10px] text-neutral-400 font-medium block">
                        {isOnline(activeContact.last_active) ? 'Dostępny online' : 'Niedostępny'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div>
                    <h2 className="font-bold text-sm">
                      {!activeChat ? 'Wiadomości' : 'Czat Zespołu'}
                    </h2>
                    <span className="text-[10px] text-neutral-400 block font-normal">
                      {!activeChat ? 'Komunikator wewnętrzny' : 'Kanał ogólny'}
                    </span>
                  </div>
                )}
              </div>
              
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${socket?.connected ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800' : 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:red-400 border border-red-200 dark:border-red-800'}`}>
                  {socket?.connected ? 'Online' : 'Offline'}
                </span>
                {activeChat === 'team' && (
                  <button
                    onClick={() => setShowTeamMembers(!showTeamMembers)}
                    className={`p-1.5 rounded-lg transition-colors ${showTeamMembers ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400' : 'hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500'}`}
                    title="Osoby na czacie"
                  >
                    <Users size={18} />
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* List View */}
            {!activeChat && (
              <div className="flex-1 overflow-y-auto bg-white dark:bg-[#121212] custom-scrollbar">
                {/* Team Chat Channel */}
                <button
                  onClick={() => setActiveChat('team')}
                  className="w-full flex items-center gap-3 p-3.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors border-b border-neutral-100 dark:border-neutral-800 text-left"
                >
                  <div className="w-10 h-10 rounded-full bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 flex items-center justify-center flex-shrink-0">
                    <Users size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                      Czat Zespołu
                    </div>
                    <div className="text-xs text-neutral-500 truncate">Wszyscy użytkownicy</div>
                  </div>
                </button>
                
                {/* Header for Direct Messages */}
                <div className="px-4 py-2.5 text-xs font-semibold text-neutral-500 uppercase tracking-wider bg-neutral-50/50 dark:bg-[#121212]">
                  Prywatne Wiadomości
                </div>

                {sortedContacts.map(contact => {
                  const hasUnread = contact.unreadCount > 0;
                  const online = isOnline(contact.last_active);

                  return (
                    <button
                      key={contact.id}
                      onClick={() => setActiveChat(contact.id)}
                      className={`w-full flex items-center gap-3 p-3.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors border-b border-neutral-100 dark:border-neutral-800 relative text-left ${
                        hasUnread ? 'bg-orange-500/[0.04] dark:bg-orange-500/[0.06]' : ''
                      }`}
                    >
                      {/* Avatar with subtle pulsating glow when unread */}
                      <div className="relative flex-shrink-0">
                        {hasUnread && (
                          <span className="absolute -inset-1 rounded-full bg-orange-500/30 animate-pulse pointer-events-none" />
                        )}

                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center font-bold uppercase overflow-hidden transition-all duration-200 relative z-10 ${
                            hasUnread
                              ? 'ring-2 ring-orange-500'
                              : 'border border-neutral-200 dark:border-neutral-700'
                          } text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800`}
                          style={contact.preferences?.avatar_color ? { backgroundColor: contact.preferences.avatar_color, color: 'white' } : {}}
                        >
                          {contact.preferences?.avatar_url ? (
                            <img
                              src={`${API_URL.replace('/api', '')}${contact.preferences.avatar_url}`}
                              alt={contact.full_name || contact.username}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            contact.full_name ? contact.full_name.charAt(0) : contact.username.charAt(0)
                          )}
                        </div>

                        {/* Online/Offline status dot */}
                        <span
                          className={`absolute bottom-0 right-0 z-20 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#121212] ${
                            online ? 'bg-emerald-500' : 'bg-neutral-400 dark:bg-neutral-600'
                          }`}
                          title={online ? 'Dostępny' : 'Niedostępny'}
                        />
                      </div>

                      {/* User Info */}
                      <div className="flex-1 min-w-0 text-left">
                        <div className={`text-sm truncate ${hasUnread ? 'font-bold text-neutral-900 dark:text-neutral-100' : 'font-semibold text-neutral-900 dark:text-neutral-100'}`}>
                          {contact.full_name || contact.username}
                        </div>
                        <div className="text-xs text-neutral-500 truncate">
                          @{contact.username}
                        </div>
                      </div>

                      {/* Clean Right-side Unread Badge */}
                      {hasUnread && (
                        <div className="w-5 h-5 rounded-full bg-orange-500 text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0 shadow-sm">
                          {contact.unreadCount}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Chat View */}
            {activeChat && (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-white dark:bg-[#121212] custom-scrollbar relative">
                  {showTeamMembers && activeChat === 'team' ? (
                    <div className="absolute inset-0 bg-white dark:bg-[#121212] z-10 overflow-y-auto custom-scrollbar">
                      <div className="px-4 py-3 text-xs font-semibold text-neutral-500 uppercase tracking-wider bg-neutral-50/50 dark:bg-[#181818] sticky top-0 z-20 border-b border-neutral-100 dark:border-neutral-800 flex justify-between items-center">
                        <span>Osoby na czacie ({contacts.length + 1})</span>
                      </div>
                      
                      {/* Yourself */}
                      <div className="flex items-center gap-3 p-4 border-b border-neutral-100 dark:border-neutral-800">
                        <div className="relative">
                          <div 
                            className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 font-bold uppercase border border-blue-200 dark:border-blue-800 overflow-hidden text-blue-600 dark:text-blue-400 bg-blue-100 dark:bg-blue-900/30"
                            style={user?.preferences?.avatar_color ? { backgroundColor: user.preferences.avatar_color, color: 'white' } : {}}
                          >
                            {user?.preferences?.avatar_url ? (
                              <img src={`${API_URL.replace('/api', '')}${user.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                            ) : (
                              user?.full_name ? user.full_name.charAt(0) : user?.username?.charAt(0)
                            )}
                          </div>
                          <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white dark:border-[#121212] rounded-full"></div>
                        </div>
                        <div className="flex-1 text-left">
                          <div className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                            {user?.full_name || user?.username} (Ty)
                          </div>
                          <div className="text-xs text-neutral-500">@{user?.username}</div>
                        </div>
                      </div>

                      {/* Contacts */}
                      {contacts.map(contact => {
                        const online = isOnline(contact.last_active);
                        return (
                          <div key={contact.id} className="flex items-center gap-3 p-4 border-b border-neutral-100 dark:border-neutral-800">
                            <div className="relative">
                              <div 
                                className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 font-bold uppercase border border-neutral-200 dark:border-neutral-700 overflow-hidden text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800"
                                style={contact.preferences?.avatar_color ? { backgroundColor: contact.preferences.avatar_color, color: 'white' } : {}}
                              >
                                {contact.preferences?.avatar_url ? (
                                  <img src={`${API_URL.replace('/api', '')}${contact.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                                ) : (
                                  contact.full_name ? contact.full_name.charAt(0) : contact.username.charAt(0)
                                )}
                              </div>
                              <div className={`absolute bottom-0 right-0 w-3 h-3 border-2 border-white dark:border-[#121212] rounded-full ${online ? 'bg-green-500' : 'bg-neutral-400'}`}></div>
                            </div>
                            <div className="flex-1 text-left">
                              <div className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">
                                {contact.full_name || contact.username}
                              </div>
                              <div className="text-xs text-neutral-500">@{contact.username}</div>
                            </div>
                            <div className="text-[10px] text-neutral-400">
                              {online ? 'Dostępny' : 'Niedostępny'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-neutral-400">
                      Brak wiadomości. Napisz jako pierwszy!
                    </div>
                  ) : (
                    messages.map((msg, index) => {
                      const isMine = msg.user_id === user?.id;
                      const showHeader = index === 0 || messages[index - 1].user_id !== msg.user_id;

                      return (
                        <div key={msg.id} className={`flex flex-col group ${isMine ? 'items-end' : 'items-start'}`}>
                          {showHeader && (
                            <span className="text-[10px] text-neutral-400 mb-1 ml-1 mr-1">
                              {isMine ? 'Ty' : (msg.user?.full_name || msg.user_name)} • {new Date(msg.createdAt).toLocaleTimeString('pl-PL', {hour: '2-digit', minute:'2-digit'})}
                            </span>
                          )}
                          <div className={`relative px-3 py-2 rounded-2xl max-w-[85%] text-sm flex flex-col ${isMine ? 'bg-blue-600 text-white rounded-br-sm' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 rounded-bl-sm'}`}>
                            {isMine && (
                              <button
                                onClick={() => handleDeleteMessage(msg.id)}
                                className="absolute top-1/2 -translate-y-1/2 -left-8 text-neutral-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity bg-white dark:bg-neutral-800 p-1 rounded-full shadow-sm"
                                title="Usuń wiadomość"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                            {msg.message && <div className={msg.attachment_url ? 'mb-2' : ''}>{renderMessage(msg.message, onClose)}</div>}
                            {msg.attachment_url && (
                              msg.attachment_type === 'image' ? (
                                <div onClick={() => { setFullscreenImage(`${API_URL.replace('/api', '')}${msg.attachment_url}`); setImageScale(1); }} className="cursor-pointer">
                                  <img src={`${API_URL.replace('/api', '')}${msg.attachment_url}`} alt="Załącznik" className="max-w-full rounded-lg max-h-48 object-cover hover:opacity-90 transition-opacity" />
                                </div>
                              ) : (
                                <a href={`${API_URL.replace('/api', '')}${msg.attachment_url}`} target="_blank" rel="noopener noreferrer" className={`flex items-center gap-2 p-2 rounded-lg ${isMine ? 'bg-blue-700/50 hover:bg-blue-700' : 'bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 dark:hover:bg-neutral-600'} transition-colors`}>
                                  <LinkIcon size={16} />
                                  <span className="text-xs font-semibold">Pobierz plik</span>
                                </a>
                              )
                            )}
                          </div>

                          {/* Receipt Avatars */}
                          {Object.entries(receipts)
                            .filter(([uId, mId]) => mId === msg.id && uId != user?.id)
                            .length > 0 && (
                            <div className={`flex items-center gap-1 mt-1 ${isMine ? 'justify-end' : 'justify-start'} w-full px-1`}>
                              {Object.entries(receipts)
                                .filter(([uId, mId]) => mId === msg.id && uId != user?.id)
                                .map(([uId, mId]) => {
                                  const contact = contacts.find(c => c.id == uId);
                                  return (
                                    <div 
                                      key={uId} 
                                      className="w-5 h-5 rounded-full flex items-center justify-center font-bold overflow-hidden text-neutral-600 dark:text-neutral-300 bg-neutral-200 dark:bg-neutral-700" 
                                      title={`Przeczytane przez ${contact?.full_name || contact?.username || uId}`}
                                      style={contact?.preferences?.avatar_color ? { backgroundColor: contact.preferences.avatar_color, color: 'white', fontSize: '9px' } : { fontSize: '9px' }}
                                    >
                                      {contact?.preferences?.avatar_url ? (
                                        <img src={`${API_URL.replace('/api', '')}${contact.preferences.avatar_url}`} alt="Avatar" className="w-full h-full object-cover" />
                                      ) : (
                                        contact?.full_name ? contact.full_name.charAt(0).toUpperCase() : (contact?.username?.charAt(0).toUpperCase() || '?')
                                      )}
                                    </div>
                                  );
                                })
                              }
                            </div>
                          )}

                        </div>
                      );
                    })
                  )}
                  {Object.keys(typingUsers).length > 0 && (
                    <div className="flex items-center gap-2 mt-2 text-xs text-neutral-400 italic">
                      <div className="flex gap-1 items-center bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-full">
                        <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce"></span>
                        <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></span>
                        <span className="w-1.5 h-1.5 bg-neutral-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></span>
                      </div>
                      <span>
                        {Object.keys(typingUsers).map(id => {
                          const contact = contacts.find(c => c.id == id);
                          return contact ? (contact.full_name || contact.username) : 'Ktoś';
                        }).join(', ')} pisze...
                      </span>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {!(showTeamMembers && activeChat === 'team') && (
                  <div className="relative p-4 bg-neutral-50 dark:bg-[#181818] border-t border-neutral-200 dark:border-neutral-800">
                    <AnimatePresence>
                    {mentionSuggestions.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        className="absolute bottom-full left-4 right-4 mb-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg shadow-lg overflow-hidden z-10"
                      >
                        {mentionSuggestions.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            className="w-full px-3 py-2 text-left hover:bg-neutral-100 dark:hover:bg-neutral-700 text-sm flex items-center gap-2"
                            onClick={() => insertMention(u.username)}
                          >
                            <span className="font-semibold">{u.username}</span>
                            {u.full_name && <span className="text-neutral-500 text-xs">({u.full_name})</span>}
                          </button>
                        ))}
                      </motion.div>
                    )}
                    
                    {resourceSuggestions.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        className="absolute bottom-full left-4 right-4 mb-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-xl max-h-72 overflow-y-auto custom-scrollbar z-30 divide-y divide-neutral-100 dark:divide-neutral-700/60"
                      >
                        {resourceSuggestions.map((item, i) => {
                          if (item._type === 'hint') {
                            return (
                              <div key={i} className="px-3 py-2 text-xs text-neutral-500 italic text-center">
                                {item.name}
                              </div>
                            );
                          }
                          const meta = getResourceMeta(item._type);
                          const title = item.name || item.title || item.issue_number || item.symbol || item.full_name || `ID: ${item.id}`;
                          const subInfo = item._type === 'software'
                            ? (item.version ? `v${item.version}${item.type ? ` • ${item.type}` : ''}` : item.type)
                            : (item.serial_number || item.order_number || item.nip || item.document_number);

                          return (
                            <button
                              key={i}
                              type="button"
                              className="w-full px-3 py-2 text-left hover:bg-neutral-50 dark:hover:bg-neutral-700/60 text-sm flex items-center justify-between gap-2 transition-colors"
                              onClick={() => insertResource(item)}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-700/70 shrink-0">
                                  {meta.icon}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-neutral-900 dark:text-neutral-100 truncate text-xs">
                                    {title}
                                  </div>
                                  {subInfo && (
                                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                      {subInfo}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <span className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded border shrink-0 ${meta.badgeColor}`}>
                                {meta.label}
                              </span>
                            </button>
                          );
                        })}
                      </motion.div>
                    )}
                    {showCommands && (
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        className="absolute bottom-full left-4 right-4 mb-2 bg-white dark:bg-[#1a1a1a] border border-neutral-200 dark:border-neutral-700 rounded-lg shadow-xl overflow-hidden z-20"
                      >
                        <div className="px-3 py-2 border-b border-neutral-100 dark:border-neutral-800 text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                          Dostępne Komendy
                        </div>
                        
                        <button 
                          type="button"
                          onClick={() => {
                            setNewMessage('@');
                            setCursorPosition(1);
                            triggerSearch('@', 1);
                            setShowCommands(false);
                            if(inputRef.current) inputRef.current.focus();
                          }} 
                          className="w-full flex items-center px-3 py-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 border-b border-neutral-100 dark:border-neutral-800"
                        >
                          <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold mr-3 flex-shrink-0">@</div>
                          <div className="text-left flex-1">
                            <div className="font-bold text-neutral-900 dark:text-white text-sm">Oznacz osobę</div>
                            <div className="text-xs text-neutral-500">Wyszukaj i powiadom członka zespołu</div>
                          </div>
                        </button>
                        <button 
                          type="button"
                          onClick={() => {
                            setNewMessage('#');
                            setCursorPosition(1);
                            triggerSearch('#', 1);
                            setShowCommands(false);
                            if(inputRef.current) inputRef.current.focus();
                          }} 
                          className="w-full flex items-center px-3 py-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 border-b border-neutral-100 dark:border-neutral-800"
                        >
                          <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold mr-3 flex-shrink-0">#</div>
                          <div className="text-left flex-1">
                            <div className="font-bold text-neutral-900 dark:text-white text-sm">Linkuj zasób</div>
                            <div className="text-xs text-neutral-500">Wyszukaj oprogramowanie, dokument, zlecenie, usterkę...</div>
                          </div>
                        </button>
                        <button 
                          type="button"
                          onClick={() => { setShowCommands(false); fileInputRef.current.click(); }} 
                          className="w-full flex items-center px-3 py-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                        >
                          <div className="w-8 h-8 rounded-full bg-green-100 dark:bg-green-500/20 text-green-600 dark:text-green-400 flex items-center justify-center mr-3 flex-shrink-0"><Plus size={18} /></div>
                          <div className="text-left flex-1">
                            <div className="font-bold text-neutral-900 dark:text-white text-sm">Prześlij plik</div>
                            <div className="text-xs text-neutral-500">Dodaj zdjęcie lub dokument (lub użyj Ctrl+V)</div>
                          </div>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  
                  <form onSubmit={handleSendMessage} className="flex flex-col gap-2">
                    {attachmentPreview && (
                      <div className="relative w-max p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800">
                        <button
                          type="button"
                          onClick={() => { setAttachment(null); setAttachmentPreview(null); }}
                          className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center hover:bg-red-600 transition-colors shadow-lg"
                        >
                          <X size={12} />
                        </button>
                        {attachment?.type?.startsWith('image/') ? (
                          <img src={attachmentPreview} alt="Preview" className="h-20 rounded-md object-contain" />
                        ) : (
                          <div className="h-20 w-20 flex flex-col items-center justify-center text-xs text-center text-neutral-500 dark:text-neutral-400">
                            <Plus size={24} className="mb-1" />
                            <span className="truncate w-full px-1">{attachment?.name || 'Plik'}</span>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <div className="relative flex-1 flex items-center">
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleFileChange}
                          style={{ display: 'none' }}
                        />
                        <button 
                          type="button" 
                          onClick={() => setShowCommands(!showCommands)}
                          className="absolute left-1.5 w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-500 flex items-center justify-center transition-colors"
                          title="Menu opcji"
                        >
                          <Plus size={16} />
                        </button>
                        <input
                          ref={inputRef}
                          type="text"
                          value={newMessage}
                          onChange={handleInputChange}
                          onPaste={handlePaste}
                          placeholder="Wpisz wiadomość... / aby użyć komendy"
                          className="w-full bg-white dark:bg-[#202020] border border-neutral-300 dark:border-neutral-700 rounded-full pl-10 pr-4 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    <button
                      type="submit"
                      disabled={(!newMessage.trim() && !attachment) || loading}
                      className="w-10 h-10 flex items-center justify-center rounded-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors flex-shrink-0"
                    >
                      <Send size={16} />
                    </button>
                    </div>
                  </form>
                </div>
                )}
              </>
            )}
          </motion.div>
        </>
      )}
      
      {fullscreenImage && (
        <div 
          className="fixed inset-0 z-[100] bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setFullscreenImage(null)}
          onWheel={(e) => {
            e.stopPropagation();
            if (e.deltaY < 0) setImageScale(s => Math.min(s + 0.25, 5));
            else setImageScale(s => Math.max(s - 0.25, 0.5));
          }}
        >
          <div className="absolute top-4 right-4 flex items-center gap-4 z-[101]">
            <span className="text-white/50 text-sm bg-black/50 px-3 py-1 rounded-full">Scroluj by przybliżyć ({Math.round(imageScale * 100)}%)</span>
            <button 
              onClick={() => setFullscreenImage(null)}
              className="w-10 h-10 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition-colors"
            >
              <X size={24} />
            </button>
          </div>
          <motion.img 
            src={fullscreenImage} 
            alt="Fullscreen" 
            drag
            dragConstraints={{ left: -2000, right: 2000, top: -2000, bottom: 2000 }}
            className="max-w-full max-h-full object-contain cursor-grab active:cursor-grabbing transition-transform duration-100"
            style={{ scale: imageScale }}
            onClick={(e) => e.stopPropagation()}
            draggable={false}
          />
        </div>
      )}
    </AnimatePresence>
  );
};

export default TeamChatPanel;
