"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, StickyNote, PlusCircle, Trash2 } from "lucide-react";

export default function WorkspaceNotesPage() {
  const [notes, setNotes] = useState([
    { id: "1", text: "التنسيق مع د. أحمد بخصوص مواعيد الحالات الجراحية يوم الثلاثاء", date: "اليوم" },
  ]);
  const [text, setText] = useState("");

  const addNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setNotes([{ id: Date.now().toString(), text, date: new Date().toLocaleTimeString("ar-EG") }, ...notes]);
    setText("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/workspace" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى مساحتي
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <StickyNote className="w-6 h-6 text-indigo-600" />
          مفكرتي وملاحظاتي السريعة
        </h1>

        <form onSubmit={addNote} className="flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="دوّن ملاحظة سريعة لنفسك..."
            className="flex-1 border border-slate-300 rounded-xl px-4 py-2 text-xs"
            required
          />
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1">
            <PlusCircle className="w-4 h-4" /> حفظ
          </button>
        </form>

        <div className="space-y-2">
          {notes.map((n) => (
            <div key={n.id} className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/70 flex justify-between items-center text-xs">
              <div>
                <div className="font-bold text-slate-800">{n.text}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{n.date}</div>
              </div>
              <button onClick={() => setNotes(notes.filter((x) => x.id !== n.id))} className="text-rose-500 hover:text-rose-700">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
