import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Upload, FileText, CheckCircle2, AlertCircle, XCircle,
  Clock, Copy, Save, Download, Eye, Tag, Archive,
  CheckSquare, RefreshCw, Folder, Edit2, Info, MessageSquare, Send,
  CornerDownRight, Check, RotateCcw, Trash2, ChevronDown, CheckCheck, Clock3, AlertTriangle, Layers, Settings, Lock, Plus, Link as LinkIcon, Unlink, FileDown
} from 'lucide-react';
import api from '../api/axios';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import * as XLSX from 'xlsx';
import { renderAsync } from 'docx-preview';
import GlobalDeleteConfirmationModal from './GlobalDeleteConfirmationModal';
import VersionHistoryTree from './VersionHistoryTree';
import DocumentSearchSelect from './DocumentSearchSelect';
import LinkChildModal from './LinkChildModal';
import DocumentRelationModal from './DocumentRelationModal';
import { getDocDisplay, getDocVersion } from '../utils/docDisplay';
import { getFoldersWithPaths } from '../utils/folderPaths';
import { confirmSingleFileReplace } from './SingleFileReplaceModal';

const MentionTextarea = ({ value, onChange, placeholder, disabled, className, users }) => {
  const [mentionQuery, setMentionQuery] = useState(null);
  const [cursorPos, setCursorPos] = useState(0);
  const textareaRef = useRef(null);

  const handleChange = (e) => {
    const val = e.target.value;
    onChange(e);
    checkMention(val, e.target.selectionStart);
  };

  const handleKeyUp = (e) => {
    checkMention(e.target.value, e.target.selectionStart);
  };

  const handleMouseUp = (e) => {
    checkMention(e.target.value, e.target.selectionStart);
  };

  const checkMention = (val, cursor) => {
    setCursorPos(cursor);
    const textBeforeCursor = val.slice(0, cursor);
    const match = textBeforeCursor.match(/@([a-zA-Z0-9_.\\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]*)$/);
    if (match) {
      setMentionQuery(match[1]);
    } else {
      setMentionQuery(null);
    }
  };

  const insertMention = (username) => {
    const textBeforeCursor = value.slice(0, cursorPos);
    const textAfterCursor = value.slice(cursorPos);
    const match = textBeforeCursor.match(/@([a-zA-Z0-9_.\\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]*)$/);
    if (match) {
      // Remove spaces from username for the tag
      const safeUsername = username.replace(/\s+/g, '');
      const newTextBefore = textBeforeCursor.slice(0, match.index) + `@${safeUsername} `;
      onChange({ target: { value: newTextBefore + textAfterCursor } });
      setMentionQuery(null);
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.selectionStart = newTextBefore.length;
          textareaRef.current.selectionEnd = newTextBefore.length;
        }
      }, 0);
    }
  };

  const filteredUsers = mentionQuery !== null 
    ? users.filter(u => {
        const query = mentionQuery.toLowerCase();
        const fname = (u.full_name || '').toLowerCase();
        const uname = (u.username || '').toLowerCase();
        return fname.includes(query) || uname.includes(query);
      }).slice(0, 5)
    : [];

  return (
    <div className="relative w-full">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        onKeyUp={handleKeyUp}
        onMouseUp={handleMouseUp}
        placeholder={placeholder}
        disabled={disabled}
        className={className}
      />
      {mentionQuery !== null && filteredUsers.length > 0 && (
        <div className="absolute left-0 top-full mt-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-xl rounded z-50 overflow-hidden min-w-[200px]">
          {filteredUsers.map(u => (
            <div 
              key={u.id}
              onMouseDown={(e) => {
                e.preventDefault(); // Prevent blur from firing before click
                insertMention(u.username || u.full_name);
              }}
              className="px-3 py-2 text-xs cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200"
            >
              <span className="font-semibold">{u.full_name || u.username}</span>
              {u.full_name && u.username && <span className="text-neutral-500 ml-1">(@{u.username})</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};


const DocumentModal = ({ isOpen, onClose, documentId, folderId, onSuccess, onSwitchDocument, onSwitchFolder }) => {
  const { user, hasPermission, isMaintenanceMode } = useAuthStore();
  const isLocked = isMaintenanceMode && !user?.is_admin;
  const canWrite = typeof hasPermission === 'function' ? hasPermission('documents', 'write') : true;
  const canEdit = !isLocked && (user?.is_admin || canWrite);
  const [loading, setLoading] = useState(false);
  const [docData, setDocData] = useState(null);

  const [folders, setFolders] = useState([]);
  const [users, setUsers] = useState([]);
  const [allDocs, setAllDocs] = useState([]);

  const [formData, setFormData] = useState({
    title: '',
    document_number: '',
    project_scope: '',
    language: 'PL',
    document_type: '',
    description: '',
    created_by: user?.full_name || user?.username || 'admin',
    reviewer_id: '',
    approver_id: '',
    pm_id: '',
    parent_document_id: '',
    folder_id: folderId || '',
    tags: [],
    custom_version: 'v00',
    is_historical: false,
    classification: 'Niezastrzeżone',
    status: 'SZKIC',
    is_external: false
  });

  const [newTag, setNewTag] = useState('');
  const [mainFile, setMainFile] = useState(null);
  const [newVersionFile, setNewVersionFile] = useState(null);
  const [correctionFile, setCorrectionFile] = useState(null);
  const fileInputRef = useRef(null);
  const versionFileInputRef = useRef(null);
  const correctionFileInputRef = useRef(null);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewContent, setPreviewContent] = useState(null);
  const [isDocxPreview, setIsDocxPreview] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const docxContainerRef = useRef(null);

  const [newCommentText, setNewCommentText] = useState('');
  const [commentLoading, setCommentLoading] = useState(false);
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [activeReplyId, setActiveReplyId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [replyLoading, setReplyLoading] = useState(false);
  const [newCommentTag, setNewCommentTag] = useState('Uwaga');
  const [isUrgent, setIsUrgent] = useState(false);
  const [sidebarTab, setSidebarTab] = useState('comments'); // 'comments' | 'history'

  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectComment, setRejectComment] = useState('');
  const [rejectFile, setRejectFile] = useState(null);
  const [showResubmitRejectedModal, setShowResubmitRejectedModal] = useState(false);
  const [resubmitFile, setResubmitFile] = useState(null);
  const [uploadedSinceReject, setUploadedSinceReject] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showCommentDeleteModal, setShowCommentDeleteModal] = useState(null);
  const rejectFileInputRef = useRef(null);
  const resubmitFileInputRef = useRef(null);

  const [parentDocs, setParentDocs] = useState([]);
  const [childDocs, setChildDocs] = useState([]);
  const [relationModalState, setRelationModalState] = useState({ isOpen: false, mode: 'child' });
  const [relationType, setRelationType] = useState('standalone'); // 'standalone' | 'child' | 'parent' | 'both'

  const [isEditMode, setIsEditMode] = useState(!documentId);

  // Template handling for empty/draft documents
  const [templateInfo, setTemplateInfo] = useState(null);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);

  const fetchTemplateInfo = async () => {
    try {
      const res = await api.get('/documents/generator/template-info');
      if (res.data?.hasTemplate && res.data.document) {
        setTemplateInfo(res.data.document);
      }
    } catch (e) {}
  };

  const handleDownloadTemplate = async () => {
    try {
      setIsDownloadingTemplate(true);
      const res = await api.get('/documents/generator/template-download', {
        responseType: 'blob'
      });
      const filename = templateInfo?.document_number 
        ? `${templateInfo.document_number}.docx` 
        : (templateInfo?.filename || 'Szablon_dokumentu.docx');

      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Pobrano szablon (${filename})`);
    } catch (error) {
      console.error(error);
      toast.error('Błąd pobierania szablonu dokumentu');
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const hasNoFile = Boolean(
    docData &&
    !docData.is_template &&
    !docData.document_number?.startsWith('Q-2019100200') &&
    (!docData.file_path || docData.file_path.trim() === '') &&
    (!docData.versions || docData.versions.length === 0 || !docData.versions.some(v => v.file_path && v.file_path.trim() !== ''))
  );

  useEffect(() => {
    if (isOpen) {
      setUploadedSinceReject(false);
      setShowResubmitRejectedModal(false);
      setResubmitFile(null);
      fetchDependencies();
      fetchTemplateInfo();
      if (documentId) {
        fetchDocument();
        fetchComments(documentId);
      } else {
        setDocData(null);
        setComments([]);
        setActiveReplyId(null);
        setReplyText('');
        setChildDocs([]);
        setParentDocs([]);
        setRelationType('standalone');
        setFormData({
          title: '', document_number: '', project_scope: '', language: 'PL',
          document_type: '', description: '', created_by: user?.full_name || user?.username || 'admin',
          reviewer_id: '', approver_id: '', pm_id: '', parent_document_id: '', folder_id: folderId || '', tags: [],
          custom_version: 'v00', is_historical: false, classification: 'Niezastrzeżone', status: 'SZKIC', is_external: false
        });
        setIsEditMode(true);
      }
    }
  }, [isOpen, documentId]);

  const fetchDependencies = async () => {
    try {
      const [foldersRes, usersRes, docsRes] = await Promise.allSettled([
        api.get('/documents/folders'),
        api.get('/auth/users?module=documents'),
        api.get('/documents')
      ]);
      if (foldersRes.status === 'fulfilled') setFolders(foldersRes.value.data);
      if (usersRes.status === 'fulfilled') {
        setUsers(usersRes.value.data);
      } else {
        setUsers([{ id: 1, full_name: 'Michał Owieczko' }, { id: 2, full_name: 'Mirosław Miciak' }, { id: 3, full_name: 'admin' }]);
      }
      if (docsRes.status === 'fulfilled') setAllDocs(docsRes.value.data);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchDocument = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/documents/${documentId}`);
      const data = { ...res.data };
      if (typeof data.tags === 'string') {
        try { data.tags = JSON.parse(data.tags); } catch (e) { data.tags = []; }
      }
      // Sanitize tags - filter out empty strings and ensure array
      if (!Array.isArray(data.tags)) data.tags = [];
      data.tags = data.tags.filter(t => t && t.trim() !== '');
      setDocData(data);
      const loadedChildren = data.children || [];
      const loadedParents = data.parents && data.parents.length > 0
        ? data.parents
        : (data.parent ? [data.parent] : (data.parent_document_id ? allDocs.filter(d => String(d.id) === String(data.parent_document_id)) : []));
      setParentDocs(loadedParents);
      setChildDocs(loadedChildren);
      const hasParent = Boolean(loadedParents.length > 0 || data.parent_document_id);
      const hasChildren = Boolean(loadedChildren.length > 0);
      if (hasParent && hasChildren) {
        setRelationType('both');
      } else if (hasParent) {
        setRelationType('parent');
      } else if (hasChildren) {
        setRelationType('child');
      } else {
        setRelationType('standalone');
      }
      setFormData({
        title: data.title || '',
        project_scope: data.project_scope || '',
        language: data.language || 'PL',
        document_type: data.document_type || '',
        description: data.description || '',
        created_by: data.created_by || '',
        reviewer_id: data.reviewer_id || '',
        approver_id: data.approver_id || '',
        pm_id: data.pm_id || '',
        parent_document_id: data.parent_document_id || '',
        folder_id: data.folder_id || '',
        tags: data.tags || [],
        custom_version: getDocVersion(data),
        is_historical: false,
        classification: data.classification || 'Niezastrzeżone',
        status: data.status || 'SZKIC',
        is_external: false
      });
      setIsEditMode(false);
      fetchComments(documentId);
    } catch (error) {
      toast.error('Błąd ładowania dokumentu');
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const fetchComments = async (id = documentId) => {
    const dId = id || documentId;
    if (!dId) return;
    setCommentsLoading(true);
    try {
      const res = await api.get(`/documents/${dId}/comments`);
      setComments(res.data || []);
    } catch (e) {
      console.error('Błąd pobierania komentarzy', e);
    } finally {
      setCommentsLoading(false);
    }
  };

  const handleTypeChange = async (e) => {
    const type = e.target.value;
    setFormData({ ...formData, document_type: type });
    if (!documentId && type) {
      try {
        const res = await api.get(`/documents/next-number?type=${type.charAt(0)}`);
        setFormData(prev => ({ ...prev, document_number: res.data.document_number }));
      } catch (error) {
        toast.error('Nie udało się pobrać sugerowanego numeru.');
      }
    } else if (!documentId && !type) {
      setFormData(prev => ({ ...prev, document_number: '' }));
    }
  };

  const handleAddTag = () => {
    if (newTag.trim() && !formData.tags.includes(newTag.trim())) {
      setFormData(prev => ({ ...prev, tags: [...prev.tags, newTag.trim()] }));
      setNewTag('');
    }
  };

  const handleRemoveTag = (tagToRemove) => {
    setFormData(prev => ({ ...prev, tags: prev.tags.filter(t => t !== tagToRemove) }));
  };

  const handleAddChild = async (childDoc) => {
    if (isEditMode || !documentId) {
      setChildDocs(prev => {
        const next = prev.some(c => c.id === childDoc.id) ? prev : [...prev, childDoc];
        if (parentDocs.length > 0 && next.length > 0) {
          setRelationType('both');
        } else if (next.length > 0 && relationType === 'standalone') {
          setRelationType('child');
        }
        return next;
      });
      toast.success(`Dodano dokument ${childDoc.document_number || childDoc.title}`);
    } else {
      try {
        await api.post(`/documents/${documentId}/link-children`, {
          child_id: childDoc.id,
          action_user: user?.full_name || user?.username
        });
        toast.success(`Połączono dokument ${childDoc.document_number || childDoc.title}`);
        fetchDocument();
      } catch (e) {
        toast.error('Błąd podczas łączenia dokumentu');
      }
    }
  };

  const handleUnlinkChild = async (childId) => {
    if (isEditMode || !documentId) {
      setChildDocs(prev => {
        const next = prev.filter(c => c.id !== childId);
        if (next.length === 0) {
          if (parentDocs.length > 0) setRelationType('parent');
          else setRelationType('standalone');
        }
        return next;
      });
      toast.success('Odłączono dokument z listy');
    } else {
      try {
        await api.post(`/documents/${documentId}/unlink-child`, {
          child_id: childId,
          action_user: user?.full_name || user?.username
        });
        toast.success('Odłączono dokument podrzędny');
        fetchDocument();
      } catch (e) {
        toast.error('Błąd podczas odłączania dokumentu');
      }
    }
  };

  const handleRelationTypeChange = (newType) => {
    setRelationType(newType);
  };

  const handleAddParent = async (parentDoc) => {
    if (isEditMode || !documentId) {
      setParentDocs(prev => {
        const next = prev.some(p => p.id === parentDoc.id) ? prev : [...prev, parentDoc];
        if (childDocs.length > 0 && next.length > 0) {
          setRelationType('both');
        } else if (next.length > 0 && relationType === 'standalone') {
          setRelationType('parent');
        }
        return next;
      });
      setFormData(prev => ({
        ...prev,
        parent_document_id: parentDoc.id
      }));
      toast.success(`Dodano dokument nadrzędny ${parentDoc.document_number || parentDoc.title}`);
    } else {
      try {
        await api.post(`/documents/${documentId}/link-parents`, {
          parent_id: parentDoc.id,
          action_user: user?.full_name || user?.username
        });
        toast.success(`Połączono dokument nadrzędny ${parentDoc.document_number || parentDoc.title}`);
        fetchDocument();
      } catch (e) {
        toast.error('Błąd podczas łączenia dokumentu nadrzędnego');
      }
    }
  };

  const handleUnlinkParent = async (parentId) => {
    if (isEditMode || !documentId) {
      setParentDocs(prev => {
        const next = prev.filter(p => p.id !== parentId);
        setFormData(f => ({
          ...f,
          parent_document_id: next.length > 0 ? next[0].id : ''
        }));
        if (next.length === 0) {
          if (childDocs.length > 0) setRelationType('child');
          else setRelationType('standalone');
        }
        return next;
      });
      toast.success('Odłączono dokument nadrzędny');
    } else {
      try {
        await api.post(`/documents/${documentId}/unlink-parent`, {
          parent_id: parentId,
          action_user: user?.full_name || user?.username
        });
        toast.success('Odłączono dokument nadrzędny');
        fetchDocument();
      } catch (e) {
        toast.error('Błąd podczas odłączania dokumentu nadrzędnego');
      }
    }
  };

  const handleSelectParent = async (parentDocOrNull) => {
    if (parentDocOrNull) {
      await handleAddParent(parentDocOrNull);
    } else {
      if (isEditMode || !documentId) {
        setParentDocs([]);
        setFormData(prev => ({ ...prev, parent_document_id: '' }));
      } else {
        for (const p of parentDocs) {
          await handleUnlinkParent(p.id);
        }
      }
    }
  };

  const handleQuickSetParent = async (newParentId) => {
    try {
      await api.put(`/documents/${documentId}`, {
        parent_document_id: newParentId || null,
        parent_document_ids: newParentId ? [newParentId] : [],
        action_user: user?.full_name || user?.username
      });
      toast.success(newParentId ? 'Zaktualizowano dokument nadrzędny' : 'Odłączono dokument nadrzędny');
      fetchDocument();
    } catch (e) {
      toast.error('Błąd aktualizacji dokumentu nadrzędnego');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = { 
        ...formData, 
        parent_document_ids: parentDocs.map(p => p.id),
        parent_document_id: parentDocs.length > 0 ? parentDocs[0].id : null,
        child_document_ids: childDocs.map(c => c.id) 
      };
      
      // Dopasuj powiązania do wybranego trybu relacji
      if (relationType === 'standalone') {
        payload.parent_document_id = null;
        payload.parent_document_ids = [];
        payload.child_document_ids = [];
      } else if (relationType === 'parent') {
        payload.child_document_ids = [];
      } else if (relationType === 'child') {
        payload.parent_document_id = null;
        payload.parent_document_ids = [];
      }
      
      // Clean up empty strings for foreign keys
      ['parent_document_id', 'pm_id', 'folder_id', 'reviewer_id', 'approver_id', 'creator_id'].forEach(key => {
        if (payload[key] === '') {
          payload[key] = null;
        }
      });

      const fd = new FormData();
      Object.keys(payload).forEach(key => {
        if (key === 'tags') {
          fd.append('tags', JSON.stringify(payload.tags));
        } else if (payload[key] !== null && payload[key] !== undefined) {
          fd.append(key, payload[key]);
        }
      });

      if (!documentId && mainFile) {
        fd.append('file', mainFile);
      }
      if (!documentId && parentDocs.length > 0) {
        fd.append('parent_document_ids', JSON.stringify(parentDocs.map(p => p.id)));
        fd.append('parent_document_id', parentDocs[0].id);
      }
      if (!documentId && childDocs.length > 0) {
        fd.append('child_document_ids', JSON.stringify(childDocs.map(c => c.id)));
      }

      if (documentId) {
        await api.put(`/documents/${documentId}`, payload);
        toast.success('Szczegóły zaktualizowane');
        fetchDocument();
        setIsEditMode(false);
      } else {
        await api.post('/documents', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Dokument utworzony');
        onSuccess();
        onClose();
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Wystąpił błąd');
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (actionStatus, actionNote) => {
    try {
      setLoading(true);
      await api.put(`/documents/${documentId}`, {
        status: actionStatus,
        action_user: user?.full_name || user?.username,
        action_note: actionNote
      });
      toast.success(`Zmieniono status na ${actionStatus}`);
      fetchDocument();
      onSuccess();
    } catch (error) {
      toast.error('Błąd zmiany statusu');
    } finally {
      setLoading(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newCommentText.trim()) return;
    try {
      setCommentLoading(true);
      await api.post(`/documents/${documentId}/comments`, {
        comment: newCommentText.trim(),
        tag: isUrgent ? 'PILNE' : (newCommentTag || 'Uwaga'),
        status: 'Do zrobienia',
        user_name: user?.full_name || user?.username || 'Użytkownik',
        user_id: user?.id
      });
      setNewCommentText('');
      setIsUrgent(false);
      toast.success('Dodano uwagę do dokumentu');
      await fetchComments();
      fetchDocument();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd dodawania uwagi');
    } finally {
      setCommentLoading(false);
    }
  };

  const handleAddReply = async (parentId) => {
    if (!replyText.trim()) return;
    try {
      setReplyLoading(true);
      await api.post(`/documents/${documentId}/comments`, {
        comment: replyText.trim(),
        parent_id: parentId,
        user_name: user?.full_name || user?.username || 'Użytkownik',
        user_id: user?.id
      });
      setReplyText('');
      setActiveReplyId(null);
      toast.success('Odpowiedź została dodana');
      await fetchComments();
      fetchDocument();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd dodawania odpowiedzi');
    } finally {
      setReplyLoading(false);
    }
  };

  const handleChangeCommentStatus = async (commentId, newStatus) => {
    try {
      await api.patch(`/documents/${documentId}/comments/${commentId}/status`, {
        status: newStatus,
        action_user: user?.full_name || user?.username || 'Autor',
        user_id: user?.id,
        user_role: user?.role
      });
      toast.success(`Status uwagi: ${newStatus}`);
      await fetchComments();
      fetchDocument();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd zmiany statusu uwagi');
    }
  };

  const handleDeleteComment = async () => {
    if (!showCommentDeleteModal) return;
    try {
      setLoading(true);
      await api.delete(`/documents/${documentId}/comments/${showCommentDeleteModal}`);
      toast.success('Usunięto wpis');
      await fetchComments();
      fetchDocument();
    } catch (error) {
      toast.error('Błąd usuwania wpisu');
    } finally {
      setLoading(false);
      setShowCommentDeleteModal(null);
    }
  };

  const handleDowngradeVersion = async () => {
    if (!documentId) return;
    try {
      setLoading(true);
      await api.post(`/documents/${documentId}/versions/rollback`);
      toast.success('Wersja dokumentu została pomyślnie wycofana');
      fetchDocument();
      onSuccess();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd obniżania wersji');
    } finally {
      setLoading(false);
    }
  };

  const handleRevertStatus = async () => {
    if (!documentId) return;
    try {
      setLoading(true);
      await api.put(`/documents/${documentId}`, {
        status: 'SZKIC',
        action_user: user?.full_name || user?.username,
        action_note: 'Cofnięcie statusu przez administratora'
      });
      toast.success('Cofnięto status dokumentu do SZKIC');
      fetchDocument();
      onSuccess();
    } catch (err) {
      toast.error('Błąd cofania statusu');
    } finally {
      setLoading(false);
    }
  };

  const handleArchiveDocument = async () => {
    if (!documentId) return;
    try {
      setLoading(true);
      await api.put(`/documents/${documentId}`, {
        status: 'ARCHIWUM',
        action_user: user?.full_name || user?.username,
        action_note: 'Dokument zarchiwizowany ręcznie'
      });
      toast.success('Dokument został zarchiwizowany');
      fetchDocument();
      onSuccess();
    } catch (err) {
      toast.error('Błąd archiwizacji dokumentu');
    } finally {
      setLoading(false);
    }
  };

  const handleUnarchiveDocument = async () => {
    if (!documentId) return;
    try {
      setLoading(true);
      await api.put(`/documents/${documentId}`, {
        status: 'SZKIC',
        unarchive: true,
        action_user: user?.full_name || user?.username,
        action_note: 'Dokument przywrócony z archiwum'
      });
      toast.success('Dokument został przywrócony (Odarchiwizowany)');
      fetchDocument();
      onSuccess();
    } catch (err) {
      toast.error('Błąd przywracania dokumentu');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteDocument = async () => {
    if (!documentId) return;
    try {
      setLoading(true);
      await api.delete(`/documents/${documentId}`);
      toast.success('Dokument usunięty');
      setShowDeleteModal(false);
      onSuccess();
      onClose();
    } catch (err) {
      toast.error('Błąd usuwania dokumentu');
      setLoading(false);
    }
  };

  const handleClearParentUpdate = async () => {
    if (!documentId) return;
    try {
      setLoading(true);
      await api.put(`/documents/${documentId}/clear-parent-update`);
      toast.success('Pomyślnie oznaczono jako sprawdzone');
      fetchDocument();
      onSuccess();
    } catch (err) {
      toast.error('Błąd oznaczania statusu');
      setLoading(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectComment.trim()) {
      toast.error('Wpisz powód odrzucenia');
      return;
    }
    try {
      setLoading(true);
      const fd = new FormData();
      fd.append('comment', rejectComment.trim());
      fd.append('action_user', user?.full_name || user?.username || 'Weryfikator');
      if (rejectFile) {
        fd.append('file', rejectFile);
      }
      await api.post(`/documents/${documentId}/reject`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      toast.success('Dokument został odrzucony i uwagi zostały zapisane');
      setUploadedSinceReject(false);
      setShowRejectModal(false);
      setRejectFile(null);
      setRejectComment('');
      fetchDocument();
      onSuccess();
    } catch (error) {
      toast.error('Błąd podczas odrzucania dokumentu');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadLogAttachment = async (log) => {
    try {
      const res = await api.get(`/documents/logs/${log.id}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', log.file_name || (log.file_path ? log.file_path.split('/').pop() : 'zalacznik'));
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error('Nie udało się pobrać załącznika z historii');
    }
  };

  const handleNewVersion = async () => {
    if (!newVersionFile) return;
    try {
      setLoading(true);
      const fd = new FormData();
      fd.append('file', newVersionFile);
      fd.append('created_by', user?.full_name || user?.username);

      await api.post(`/documents/${documentId}/versions`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Nowa wersja załadowana');
      setUploadedSinceReject(true);
      setNewVersionFile(null);
      fetchDocument();
      onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd wgrywania wersji');
    } finally {
      setLoading(false);
    }
  };

  // Sprawdza, czy po ostatnim odrzuceniu dokumentu wgrano już nowy plik
  const hasNewFileSinceRejection = (() => {
    if (docData?.status !== 'ODRZUCONY') return true;
    if (uploadedSinceReject) return true;

    const logs = [...(docData?.logs || [])].sort((a, b) => {
      const tDiff = new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      if (tDiff !== 0) return tDiff;
      return (b.id || 0) - (a.id || 0);
    });

    const latestRejectLog = logs.find(l => {
      const act = (l.action || '').toLowerCase();
      const desc = (l.description || '').toLowerCase();
      return act.includes('odrzucon') || act.includes('odrzucenie') || desc.includes('na odrzucony');
    });

    if (!latestRejectLog) return false;

    const rejectTime = new Date(latestRejectLog.createdAt || 0).getTime();
    const rejectId = latestRejectLog.id || 0;

    const uploadLogAfterReject = logs.some(l => {
      const act = (l.action || '').toLowerCase();
      if (!act.includes('aktualizacja pliku') && !act.includes('akceptacja korekty')) return false;
      const logTime = new Date(l.createdAt || 0).getTime();
      if (logTime > rejectTime) return true;
      if (logTime === rejectTime && (l.id || 0) > rejectId) return true;
      return false;
    });

    const versionUploadedAfterReject = (docData?.versions || []).some(
      v => new Date(v.createdAt || 0).getTime() > rejectTime + 500
    );

    return uploadLogAfterReject || versionUploadedAfterReject;
  })();

  const handleRequestVerification = async () => {
    // Jeśli użytkownik wybrał plik w sekcji "Wgraj aktualizację", ale nie kliknął jeszcze "Zatwierdź", wgraj go od razu i przekaż do weryfikacji
    if (newVersionFile) {
      try {
        setLoading(true);
        const fd = new FormData();
        fd.append('file', newVersionFile);
        fd.append('created_by', user?.full_name || user?.username);
        await api.post(`/documents/${documentId}/versions`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        setUploadedSinceReject(true);
        setNewVersionFile(null);
        await handleAction('ZGŁOSZONO DO WERYFIKACJI', 'Wgrano poprawiony plik i przekazano dokument do weryfikacji');
      } catch (err) {
        toast.error(err.response?.data?.message || 'Błąd wgrywania pliku przed przekazaniem do weryfikacji');
        setLoading(false);
      }
      return;
    }

    // Jeśli dokument ma status ODRZUCONY i od odrzucenia nie wgrano nowego pliku -> wymagaj wgrania pliku lub potwierdzenia
    if (docData?.status === 'ODRZUCONY' && !hasNewFileSinceRejection) {
      setResubmitFile(null);
      setShowResubmitRejectedModal(true);
      return;
    }

    await handleAction('ZGŁOSZONO DO WERYFIKACJI', 'Przekazano dokument do weryfikacji');
  };

  const handleUploadAndResubmit = async () => {
    if (!resubmitFile) return;
    try {
      setLoading(true);
      const fd = new FormData();
      fd.append('file', resubmitFile);
      fd.append('created_by', user?.full_name || user?.username);
      await api.post(`/documents/${documentId}/versions`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setUploadedSinceReject(true);
      setResubmitFile(null);
      setShowResubmitRejectedModal(false);
      await handleAction('ZGŁOSZONO DO WERYFIKACJI', 'Wgrano poprawiony plik po odrzuceniu i przekazano do weryfikacji');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Błąd wgrywania poprawionego pliku');
      setLoading(false);
    }
  };

  const handleConfirmSameFileResubmit = async () => {
    setShowResubmitRejectedModal(false);
    setResubmitFile(null);
    await handleAction('ZGŁOSZONO DO WERYFIKACJI', 'Ponownie przekazano ten sam plik do weryfikacji (bez wgrania nowej wersji)');
  };

  const handleRequestCorrection = async () => {
    try {
      setLoading(true);
      await api.post(`/documents/${documentId}/request-correction`);
      toast.success('Wysłano prośbę do administratora o odblokowanie dokumentu.');
      fetchDocument();
    } catch (error) {
      toast.error('Błąd wysyłania prośby o odblokowanie');
    } finally {
      setLoading(false);
    }
  };

  const handleCorrectionUpload = async () => {
    if (!correctionFile) return;
    try {
      setLoading(true);
      const fd = new FormData();
      fd.append('file', correctionFile);
      fd.append('created_by', user?.full_name || user?.username);

      await api.post(`/documents/${documentId}/versions/correction`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Zgłoszono drobną poprawkę. Oczekuje na akceptację.');
      setCorrectionFile(null);
      fetchDocument();
      onSuccess();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Błąd wgrywania korekty');
    } finally {
      setLoading(false);
    }
  };

  const [previewMode, setPreviewMode] = useState('word'); // 'word' or 'html'
  const [currentPreviewVersionId, setCurrentPreviewVersionId] = useState(null);

  const loadFastHtmlPreview = async (versionId = null) => {
    const vId = versionId !== null ? versionId : currentPreviewVersionId;
    try {
      setPreviewLoading(true);
      const res = await api.get(`/documents/${documentId}/preview${vId ? `?version_id=${vId}` : ''}`);
      setPreviewContent(res.data);
      setPreviewMode('html');
    } catch {
      toast.error('Błąd wczytywania podglądu HTML');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handlePreview = async (versionId = null) => {
    setCurrentPreviewVersionId(versionId);
    let filename = '';
    if (versionId) {
      const v = docData?.versions?.find(ver => ver.id === versionId);
      filename = v?.file_path || v?.original_name || '';
    } else {
      filename = docData?.file_path || docData?.original_name || '';
    }

    const ext = filename.split('.').pop().toLowerCase();
    const baseUrl = api.defaults.baseURL;
    const url = `${baseUrl}/documents/${documentId}/preview${versionId ? `?version_id=${versionId}` : ''}`;

    setPreviewLoading(true);
    setPreviewOpen(true);
    setPreviewMode('word');

    if (ext === 'docx' || ext === 'doc') {
      setIsDocxPreview(true);
      setPreviewContent(null);
      setPreviewUrl(null);
      try {
        const response = await api.get(`/documents/${documentId}/preview?raw=true${versionId ? `&version_id=${versionId}` : ''}`, { responseType: 'blob' });
        const blob = response.data;

        // Small delay to let React commit the DOM before rendering
        setTimeout(async () => {
          try {
            if (docxContainerRef.current) {
              docxContainerRef.current.innerHTML = '';
              await renderAsync(blob, docxContainerRef.current, null, {
                className: 'docx',
                inWrapper: true,
                ignoreWidth: false,
                ignoreHeight: false,
                ignoreFonts: true,
                breakPages: true,
                ignoreLastRenderedPageBreak: true,
                experimental: true,  // enables watermark/shape rendering
                trimXml: true,
                useBase64URL: true,   // inline images as base64 — fixes logo & watermark visibility
                renderHeaders: true,
                renderFooters: true,
                renderFootnotes: true,
                renderEndnotes: true,
              });

              // --- MANUAL LOGO RECOVERY FROM HEADER ---
              try {
                const JSZip = (await import('jszip')).default;
                const zip = new JSZip();
                await zip.loadAsync(blob);

                const headerRelsFile = zip.file('word/_rels/header1.xml.rels') || zip.file('word/_rels/header2.xml.rels');
                if (headerRelsFile) {
                  const relsXml = await headerRelsFile.async('string');
                  const parser = new DOMParser();
                  const xmlDoc = parser.parseFromString(relsXml, 'text/xml');
                  const relationships = xmlDoc.querySelectorAll('Relationship');
                  
                  let logoTarget = null;
                  relationships.forEach(rel => {
                    if (rel.getAttribute('Type') && rel.getAttribute('Type').endsWith('/image')) {
                      // Grab the first image in the header (usually the logo)
                      if (!logoTarget) logoTarget = rel.getAttribute('Target');
                    }
                  });
                  
                  if (logoTarget) {
                    let mediaPath = logoTarget.startsWith('/') ? logoTarget.substring(1) : 'word/' + logoTarget;
                    const imageFile = zip.file(mediaPath);
                    
                    if (imageFile) {
                      const imageBase64 = await imageFile.async('base64');
                      const ext = mediaPath.split('.').pop().toLowerCase();
                      const mime = ext === 'png' ? 'image/png' : (ext === 'jpeg' || ext === 'jpg' ? 'image/jpeg' : (ext === 'wmf' ? 'image/x-wmf' : (ext === 'emf' ? 'image/x-emf' : 'image/png')));
                      const imgSrc = `data:${mime};base64,${imageBase64}`;
                      
                      const headerContainer = docxContainerRef.current.querySelector('header') || docxContainerRef.current.querySelector('.docx-header') || docxContainerRef.current.querySelector('section.docx');
                      
                      if (headerContainer) {
                        const brokenImg = headerContainer.querySelector('img[src=""], img:not([src])');
                        if (brokenImg) {
                          brokenImg.src = imgSrc;
                          brokenImg.style.maxWidth = '150px';
                          brokenImg.style.maxHeight = '60px';
                          brokenImg.style.objectFit = 'contain';
                        } else {
                          const firstTable = headerContainer.querySelector('table');
                          if (firstTable) {
                            const firstRow = firstTable.querySelector('tr');
                            if (firstRow) {
                              const cells = firstRow.querySelectorAll('td');
                              if (cells.length > 0) {
                                const lastCell = cells[cells.length - 1];
                                // Jeżeli ostatnia komórka jest pusta, to tam najczęściej docx-preview zgubił logo
                                if (lastCell.innerText.trim() === '' && lastCell.querySelectorAll('img').length === 0 && lastCell.querySelectorAll('svg').length === 0) {
                                  const img = document.createElement('img');
                                  img.src = imgSrc;
                                  img.style.maxWidth = '180px';
                                  img.style.maxHeight = '70px';
                                  img.style.objectFit = 'contain';
                                  img.style.display = 'block';
                                  img.style.margin = '0 auto';
                                  lastCell.appendChild(img);
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              } catch (logoErr) {
                console.warn('Manual logo extraction failed', logoErr);
              }
              // --- END LOGO RECOVERY ---

            }
          } catch (innerErr) {
            console.error('Error rendering docx:', innerErr);
            loadFastHtmlPreview(versionId);
          } finally {
            setPreviewLoading(false);
          }
        }, 50);
      } catch (err) {
        console.error('Error rendering docx:', err);
        // Fallback to fast HTML if docx-preview has issues
        loadFastHtmlPreview(versionId);
      }
    } else if (ext === 'xlsx' || ext === 'xls') {
      setIsDocxPreview(false);
      setPreviewUrl(null);
      try {
        const response = await api.get(`/documents/${documentId}/preview${versionId ? `?version_id=${versionId}` : ''}`, { responseType: 'arraybuffer' });
        const arrayBuffer = response.data;
        const workbook = XLSX.read(arrayBuffer, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const html = XLSX.utils.sheet_to_html(worksheet);
        setPreviewContent(html);
      } catch (err) {
        toast.error('Błąd parsowania Excel');
      } finally {
        setPreviewLoading(false);
      }
    } else {
      setIsDocxPreview(false);
      setPreviewContent(null);
      setPreviewUrl(url);
      setPreviewLoading(false);
    }
  };

  const handleDownload = async (versionId = null) => {
    try {
      const vQuery = versionId ? `?version_id=${versionId}` : '';
      const response = await api.get(`/documents/${documentId}/download${vQuery}`, { responseType: 'blob' });
      
      let downloadFilename = '';
      const disposition = response.headers['content-disposition'];
      if (disposition) {
        const filenameMatch = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
        if (filenameMatch && filenameMatch[1]) {
          downloadFilename = filenameMatch[1].replace(/['"]/g, '');
        }
      }
      
      if (!downloadFilename) {
        if (versionId && docData?.versions) {
          const v = docData.versions.find(ver => ver.id === versionId);
          if (v) downloadFilename = v.original_name || v.file_path;
        }
        if (!downloadFilename) {
          downloadFilename = docData?.document_number 
            ? `${docData.document_number.replace(/[\\/:*?"<>|]/g, '_')}.pdf` 
            : 'dokument';
        }
      }

      const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', downloadFilename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      toast.error('Błąd podczas pobierania dokumentu');
    }
  };

  // Removed early return to allow AnimatePresence to handle exit animations

  const getStatusBadge = (status) => {
    const s = status?.toUpperCase() || 'SZKIC';
    if (s === 'SZKIC') return <span className="text-neutral-500 font-semibold">{s}</span>;
    if (s.includes('WERYFIKACJ')) return <span className="text-blue-500 font-semibold">Oczekuje na weryfikację</span>;
    if (s === 'ZWERYFIKOWANY') return <span className="text-purple-500 font-semibold">Zweryfikowany</span>;
    if (s === 'ZATWIERDZONY') return <span className="text-emerald-500 font-semibold">Zatwierdzony</span>;
    if (s === 'ODRZUCONY') return <span className="text-red-500 font-semibold">Odrzucony</span>;
    if (s === 'ARCHIWUM') return <span className="text-neutral-500 font-semibold line-through">Archiwum</span>;
    return <span className="text-neutral-400 font-semibold">{s}</span>;
  };

  const documentTypes = [
    "A - Oprogramowanie",
    "B - Dokumentacja HW",
    "C - Kalkulacje / Oferty / Wyceny",
    "D - Rysunki techniczne",
    "G - Dokumenty strategiczne",
    "H - Harmonogramy prac",
    "M - Notatki ze spotkań",
    "P - Dokumenty projektu",
    "Q - Dokumenty związane z jakością",
    "R - Raporty / sprawozdania",
    "S - Dokumenty bezpieczeństwa",
    "T - Dokumenty techniczne",
    "V - Wirtualna maszyna",
    "X - Inne",
    "Z - Archiwum"
  ];

  const getFolderBreadcrumb = (folderId) => {
    if (!folderId || !folders.length) return (
      <span 
        className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
        onClick={() => { if(onSwitchFolder) { onSwitchFolder(null); onClose(); } }}
      >
        Katalog główny
      </span>
    );
    
    const breadcrumb = [];
    let current = folders.find(f => f.id === folderId);
    while (current) {
      breadcrumb.unshift(current);
      current = current.parent_id ? folders.find(f => f.id === current.parent_id) : null;
    }
    
    return (
      <div className="flex flex-wrap items-center gap-1">
        <span 
          className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          onClick={() => { if(onSwitchFolder) { onSwitchFolder(null); onClose(); } }}
        >
          Katalog główny
        </span>
        {breadcrumb.map((f, i) => (
          <React.Fragment key={f.id}>
            <span className="text-neutral-400">/</span>
            <span 
              className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              onClick={() => { if(onSwitchFolder) { onSwitchFolder(f); onClose(); } }}
            >
              {f.name}
            </span>
          </React.Fragment>
        ))}
      </div>
    );
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div key="modal-overlay" className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs" onClick={(e) => { if (e.target === e.currentTarget && useAuthStore.getState().user?.preferences?.close_modals_on_click_outside) onClose(); }}>
            <motion.div onClick={(e) => e.stopPropagation()}
              key="modal-content"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="bg-white dark:bg-[#242424] w-full max-w-5xl xl:max-w-6xl h-full flex flex-col shadow-2xl border-l border-neutral-200 dark:border-neutral-700/50 text-neutral-900 dark:text-neutral-100 transition-colors"
            >
              {/* HEADER (SharePoint Pane Style) */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700/50 bg-neutral-50 dark:bg-[#2d2d2d] transition-colors">
                <div className="flex items-start gap-3">
                  <FileText size={20} className="text-blue-500 dark:text-blue-400 mt-1" />
                  <div className="flex flex-col">
                    <h2 className="text-lg font-semibold text-neutral-900 dark:text-white tracking-tight">
                      {docData ? getDocDisplay(docData).title : 'Nowy element'}
                    </h2>
                    {docData && (
                      <div className="mt-1 flex items-center text-xs text-neutral-500 dark:text-neutral-400">
                        <Folder size={12} className="mr-1.5 shrink-0" />
                        {getFolderBreadcrumb(docData.folder_id)}
                      </div>
                    )}
                  </div>
                </div>
                <button onClick={onClose} className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded transition-colors">
                  <X size={20} />
                </button>
              </div>

              {/* MAIN CONTENT (SCROLLABLE) */}
              <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col md:flex-row divide-y md:divide-y-0 md:divide-x divide-neutral-200 dark:divide-neutral-700/50">

                {/* LEFT COLUMN: Data & Versions */}
                <div className="flex-1 p-6 pb-24 space-y-8">

                  {(() => {
                    if (!docData?.needs_parent_update) return null;
                    const parentDoc = docData.parent_document_id ? allDocs.find(d => d.id === docData.parent_document_id) : null;
                    return (
                      <div className="bg-red-50 dark:bg-red-900/20 border-l-4 border-red-500 p-4 rounded-r-md flex items-start justify-between">
                        <div className="flex gap-3">
                          <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={20} />
                          <div>
                            <h3 className="text-red-800 dark:text-red-300 font-semibold text-sm">Aktualizacja Dokumentu Nadrzędnego</h3>
                            <p className="text-red-700 dark:text-red-400 text-xs mt-1">
                              Dokument nadrzędny tego pliku otrzymał nową wersję. Sprawdź, czy Twoje zmiany w tym dokumencie są wymagane.
                            </p>
                            {parentDoc && (
                              <p className="text-red-700 dark:text-red-400 text-xs mt-2 font-medium">
                                Nadrzędny: <a href={`/documents?openDoc=${parentDoc.id}`} target="_blank" rel="noreferrer" className="underline hover:text-red-800 dark:hover:text-red-200">{parentDoc.document_number} - {parentDoc.title}</a>
                              </p>
                            )}
                          </div>
                        </div>
                        <button 
                          type="button"
                          onClick={handleClearParentUpdate}
                          className="text-xs bg-red-100 hover:bg-red-200 dark:bg-red-900/40 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 px-3 py-1.5 rounded font-medium transition-colors whitespace-nowrap"
                        >
                          Oznacz jako sprawdzone
                        </button>
                      </div>
                    );
                  })()}

                  {isEditMode ? (
                    <form id="docForm" onSubmit={handleSave} className="space-y-5">
                      {!documentId && (
                        <div className="flex flex-col gap-3 mb-4">
                          <div className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-900/30 p-3 rounded">
                            <Info size={16} className="text-blue-500 dark:text-blue-400 shrink-0" />
                            <span>Wybierz typ dokumentu, aby otrzymać proponowany numer (możesz go edytować). System pilnuje unikalności.</span>
                          </div>

                          <label className="flex items-center gap-2 cursor-pointer border border-neutral-300 dark:border-neutral-600 p-3 rounded bg-neutral-50 dark:bg-[#1e1e1e] hover:bg-neutral-100 dark:hover:bg-[#2d2d2d] transition-colors">
                            <input
                              type="checkbox"
                              checked={formData.is_historical}
                              onChange={(e) => setFormData({ ...formData, is_historical: e.target.checked })}
                              className="w-4 h-4 text-blue-600 rounded"
                            />
                            <div className="flex flex-col">
                              <span className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2"><Archive size={16} className="text-emerald-500" /> Wgraj jako dokument archiwalny/historyczny</span>
                              <span className="text-xs text-neutral-500 dark:text-neutral-400">Użyj tego, aby wgrać stary dokument zachowując jego oryginalny numer, wersję i zatwierdzając od razu.</span>
                            </div>
                          </label>

                          <label className="flex items-center gap-2 cursor-pointer border border-neutral-300 dark:border-neutral-600 p-3 rounded bg-neutral-50 dark:bg-[#1e1e1e] hover:bg-neutral-100 dark:hover:bg-[#2d2d2d] transition-colors">
                            <input
                              type="checkbox"
                              checked={formData.is_external}
                              onChange={(e) => setFormData({ ...formData, is_external: e.target.checked, document_number: '' })}
                              className="w-4 h-4 text-blue-600 rounded"
                            />
                            <div className="flex flex-col">
                              <span className="text-sm font-semibold text-neutral-900 dark:text-white flex items-center gap-2"><CheckSquare size={16} className="text-blue-500" /> Dokument Zewnętrzny</span>
                              <span className="text-xs text-neutral-500 dark:text-neutral-400">Pomiń generowanie numeru T-YYYYMMDD... i użyj nazwy pliku.</span>
                            </div>
                          </label>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Tytuł</label>
                        <input required type="text" value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none" />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Typ dokumentu</label>
                          <select required value={formData.document_type} onChange={handleTypeChange} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                            <option value="">Wybierz...</option>
                            {documentTypes.map(t => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </div>
                        {!documentId && !formData.is_external && (
                          <div>
                            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5 flex justify-between">
                              <span>Numer dokumentu</span>
                              <span className="text-[10px] text-blue-500 dark:text-blue-400 font-normal">Sugerowany (Edytowalny)</span>
                            </label>
                            <input type="text" value={formData.document_number} onChange={e => setFormData({ ...formData, document_number: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none" placeholder={formData.is_historical ? "np. D-2023101001" : "np. M-2026090400v00"} />
                          </div>
                        )}

                        {!documentId && formData.is_historical && (
                          <>
                            <div>
                              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Wersja (dla archiwalnych)</label>
                              <input type="text" value={formData.custom_version} onChange={e => setFormData({ ...formData, custom_version: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none" placeholder="np. v05" />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Początkowy status</label>
                              <select value={formData.status} onChange={e => setFormData({ ...formData, status: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                                <option value="SZKIC">SZKIC</option>
                                <option value="ZATWIERDZONY">ZATWIERDZONY</option>
                                <option value="ARCHIWUM">ARCHIWUM</option>
                              </select>
                            </div>
                          </>
                        )}
                        <div>
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Katalog</label>
                          <select value={formData.folder_id} onChange={e => setFormData({ ...formData, folder_id: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                            <option value="">Główny katalog</option>
                            {getFoldersWithPaths(folders).map(f => <option key={f.id} value={f.id}>{f.fullPath}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Projekt / Zakres</label>
                          <input list="project-scopes-list" type="text" value={formData.project_scope} onChange={e => setFormData({ ...formData, project_scope: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none" />
                          <datalist id="project-scopes-list">
                            {Array.from(new Set(allDocs.map(d => d.project_scope).filter(Boolean))).sort().map(scope => (
                              <option key={scope} value={scope} />
                            ))}
                          </datalist>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Język</label>
                          <select value={formData.language} onChange={e => setFormData({ ...formData, language: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                            <option value="PL">PL</option>
                            <option value="EN">EN</option>
                            <option value="DE">DE</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Klasyfikacja</label>
                          <select value={formData.classification} onChange={e => setFormData({ ...formData, classification: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                            <option value="Niezastrzeżone">Niezastrzeżone</option>
                            <option value="Poufne">Poufne</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">PM / Project Manager</label>
                          <select value={formData.pm_id} onChange={e => setFormData({ ...formData, pm_id: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                            <option value="">Wybierz...</option>
                            {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.username}</option>)}
                          </select>
                        </div>
                      </div>

                      {/* Hierarchia i Powiązania Dokumentu - Nowoczesny Switch Relacji */}
                      <div className="border border-neutral-200 dark:border-neutral-700/80 rounded-xl p-4 bg-white dark:bg-[#1a1a1a] shadow-xs space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-100 dark:border-neutral-800 pb-3">
                          <div>
                            <label className="text-xs font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5 uppercase tracking-wide">
                              <Layers size={14} className="text-blue-500" />
                              Hierarchia i powiązania dokumentu
                            </label>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                              Określ relację tego dokumentu w drzewie dokumentacji.
                            </p>
                          </div>
                          {(formData.parent_document_id || childDocs.length > 0) && (
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-medium self-start sm:self-auto flex items-center gap-1.5">
                              {formData.parent_document_id && childDocs.length > 0 ? (
                                <>Nadrzędny + Podrzędne ({childDocs.length})</>
                              ) : formData.parent_document_id ? (
                                <>
                                  <LinkIcon size={11} className="shrink-0" />
                                  Dokument nadrzędny: {allDocs.find(d => String(d.id) === String(formData.parent_document_id))?.document_number || 'Przypisany'}
                                </>
                              ) : (
                                <>
                                  <Layers size={11} className="shrink-0" />
                                  Dokumenty podrzędne ({childDocs.length})
                                </>
                              )}
                            </span>
                          )}
                        </div>

                        {/* Switch / Segmented Controls */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-neutral-100 dark:bg-[#141414] rounded-lg border border-neutral-200/80 dark:border-neutral-800">
                          <button
                            type="button"
                            onClick={() => handleRelationTypeChange('standalone')}
                            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-semibold transition-all ${
                              relationType === 'standalone'
                                ? 'bg-white dark:bg-[#252525] text-neutral-900 dark:text-white shadow-xs border border-neutral-200/80 dark:border-neutral-700'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                            }`}
                          >
                            <FileText size={14} className={relationType === 'standalone' ? 'text-blue-500' : 'text-neutral-400'} />
                            <span>Samodzielny</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRelationTypeChange('parent')}
                            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-semibold transition-all ${
                              relationType === 'parent'
                                ? 'bg-white dark:bg-[#252525] text-neutral-900 dark:text-white shadow-xs border border-neutral-200/80 dark:border-neutral-700'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                            }`}
                          >
                            <LinkIcon size={14} className={relationType === 'parent' ? 'text-blue-500' : 'text-neutral-400'} />
                            <span>Dokument nadrzędny</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRelationTypeChange('child')}
                            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-semibold transition-all ${
                              relationType === 'child'
                                ? 'bg-white dark:bg-[#252525] text-neutral-900 dark:text-white shadow-xs border border-neutral-200/80 dark:border-neutral-700'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                            }`}
                          >
                            <Layers size={14} className={relationType === 'child' ? 'text-indigo-500' : 'text-neutral-400'} />
                            <span>Dokumenty podrzędne</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRelationTypeChange('both')}
                            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-semibold transition-all ${
                              relationType === 'both'
                                ? 'bg-white dark:bg-[#252525] text-neutral-900 dark:text-white shadow-xs border border-neutral-200/80 dark:border-neutral-700'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                            }`}
                          >
                            <Settings size={14} className={relationType === 'both' ? 'text-purple-500' : 'text-neutral-400'} />
                            <span>Zaawansowane</span>
                          </button>
                        </div>

                        {/* STAN: Samodzielny */}
                        {relationType === 'standalone' && (
                          <div className="p-3.5 rounded-lg bg-neutral-50/70 dark:bg-[#161616] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-400 space-y-2">
                            <div className="flex items-center gap-2.5">
                              <Info size={16} className="text-blue-500 shrink-0" />
                              <span>Dokument oznaczony jako samodzielny (bez dokumentu nadrzędnego ani podrzędnych).</span>
                            </div>
                            {(parentDocs.length > 0 || formData.parent_document_id || childDocs.length > 0) && (
                              <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700/60 flex items-center justify-between text-amber-600 dark:text-amber-400">
                                <span>Uwaga: Zapisanie w tym trybie odłączy dotychczasowe powiązania.</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormData(prev => ({ ...prev, parent_document_id: '' }));
                                    setParentDocs([]);
                                    setChildDocs([]);
                                  }}
                                  className="text-[11px] underline font-semibold hover:text-amber-700"
                                >
                                  Wyczyść formularz teraz
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* SEKCJA: Dokumenty Nadrzędne (gdy wybrano 'parent' lub 'both') */}
                        {(relationType === 'parent' || relationType === 'both') && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                                <LinkIcon size={13} className="text-blue-500" />
                                Dokumenty nadrzędne ({parentDocs.length}):
                              </span>
                              <button
                                type="button"
                                onClick={() => setRelationModalState({ isOpen: true, mode: 'parent' })}
                                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                              >
                                <Plus size={13} /> Dołącz nadrzędny
                              </button>
                            </div>

                            {parentDocs.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto custom-scrollbar">
                                {parentDocs.map(parent => (
                                  <div
                                    key={parent.id}
                                    className="flex items-center justify-between p-2.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20"
                                  >
                                    <div className="min-w-0 pr-2">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-mono text-xs font-bold text-neutral-900 dark:text-white">{parent.document_number}</span>
                                        {parent.document_type && (
                                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300">
                                            {parent.document_type}
                                          </span>
                                        )}
                                        {parent.project_scope && (
                                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300">
                                            {parent.project_scope}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-xs text-neutral-800 dark:text-neutral-200 font-medium truncate mt-0.5">{parent.title}</p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleUnlinkParent(parent.id)}
                                      className="p-1 rounded text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-white dark:hover:bg-neutral-800 transition-colors shrink-0"
                                      title="Odłącz dokument nadrzędny"
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="border border-dashed border-neutral-300 dark:border-neutral-700 rounded-lg p-3 text-center bg-neutral-50/50 dark:bg-[#161616]">
                                <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">Brak dołączonych dokumentów nadrzędnych.</p>
                                <button
                                  type="button"
                                  onClick={() => setRelationModalState({ isOpen: true, mode: 'parent' })}
                                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-3 py-1.5 rounded-md border border-blue-200 dark:border-blue-800 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <Plus size={14} /> Dodaj dokument nadrzędny
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* SEKCJA: Dokumenty Podrzędne (gdy wybrano 'child' lub 'both') */}
                        {(relationType === 'child' || relationType === 'both') && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                                <Layers size={13} className="text-indigo-500" />
                                Dokumenty podrzędne ({childDocs.length}):
                              </span>
                              <button
                                type="button"
                                onClick={() => setRelationModalState({ isOpen: true, mode: 'child' })}
                                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                              >
                                <Plus size={13} /> Dołącz podrzędny
                              </button>
                            </div>

                            {childDocs.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto custom-scrollbar">
                                {childDocs.map(child => (
                                  <div
                                    key={child.id}
                                    className="flex items-center justify-between p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-[#202020] text-xs hover:border-neutral-300 dark:hover:border-neutral-600 transition-colors shadow-xs"
                                  >
                                    <div className="flex items-center gap-2 min-w-0 pr-1">
                                      <FileText size={15} className="text-indigo-500 shrink-0" />
                                      <div className="flex flex-col min-w-0">
                                        <div className="flex items-center gap-1">
                                          <span className="font-mono text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                                            {child.document_number || `DOC-${child.id}`}
                                          </span>
                                          {child.document_type && (
                                            <span className="text-[9px] px-1 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 truncate max-w-[90px]">
                                              {child.document_type}
                                            </span>
                                          )}
                                        </div>
                                        <span className="font-medium text-neutral-900 dark:text-white truncate mt-0.5" title={child.title}>
                                          {child.title}
                                        </span>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleUnlinkChild(child.id)}
                                      title="Odłącz ten dokument podrzędny"
                                      className="p-1 rounded text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors shrink-0"
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="border border-dashed border-neutral-300 dark:border-neutral-700 rounded-lg p-3 text-center bg-neutral-50/50 dark:bg-[#161616]">
                                <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">Brak powiązanych dokumentów podrzędnych.</p>
                                <button
                                  type="button"
                                  onClick={() => setRelationModalState({ isOpen: true, mode: 'child' })}
                                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 px-3 py-1.5 rounded-md border border-indigo-200 dark:border-indigo-800 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <Plus size={14} /> Wyszukaj i dołącz dokumenty
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Opis</label>
                        <textarea rows={3} value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none resize-none" />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Tagi (Zatwierdź Enterem)</label>
                        <div className="flex flex-wrap gap-2 mb-2">
                          {(Array.isArray(formData.tags) ? formData.tags : []).filter(t => t && t.trim() !== '').map((t, i) => (
                            <span key={`tag-${i}-${t}`} className="bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-neutral-200 px-2 py-1 rounded text-xs flex items-center gap-1">
                              {t} <button type="button" onClick={() => handleRemoveTag(t)} className="hover:text-black dark:hover:text-white"><X size={12} /></button>
                            </span>
                          ))}
                        </div>
                        <input type="text" value={newTag} onChange={e => setNewTag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddTag(); } }} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none" placeholder="Wpisz tag..." />
                      </div>

                      {/* Weryfikator i Zatwierdzający (widoczne tylko jeśli folder wymaga workflow) */}
                      {(() => {
                        const selectedFolder = folders.find(f => f.id === parseInt(formData.folder_id));
                        const requireWorkflow = selectedFolder ? selectedFolder.require_workflow : true;

                        if (!requireWorkflow) {
                          return (
                            <div className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 p-3 rounded">
                              <Info size={16} className="text-neutral-500 shrink-0" />
                              <span>Ten katalog nie wymaga procesu weryfikacji i zatwierdzania.</span>
                            </div>
                          );
                        }

                        return (
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Weryfikator</label>
                              <select value={formData.reviewer_id} onChange={e => setFormData({ ...formData, reviewer_id: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                                <option value="">Wybierz użytkownika...</option>
                                {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.username}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Zatwierdzający</label>
                              <select value={formData.approver_id} onChange={e => setFormData({ ...formData, approver_id: e.target.value })} className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white rounded p-2 text-sm focus:border-blue-500 outline-none">
                                <option value="">Wybierz użytkownika...</option>
                                {users.map(u => <option key={u.id} value={u.id}>{u.full_name || u.username}</option>)}
                              </select>
                            </div>
                          </div>
                        );
                      })()}

                      {!documentId && (
                        <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-700/50">
                          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">Wgraj dokument</label>
                          <div
                            onClick={() => fileInputRef.current?.click()}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={async (e) => {
                              e.preventDefault();
                              const dropped = e.dataTransfer?.files;
                              if (!dropped || !dropped[0]) return;
                              const nextFile = dropped[0];
                              if (mainFile || dropped.length > 1) {
                                const confirmed = await confirmSingleFileReplace({
                                  existingFile: mainFile,
                                  newFile: nextFile,
                                  fieldLabel: 'Dokument główny',
                                  extraFilesCount: dropped.length > 1 ? dropped.length - 1 : 0
                                });
                                if (!confirmed) return;
                              }
                              setMainFile(nextFile);
                            }}
                            className="border border-dashed border-neutral-300 dark:border-neutral-500 hover:border-blue-500 rounded p-6 text-center cursor-pointer bg-neutral-50 dark:bg-[#1e1e1e] transition-colors"
                          >
                            <Upload size={24} className="mx-auto text-neutral-400 mb-2" />
                            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Przeciągnij plik tutaj lub kliknij</p>
                            <input
                              type="file"
                              ref={fileInputRef}
                              className="hidden"
                              onChange={async (e) => {
                                const nextFile = e.target.files?.[0];
                                if (!nextFile) return;
                                if (mainFile) {
                                  const confirmed = await confirmSingleFileReplace({
                                    existingFile: mainFile,
                                    newFile: nextFile,
                                    fieldLabel: 'Dokument główny'
                                  });
                                  if (!confirmed) {
                                    e.target.value = '';
                                    return;
                                  }
                                }
                                setMainFile(nextFile);
                                e.target.value = '';
                              }}
                            />
                            {mainFile && <p className="text-sm text-blue-500 mt-2 break-all font-semibold">{mainFile.name}</p>}
                          </div>
                        </div>
                      )}

                      <div className="flex gap-2 pt-4">
                        <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded text-sm font-semibold hover:bg-blue-500 flex items-center gap-2">
                          Zapisz
                        </button>
                        {documentId && (
                          <button type="button" onClick={() => setIsEditMode(false)} className="bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-white px-4 py-2 rounded text-sm font-semibold hover:bg-neutral-300 dark:hover:bg-neutral-600">
                            Anuluj
                          </button>
                        )}
                      </div>
                    </form>

                  ) : (
                    <div className="space-y-6">
                      {/* Sugestia pobrania szablonu dla pustych szkiców */}
                      {hasNoFile && (
                        <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 dark:from-purple-950/30 dark:via-indigo-950/30 dark:to-blue-950/30 border border-purple-200 dark:border-purple-800/70 p-4 rounded-xl shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all">
                          <div className="flex items-start gap-3.5">
                            <div className="p-2.5 rounded-lg bg-purple-100 dark:bg-purple-900/50 text-purple-600 dark:text-purple-300 shrink-0 mt-0.5">
                              <FileDown size={22} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
                                  Brak pliku roboczego dokumentu
                                </h4>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                  Nowy szkic
                                </span>
                              </div>
                              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1 max-w-xl">
                                Ten dokument został wygenerowany bez pliku załącznika. Czy chcesz pobrać oficjalny szablon dokumentu{templateInfo?.document_number ? ` (${templateInfo.document_number})` : ''} do jego uzupełnienia?
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleDownloadTemplate}
                            disabled={isDownloadingTemplate}
                            className="bg-purple-600 hover:bg-purple-500 disabled:bg-purple-600/50 text-white text-xs font-semibold px-4 py-2.5 rounded-lg flex items-center justify-center gap-2 transition-all shadow-xs shrink-0 self-stretch sm:self-auto cursor-pointer"
                          >
                            {isDownloadingTemplate ? (
                              <span className="animate-spin rounded-full border-2 border-white border-t-transparent w-4 h-4"></span>
                            ) : (
                              <Download size={15} />
                            )}
                            <span>Pobierz szablon {templateInfo?.current_version ? `(${templateInfo.current_version})` : ''}</span>
                          </button>
                        </div>
                      )}

                      {/* VIEW PROPERTIES (Karta kontroli dokumentu) */}
                      <div className="bg-white dark:bg-[#1c1c1c] text-neutral-900 dark:text-neutral-100 p-8 rounded shadow-xs max-w-4xl mx-auto border border-neutral-200 dark:border-neutral-700 transition-colors">
                        <div className="flex justify-between items-start mb-6">
                          <div>
                            <h2 className="text-2xl font-bold text-neutral-900 dark:text-white mb-1">Karta kontroli dokumentu</h2>
                            <h3 className="text-lg font-semibold text-neutral-600 dark:text-neutral-400">Identyfikacja dokumentu</h3>
                          </div>
                          {canEdit && (
                            <button onClick={() => setIsEditMode(true)} className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 text-sm flex items-center gap-1 font-medium">
                              <Edit2 size={16} /> Edytuj
                            </button>
                          )}
                        </div>

                        <div className="border border-neutral-300 dark:border-neutral-700 rounded text-sm overflow-hidden">
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Tytuł dokumentu</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100">{getDocDisplay(docData).title}</div>
                          </div>
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Typ dokumentu</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100">{getDocDisplay(docData).type || '-'}</div>
                          </div>
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Numer dokumentu</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100 font-mono">{docData?.document_number}</div>
                          </div>
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Klasyfikacja</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100">{docData?.classification || 'Niezastrzeżone'}</div>
                          </div>
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Aktualna wersja</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100 font-mono font-medium">{getDocVersion(docData)}</div>
                          </div>
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Właściciel / Autor</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100">{docData?.created_by}</div>
                          </div>
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Weryfikator</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100">{docData?.reviewer?.full_name || docData?.reviewer?.username || users.find(u => u.id === docData?.reviewer_id)?.full_name || '-'}</div>
                          </div>
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Zatwierdzający</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100">{docData?.approver?.full_name || docData?.approver?.username || users.find(u => u.id === docData?.approver_id)?.full_name || '-'}</div>
                          </div>
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Project Manager / PM</div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100">{docData?.pm?.full_name || docData?.pm?.username || users.find(u => u.id === docData?.pm_id)?.full_name || '-'}</div>
                          </div>
                          {/* Dokumenty Nadrzędne */}
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/20">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60 flex items-center justify-between">
                              <span className="flex items-center gap-1.5">
                                <LinkIcon size={14} className="text-blue-500" />
                                Dokumenty nadrzędne
                              </span>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => setRelationModalState({ isOpen: true, mode: 'parent' })}
                                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded transition-colors"
                                >
                                  <Plus size={12} /> Połącz
                                </button>
                              )}
                            </div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100 flex flex-col gap-2">
                              {(() => {
                                const parentsList = (docData?.parents && docData.parents.length > 0)
                                  ? docData.parents
                                  : (parentDocs.length > 0 ? parentDocs : (docData?.parent ? [docData.parent] : (allDocs.filter(d => d.id === docData?.parent_document_id))));
                                
                                if (parentsList && parentsList.length > 0) {
                                  return (
                                    <>
                                      {parentsList.map(parentDoc => (
                                        <div key={parentDoc.id} className="flex items-center justify-between text-sm group/parent p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700/50">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <LinkIcon size={14} className="text-blue-500 shrink-0" />
                                            <span 
                                              className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer truncate" 
                                              onClick={(e) => { e.stopPropagation(); onSwitchDocument && onSwitchDocument(parentDoc.id); }}
                                            >
                                              <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mr-1.5">{parentDoc.document_number}</span>
                                              {parentDoc.title}
                                            </span>
                                            {parentDoc.document_type && (
                                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 shrink-0">
                                                {parentDoc.document_type}
                                              </span>
                                            )}
                                          </div>
                                          {canEdit && (
                                            <button
                                              type="button"
                                              onClick={() => handleUnlinkParent(parentDoc.id)}
                                              className="opacity-0 group-hover/parent:opacity-100 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-all shrink-0"
                                              title="Odłącz dokument nadrzędny"
                                            >
                                              <Unlink size={13} />
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                      {docData?.needs_parent_update && (
                                        <span className="flex items-center w-fit gap-1 text-xs px-2 py-1 bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 rounded-full font-medium mt-1">
                                          <AlertTriangle size={14} /> Wymagana weryfikacja aktualności
                                        </span>
                                      )}
                                    </>
                                  );
                                }

                                return (
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs text-neutral-400 italic">Brak (Dokument samodzielny)</span>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => setRelationModalState({ isOpen: true, mode: 'parent' })}
                                        className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded"
                                      >
                                        <Plus size={12} /> Połącz
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>

                          {/* Dokumenty Podrzędne */}
                          <div className="grid grid-cols-3 border-b border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/20">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60 flex items-center justify-between">
                              <span className="flex items-center gap-1.5">
                                <Layers size={14} className="text-indigo-500" />
                                Dokumenty podrzędne
                              </span>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => setRelationModalState({ isOpen: true, mode: 'child' })}
                                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded"
                                >
                                  <Plus size={12} /> Połącz
                                </button>
                              )}
                            </div>
                            <div className="p-3 col-span-2 text-neutral-900 dark:text-neutral-100 flex flex-col gap-2">
                              {docData?.children && docData.children.length > 0 ? (
                                docData.children.map(child => (
                                  <div key={child.id} className="flex items-center justify-between text-sm group/child p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700/50">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <FileText size={14} className="text-blue-500 shrink-0" />
                                      <span 
                                        className="font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer truncate"
                                        onClick={(e) => { e.stopPropagation(); onSwitchDocument && onSwitchDocument(child.id); }}
                                      >
                                        <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mr-1.5">{child.document_number}</span>
                                        {child.title}
                                      </span>
                                      {child.document_type && (
                                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 shrink-0">
                                          {child.document_type}
                                        </span>
                                      )}
                                    </div>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => handleUnlinkChild(child.id)}
                                        className="opacity-0 group-hover/child:opacity-100 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 p-1 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-all shrink-0"
                                        title="Odłącz dokument podrzędny"
                                      >
                                        <Unlink size={13} />
                                      </button>
                                    )}
                                  </div>
                                ))
                              ) : (
                                <span className="text-xs text-neutral-400 italic">Brak dokumentów podrzędnych</span>
                              )}
                            </div>
                          </div>
                          <div className="grid grid-cols-3">
                            <div className="p-3 font-semibold text-neutral-700 dark:text-neutral-300 border-r border-neutral-300 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/60">Status</div>
                            <div className="p-3 col-span-2">{getStatusBadge(docData?.status)}</div>
                          </div>
                        </div>

                        {docData?.tags && docData.tags.length > 0 && (
                          <div className="mt-6">
                            <h4 className="font-semibold text-neutral-700 dark:text-neutral-300 mb-2">Tagi:</h4>
                            <div className="flex flex-wrap gap-2">
                              {docData.tags.filter(tag => tag && tag.trim() !== '').map((tag, i) => (
                                <span key={`dtag-${i}-${tag}`} className="bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 px-2 py-1 rounded text-xs border border-neutral-200 dark:border-neutral-700">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="border-t border-neutral-200 dark:border-neutral-700/50 pt-6">
                        <div className="flex justify-between items-center mb-4">
                          <h3 className="font-semibold text-neutral-900 dark:text-white">Historia Wersji</h3>
                          <div className="flex gap-3 items-center">
                            {hasNoFile && (
                              <button
                                type="button"
                                onClick={handleDownloadTemplate}
                                disabled={isDownloadingTemplate}
                                className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 text-sm flex items-center gap-1.5 font-medium bg-purple-50 dark:bg-purple-900/20 px-2.5 py-1 rounded transition-colors"
                                title="Pobierz oficjalny szablon dokumentu"
                              >
                                <FileDown size={14} /> Pobierz szablon
                              </button>
                            )}
                            {!isLocked && docData?.status === 'ZATWIERDZONY' && (
                              <button onClick={() => correctionFileInputRef.current?.click()} className="text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300 text-sm flex items-center gap-1 font-medium bg-orange-50 dark:bg-orange-900/20 px-2 py-1 rounded">
                                <AlertCircle size={14} /> Wgraj poprawkę bez zmiany wersji
                              </button>
                            )}
                            {!isLocked && (canEdit || Number(user?.id) === Number(docData?.creator_id) || Number(user?.id) === Number(docData?.pm_id) || (user?.full_name && user.full_name === docData?.created_by) || (user?.username && user.username === docData?.created_by)) && (
                              <button onClick={() => versionFileInputRef.current?.click()} className="text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 text-sm flex items-center gap-1 font-medium bg-blue-50 dark:bg-blue-900/20 px-2 py-1 rounded">
                                <Upload size={14} /> Wgraj aktualizację
                              </button>
                            )}
                          </div>
                          <input
                            type="file"
                            ref={versionFileInputRef}
                            className="hidden"
                            onChange={async (e) => {
                              const nextFile = e.target.files?.[0];
                              if (!nextFile) return;
                              if (newVersionFile) {
                                const confirmed = await confirmSingleFileReplace({
                                  existingFile: newVersionFile,
                                  newFile: nextFile,
                                  fieldLabel: 'Plik nowej wersji'
                                });
                                if (!confirmed) {
                                  e.target.value = '';
                                  return;
                                }
                              }
                              setNewVersionFile(nextFile);
                              e.target.value = '';
                            }}
                          />
                          <input
                            type="file"
                            ref={correctionFileInputRef}
                            className="hidden"
                            onChange={async (e) => {
                              const nextFile = e.target.files?.[0];
                              if (!nextFile) return;
                              if (correctionFile || docData?.file_path) {
                                const confirmed = await confirmSingleFileReplace({
                                  existingFile: correctionFile || docData?.file_path,
                                  newFile: nextFile,
                                  fieldLabel: 'Poprawka dokumentu (zastąpienie obecnej wersji)'
                                });
                                if (!confirmed) {
                                  e.target.value = '';
                                  return;
                                }
                              }
                              setCorrectionFile(nextFile);
                              e.target.value = '';
                            }}
                          />
                        </div>

                        {correctionFile && (
                          <div className="flex items-center justify-between p-3 bg-orange-50 dark:bg-orange-900/10 border border-orange-200 dark:border-orange-900/30 rounded mb-4">
                            <span className="text-sm text-orange-600 dark:text-orange-400 truncate w-48 font-medium">{correctionFile.name}</span>
                            <div className="flex gap-2">
                              <button onClick={() => setCorrectionFile(null)} className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white text-xs">Anuluj</button>
                              <button onClick={handleCorrectionUpload} className="bg-orange-600 text-white px-2 py-1 rounded text-xs font-semibold">Zgłoś poprawkę</button>
                            </div>
                          </div>
                        )}

                        {newVersionFile && (
                          <div className="flex items-center justify-between p-3 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-900/30 rounded mb-4">
                            <span className="text-sm text-blue-600 dark:text-blue-400 truncate w-48 font-medium">{newVersionFile.name}</span>
                            <div className="flex gap-2">
                              <button onClick={() => setNewVersionFile(null)} className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white text-xs">Anuluj</button>
                              <button onClick={handleNewVersion} className="bg-blue-600 text-white px-2 py-1 rounded text-xs font-semibold">Zatwierdź</button>
                            </div>
                          </div>
                        )}

                        <VersionHistoryTree 
                          versions={docData?.versions} 
                          onUpdate={fetchDocument} 
                          docId={documentId} 
                          handlePreview={handlePreview} 
                          handleDownload={handleDownload} 
                          docStatus={docData?.status}
                          docVersion={getDocVersion(docData)}
                        />
                      </div>

                      {/* Note: Loading time might vary depending on file size and server performance */}
                    </div>
                  )}

                  {/* Spacer na dole, żeby uniknąć ucinania tekstu przez scroll */}
                  <div className="h-16 w-full"></div>
                </div>

                {/* RIGHT COLUMN: Activity, Actions & Comments */}
                {docData && !isEditMode && (
                  <div className="w-full md:w-[340px] bg-neutral-50 dark:bg-[#222222] border-l border-neutral-200 dark:border-neutral-700/60 p-5 flex flex-col justify-between transition-colors">
                    <div>
                      <h3 className="font-semibold text-neutral-900 dark:text-white text-sm mb-3">Działania</h3>

                      <div className="mb-6">
                        {(() => {
                          const currentUserId = Number(user?.id);
                          const isOwner = currentUserId === Number(docData?.creator_id) || user?.full_name === docData?.created_by || user?.username === docData?.created_by;
                          const isReviewer = currentUserId === Number(docData?.reviewer_id);
                          const isApprover = currentUserId === Number(docData?.approver_id);

                          return (
                            <div className="space-y-2">
                              {hasNoFile && (
                                <button
                                  type="button"
                                  onClick={handleDownloadTemplate}
                                  disabled={isDownloadingTemplate}
                                  className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 disabled:bg-purple-600/50 text-white rounded text-sm font-semibold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  {isDownloadingTemplate ? (
                                    <span className="animate-spin rounded-full border-2 border-white border-t-transparent w-4 h-4"></span>
                                  ) : (
                                    <FileDown size={15} />
                                  )}
                                  <span>Pobierz szablon {templateInfo?.current_version ? `(${templateInfo.current_version})` : ''}</span>
                                </button>
                              )}

                              {/* AUTHOR ACTION: SZKIC / ODRZUCONY */}
                              {(docData?.status === 'SZKIC' || docData?.status === 'ODRZUCONY') && (
                                isOwner ? (
                                  <div className="space-y-2">
                                    {docData?.status === 'ODRZUCONY' && !hasNewFileSinceRejection && !newVersionFile && (
                                      <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg text-xs text-amber-800 dark:text-amber-300 space-y-2">
                                        <div className="flex items-start gap-2">
                                          <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                          <span>Dokument został odrzucony. Przed ponownym wysłaniem wgraj poprawiony plik lub potwierdź ponowne wysłanie obecnego pliku.</span>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => versionFileInputRef.current?.click()}
                                          className="w-full py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                                        >
                                          <Upload size={13} /> Wgraj poprawiony plik
                                        </button>
                                      </div>
                                    )}
                                    <button
                                      onClick={handleRequestVerification}
                                      className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-sm font-semibold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                      <Send size={15} /> Przekaż do weryfikacji
                                    </button>
                                  </div>
                                ) : (
                                  <div className="p-3 bg-neutral-200/60 dark:bg-neutral-800/80 rounded border border-neutral-300 dark:border-neutral-700/60 text-xs text-neutral-600 dark:text-neutral-400 text-center">
                                    Dokument w fazie roboczej autora ({docData?.created_by || 'Autor'})
                                  </div>
                                )
                              )}

                              {/* REVIEWER ACTION: ZGŁOSZONO DO WERYFIKACJI */}
                              {docData?.status === 'ZGŁOSZONO DO WERYFIKACJI' && (
                                isReviewer ? (
                                  <div className="space-y-2">
                                    <button
                                      onClick={() => handleAction('ZWERYFIKOWANY', 'Dokument zweryfikowany pozytywnie')}
                                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-sm font-semibold transition-all shadow-sm flex items-center justify-center gap-2"
                                    >
                                      <CheckSquare size={16} /> Zweryfikuj
                                    </button>
                                    <button
                                      onClick={() => setShowRejectModal(true)}
                                      className="w-full py-2 text-xs text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 rounded border border-red-300 dark:border-red-800/40 transition-colors flex items-center justify-center gap-1.5"
                                    >
                                      <XCircle size={14} /> Odrzuć z uwagami / plikiem zwrotnym
                                    </button>
                                  </div>
                                ) : (
                                  <div className="p-3 bg-neutral-200/60 dark:bg-neutral-800/80 rounded border border-neutral-300 dark:border-neutral-700/60 text-xs text-neutral-600 dark:text-neutral-400 text-center">
                                    Oczekuje na weryfikację przez: <span className="font-semibold text-neutral-800 dark:text-neutral-200">{docData?.reviewer?.full_name || 'Wyznaczonego weryfikatora'}</span>
                                  </div>
                                )
                              )}

                              {/* APPROVER ACTION: ZWERYFIKOWANY */}
                              {docData?.status === 'ZWERYFIKOWANY' && (
                                isApprover ? (
                                  <div className="space-y-2">
                                    <button
                                      onClick={() => handleAction('ZATWIERDZONY', 'Dokument zatwierdzony')}
                                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-sm font-semibold transition-all shadow-sm flex items-center justify-center gap-2"
                                    >
                                      <CheckCircle2 size={16} /> Zatwierdź
                                    </button>
                                    <button
                                      onClick={() => setShowRejectModal(true)}
                                      className="w-full py-2 text-xs text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 rounded border border-red-300 dark:border-red-800/40 transition-colors flex items-center justify-center gap-1.5"
                                    >
                                      <XCircle size={14} /> Odrzuć z uwagami / plikiem zwrotnym
                                    </button>
                                  </div>
                                ) : (
                                  <div className="p-3 bg-neutral-200/60 dark:bg-neutral-800/80 rounded border border-neutral-300 dark:border-neutral-700/60 text-xs text-neutral-600 dark:text-neutral-400 text-center">
                                    Oczekuje na zatwierdzenie przez: <span className="font-semibold text-neutral-800 dark:text-neutral-200">{docData?.approver?.full_name || 'Wyznaczonego zatwierdzającego'}</span>
                                  </div>
                                )
                              )}

                              {/* STATUS ZATWIERDZONY */}
                              {docData?.status === 'ZATWIERDZONY' && (
                                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800/50 rounded text-center text-xs text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-2 font-medium">
                                  <CheckCircle2 size={16} /> Dokument został zatwierdzony
                                </div>
                              )}

                              {/* STATUS ARCHIWUM */}
                              {docData?.status === 'ARCHIWUM' && (
                                <div className="space-y-2">
                                  <div className="p-3 bg-neutral-200/60 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700/60 rounded text-center text-xs text-neutral-600 dark:text-neutral-400 flex items-center justify-center gap-2 font-medium">
                                    <Archive size={16} /> Dokument znajduje się w archiwum
                                  </div>
                                  {(isOwner || isReviewer || isApprover) && (
                                    <button
                                      onClick={handleUnarchiveDocument}
                                      className="w-full py-2.5 bg-neutral-600 hover:bg-neutral-500 text-white rounded text-sm font-semibold transition-all shadow-sm flex items-center justify-center gap-2"
                                    >
                                      <RotateCcw size={16} /> Przywróć dokument
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* ADMIN ACTIONS */}
                    {!isEditMode && user?.is_admin && (
                      <div className="mt-4 border-t border-neutral-200 dark:border-neutral-700/50 pt-4 mb-4">
                        <h3 className="font-semibold text-neutral-900 dark:text-white text-sm mb-3 flex items-center gap-1.5">
                          <Settings size={14} className="text-purple-500" /> Akcje Administratora
                        </h3>
                        <div className="space-y-2">
                          <button
                            onClick={handleRevertStatus}
                            disabled={docData?.status === 'SZKIC'}
                            className="w-full py-2 text-xs bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded font-medium transition-colors disabled:opacity-50"
                          >
                            Cofnij status do SZKIC
                          </button>

                          {docData?.status === 'ZGŁOSZONO DO WERYFIKACJI' && (
                            <>
                              <button
                                onClick={() => handleAction('ZWERYFIKOWANY', 'Dokument zweryfikowany przez administratora')}
                                className="w-full py-2 text-xs bg-white dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 rounded font-medium transition-colors flex items-center justify-center gap-1.5"
                              >
                                <CheckSquare size={14} /> Wymuś Weryfikację
                              </button>
                              <button
                                onClick={() => setShowRejectModal(true)}
                                className="w-full py-2 text-xs bg-white dark:bg-red-950/30 border border-red-300 dark:border-red-800/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/40 rounded font-medium transition-colors flex items-center justify-center gap-1.5"
                              >
                                <XCircle size={14} /> Odrzuć Dokument
                              </button>
                            </>
                          )}

                          {docData?.status === 'ZWERYFIKOWANY' && (
                            <>
                              <button
                                onClick={() => handleAction('ZATWIERDZONY', 'Dokument zatwierdzony przez administratora')}
                                className="w-full py-2 text-xs bg-white dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 rounded font-medium transition-colors flex items-center justify-center gap-1.5"
                              >
                                <CheckCircle2 size={14} /> Wymuś Zatwierdzenie
                              </button>
                              <button
                                onClick={() => setShowRejectModal(true)}
                                className="w-full py-2 text-xs bg-white dark:bg-red-950/30 border border-red-300 dark:border-red-800/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/40 rounded font-medium transition-colors flex items-center justify-center gap-1.5"
                              >
                                <XCircle size={14} /> Odrzuć Dokument
                              </button>
                            </>
                          )}

                          {docData?.versions?.length > 1 && (
                            <div className="group relative">
                              <button
                                onClick={handleDowngradeVersion}
                                className="w-full py-2 text-xs bg-white dark:bg-orange-950/30 border border-orange-300 dark:border-orange-800/50 text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/40 rounded font-medium transition-colors"
                              >
                                Cofnij ostatnią wersję (Rollback)
                              </button>
                              <div className="text-xs text-orange-700 dark:text-orange-400 mt-1.5 text-center px-1 font-medium bg-orange-50 dark:bg-orange-900/20 p-1.5 rounded border border-orange-200 dark:border-orange-800/50">
                                ⚠️ Trwale usuwa najnowszy plik i cofa status oraz numer do poprzedniego.
                              </div>
                            </div>
                          )}

                          <button
                            onClick={() => setShowDeleteModal(true)}
                            className="w-full py-2 text-xs bg-white dark:bg-red-950/20 hover:bg-red-50 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 rounded font-medium transition-colors border border-red-300 dark:border-red-900/50 flex items-center justify-center gap-1.5"
                          >
                            <Trash2 size={14} /> Usuń całkowicie dokument
                          </button>

                          {docData?.status !== 'ARCHIWUM' && (
                            <button
                              onClick={handleArchiveDocument}
                              className="w-full py-2 text-xs bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded font-medium transition-colors border border-neutral-300 dark:border-neutral-700 flex items-center justify-center gap-1.5 mt-2"
                            >
                              <Archive size={14} /> Zarchiwizuj dokument
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* TABS */}
                    <div className="flex items-center gap-2 mb-4 border-b border-neutral-200 dark:border-neutral-700/50">
                      <button
                        onClick={() => setSidebarTab('comments')}
                        className={`pb-2 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 ${sidebarTab === 'comments' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
                      >
                        Komentarze
                      </button>
                      <button
                        onClick={() => setSidebarTab('history')}
                        className={`pb-2 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 ${sidebarTab === 'history' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
                      >
                        Historia akcji
                      </button>
                    </div>

                    {(() => {
                      const renderCommentText = (text) => {
                        if (!text) return null;
                        const match = text.match(/^(@[a-zA-Z0-9_.\\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+)\s+(.*)/s);
                        if (match) {
                          return (
                            <>
                              <span className="font-semibold text-blue-600 dark:text-blue-400 mr-1">{match[1]}</span>
                              {match[2]}
                            </>
                          );
                        }
                        return text;
                      };

                      return sidebarTab === 'comments' ? (
                      <div className="flex-1 flex flex-col min-h-0">
                        {/* COMMENTS BOX */}
                        <div className="mb-4">
                          <form onSubmit={handleAddComment} className="space-y-2">
                            <MentionTextarea
                              value={newCommentText}
                              onChange={(e) => setNewCommentText(e.target.value)}
                              placeholder={isLocked ? "Tryb konserwacji - dodawanie komentarzy zablokowane" : "Wpisz komentarz lub uwagę do dokumentu (użyj @ aby oznaczyć użytkownika)..."}
                              disabled={isLocked}
                              className={`w-full border rounded p-2 text-xs outline-none resize-none min-h-[60px] ${isLocked ? 'bg-neutral-200 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700 text-neutral-500 cursor-not-allowed' : 'bg-white dark:bg-[#181818] border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white focus:border-blue-500'}`}
                              users={users}
                            />
                            <div className="flex justify-between items-center mt-2">
                              <label className="flex items-center gap-2 cursor-pointer text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors">
                                <input 
                                  type="checkbox" 
                                  checked={isUrgent}
                                  onChange={(e) => setIsUrgent(e.target.checked)}
                                  disabled={isLocked}
                                  className="rounded border-neutral-300 dark:border-neutral-600 text-red-500 focus:ring-red-500 bg-neutral-50 dark:bg-neutral-800 disabled:opacity-50"
                                />
                                <span className={isUrgent ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>
                                  Oznacz jako PILNE
                                </span>
                              </label>
                              <button
                                type="submit"
                                disabled={!newCommentText.trim() || commentLoading || isLocked}
                                title={isLocked ? "Zablokowane" : "Dodaj komentarz"}
                                className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors flex items-center gap-1 shadow-sm ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500 shadow-none' : 'bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40'}`}
                              >
                                {isLocked ? <Lock size={12} /> : <Send size={12} />} 
                                Dodaj komentarz
                              </button>
                            </div>
                          </form>
                        </div>

                        <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 max-h-[400px]">
                          {commentsLoading ? (
                            <div className="flex justify-center p-4"><RefreshCw className="animate-spin text-neutral-400" size={20} /></div>
                          ) : comments.length === 0 ? (
                            <p className="text-center text-xs text-neutral-500 mt-4">Brak komentarzy. Bądź pierwszy!</p>
                          ) : (
                            <div className="space-y-2">
                              {comments.map(comment => {
                                const currentUserId = Number(user?.id);
                                const isOwner = currentUserId === Number(docData?.creator_id) || user?.full_name === docData?.created_by || user?.username === docData?.created_by || user?.role === 'admin';
                                const isCommentAuthor = currentUserId === Number(comment.user_id);
                                const canChangeStatus = isOwner || isCommentAuthor;

                                return (
                                  <div key={comment.id} className="p-3 rounded text-xs border transition-colors bg-white dark:bg-[#1a1a1a] border-neutral-200 dark:border-neutral-700 shadow-xs mb-2">
                                    <div className="flex items-center justify-between mb-1.5">
                                      <div className="flex items-center gap-2">
                                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                                          {comment.user_name}
                                        </span>
                                        {comment.tag === 'PILNE' && (
                                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border border-red-200 dark:border-red-800/50 uppercase tracking-wider">
                                            PILNE
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                                        {new Date(comment.created_at || comment.createdAt).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })}
                                      </span>
                                    </div>
                                    <p className="text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed mb-2">
                                      {renderCommentText(comment.comment)}
                                    </p>

                                    <div className="flex flex-wrap items-center justify-between mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800 gap-y-2 gap-x-4">
                                      <div className="flex items-center gap-2">
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${comment.status === 'Zrobione' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' :
                                          comment.status === 'W toku' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' :
                                            'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                                          }`}>
                                          {comment.status || 'Do zrobienia'}
                                        </span>

                                        {canChangeStatus && (
                                          <select
                                            value={comment.status || 'Do zrobienia'}
                                            onChange={(e) => { if(!isLocked) handleChangeCommentStatus(comment.id, e.target.value) }}
                                            disabled={isLocked}
                                            title={isLocked ? "Zablokowane" : ""}
                                            className={`text-[10px] bg-transparent dark:bg-neutral-800 border rounded px-1 py-0.5 outline-none ${isLocked ? 'border-neutral-200 dark:border-neutral-700 text-neutral-400 cursor-not-allowed' : 'border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300'}`}
                                          >
                                            <option value="Do zrobienia">Do zrobienia</option>
                                            <option value="W toku">W toku</option>
                                            <option value="Zrobione">Zrobione</option>
                                          </select>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-2">
                                        <button
                                          onClick={() => { if(!isLocked) { setActiveReplyId(activeReplyId === comment.id ? null : comment.id); if (activeReplyId !== comment.id) setReplyText(''); } }}
                                          disabled={isLocked}
                                          title={isLocked ? "Zablokowane" : ""}
                                          className={`text-[10px] font-medium transition-colors ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'text-neutral-500 hover:text-blue-500'}`}
                                        >
                                          {isLocked ? <Lock size={10} className="inline mr-1" /> : null}Odpowiedz
                                        </button>
                                        {(isOwner || isCommentAuthor) && (
                                          <button
                                            onClick={() => { if(!isLocked) setShowCommentDeleteModal(comment.id) }}
                                            disabled={isLocked}
                                            title={isLocked ? "Zablokowane" : "Usuń"}
                                            className={`text-xs font-medium ml-2 ${isLocked ? 'text-red-300 cursor-not-allowed dark:text-red-900/30' : 'text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300'}`}
                                          >
                                            {isLocked ? <Lock size={10} className="inline mr-1" /> : null}Usuń
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {activeReplyId === comment.id && (
                                      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-700">
                                        <MentionTextarea
                                          value={replyText}
                                          onChange={(e) => setReplyText(e.target.value)}
                                          placeholder={isLocked ? "Tryb konserwacji" : "Napisz odpowiedź..."}
                                          disabled={isLocked}
                                          className={`w-full border rounded p-2 text-xs outline-none resize-none min-h-[50px] mb-2 ${isLocked ? 'bg-neutral-200 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700 text-neutral-500 cursor-not-allowed' : 'bg-neutral-50 dark:bg-[#181818] border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white focus:border-blue-500'}`}
                                          users={users}
                                        />
                                        <div className="flex justify-end gap-2">
                                          <button type="button" onClick={() => setActiveReplyId(null)} className="text-[10px] text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 px-2 py-1">Anuluj</button>
                                          <button
                                            type="button"
                                            onClick={() => { if(!isLocked) handleAddReply(comment.id) }}
                                            disabled={!replyText.trim() || replyLoading || isLocked}
                                            className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white'}`}
                                          >
                                            Wyślij
                                          </button>
                                        </div>
                                      </div>
                                    )}

                                    {comment.replies && comment.replies.length > 0 && (
                                      <div className="mt-2 space-y-2">
                                        {comment.replies.map(reply => (
                                          <div key={reply.id} className="p-2 rounded text-xs border transition-colors bg-neutral-50 dark:bg-[#202020] border-neutral-200 dark:border-neutral-700 ml-4 border-l-2 border-l-blue-400">
                                            <div className="flex items-center justify-between mb-1">
                                              <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                                                {reply.user_name}
                                              </span>
                                              <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                                                {new Date(reply.created_at || reply.createdAt).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })}
                                              </span>
                                            </div>
                                            <p className="text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed mb-1">
                                              {renderCommentText(reply.comment)}
                                            </p>
                                            <div className="flex items-center justify-between mt-1 pt-1 border-t border-neutral-200 dark:border-neutral-700/50">
                                              <button
                                                onClick={() => { if(!isLocked) { setActiveReplyId(activeReplyId === reply.id ? null : reply.id); if (activeReplyId !== reply.id) setReplyText(`@${reply.user_name.replace(/\\s+/g, '')} `); } }}
                                                disabled={isLocked}
                                                className={`text-[10px] font-medium transition-colors ${isLocked ? 'text-neutral-400 cursor-not-allowed' : 'text-neutral-500 hover:text-blue-500'}`}
                                              >
                                                Odpowiedz
                                              </button>
                                              {(isOwner || currentUserId === Number(reply.user_id)) && (
                                                <button
                                                  onClick={() => setShowCommentDeleteModal(reply.id)}
                                                  className={`text-xs font-medium ${isLocked ? 'text-red-300 cursor-not-allowed dark:text-red-900/30' : 'text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300'}`}
                                                >
                                                  Usuń
                                                </button>
                                              )}
                                            </div>
                                            {activeReplyId === reply.id && (
                                              <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-700/50">
                                                <MentionTextarea
                                                  value={replyText}
                                                  onChange={(e) => setReplyText(e.target.value)}
                                                  placeholder={isLocked ? "Tryb konserwacji" : "Napisz odpowiedź..."}
                                                  disabled={isLocked}
                                                  className={`w-full border rounded p-2 text-xs outline-none resize-none min-h-[40px] mb-2 ${isLocked ? 'bg-neutral-200 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700 text-neutral-500 cursor-not-allowed' : 'bg-white dark:bg-[#181818] border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-white focus:border-blue-500'}`}
                                                  users={users}
                                                />
                                                <div className="flex justify-end gap-2">
                                                  <button type="button" onClick={() => setActiveReplyId(null)} className="text-[10px] text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 px-2 py-1">Anuluj</button>
                                                  <button
                                                    type="button"
                                                    onClick={() => { if(!isLocked) handleAddReply(comment.id) }}
                                                    disabled={!replyText.trim() || replyLoading || isLocked}
                                                    className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors ${isLocked ? 'bg-neutral-300 text-neutral-500 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500' : 'bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white'}`}
                                                  >
                                                    Wyślij
                                                  </button>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col min-h-0">
                        <div className="flex-1 overflow-y-auto space-y-2.5 custom-scrollbar pr-1 max-h-[400px]">
                          {docData?.logs?.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(log => {
                            const isReject = log.action.toLowerCase().includes('odrzucon') || log.description?.toLowerCase().includes('odrzucon');
                            const isStatus = log.action === 'Status' || log.action.includes('Zmieniono status');

                            return (
                              <div
                                key={log.id}
                                className={`p-2.5 rounded text-xs border transition-colors ${isReject
                                  ? 'bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900/50 text-red-900 dark:text-red-200'
                                  : isStatus
                                    ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200'
                                    : 'bg-neutral-100/70 dark:bg-[#181818] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                                  }`}
                              >
                                <div className="flex items-center justify-between mb-1">
                                  <span className={`font-semibold text-[11px] ${isReject ? 'text-red-600 dark:text-red-400' : 'text-neutral-800 dark:text-neutral-200'}`}>
                                    {log.user_name || 'System'}
                                  </span>
                                  <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                                    {new Date(log.createdAt).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })}
                                  </span>
                                </div>
                                <p className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400 mb-0.5">{log.action}</p>
                                <p className="text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                                  {log.description}
                                </p>
                                {log.file_path && (
                                  <div className="mt-2 pt-1.5 border-t border-neutral-200/60 dark:border-neutral-700/60 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 truncate text-[11px] text-blue-600 dark:text-blue-400 font-medium min-w-0">
                                      <FileText size={13} className="shrink-0" />
                                      <span className="truncate" title={log.file_name || log.file_path.split('/').pop()}>
                                        {log.file_name || log.file_path.split('/').pop()}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadLogAttachment(log)}
                                      className="shrink-0 flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 rounded transition-colors cursor-pointer border border-blue-200/50 dark:border-blue-800/50"
                                      title="Pobierz załączony plik z uwagami"
                                    >
                                      <Download size={11} />
                                      Pobierz plik
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                    })()}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PREVIEW MODAL */}
      <AnimatePresence>
        {previewOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-xs">
            <motion.div onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl w-full max-w-7xl h-[96vh] flex flex-col overflow-hidden relative border border-neutral-200 dark:border-neutral-700"
            >
              {/* Header */}
              <div className="bg-neutral-100 dark:bg-[#1e1e1e] text-neutral-900 dark:text-white px-5 py-3 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-700 select-none">
                <div className="flex items-center gap-3">
                  <FileText className="text-blue-500" size={18} />
                  <span className="font-semibold text-sm truncate max-w-md">{(docData && getDocDisplay(docData).title) || 'Podgląd dokumentu'}</span>
                  <span className="text-xs text-neutral-600 dark:text-neutral-400 bg-neutral-200 dark:bg-neutral-800 px-2 py-0.5 rounded border border-neutral-300 dark:border-neutral-700">
                    {docData?.document_number || ''}
                  </span>

                  {/* Mode toggle for DOCX */}
                  {isDocxPreview && (
                    <div className="flex items-center bg-neutral-200 dark:bg-neutral-800 rounded p-0.5 text-xs ml-2">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('word')}
                        className={`px-2.5 py-1 rounded font-medium transition-colors ${previewMode === 'word' ? 'bg-white dark:bg-neutral-700 text-blue-600 dark:text-white shadow-xs' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
                      >
                        Word 1:1
                      </button>
                      <button
                        type="button"
                        onClick={() => loadFastHtmlPreview()}
                        className={`px-2.5 py-1 rounded font-medium transition-colors ${previewMode === 'html' ? 'bg-white dark:bg-neutral-700 text-blue-600 dark:text-white shadow-xs' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
                      >
                        Szybki podgląd (HTML)
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleDownload()}
                    className="p-1.5 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-neutral-800 dark:text-white rounded transition-colors"
                    title="Pobierz plik"
                  >
                    <Download size={16} />
                  </button>
                  <button
                    onClick={() => { setPreviewOpen(false); setIsDocxPreview(false); setPreviewUrl(null); setPreviewContent(null); }}
                    className="p-1.5 bg-red-600 hover:bg-red-500 text-white rounded transition-colors"
                    title="Zamknij podgląd"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Viewer Content */}
              <div className="relative flex-1 w-full h-full overflow-auto flex items-start justify-center p-4 bg-neutral-200/80 dark:bg-[#4a4d50]">
                {/* Loading overlay */}
                {previewLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-neutral-200/90 dark:bg-[#4a4d50]/90 z-10 gap-3">
                    <RefreshCw className="animate-spin text-blue-500" size={28} />
                    <p className="text-sm font-medium text-neutral-800 dark:text-white">Renderowanie podglądu...</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">To może potrwać dłuższą chwilę przy większych plikach.</p>
                  </div>
                )}

                {/* DOCX container - always mounted so ref is available */}
                <div
                  ref={docxContainerRef}
                  className={`docx-render-container w-full flex flex-col items-center py-4 ${isDocxPreview && previewMode === 'word' ? '' : 'hidden'}`}
                />

                {!previewLoading && (!isDocxPreview || previewMode === 'html') && previewContent ? (
                  <div className="bg-white p-8 shadow-md rounded max-w-full overflow-auto text-black border border-neutral-200" dangerouslySetInnerHTML={{ __html: previewContent }} />
                ) : !previewLoading && !isDocxPreview && previewUrl ? (
                  <iframe src={previewUrl} className="w-full h-full border-0 bg-white shadow-md rounded" title="Preview" />
                ) : !previewLoading && (!isDocxPreview || previewMode === 'html') && !previewContent && !previewUrl ? (
                  <p className="text-neutral-500 dark:text-neutral-400 m-auto">Brak podglądu</p>
                ) : null}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* REJECT MODAL */}
      <AnimatePresence>
        {showRejectModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#242424] rounded-lg shadow-2xl p-6 w-full max-w-md border border-neutral-200 dark:border-neutral-700"
            >
              <h2 className="text-lg font-semibold text-red-600 dark:text-red-500 mb-4">Odrzuć dokument</h2>
              <form onSubmit={handleRejectSubmit}>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">Powód odrzucenia / Komentarz (wymagane)</label>
                  <textarea
                    required
                    value={rejectComment}
                    onChange={(e) => setRejectComment(e.target.value)}
                    className="w-full bg-neutral-50 dark:bg-[#1e1e1e] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white rounded p-3 text-sm focus:border-red-500 outline-none min-h-[100px]"
                    placeholder="Wpisz powód odrzucenia lub uwagi..."
                  />
                </div>
                <div className="mb-6">
                  <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">Załącz plik z uwagami (opcjonalnie)</label>
                  <div
                    onClick={() => rejectFileInputRef.current?.click()}
                    className="border border-dashed border-neutral-300 dark:border-neutral-600 hover:border-red-500 rounded p-4 text-center cursor-pointer bg-neutral-50 dark:bg-[#1e1e1e] transition-colors"
                  >
                    <Upload size={20} className="mx-auto text-neutral-400 dark:text-neutral-500 mb-1" />
                    <input
                      type="file"
                      ref={rejectFileInputRef}
                      className="hidden"
                      onChange={async (e) => {
                        const nextFile = e.target.files?.[0];
                        if (!nextFile) return;
                        if (rejectFile) {
                          const confirmed = await confirmSingleFileReplace({
                            existingFile: rejectFile,
                            newFile: nextFile,
                            fieldLabel: 'Załącznik z uwagami do odrzucenia'
                          });
                          if (!confirmed) {
                            e.target.value = '';
                            return;
                          }
                        }
                        setRejectFile(nextFile);
                        e.target.value = '';
                      }}
                    />
                    {rejectFile ? (
                      <p className="text-sm text-red-500 mt-1 font-semibold break-all">{rejectFile.name}</p>
                    ) : (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">Kliknij, aby wybrać plik</p>
                    )}
                  </div>
                </div>
                <div className="flex justify-end gap-3">
                  <button type="button" onClick={() => setShowRejectModal(false)} className="px-4 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors">Anuluj</button>
                  <button type="submit" disabled={loading} className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-sm font-semibold rounded shadow-sm transition-colors disabled:opacity-50">Odrzuć dokument</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* RESUBMIT REJECTED DOCUMENT GUARD MODAL */}
      <AnimatePresence>
        {showResubmitRejectedModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowResubmitRejectedModal(false)}>
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              className="bg-white dark:bg-[#242424] rounded-xl shadow-2xl p-6 w-full max-w-lg border border-neutral-200 dark:border-neutral-700"
            >
              <div className="flex items-start gap-3.5 mb-4">
                <div className="p-2.5 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 shrink-0">
                  <AlertTriangle size={22} />
                </div>
                <div className="flex-1">
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                    Ponowne wysłanie odrzuconego dokumentu
                  </h2>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">
                    Ten dokument (<span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">{docData?.document_number || docData?.title}</span>) został wcześniej <span className="font-semibold text-red-600 dark:text-red-400">odrzucony</span>, a od czasu odrzucenia nie wgrano nowego (poprawionego) pliku.
                  </p>
                </div>
              </div>

              <div className="mb-5">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2">
                  Opcja 1: Wgraj poprawiony plik i wyślij do weryfikacji (zalecane)
                </label>
                <div
                  onClick={() => resubmitFileInputRef.current?.click()}
                  className="border-2 border-dashed border-neutral-300 dark:border-neutral-600 hover:border-blue-500 dark:hover:border-blue-400 rounded-lg p-4 text-center cursor-pointer bg-neutral-50 dark:bg-[#1a1a1a] transition-colors"
                >
                  <Upload size={20} className="mx-auto text-blue-500 mb-1" />
                  <input
                    type="file"
                    ref={resubmitFileInputRef}
                    className="hidden"
                    onChange={async (e) => {
                      const nextFile = e.target.files?.[0];
                      if (!nextFile) return;
                      if (resubmitFile) {
                        const confirmed = await confirmSingleFileReplace({
                          existingFile: resubmitFile,
                          newFile: nextFile,
                          fieldLabel: 'Poprawiony plik dokumentu'
                        });
                        if (!confirmed) {
                          e.target.value = '';
                          return;
                        }
                      }
                      setResubmitFile(nextFile);
                      e.target.value = '';
                    }}
                  />
                  {resubmitFile ? (
                    <p className="text-xs text-blue-600 dark:text-blue-400 mt-1 font-semibold break-all">{resubmitFile.name}</p>
                  ) : (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Kliknij, aby wybrać poprawiony plik z dysku</p>
                  )}
                </div>

                {resubmitFile && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleUploadAndResubmit}
                    className="mt-3 w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload size={14} /> Wgraj nowy plik i przekaż do weryfikacji
                  </button>
                )}
              </div>

              <div className="border-t border-neutral-200 dark:border-neutral-700 pt-4">
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mb-3">
                  Opcja 2: Czy na pewno chcesz wysłać ponownie <span className="font-semibold text-neutral-900 dark:text-white">ten sam odrzucony plik</span> pod weryfikację bez wgrywania nowej wersji?
                </p>
                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => { setShowResubmitRejectedModal(false); setResubmitFile(null); }}
                    className="px-4 py-2 text-xs font-semibold text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer"
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleConfirmSameFileResubmit}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Send size={13} /> Tak, wyślij ponownie ten sam plik
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <GlobalDeleteConfirmationModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteDocument}
        title="Usuwanie dokumentu"
        itemName={docData?.title || "Wybrany dokument"}
        entityType="documents"
        entityId={documentId}
      />

      <GlobalDeleteConfirmationModal
        isOpen={showCommentDeleteModal !== null}
        onClose={() => setShowCommentDeleteModal(null)}
        onConfirm={handleDeleteComment}
        title="Usuwanie komentarza"
        itemName="Wybrany komentarz"
        entityType="document-comments"
        entityId={showCommentDeleteModal}
      />

      {/* Modal wyszukiwania i łączenia relacji dokumentów (nadrzędne i podrzędne) */}
      <DocumentRelationModal
        isOpen={relationModalState.isOpen}
        onClose={() => setRelationModalState({ isOpen: false, mode: 'child' })}
        mode={relationModalState.mode}
        currentDoc={docData || { id: documentId, document_number: formData.document_number, title: formData.title, parent_document_id: formData.parent_document_id }}
        allDocs={allDocs}
        alreadyLinkedParentIds={(parentDocs || []).map(p => p.id)}
        alreadyLinkedChildIds={(childDocs || []).map(c => c.id)}
        currentParentId={parentDocs[0]?.id || formData.parent_document_id || docData?.parent_document_id}
        onSelectParent={handleSelectParent}
        onLinkParent={handleAddParent}
        onLinkChild={handleAddChild}
      />
    </>
  );
};

export default DocumentModal;
