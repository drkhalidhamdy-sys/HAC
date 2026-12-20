import { NextRequest, NextResponse } from 'next/server';
import {
  deleteMsSession,
  getValidMsAccessToken,
  isAllowedRequestOrigin,
  MS_GRAPH_BASE_URL,
  MS_SESSION_COOKIE_NAME,
} from '@/lib/microsoft-oauth';

const SAFE_ID_RE = /^[A-Za-z0-9._~:=+-]{1,256}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_IMPORTANCE = new Set(['low', 'normal', 'high']);

function isSafeGraphId(id: string): boolean {
  return Boolean(id && SAFE_ID_RE.test(id));
}

function toGraphDueDateTime(
  rawDate: string | undefined
): { dateTime: string; timeZone: string } | null {
  const clean = String(rawDate || '').trim();
  if (!clean) return null;
  const ymd = clean.slice(0, 10);
  if (!ISO_DATE_RE.test(ymd)) return null;
  return {
    dateTime: `${ymd}T00:00:00`,
    timeZone: 'UTC',
  };
}

async function graphFetch(
  accessToken: string,
  path: string,
  init: RequestInit = {}
) {
  const url = `${MS_GRAPH_BASE_URL}${path}`;
  const resp = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (resp.status === 204) {
    return { ok: true, status: 204, data: null };
  }

  const data = await resp.json().catch(() => null);
  return { ok: resp.ok, status: resp.status, data };
}

function normalizeTask(raw: any) {
  return {
    id: String(raw?.id || ''),
    title: String(raw?.title || ''),
    notes: String(raw?.body?.content || ''),
    status: raw?.status === 'completed' ? 'completed' : 'notStarted',
    importance: ALLOWED_IMPORTANCE.has(raw?.importance)
      ? raw.importance
      : 'normal',
    due: raw?.dueDateTime?.dateTime
      ? String(raw.dueDateTime.dateTime).slice(0, 10)
      : '',
    createdDateTime: String(raw?.createdDateTime || ''),
    lastModifiedDateTime: String(raw?.lastModifiedDateTime || ''),
  };
}

export async function GET(request: NextRequest) {
  const sessionId = request.cookies.get(MS_SESSION_COOKIE_NAME)?.value;
  const auth = await getValidMsAccessToken(sessionId);
  if (!auth) {
    return NextResponse.json(
      { error: 'يرجى ربط حساب Microsoft To Do أولاً.' },
      { status: 401 }
    );
  }

  try {
    const listsRes = await graphFetch(auth.token, '/me/todo/lists?$top=50');
    if (listsRes.status === 401) {
      deleteMsSession(sessionId);
      return NextResponse.json(
        { error: 'انتهت جلسة Microsoft To Do، يرجى إعادة الربط.' },
        { status: 401 }
      );
    }
    if (!listsRes.ok) {
      return NextResponse.json(
        {
          error:
            listsRes.data?.error?.message ||
            'تعذر جلب قوائم المهام من Microsoft To Do',
        },
        { status: listsRes.status >= 400 && listsRes.status < 500 ? listsRes.status : 500 }
      );
    }

    const rawLists = Array.isArray(listsRes.data?.value)
      ? listsRes.data.value
      : [];
    const lists = rawLists.map((l: any) => ({
      id: String(l?.id || ''),
      title: String(l?.displayName || 'مهام'),
      wellknownListName: String(l?.wellknownListName || ''),
      isOwner: Boolean(l?.isOwner ?? true),
    }));

    const requestedListId = request.nextUrl.searchParams.get('listId')?.trim() || '';
    const defaultList =
      lists.find((l: any) => l.wellknownListName === 'defaultList') || lists[0];
    const selectedListId =
      requestedListId && lists.some((l: any) => l.id === requestedListId)
        ? requestedListId
        : defaultList?.id || '';

    let tasks: ReturnType<typeof normalizeTask>[] = [];
    if (selectedListId && isSafeGraphId(selectedListId)) {
      const tasksRes = await graphFetch(
        auth.token,
        `/me/todo/lists/${encodeURIComponent(selectedListId)}/tasks?$top=100`
      );
      if (tasksRes.status === 401) {
        deleteMsSession(sessionId);
        return NextResponse.json(
          { error: 'انتهت جلسة Microsoft To Do، يرجى إعادة الربط.' },
          { status: 401 }
        );
      }
      if (tasksRes.ok && Array.isArray(tasksRes.data?.value)) {
        tasks = tasksRes.data.value.map(normalizeTask);
      }
    }

    return NextResponse.json({
      lists,
      selectedListId,
      tasks,
      account: {
        name: auth.session.userName,
        email: auth.session.userEmail,
      },
    });
  } catch (error) {
    console.error('GET /api/workspace/microsoft-todo error:', error);
    return NextResponse.json(
      { error: 'تعذر الاتصال بخدمة Microsoft To Do حالياً' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const sessionId = request.cookies.get(MS_SESSION_COOKIE_NAME)?.value;
  const auth = await getValidMsAccessToken(sessionId);
  if (!auth) {
    return NextResponse.json(
      { error: 'يرجى ربط حساب Microsoft To Do أولاً.' },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const action = String(body?.action || 'create_task').trim();

    if (action === 'create_list') {
      const displayName = String(body?.title || '').trim().slice(0, 120);
      if (!displayName) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم القائمة الجديدة' },
          { status: 400 }
        );
      }

      const res = await graphFetch(auth.token, '/me/todo/lists', {
        method: 'POST',
        body: JSON.stringify({ displayName }),
      });

      if (res.status === 401) {
        deleteMsSession(sessionId);
        return NextResponse.json(
          { error: 'انتهت جلسة Microsoft To Do، يرجى إعادة الربط.' },
          { status: 401 }
        );
      }
      if (!res.ok) {
        return NextResponse.json(
          {
            error:
              res.data?.error?.message ||
              'تعذر إنشاء القائمة الجديدة في Microsoft To Do',
          },
          { status: res.status >= 400 && res.status < 500 ? res.status : 500 }
        );
      }

      return NextResponse.json({
        success: true,
        list: {
          id: String(res.data?.id || ''),
          title: String(res.data?.displayName || displayName),
        },
      });
    }

    const listId = String(body?.listId || '').trim();
    if (!isSafeGraphId(listId)) {
      return NextResponse.json(
        { error: 'يرجى اختيار قائمة صالحة أولاً' },
        { status: 400 }
      );
    }

    if (action === 'bulk_sync') {
      const rawTasks = Array.isArray(body?.tasks) ? body.tasks.slice(0, 40) : [];
      if (rawTasks.length === 0) {
        return NextResponse.json(
          { error: 'لا توجد مهام مختارة للمزامنة' },
          { status: 400 }
        );
      }

      let createdCount = 0;
      for (const item of rawTasks) {
        const title = String(item?.title || '').trim().slice(0, 250);
        if (!title) continue;
        const notes = String(item?.notes || '').trim().slice(0, 2000);
        const dueDateTime = toGraphDueDateTime(item?.due);

        const payload: Record<string, unknown> = { title };
        if (notes) {
          payload.body = { content: notes, contentType: 'text' };
        }
        if (dueDateTime) {
          payload.dueDateTime = dueDateTime;
        }

        const res = await graphFetch(
          auth.token,
          `/me/todo/lists/${encodeURIComponent(listId)}/tasks`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );

        if (res.status === 401) {
          deleteMsSession(sessionId);
          return NextResponse.json(
            { error: 'انتهت جلسة Microsoft To Do، يرجى إعادة الربط.' },
            { status: 401 }
          );
        }
        if (res.ok) createdCount += 1;
      }

      return NextResponse.json({ success: true, createdCount });
    }

    // Default: create_task
    const title = String(body?.title || '').trim().slice(0, 250);
    if (!title) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان المهمة' },
        { status: 400 }
      );
    }
    const notes = String(body?.notes || '').trim().slice(0, 2000);
    const dueDateTime = toGraphDueDateTime(body?.due);
    const importance = ALLOWED_IMPORTANCE.has(body?.importance)
      ? body.importance
      : 'normal';

    const payload: Record<string, unknown> = {
      title,
      importance,
    };
    if (notes) {
      payload.body = { content: notes, contentType: 'text' };
    }
    if (dueDateTime) {
      payload.dueDateTime = dueDateTime;
    }

    const res = await graphFetch(
      auth.token,
      `/me/todo/lists/${encodeURIComponent(listId)}/tasks`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );

    if (res.status === 401) {
      deleteMsSession(sessionId);
      return NextResponse.json(
        { error: 'انتهت جلسة Microsoft To Do، يرجى إعادة الربط.' },
        { status: 401 }
      );
    }
    if (!res.ok) {
      return NextResponse.json(
        {
          error:
            res.data?.error?.message || 'تعذر إضافة المهمة إلى Microsoft To Do',
        },
        { status: res.status >= 400 && res.status < 500 ? res.status : 500 }
      );
    }

    return NextResponse.json({
      success: true,
      task: normalizeTask(res.data),
    });
  } catch (error) {
    console.error('POST /api/workspace/microsoft-todo error:', error);
    return NextResponse.json(
      { error: 'حدث خطأ أثناء تنفيذ الطلب في Microsoft To Do' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const sessionId = request.cookies.get(MS_SESSION_COOKIE_NAME)?.value;
  const auth = await getValidMsAccessToken(sessionId);
  if (!auth) {
    return NextResponse.json(
      { error: 'يرجى ربط حساب Microsoft To Do أولاً.' },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const listId = String(body?.listId || '').trim();
    const taskId = String(body?.taskId || '').trim();

    if (!isSafeGraphId(listId) || !isSafeGraphId(taskId)) {
      return NextResponse.json(
        { error: 'بيانات القائمة أو المهمة غير صالحة' },
        { status: 400 }
      );
    }

    const payload: Record<string, unknown> = {};
    if (typeof body?.status === 'string') {
      payload.status =
        body.status === 'completed' ? 'completed' : 'notStarted';
    }
    if (typeof body?.title === 'string') {
      const cleanTitle = body.title.trim().slice(0, 250);
      if (!cleanTitle) {
        return NextResponse.json(
          { error: 'عنوان المهمة لا يمكن أن يكون فارغاً' },
          { status: 400 }
        );
      }
      payload.title = cleanTitle;
    }
    if (typeof body?.notes === 'string') {
      payload.body = {
        content: body.notes.trim().slice(0, 2000),
        contentType: 'text',
      };
    }
    if (body?.due !== undefined) {
      const dueDateTime = toGraphDueDateTime(body.due);
      payload.dueDateTime = dueDateTime;
    }
    if (
      typeof body?.importance === 'string' &&
      ALLOWED_IMPORTANCE.has(body.importance)
    ) {
      payload.importance = body.importance;
    }

    const res = await graphFetch(
      auth.token,
      `/me/todo/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );

    if (res.status === 401) {
      deleteMsSession(sessionId);
      return NextResponse.json(
        { error: 'انتهت جلسة Microsoft To Do، يرجى إعادة الربط.' },
        { status: 401 }
      );
    }
    if (!res.ok) {
      return NextResponse.json(
        {
          error:
            res.data?.error?.message || 'تعذر تحديث المهمة في Microsoft To Do',
        },
        { status: res.status >= 400 && res.status < 500 ? res.status : 500 }
      );
    }

    return NextResponse.json({
      success: true,
      task: normalizeTask(res.data),
    });
  } catch (error) {
    console.error('PATCH /api/workspace/microsoft-todo error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث المهمة في Microsoft To Do' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const sessionId = request.cookies.get(MS_SESSION_COOKIE_NAME)?.value;
  const auth = await getValidMsAccessToken(sessionId);
  if (!auth) {
    return NextResponse.json(
      { error: 'يرجى ربط حساب Microsoft To Do أولاً.' },
      { status: 401 }
    );
  }

  try {
    const listId = request.nextUrl.searchParams.get('listId')?.trim() || '';
    const taskId = request.nextUrl.searchParams.get('taskId')?.trim() || '';

    if (!isSafeGraphId(listId) || !isSafeGraphId(taskId)) {
      return NextResponse.json(
        { error: 'بيانات القائمة أو المهمة غير صالحة' },
        { status: 400 }
      );
    }

    const res = await graphFetch(
      auth.token,
      `/me/todo/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
      { method: 'DELETE' }
    );

    if (res.status === 401) {
      deleteMsSession(sessionId);
      return NextResponse.json(
        { error: 'انتهت جلسة Microsoft To Do، يرجى إعادة الربط.' },
        { status: 401 }
      );
    }
    if (!res.ok) {
      return NextResponse.json(
        {
          error:
            res.data?.error?.message || 'تعذر حذف المهمة من Microsoft To Do',
        },
        { status: res.status >= 400 && res.status < 500 ? res.status : 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/workspace/microsoft-todo error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف المهمة من Microsoft To Do' },
      { status: 500 }
    );
  }
}
