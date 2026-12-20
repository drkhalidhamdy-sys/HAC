import { NextRequest, NextResponse } from 'next/server';

const GOOGLE_TASKS_API = 'https://tasks.googleapis.com/tasks/v1';
const SAFE_ID_RE = /^[A-Za-z0-9._:@~-]+$/;

function getBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 10 ? token : null;
}

function isSafeGoogleId(id: string): boolean {
  return Boolean(id) && id.length <= 200 && SAFE_ID_RE.test(id);
}

async function googleFetch(
  path: string,
  token: string,
  init?: RequestInit
): Promise<{ status: number; data: any }> {
  const res = await fetch(`${GOOGLE_TASKS_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    cache: 'no-store',
  });

  const text = await res.text();
  let data: any = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  return { status: res.status, data };
}

export async function GET(req: NextRequest) {
  const token = getBearerToken(req);
  if (!token) {
    return NextResponse.json(
      { error: 'يرجى ربط حساب Google Tasks أولاً' },
      { status: 401 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const requestedListId = (searchParams.get('listId') || '').trim();

    const listsRes = await googleFetch('/users/@me/lists?maxResults=50', token);
    if (listsRes.status === 401 || listsRes.status === 403) {
      return NextResponse.json(
        { error: 'انتهت جلسة Google Tasks أو الصلاحية غير متوفرة، يرجى إعادة الربط' },
        { status: 401 }
      );
    }
    if (listsRes.status >= 400) {
      return NextResponse.json(
        { error: listsRes.data?.error?.message || 'تعذر جلب قوائم Google Tasks' },
        { status: listsRes.status }
      );
    }

    const lists = Array.isArray(listsRes.data?.items) ? listsRes.data.items : [];
    const selectedListId =
      requestedListId && isSafeGoogleId(requestedListId)
        ? requestedListId
        : lists[0]?.id || '@default';

    const tasksRes = await googleFetch(
      `/lists/${encodeURIComponent(selectedListId)}/tasks?showCompleted=true&showHidden=true&maxResults=100`,
      token
    );

    if (tasksRes.status === 401 || tasksRes.status === 403) {
      return NextResponse.json(
        { error: 'انتهت صلاحية الجلسة، يرجى إعادة الربط مع Google Tasks' },
        { status: 401 }
      );
    }

    const tasks = Array.isArray(tasksRes.data?.items) ? tasksRes.data.items : [];

    return NextResponse.json({
      lists,
      selectedListId,
      tasks,
    });
  } catch (error) {
    console.error('GET /api/workspace/google-tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر الاتصال بخدمة Google Tasks حالياً' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const token = getBearerToken(req);
  if (!token) {
    return NextResponse.json(
      { error: 'يرجى ربط حساب Google Tasks أولاً' },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body?.action || 'create_task');

    // Create a new task list
    if (action === 'create_list') {
      const title = String(body?.title || '').trim();
      if (!title || title.length > 120) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم قائمة صالح' },
          { status: 400 }
        );
      }
      const created = await googleFetch('/users/@me/lists', token, {
        method: 'POST',
        body: JSON.stringify({ title }),
      });
      if (created.status === 401 || created.status === 403) {
        return NextResponse.json({ error: 'انتهت الجلسة' }, { status: 401 });
      }
      if (created.status >= 400) {
        return NextResponse.json(
          { error: created.data?.error?.message || 'تعذر إنشاء القائمة' },
          { status: created.status }
        );
      }
      return NextResponse.json({ list: created.data }, { status: 201 });
    }

    // Bulk sync tasks from My Workspace into a Google Task list
    if (action === 'bulk_sync') {
      const listId = String(body?.listId || '@default').trim();
      if (!isSafeGoogleId(listId)) {
        return NextResponse.json({ error: 'معرف القائمة غير صالح' }, { status: 400 });
      }
      const items = Array.isArray(body?.tasks) ? body.tasks.slice(0, 50) : [];
      if (items.length === 0) {
        return NextResponse.json(
          { error: 'لا توجد مهام مختارة للمزامنة' },
          { status: 400 }
        );
      }

      let createdCount = 0;
      const createdTasks: any[] = [];
      for (const item of items) {
        const title = String(item?.title || '').trim().slice(0, 250);
        if (!title) continue;
        const notes = String(item?.notes || '').trim().slice(0, 1000);
        const payload: Record<string, string> = { title };
        if (notes) payload.notes = notes;
        if (typeof item?.due === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.due)) {
          payload.due = item.due.includes('T')
            ? item.due
            : `${item.due}T00:00:00.000Z`;
        }
        const res = await googleFetch(
          `/lists/${encodeURIComponent(listId)}/tasks`,
          token,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        if (res.status === 401 || res.status === 403) {
          return NextResponse.json({ error: 'انتهت الجلسة' }, { status: 401 });
        }
        if (res.status < 400) {
          createdCount += 1;
          createdTasks.push(res.data);
        }
      }

      return NextResponse.json({ createdCount, tasks: createdTasks }, { status: 201 });
    }

    // Create single task
    const listId = String(body?.listId || '@default').trim();
    if (!isSafeGoogleId(listId)) {
      return NextResponse.json({ error: 'معرف القائمة غير صالح' }, { status: 400 });
    }
    const title = String(body?.title || '').trim();
    if (!title || title.length > 250) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان المهمة' },
        { status: 400 }
      );
    }

    const payload: Record<string, string> = { title };
    const notes = String(body?.notes || '').trim().slice(0, 1000);
    if (notes) payload.notes = notes;
    if (typeof body?.due === 'string' && /^\d{4}-\d{2}-\d{2}/.test(body.due)) {
      payload.due = body.due.includes('T')
        ? body.due
        : `${body.due}T00:00:00.000Z`;
    }

    const created = await googleFetch(
      `/lists/${encodeURIComponent(listId)}/tasks`,
      token,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if (created.status === 401 || created.status === 403) {
      return NextResponse.json({ error: 'انتهت الجلسة' }, { status: 401 });
    }
    if (created.status >= 400) {
      return NextResponse.json(
        { error: created.data?.error?.message || 'تعذر إضافة المهمة في Google Tasks' },
        { status: created.status }
      );
    }

    return NextResponse.json({ task: created.data }, { status: 201 });
  } catch (error) {
    console.error('POST /api/workspace/google-tasks error:', error);
    return NextResponse.json(
      { error: 'حدث خطأ أثناء الإرسال إلى Google Tasks' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const token = getBearerToken(req);
  if (!token) {
    return NextResponse.json(
      { error: 'يرجى ربط حساب Google Tasks أولاً' },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const listId = String(body?.listId || '@default').trim();
    const taskId = String(body?.taskId || '').trim();
    if (!isSafeGoogleId(listId) || !isSafeGoogleId(taskId)) {
      return NextResponse.json({ error: 'معرف القائمة أو المهمة غير صالح' }, { status: 400 });
    }

    const payload: Record<string, unknown> = {};
    if (typeof body?.title === 'string' && body.title.trim()) {
      payload.title = body.title.trim().slice(0, 250);
    }
    if (typeof body?.notes === 'string') {
      payload.notes = body.notes.trim().slice(0, 1000);
    }
    if (body?.status === 'completed' || body?.status === 'needsAction') {
      payload.status = body.status;
      if (body.status === 'needsAction') {
        payload.completed = null;
      }
    }
    if (typeof body?.due === 'string') {
      if (body.due.trim() === '') {
        payload.due = null;
      } else if (/^\d{4}-\d{2}-\d{2}/.test(body.due)) {
        payload.due = body.due.includes('T')
          ? body.due
          : `${body.due}T00:00:00.000Z`;
      }
    }

    const updated = await googleFetch(
      `/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
      token,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );

    if (updated.status === 401 || updated.status === 403) {
      return NextResponse.json({ error: 'انتهت الجلسة' }, { status: 401 });
    }
    if (updated.status >= 400) {
      return NextResponse.json(
        { error: updated.data?.error?.message || 'تعذر تحديث المهمة في Google Tasks' },
        { status: updated.status }
      );
    }

    return NextResponse.json({ task: updated.data });
  } catch (error) {
    console.error('PATCH /api/workspace/google-tasks error:', error);
    return NextResponse.json(
      { error: 'حدث خطأ أثناء تحديث المهمة' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const token = getBearerToken(req);
  if (!token) {
    return NextResponse.json(
      { error: 'يرجى ربط حساب Google Tasks أولاً' },
      { status: 401 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const listId = (searchParams.get('listId') || '@default').trim();
    const taskId = (searchParams.get('taskId') || '').trim();
    if (!isSafeGoogleId(listId) || !isSafeGoogleId(taskId)) {
      return NextResponse.json({ error: 'معرف القائمة أو المهمة غير صالح' }, { status: 400 });
    }

    const deleted = await googleFetch(
      `/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
      token,
      { method: 'DELETE' }
    );

    if (deleted.status === 401 || deleted.status === 403) {
      return NextResponse.json({ error: 'انتهت الجلسة' }, { status: 401 });
    }
    if (deleted.status >= 400) {
      return NextResponse.json(
        { error: deleted.data?.error?.message || 'تعذر حذف المهمة من Google Tasks' },
        { status: deleted.status }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/workspace/google-tasks error:', error);
    return NextResponse.json(
      { error: 'حدث خطأ أثناء حذف المهمة' },
      { status: 500 }
    );
  }
}
