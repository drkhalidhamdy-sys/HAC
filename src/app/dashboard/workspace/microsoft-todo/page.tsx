'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Edit3,
  FolderPlus,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

interface MsTaskList {
  id: string;
  title: string;
  wellknownListName?: string;
}

interface MsTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'notStarted' | 'completed';
  importance: 'low' | 'normal' | 'high';
  due?: string;
}

interface WorkspaceSyncCandidate {
  key: string;
  title: string;
  notes: string;
  due?: string;
  sourceLabel: string;
  alreadySynced: boolean;
}

interface PendingConfirmAction {
  title: string;
  description: string;
  itemsPreview?: string[];
  confirmLabel: string;
  destructive?: boolean;
  run: () => Promise<void>;
}

function MicrosoftLogo({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 21 21"
      className={className}
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}

function formatDueDate(iso?: string): string {
  if (!iso) return '';
  try {
    const dt = new Date(`${iso.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function WorkspaceMicrosoftTodoPage() {
  const [checkingStatus, setCheckingStatus] = useState<boolean>(true);
  const [configured, setConfigured] = useState<boolean>(true);
  const [connected, setConnected] = useState<boolean>(false);
  const [account, setAccount] = useState<{ name: string; email: string } | null>(
    null
  );
  const [connecting, setConnecting] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState<boolean>(false);
  const [callbackDisplayUri, setCallbackDisplayUri] = useState<string>('');

  // Live Microsoft To Do state
  const [lists, setLists] = useState<MsTaskList[]>([]);
  const [selectedListId, setSelectedListId] = useState<string>('');
  const [tasks, setTasks] = useState<MsTaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Quick add task
  const [newTitle, setNewTitle] = useState<string>('');
  const [newNotes, setNewNotes] = useState<string>('');
  const [newDue, setNewDue] = useState<string>('');
  const [newImportance, setNewImportance] = useState<'normal' | 'high'>('normal');

  // Create new list
  const [showNewListForm, setShowNewListForm] = useState<boolean>(false);
  const [newListName, setNewListName] = useState<string>('');

  // Edit task modal
  const [editingTask, setEditingTask] = useState<{
    id: string;
    title: string;
    notes: string;
    due: string;
    importance: 'low' | 'normal' | 'high';
  } | null>(null);

  // Sync from My Workspace modal
  const [syncModalOpen, setSyncModalOpen] = useState<boolean>(false);
  const [loadingWorkspaceTasks, setLoadingWorkspaceTasks] =
    useState<boolean>(false);
  const [syncCandidates, setSyncCandidates] = useState<WorkspaceSyncCandidate[]>(
    []
  );
  const [selectedSyncKeys, setSelectedSyncKeys] = useState<Set<string>>(
    new Set()
  );

  // Explicit confirmation modal for destructive/mutating operations
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingConfirmAction | null>(null);

  // OAuth popup tracking refs
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setCallbackDisplayUri(
        `${window.location.origin}/auth/microsoft/callback`
      );
    }
  }, []);

  const handleUnauthorized = useCallback((message?: string) => {
    setConnected(false);
    setAccount(null);
    setLists([]);
    setTasks([]);
    setSelectedListId('');
    setAuthNotice(
      message ||
        'انتهت جلسة Microsoft To Do، يرجى إعادة ربط حساب Microsoft للمتابعة.'
    );
  }, []);

  const loadMicrosoftTasks = useCallback(
    async (listId?: string) => {
      setLoadingTasks(true);
      setFeedback(null);
      try {
        const qs = listId ? `?listId=${encodeURIComponent(listId)}` : '';
        const res = await fetch(`/api/workspace/microsoft-todo${qs}`, {
          credentials: 'include',
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          handleUnauthorized(data?.error);
          return;
        }
        if (!res.ok) {
          setFeedback({
            type: 'error',
            text: data?.error || 'تعذر تحميل المهام من Microsoft To Do',
          });
          return;
        }
        setLists(Array.isArray(data?.lists) ? data.lists : []);
        setSelectedListId(data?.selectedListId || '');
        setTasks(Array.isArray(data?.tasks) ? data.tasks : []);
        if (data?.account) {
          setAccount(data.account);
        }
      } catch {
        setFeedback({
          type: 'error',
          text: 'تعذر الاتصال بخدمة Microsoft To Do حالياً',
        });
      } finally {
        setLoadingTasks(false);
      }
    },
    [handleUnauthorized]
  );

  const checkStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const res = await fetch('/api/workspace/microsoft-todo/status', {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      setConfigured(Boolean(data?.configured));
      if (data?.connected) {
        setConnected(true);
        setAccount(data?.account || null);
        await loadMicrosoftTasks();
      } else {
        setConnected(false);
        setAccount(null);
      }
    } catch {
      setConnected(false);
    } finally {
      setCheckingStatus(false);
    }
  }, [loadMicrosoftTasks]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  // Listen for exact same-origin OAuth popup completion
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'MS_OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthNotice(null);
        setConnected(true);
        void loadMicrosoftTasks();
      } else if (event.data?.type === 'MS_OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthNotice(
          event.data?.error || 'تعذر إتمام الربط مع حساب Microsoft.'
        );
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [loadMicrosoftTasks, stopPolling]);

  const handleConnectMicrosoft = async () => {
    setAuthNotice(null);
    setFeedback(null);
    setConnecting(true);

    try {
      const response = await fetch('/api/workspace/microsoft-todo/auth-url', {
        credentials: 'include',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.url) {
        setConnecting(false);
        if (data?.configured === false) setConfigured(false);
        setAuthNotice(
          data?.error ||
            'تعذر بدء الربط مع Microsoft. تأكد من إعداد MICROSOFT_CLIENT_ID و MICROSOFT_CLIENT_SECRET.'
        );
        return;
      }

      // Open provider authorization URL directly (never a container route)
      const popup = window.open(
        data.url,
        'ms_todo_oauth_popup',
        'width=600,height=700'
      );
      if (!popup) {
        setConnecting(false);
        setAuthNotice(
          'المتصفح منع النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم المحاولة مجدداً.'
        );
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        // Re-check status in case Microsoft COOP severed window.opener
        try {
          const statusRes = await fetch(
            '/api/workspace/microsoft-todo/status',
            { credentials: 'include' }
          );
          if (statusRes.ok) {
            const st = await statusRes.json().catch(() => ({}));
            if (st?.connected) {
              setConnected(true);
              setAccount(st?.account || null);
              setAuthNotice(null);
              void loadMicrosoftTasks();
            }
          }
        } catch {
          // Ignore transient status poll error
        }
      }, 500);
    } catch {
      setConnecting(false);
      setAuthNotice('تعذر الاتصال بالخادم لبدء الربط مع Microsoft.');
    }
  };

  const handleDisconnect = async () => {
    setBusyAction(true);
    try {
      await fetch('/api/workspace/microsoft-todo/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Clear local UI state regardless
    } finally {
      setBusyAction(false);
      setConnected(false);
      setAccount(null);
      setLists([]);
      setTasks([]);
      setSelectedListId('');
      setAuthNotice(null);
    }
  };

  const handleCopyCallback = async () => {
    if (!callbackDisplayUri) return;
    try {
      await navigator.clipboard.writeText(callbackDisplayUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/workspace/microsoft-todo', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_list',
          title: newListName.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        handleUnauthorized(data?.error);
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر إنشاء القائمة الجديدة',
        });
        return;
      }
      const createdId = data?.list?.id || '';
      setNewListName('');
      setShowNewListForm(false);
      setFeedback({
        type: 'success',
        text: 'تم إنشاء القائمة الجديدة في Microsoft To Do',
      });
      await loadMicrosoftTasks(createdId || selectedListId);
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء إنشاء القائمة' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedListId || !newTitle.trim()) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/workspace/microsoft-todo', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_task',
          listId: selectedListId,
          title: newTitle.trim(),
          notes: newNotes.trim(),
          due: newDue.trim(),
          importance: newImportance,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        handleUnauthorized(data?.error);
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر إضافة المهمة في Microsoft To Do',
        });
        return;
      }
      setNewTitle('');
      setNewNotes('');
      setNewDue('');
      setNewImportance('normal');
      setFeedback({
        type: 'success',
        text: 'تمت إضافة المهمة إلى Microsoft To Do',
      });
      await loadMicrosoftTasks(selectedListId);
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء إضافة المهمة' });
    } finally {
      setBusyAction(false);
    }
  };

  const requestToggleTask = (task: MsTaskItem) => {
    const nextStatus = task.status === 'completed' ? 'notStarted' : 'completed';
    setPendingConfirm({
      title:
        nextStatus === 'completed'
          ? 'تأكيد إتمام المهمة في Microsoft To Do'
          : 'إعادة فتح المهمة في Microsoft To Do',
      description:
        nextStatus === 'completed'
          ? `سيتم تحديد المهمة «${task.title}» كمكتملة في حسابك على Microsoft To Do.`
          : `سيتم إعادة فتح المهمة «${task.title}» إلى قيد التنفيذ في Microsoft To Do.`,
      confirmLabel: nextStatus === 'completed' ? 'تأكيد الإتمام' : 'إعادة الفتح',
      run: async () => {
        const res = await fetch('/api/workspace/microsoft-todo', {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            listId: selectedListId,
            taskId: task.id,
            status: nextStatus,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          handleUnauthorized(data?.error);
          return;
        }
        if (!res.ok) {
          setFeedback({
            type: 'error',
            text: data?.error || 'تعذر تحديث حالة المهمة',
          });
          return;
        }
        setFeedback({
          type: 'success',
          text:
            nextStatus === 'completed'
              ? 'تم تحديد المهمة كمكتملة في Microsoft To Do'
              : 'تمت إعادة فتح المهمة في Microsoft To Do',
        });
        await loadMicrosoftTasks(selectedListId);
      },
    });
  };

  const requestSaveEditTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask || !editingTask.title.trim()) return;
    const target = { ...editingTask };
    setEditingTask(null);
    setPendingConfirm({
      title: 'تأكيد تعديل المهمة في Microsoft To Do',
      description: `سيتم حفظ التعديلات على المهمة «${target.title}» في حسابك على Microsoft To Do.`,
      confirmLabel: 'حفظ التعديل',
      run: async () => {
        const res = await fetch('/api/workspace/microsoft-todo', {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            listId: selectedListId,
            taskId: target.id,
            title: target.title.trim(),
            notes: target.notes.trim(),
            due: target.due.trim(),
            importance: target.importance,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          handleUnauthorized(data?.error);
          return;
        }
        if (!res.ok) {
          setFeedback({
            type: 'error',
            text: data?.error || 'تعذر حفظ تعديل المهمة',
          });
          return;
        }
        setFeedback({
          type: 'success',
          text: 'تم تحديث المهمة في Microsoft To Do',
        });
        await loadMicrosoftTasks(selectedListId);
      },
    });
  };

  const requestDeleteTask = (task: MsTaskItem) => {
    setPendingConfirm({
      title: 'تأكيد حذف المهمة من Microsoft To Do',
      description: `هل أنت متأكد من حذف المهمة «${task.title}» نهائياً من Microsoft To Do؟ لا يمكن التراجع عن الحذف.`,
      confirmLabel: 'حذف المهمة',
      destructive: true,
      run: async () => {
        const res = await fetch(
          `/api/workspace/microsoft-todo?listId=${encodeURIComponent(
            selectedListId
          )}&taskId=${encodeURIComponent(task.id)}`,
          {
            method: 'DELETE',
            credentials: 'include',
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          handleUnauthorized(data?.error);
          return;
        }
        if (!res.ok) {
          setFeedback({
            type: 'error',
            text: data?.error || 'تعذر حذف المهمة',
          });
          return;
        }
        setFeedback({
          type: 'success',
          text: 'تم حذف المهمة من Microsoft To Do',
        });
        await loadMicrosoftTasks(selectedListId);
      },
    });
  };

  const openSyncFromWorkspace = async () => {
    setSyncModalOpen(true);
    setLoadingWorkspaceTasks(true);
    setSyncCandidates([]);
    setSelectedSyncKeys(new Set());
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/workspace/job-duties', { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر جلب مهام مساحتي للمزامنة',
        });
        return;
      }

      const existingTitles = new Set(
        tasks.map((t) => (t.title || '').trim().toLowerCase())
      );
      const candidates: WorkspaceSyncCandidate[] = [];

      const duties = Array.isArray(data?.assignedDuties)
        ? data.assignedDuties
        : [];
      for (const d of duties) {
        if (d.done) continue;
        const cleanTitle = String(d.title || '').trim();
        if (!cleanTitle) continue;
        candidates.push({
          key: `duty:${d.periodKey}`,
          title: cleanTitle,
          notes: d.details
            ? `${d.details}\n— من المهام الوظيفية (${d.jobTitle || ''})`
            : `مهمة وظيفية من مساحتي (${d.jobTitle || ''})`,
          sourceLabel: 'مهمة وظيفية',
          alreadySynced: existingTitles.has(cleanTitle.toLowerCase()),
        });
      }

      const specials = Array.isArray(data?.assignedSpecialTasks)
        ? data.assignedSpecialTasks
        : [];
      for (const s of specials) {
        if (s.status === 'COMPLETED' || s.status === 'CANCELLED') continue;
        const cleanTitle = String(s.title || '').trim();
        if (!cleanTitle) continue;
        candidates.push({
          key: `special:${s.id}`,
          title: cleanTitle,
          notes: s.description
            ? `${s.description}\n— مهمة يومية خاصة من مساحتي`
            : 'مهمة يومية خاصة من مساحتي',
          due: s.taskDate || undefined,
          sourceLabel: 'مهمة يومية خاصة',
          alreadySynced: existingTitles.has(cleanTitle.toLowerCase()),
        });
      }

      const personals = Array.isArray(data?.personalTasks)
        ? data.personalTasks
        : [];
      for (const p of personals) {
        if (p.done) continue;
        const cleanTitle = String(p.title || '').trim();
        if (!cleanTitle) continue;
        candidates.push({
          key: `personal:${p.id}`,
          title: cleanTitle,
          notes: 'مهمة شخصية من مساحتي',
          sourceLabel: 'مهمة شخصية',
          alreadySynced: existingTitles.has(cleanTitle.toLowerCase()),
        });
      }

      setSyncCandidates(candidates);
      setSelectedSyncKeys(
        new Set(candidates.filter((c) => !c.alreadySynced).map((c) => c.key))
      );
    } catch {
      setFeedback({ type: 'error', text: 'تعذر تحميل مهام مساحتي' });
    } finally {
      setLoadingWorkspaceTasks(false);
    }
  };

  const requestBulkSync = () => {
    const chosen = syncCandidates.filter((c) => selectedSyncKeys.has(c.key));
    if (chosen.length === 0 || !selectedListId) return;

    const activeListTitle =
      lists.find((l) => l.id === selectedListId)?.title || 'القائمة الحالية';

    setSyncModalOpen(false);
    setPendingConfirm({
      title: `تأكيد إرسال ${chosen.length} مهمة إلى Microsoft To Do`,
      description: `سيتم إضافة المهام التالية إلى قائمة «${activeListTitle}» في حسابك على Microsoft To Do:`,
      itemsPreview: chosen.map((c) => c.title),
      confirmLabel: `إرسال (${chosen.length})`,
      run: async () => {
        const res = await fetch('/api/workspace/microsoft-todo', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'bulk_sync',
            listId: selectedListId,
            tasks: chosen.map((c) => ({
              title: c.title,
              notes: c.notes,
              due: c.due,
            })),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          handleUnauthorized(data?.error);
          return;
        }
        if (!res.ok) {
          setFeedback({
            type: 'error',
            text: data?.error || 'تعذر مزامنة المهام مع Microsoft To Do',
          });
          return;
        }
        setFeedback({
          type: 'success',
          text: `تمت مزامنة ${data?.createdCount ?? chosen.length} مهمة إلى Microsoft To Do بنجاح`,
        });
        await loadMicrosoftTasks(selectedListId);
      },
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setBusyAction(true);
    setFeedback(null);
    try {
      await action.run();
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء تنفيذ العملية' });
    } finally {
      setBusyAction(false);
    }
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter === 'active' && t.status === 'completed') return false;
      if (statusFilter === 'completed' && t.status !== 'completed') return false;
      if (!q) return true;
      return (
        (t.title || '').toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q)
      );
    });
  }, [tasks, statusFilter, searchQuery]);

  const activeCount = tasks.filter((t) => t.status !== 'completed').length;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;

  // 1. Checking connection state
  if (checkingStatus) {
    return (
      <div
        className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] flex items-center justify-center"
        dir="rtl"
      >
        <div className="bg-white rounded-2xl border border-slate-200 px-8 py-10 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#0284c7] mx-auto" />
          <div className="text-sm font-bold text-slate-700">
            جاري التحقق من حالة الربط مع Microsoft To Do...
          </div>
        </div>
      </div>
    );
  }

  // 2. Signed-out / Connect Gate
  if (!connected) {
    return (
      <div
        className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6"
        dir="rtl"
      >
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/dashboard/workspace"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0284c7] transition whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4" />
            العودة إلى مساحتي
          </Link>
        </div>

        <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-sky-50 text-[#0284c7] flex items-center justify-center mx-auto">
            <ListChecks className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-black text-slate-900">
              ربط Microsoft To Do مع مساحتي
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              اربط حسابك في Microsoft (الشخصي أو Microsoft 365) لعرض قوائم مهامك الحقيقية، إضافة وتعديل المهام، ومزامنة مهام مساحتي مباشرة إلى تطبيق Microsoft To Do على هاتفك والكمبيوتر.
            </p>
          </div>

          <div className="text-xs text-slate-500 flex flex-wrap items-center justify-center gap-2 pt-1">
            <span>قوائم Microsoft To Do</span>
            <span aria-hidden="true">·</span>
            <span>مزامنة مهام مساحتي</span>
            <span aria-hidden="true">·</span>
            <span>حسابات Outlook و Microsoft 365</span>
          </div>

          {authNotice && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-bold text-amber-800 flex items-center justify-center gap-2 text-right">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{authNotice}</span>
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={handleConnectMicrosoft}
              disabled={connecting}
              className="inline-flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 shadow-xs text-sm font-bold transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {connecting ? (
                <Loader2 className="w-5 h-5 animate-spin text-[#0284c7]" />
              ) : (
                <MicrosoftLogo className="w-5 h-5 shrink-0" />
              )}
              <span>
                {connecting
                  ? 'جاري الربط مع Microsoft...'
                  : 'تسجيل الدخول والربط مع Microsoft To Do'}
              </span>
            </button>
          </div>

          {!configured && (
            <div className="mt-4 pt-5 border-t border-slate-100 text-right space-y-3">
              <div className="text-xs font-black text-slate-900">
                خطوات تفعيل الربط مرة واحدة (Microsoft Azure / Entra ID)
              </div>
              <ol className="text-xs text-slate-600 space-y-2 list-decimal pr-4 leading-relaxed">
                <li>
                  افتح بوابة{' '}
                  <span className="font-mono font-bold text-slate-800" dir="ltr">
                    portal.azure.com
                  </span>{' '}
                  ← <strong>App registrations</strong> ←{' '}
                  <strong>New registration</strong> (اختر الحسابات الشخصية والتنظيمية).
                </li>
                <li>
                  أضف رابط العودة (Redirect URI من نوع Web) التالي في إعدادات التطبيق:
                </li>
              </ol>

              {callbackDisplayUri && (
                <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                  <code
                    className="text-xs font-mono text-slate-800 truncate"
                    dir="ltr"
                  >
                    {callbackDisplayUri}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCallback}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedUri ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        تم النسخ
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        نسخ
                      </>
                    )}
                  </button>
                </div>
              )}

              <p className="text-xs text-slate-600 leading-relaxed">
                3. أنشئ مفتاحاً سرياً من <strong>Certificates &amp; secrets</strong>، ثم أضف المتغيرين{' '}
                <code className="font-mono font-bold text-slate-800" dir="ltr">
                  MICROSOFT_CLIENT_ID
                </code>{' '}
                و{' '}
                <code className="font-mono font-bold text-slate-800" dir="ltr">
                  MICROSOFT_CLIENT_SECRET
                </code>{' '}
                في إعدادات البيئة، وبعدها اضغط زر الربط أعلاه.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 3. Connected Live Microsoft To Do Workspace
  return (
    <div
      className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6"
      dir="rtl"
    >
      {/* Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Link
              href="/dashboard/workspace"
              className="font-bold text-[#0284c7] hover:underline"
            >
              مساحتي
            </Link>
            <span aria-hidden="true">/</span>
            <span>Microsoft To Do</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <ListChecks className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>مهام Microsoft To Do</span>
          </h1>
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
            {account?.email && (
              <>
                <span className="font-semibold text-slate-700" dir="ltr">
                  {account.email}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>قيد التنفيذ: {activeCount}</span>
            <span aria-hidden="true">·</span>
            <span>مكتملة: {completedCount}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openSyncFromWorkspace}
            disabled={busyAction || !selectedListId}
            className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4" />
            مزامنة مهام مساحتي
          </button>

          <button
            type="button"
            onClick={() => loadMicrosoftTasks(selectedListId)}
            disabled={loadingTasks}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingTasks ? 'animate-spin' : ''}`}
            />
            تحديث
          </button>

          <button
            type="button"
            onClick={handleDisconnect}
            disabled={busyAction}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-rose-300 hover:text-rose-600 text-slate-600 text-xs font-bold transition whitespace-nowrap cursor-pointer"
          >
            فصل الربط
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Task Lists Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {lists.map((list) => {
              const isSelected = list.id === selectedListId;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => {
                    setSelectedListId(list.id);
                    void loadMicrosoftTasks(list.id);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                  }`}
                >
                  {list.title}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowNewListForm((v) => !v)}
            className="text-xs font-bold text-[#0284c7] hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            قائمة جديدة
          </button>
        </div>

        {showNewListForm && (
          <form
            onSubmit={handleCreateList}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100"
          >
            <input
              type="text"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="اسم القائمة الجديدة (مثال: مهام المركز الطبي)..."
              className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#0284c7]"
              required
            />
            <button
              type="submit"
              disabled={busyAction}
              className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              إنشاء القائمة
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewListForm(false);
                setNewListName('');
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
          </form>
        )}
      </div>

      {/* Quick Add Task Form */}
      <form
        onSubmit={handleCreateTask}
        className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
      >
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="أضف مهمة جديدة إلى Microsoft To Do..."
          className="md:col-span-4 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 outline-none focus:border-[#0284c7]"
          required
        />
        <input
          type="text"
          value={newNotes}
          onChange={(e) => setNewNotes(e.target.value)}
          placeholder="ملاحظات إضافية (اختياري)..."
          className="md:col-span-3 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 outline-none focus:border-[#0284c7]"
        />
        <input
          type="date"
          value={newDue}
          onChange={(e) => setNewDue(e.target.value)}
          className="md:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-700 outline-none focus:border-[#0284c7]"
        />
        <button
          type="button"
          onClick={() =>
            setNewImportance((v) => (v === 'high' ? 'normal' : 'high'))
          }
          title="تحديد المهمة كمهمة (أولوية عالية)"
          className={`md:col-span-1 px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
            newImportance === 'high'
              ? 'bg-amber-50 border-amber-300 text-amber-700'
              : 'bg-white border-slate-200 text-slate-500 hover:text-amber-600'
          }`}
        >
          <Star
            className={`w-4 h-4 ${
              newImportance === 'high' ? 'fill-amber-500 text-amber-500' : ''
            }`}
          />
        </button>
        <button
          type="submit"
          disabled={busyAction || !newTitle.trim() || !selectedListId}
          className="md:col-span-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          إضافة مهمة
        </button>
      </form>

      {/* Tasks List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'all', label: `الكل (${tasks.length})` },
                { id: 'active', label: `قيد التنفيذ (${activeCount})` },
                { id: 'completed', label: `مكتملة (${completedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث في المهام..."
              className="w-full pr-9 pl-3 py-1.5 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#0284c7]"
            />
          </div>
        </div>

        {loadingTasks ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-12 rounded-xl bg-slate-100 animate-pulse"
              />
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <ListChecks className="w-9 h-9 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              لا توجد مهام في هذه القائمة حالياً
            </div>
            <p className="text-xs text-slate-500">
              يمكنك إضافة مهمة جديدة من الأعلى أو مزامنة مهامك من قسم «مساحتي».
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredTasks.map((task) => {
              const isDone = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/60 transition"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => requestToggleTask(task)}
                      aria-label={isDone ? 'إعادة فتح المهمة' : 'إتمام المهمة'}
                      className="mt-0.5 text-slate-400 hover:text-emerald-600 transition cursor-pointer shrink-0"
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-sm font-bold leading-snug ${
                            isDone
                              ? 'line-through text-slate-400'
                              : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </span>
                        {task.importance === 'high' && (
                          <span className="text-[11px] font-bold text-amber-700">
                            · مهمة
                          </span>
                        )}
                      </div>
                      {task.notes && (
                        <p className="text-xs text-slate-500 whitespace-pre-line leading-relaxed">
                          {task.notes}
                        </p>
                      )}
                      {task.due && (
                        <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>موعد الاستحقاق: {formatDueDate(task.due)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        setEditingTask({
                          id: task.id,
                          title: task.title || '',
                          notes: task.notes || '',
                          due: task.due ? task.due.slice(0, 10) : '',
                          importance: task.importance || 'normal',
                        })
                      }
                      title="تعديل المهمة"
                      className="p-2 rounded-lg text-slate-400 hover:text-[#0284c7] hover:bg-sky-50 transition cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => requestDeleteTask(task)}
                      title="حذف المهمة"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sync from My Workspace Modal */}
      {syncModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSyncModalOpen(false)}
          dir="rtl"
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  مزامنة مهام مساحتي إلى Microsoft To Do
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  اختر المهام غير المكتملة لإرسالها إلى قائمتك المختارة في Microsoft To Do
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {loadingWorkspaceTasks ? (
                <div className="py-10 text-center text-xs font-bold text-slate-400">
                  جاري جلب مهام مساحتي...
                </div>
              ) : syncCandidates.length === 0 ? (
                <div className="py-10 text-center text-xs font-bold text-slate-500">
                  لا توجد مهام قيد التنفيذ في مساحتي حالياً للمزامنة.
                </div>
              ) : (
                syncCandidates.map((item) => {
                  const checked = selectedSyncKeys.has(item.key);
                  return (
                    <label
                      key={item.key}
                      className={`flex items-start gap-3 p-3 rounded-xl border transition cursor-pointer ${
                        checked
                          ? 'bg-sky-50/50 border-[#0284c7]'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setSelectedSyncKeys((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.key)) next.delete(item.key);
                            else next.add(item.key);
                            return next;
                          });
                        }}
                        className="mt-1 accent-[#0284c7]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span>{item.sourceLabel}</span>
                          {item.alreadySynced && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 font-bold">
                                موجودة مسبقاً في القائمة
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-600 tabular-nums">
                المختار: {selectedSyncKeys.size} مهمة
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSyncModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={selectedSyncKeys.size === 0}
                  onClick={requestBulkSync}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  متابعة للمزامنة
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEditingTask(null)}
          dir="rtl"
        >
          <form
            onSubmit={requestSaveEditTask}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">تعديل المهمة</h3>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  عنوان المهمة
                </label>
                <input
                  type="text"
                  value={editingTask.title}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, title: e.target.value })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold outline-none focus:border-[#0284c7]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ملاحظات
                </label>
                <textarea
                  rows={3}
                  value={editingTask.notes}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, notes: e.target.value })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    تاريخ الاستحقاق
                  </label>
                  <input
                    type="date"
                    value={editingTask.due}
                    onChange={(e) =>
                      setEditingTask({ ...editingTask, due: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    الأهمية
                  </label>
                  <select
                    value={editingTask.importance}
                    onChange={(e) =>
                      setEditingTask({
                        ...editingTask,
                        importance: e.target.value as 'low' | 'normal' | 'high',
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="low">منخفضة</option>
                    <option value="normal">عادية</option>
                    <option value="high">مهمة</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
              >
                متابعة الحفظ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit Confirmation Modal */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPendingConfirm(null)}
          dir="rtl"
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-900">
                {pendingConfirm.title}
              </h3>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>{pendingConfirm.description}</p>
              {pendingConfirm.itemsPreview &&
                pendingConfirm.itemsPreview.length > 0 && (
                  <ul className="max-h-40 overflow-y-auto rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-slate-800 font-semibold list-disc pr-5">
                    {pendingConfirm.itemsPreview.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                className={`px-5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${
                  pendingConfirm.destructive
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#0284c7] hover:bg-[#0369a1]'
                }`}
              >
                {pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
