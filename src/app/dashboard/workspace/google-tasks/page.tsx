'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Edit3,
  FolderPlus,
  ListTodo,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearWorkspaceAccessToken,
  connectGoogleTasks,
  getAuthHeaders,
  getWorkspaceAccessToken,
  initGoogleWorkspaceAuth,
} from '@/lib/firebase';

interface GoogleTaskList {
  id: string;
  title: string;
  updated?: string;
}

interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  completed?: string;
  updated?: string;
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

function OfficialGoogleSignInButton({
  onClick,
  loading,
  label = 'تسجيل الدخول والربط مع Google',
}: {
  onClick: () => void;
  loading: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="inline-flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs text-sm font-bold transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
    >
      {loading ? (
        <Loader2 className="w-5 h-5 animate-spin text-[#4285F4]" />
      ) : (
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          className="w-5 h-5 shrink-0"
          aria-hidden="true"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      )}
      <span>{loading ? 'جاري الربط مع Google...' : label}</span>
    </button>
  );
}

function formatDueDate(iso?: string): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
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

export default function WorkspaceGoogleTasksPage() {
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Live Google Tasks state
  const [lists, setLists] = useState<GoogleTaskList[]>([]);
  const [selectedListId, setSelectedListId] = useState<string>('');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Add new task form
  const [newTitle, setNewTitle] = useState<string>('');
  const [newNotes, setNewNotes] = useState<string>('');
  const [newDue, setNewDue] = useState<string>('');

  // Create new list inline
  const [showNewListForm, setShowNewListForm] = useState<boolean>(false);
  const [newListName, setNewListName] = useState<string>('');

  // Edit task modal
  const [editingTask, setEditingTask] = useState<{
    id: string;
    title: string;
    notes: string;
    due: string;
  } | null>(null);

  // Sync from My Workspace drawer/modal
  const [syncModalOpen, setSyncModalOpen] = useState<boolean>(false);
  const [loadingWorkspaceTasks, setLoadingWorkspaceTasks] = useState<boolean>(false);
  const [syncCandidates, setSyncCandidates] = useState<WorkspaceSyncCandidate[]>([]);
  const [selectedSyncKeys, setSelectedSyncKeys] = useState<Set<string>>(new Set());

  // Mandatory explicit confirmation dialog for any mutating/destructive Google Tasks call
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(
    null
  );

  const handleUnauthorized = useCallback((message?: string) => {
    clearWorkspaceAccessToken();
    setAccessToken(null);
    setNeedsAuth(true);
    setAuthNotice(
      message || 'انتهت جلسة Google Tasks، يرجى إعادة ربط حساب Google للمتابعة.'
    );
  }, []);

  const loadGoogleTasks = useCallback(
    async (tokenToUse: string, listId?: string) => {
      setLoadingTasks(true);
      setFeedback(null);
      try {
        const qs = listId ? `?listId=${encodeURIComponent(listId)}` : '';
        const res = await fetch(`/api/workspace/google-tasks${qs}`, {
          headers: { Authorization: `Bearer ${tokenToUse}` },
        });
        const data = await res.json();
        if (res.status === 401) {
          handleUnauthorized(data?.error);
          return;
        }
        if (!res.ok) {
          setFeedback({
            type: 'error',
            text: data?.error || 'تعذر تحميل المهام من Google Tasks',
          });
          return;
        }
        setLists(Array.isArray(data?.lists) ? data.lists : []);
        setSelectedListId(data?.selectedListId || '');
        setTasks(Array.isArray(data?.tasks) ? data.tasks : []);
      } catch {
        setFeedback({
          type: 'error',
          text: 'تعذر الاتصال بخدمة Google Tasks حالياً',
        });
      } finally {
        setLoadingTasks(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    const existingToken = getWorkspaceAccessToken();
    const unsub = initGoogleWorkspaceAuth(
      (signedInUser, token) => {
        setGoogleEmail(signedInUser.email || null);
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        loadGoogleTasks(token);
      },
      () => {
        if (existingToken) {
          setAccessToken(existingToken);
          setNeedsAuth(false);
          setIsCheckingAuth(false);
          loadGoogleTasks(existingToken);
        } else {
          setAccessToken(null);
          setNeedsAuth(true);
          setIsCheckingAuth(false);
        }
      }
    );
    return unsub;
  }, [loadGoogleTasks]);

  const handleConnectGoogle = async () => {
    setIsConnecting(true);
    setAuthNotice(null);
    setFeedback(null);
    try {
      const result = await connectGoogleTasks();
      setGoogleEmail(result.user.email || null);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      await loadGoogleTasks(result.accessToken);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthNotice(
          'المتصفح منع النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مجدداً.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthNotice('تم إلغاء الربط قبل إتمام العملية.');
      } else {
        setAuthNotice(
          err?.message || 'تعذر ربط حساب Google Tasks، يرجى المحاولة مجدداً.'
        );
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = () => {
    clearWorkspaceAccessToken();
    setAccessToken(null);
    setLists([]);
    setTasks([]);
    setSelectedListId('');
    setNeedsAuth(true);
    setAuthNotice(null);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !newTitle.trim()) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/workspace/google-tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'create_task',
          listId: selectedListId || '@default',
          title: newTitle.trim(),
          notes: newNotes.trim(),
          due: newDue.trim(),
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        handleUnauthorized(data?.error);
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر إضافة المهمة في Google Tasks',
        });
        return;
      }
      setNewTitle('');
      setNewNotes('');
      setNewDue('');
      setFeedback({ type: 'success', text: 'تمت إضافة المهمة إلى Google Tasks' });
      await loadGoogleTasks(accessToken, selectedListId);
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء إضافة المهمة' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !newListName.trim()) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/workspace/google-tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'create_list',
          title: newListName.trim(),
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        handleUnauthorized(data?.error);
        return;
      }
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر إنشاء قائمة جديدة',
        });
        return;
      }
      const createdId = data?.list?.id || '';
      setNewListName('');
      setShowNewListForm(false);
      setFeedback({ type: 'success', text: 'تم إنشاء القائمة الجديدة في Google Tasks' });
      await loadGoogleTasks(accessToken, createdId || selectedListId);
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء إنشاء القائمة' });
    } finally {
      setBusyAction(false);
    }
  };

  // Explicit confirmation before toggling completion status in Google Tasks
  const requestToggleTask = (task: GoogleTaskItem) => {
    if (!accessToken) return;
    const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
    setPendingConfirm({
      title:
        nextStatus === 'completed'
          ? 'تأكيد إتمام المهمة في Google Tasks'
          : 'إعادة فتح المهمة في Google Tasks',
      description:
        nextStatus === 'completed'
          ? `سيتم تحديث حالة المهمة «${task.title}» إلى مكتملة في حسابك على Google Tasks.`
          : `سيتم إعادة فتح المهمة «${task.title}» إلى قيد التنفيذ في حسابك على Google Tasks.`,
      confirmLabel: nextStatus === 'completed' ? 'تأكيد الإتمام' : 'إعادة الفتح',
      run: async () => {
        const res = await fetch('/api/workspace/google-tasks', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            listId: selectedListId || '@default',
            taskId: task.id,
            status: nextStatus,
          }),
        });
        const data = await res.json();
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
              ? 'تم تحديد المهمة كمكتملة في Google Tasks'
              : 'تمت إعادة فتح المهمة في Google Tasks',
        });
        await loadGoogleTasks(accessToken, selectedListId);
      },
    });
  };

  // Explicit confirmation before updating edited task in Google Tasks
  const requestSaveEditTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !editingTask || !editingTask.title.trim()) return;
    const target = { ...editingTask };
    setEditingTask(null);
    setPendingConfirm({
      title: 'تأكيد تعديل المهمة في Google Tasks',
      description: `سيتم تحديث بيانات المهمة «${target.title}» في حسابك على Google Tasks.`,
      confirmLabel: 'حفظ التعديل',
      run: async () => {
        const res = await fetch('/api/workspace/google-tasks', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            listId: selectedListId || '@default',
            taskId: target.id,
            title: target.title.trim(),
            notes: target.notes.trim(),
            due: target.due.trim(),
          }),
        });
        const data = await res.json();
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
        setFeedback({ type: 'success', text: 'تم تحديث المهمة في Google Tasks' });
        await loadGoogleTasks(accessToken, selectedListId);
      },
    });
  };

  // Explicit confirmation before deleting task from Google Tasks
  const requestDeleteTask = (task: GoogleTaskItem) => {
    if (!accessToken) return;
    setPendingConfirm({
      title: 'تأكيد حذف المهمة من Google Tasks',
      description: `هل أنت متأكد من حذف المهمة «${task.title}» نهائياً من حسابك على Google Tasks؟ لا يمكن التراجع عن الحذف.`,
      confirmLabel: 'حذف المهمة',
      destructive: true,
      run: async () => {
        const res = await fetch(
          `/api/workspace/google-tasks?listId=${encodeURIComponent(
            selectedListId || '@default'
          )}&taskId=${encodeURIComponent(task.id)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        const data = await res.json();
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
        setFeedback({ type: 'success', text: 'تم حذف المهمة من Google Tasks' });
        await loadGoogleTasks(accessToken, selectedListId);
      },
    });
  };

  // Open sync dialog & fetch live workspace duties/tasks
  const openSyncFromWorkspace = async () => {
    setSyncModalOpen(true);
    setLoadingWorkspaceTasks(true);
    setSyncCandidates([]);
    setSelectedSyncKeys(new Set());
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/workspace/job-duties', { headers });
      const data = await res.json();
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

      const duties = Array.isArray(data?.assignedDuties) ? data.assignedDuties : [];
      for (const d of duties) {
        if (d.done) continue;
        const cleanTitle = String(d.title || '').trim();
        if (!cleanTitle) continue;
        const already = existingTitles.has(cleanTitle.toLowerCase());
        candidates.push({
          key: `duty:${d.periodKey}`,
          title: cleanTitle,
          notes: d.details
            ? `${d.details}\n— من المهام الوظيفية (${d.jobTitle || ''})`
            : `مهمة وظيفية من مساحتي (${d.jobTitle || ''})`,
          sourceLabel: 'مهمة وظيفية',
          alreadySynced: already,
        });
      }

      const specials = Array.isArray(data?.assignedSpecialTasks)
        ? data.assignedSpecialTasks
        : [];
      for (const s of specials) {
        if (s.status === 'COMPLETED' || s.status === 'CANCELLED') continue;
        const cleanTitle = String(s.title || '').trim();
        if (!cleanTitle) continue;
        const already = existingTitles.has(cleanTitle.toLowerCase());
        candidates.push({
          key: `special:${s.id}`,
          title: cleanTitle,
          notes: s.description
            ? `${s.description}\n— مهمة يومية خاصة من مساحتي`
            : 'مهمة يومية خاصة من مساحتي',
          due: s.taskDate || undefined,
          sourceLabel: 'مهمة يومية خاصة',
          alreadySynced: already,
        });
      }

      const personals = Array.isArray(data?.personalTasks) ? data.personalTasks : [];
      for (const p of personals) {
        if (p.done) continue;
        const cleanTitle = String(p.title || '').trim();
        if (!cleanTitle) continue;
        const already = existingTitles.has(cleanTitle.toLowerCase());
        candidates.push({
          key: `personal:${p.id}`,
          title: cleanTitle,
          notes: 'مهمة شخصية من مساحتي',
          sourceLabel: 'مهمة شخصية',
          alreadySynced: already,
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
    if (!accessToken) return;
    const chosen = syncCandidates.filter((c) => selectedSyncKeys.has(c.key));
    if (chosen.length === 0) return;

    const activeListTitle =
      lists.find((l) => l.id === selectedListId)?.title || 'القائمة الحالية';

    setSyncModalOpen(false);
    setPendingConfirm({
      title: `تأكيد إرسال ${chosen.length} مهمة إلى Google Tasks`,
      description: `سيتم إضافة المهام التالية إلى قائمة «${activeListTitle}» في حسابك على Google Tasks:`,
      itemsPreview: chosen.map((c) => c.title),
      confirmLabel: `إرسال (${chosen.length})`,
      run: async () => {
        const res = await fetch('/api/workspace/google-tasks', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            action: 'bulk_sync',
            listId: selectedListId || '@default',
            tasks: chosen.map((c) => ({
              title: c.title,
              notes: c.notes,
              due: c.due,
            })),
          }),
        });
        const data = await res.json();
        if (res.status === 401) {
          handleUnauthorized(data?.error);
          return;
        }
        if (!res.ok) {
          setFeedback({
            type: 'error',
            text: data?.error || 'تعذر مزامنة المهام مع Google Tasks',
          });
          return;
        }
        setFeedback({
          type: 'success',
          text: `تمت مزامنة ${data?.createdCount ?? chosen.length} مهمة إلى Google Tasks بنجاح`,
        });
        await loadGoogleTasks(accessToken, selectedListId);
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

  // 1. Checking Auth State
  if (isCheckingAuth) {
    return (
      <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] flex items-center justify-center">
        <div className="bg-white rounded-2xl border border-slate-200 px-8 py-10 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#0284c7] mx-auto" />
          <div className="text-sm font-bold text-slate-700">
            جاري التحقق من حالة الربط مع Google Tasks...
          </div>
        </div>
      </div>
    );
  }

  // 2. Signed-Out / Not Connected Gate (No mock or fake data)
  if (needsAuth || !accessToken) {
    return (
      <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/dashboard/workspace"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#0284c7] transition whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4" />
            العودة إلى مساحتي
          </Link>
        </div>

        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-sky-50 text-[#0284c7] flex items-center justify-center mx-auto">
            <ListTodo className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-black text-slate-900">
              ربط Google Tasks مع مساحتي
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              اربط حسابك في Google لعرض قوائم مهامك الحقيقية، إضافة وتعديل المهام، ومزامنة مهام مساحتي مباشرة إلى تطبيق Google Tasks على هاتفك.
            </p>
          </div>

          <div className="text-xs text-slate-500 flex flex-wrap items-center justify-center gap-2 pt-1">
            <span>قوائم Google Tasks</span>
            <span aria-hidden="true">·</span>
            <span>مزامنة مهام مساحتي</span>
            <span aria-hidden="true">·</span>
            <span>تذكيرات الموبايل</span>
          </div>

          {authNotice && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-bold text-amber-800 flex items-center justify-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{authNotice}</span>
            </div>
          )}

          <div className="pt-2">
            <OfficialGoogleSignInButton
              onClick={handleConnectGoogle}
              loading={isConnecting}
            />
          </div>
        </div>
      </div>
    );
  }

  // 3. Authenticated Live Google Tasks Workspace
  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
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
            <span>Google Tasks</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <ListTodo className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>مهام Google Tasks</span>
          </h1>
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
            {googleEmail && (
              <>
                <span className="font-semibold text-slate-700" dir="ltr">
                  {googleEmail}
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
            disabled={busyAction}
            className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4" />
            مزامنة مهام مساحتي
          </button>

          <button
            type="button"
            onClick={() => loadGoogleTasks(accessToken, selectedListId)}
            disabled={loadingTasks}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingTasks ? 'animate-spin' : ''}`} />
            تحديث
          </button>

          <button
            type="button"
            onClick={handleDisconnect}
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
                    loadGoogleTasks(accessToken, list.id);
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
          placeholder="أضف مهمة جديدة إلى Google Tasks..."
          className="md:col-span-5 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 outline-none focus:border-[#0284c7]"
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
          type="submit"
          disabled={busyAction || !newTitle.trim()}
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
            <ListTodo className="w-9 h-9 text-slate-300 mx-auto" />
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
                      <div
                        className={`text-sm font-bold leading-snug ${
                          isDone ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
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
                  مزامنة مهام مساحتي إلى Google Tasks
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  اختر المهام غير المكتملة لإرسالها إلى قائمتك المختارة في Google Tasks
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
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono outline-none focus:border-[#0284c7]"
                />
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

      {/* Mandatory Explicit User Confirmation Modal */}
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

            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                {pendingConfirm.description}
              </p>

              {pendingConfirm.itemsPreview &&
                pendingConfirm.itemsPreview.length > 0 && (
                  <ul className="max-h-40 overflow-y-auto rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5 text-xs text-slate-800">
                    {pendingConfirm.itemsPreview.map((item, idx) => (
                      <li key={idx} className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                        <span className="truncate">{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                className={`px-5 py-2 rounded-xl text-white text-xs font-bold transition cursor-pointer ${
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
