import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, reorderEntitiesApi, saveKvSection, type WorkspaceResponse } from '../../lib/api.ts';
import { downloadTextFile } from '../../lib/csv.ts';
import { exportWorkspaceToOffice } from '../../lib/officeExport.ts';
import { exportWorkspaceToPdf } from '../../lib/pdfExport.ts';
import { moveItem, moveItemById, useDragReorder } from '../../lib/reorder.ts';
import type { PlanTask, TailoredDocument, WorkspaceData } from '../../types.ts';
import { ReorderControls } from '../ReorderControls.tsx';

interface PhaseProps {
  workspace: WorkspaceData;
  onSync: (res: WorkspaceResponse) => void;
  onError: (msg: string) => void;
}

// ============================================================
// STEP 4: 包括的・パーソナライズされた求職プラン
// ============================================================
export function Step4JobPlan({ workspace, onSync, onError }: PhaseProps) {
  const [plan, setPlan] = useState(workspace.jobPlan);
  const [aiLoading, setAiLoading] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [newWeek, setNewWeek] = useState('第1週');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCat, setNewTaskCat] = useState('応募');

  // Inline edit state for strategy summary & KPIs
  const [editingStrategy, setEditingStrategy] = useState(false);
  const [strategyDraft, setStrategyDraft] = useState('');
  const [kpisDraft, setKpisDraft] = useState('');

  // Inline edit state for individual tasks
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTask, setEditTask] = useState<{
    week: string;
    category: string;
    title: string;
    detail: string;
  }>({ week: '', category: '応募', title: '', detail: '' });

  useEffect(() => {
    setPlan(workspace.jobPlan);
  }, [workspace.jobPlan]);

  const handleGeneratePlan = async () => {
    setAiLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/ai/job-plan', {
        method: 'POST',
        body: JSON.stringify({
          timelineWeeks: plan.timelineWeeks,
          weeklyHours: plan.weeklyHours,
          targetStartDate: plan.targetStartDate,
          currentStatus: plan.currentStatus,
        }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '求職プランの生成に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const persistPlan = async (next: typeof plan, showNotice = false) => {
    setPlan(next);
    try {
      const res = await saveKvSection('jobPlan', next);
      onSync(res);
      if (showNotice) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 1800);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'プランの保存に失敗しました。');
    }
  };

  const startEditStrategy = () => {
    setStrategyDraft(plan.strategySummary);
    setKpisDraft(plan.kpis.join('\n'));
    setEditingStrategy(true);
  };

  const saveStrategyEdit = async () => {
    const nextKpis = kpisDraft
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    await persistPlan({
      ...plan,
      strategySummary: strategyDraft.trim(),
      kpis: nextKpis,
    });
    setEditingStrategy(false);
  };

  const startEditTask = (task: PlanTask) => {
    setEditingTaskId(task.id);
    setEditTask({
      week: task.week,
      category: task.category,
      title: task.title,
      detail: task.detail,
    });
  };

  const saveTaskEdit = async (task: PlanTask) => {
    if (!editTask.title.trim()) return;
    const nextTasks = plan.tasks.map((t) =>
      t.id === task.id
        ? {
            ...t,
            week: editTask.week.trim() || t.week,
            category: editTask.category,
            title: editTask.title.trim(),
            detail: editTask.detail.trim(),
          }
        : t
    );
    await persistPlan({ ...plan, tasks: nextTasks });
    setEditingTaskId(null);
  };

  const toggleTask = (id: string) => {
    const nextTasks = plan.tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
    persistPlan({ ...plan, tasks: nextTasks });
  };

  const deleteTask = (id: string) => {
    const nextTasks = plan.tasks.filter((t) => t.id !== id);
    if (editingTaskId === id) setEditingTaskId(null);
    persistPlan({ ...plan, tasks: nextTasks });
  };

  const addCustomTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const item: PlanTask = {
      id: `task-${Date.now()}`,
      week: newWeek,
      title: newTaskTitle.trim(),
      category: newTaskCat,
      detail: '',
      completed: false,
    };
    persistPlan({ ...plan, tasks: [...plan.tasks, item] });
    setNewTaskTitle('');
  };

  const moveTask = (index: number, delta: number) => {
    const nextTasks = moveItem(plan.tasks, index, index + delta);
    persistPlan({ ...plan, tasks: nextTasks });
  };

  const taskDrag = useDragReorder((draggedId, targetId) => {
    const nextTasks = moveItemById(plan.tasks, draggedId, targetId);
    persistPlan({ ...plan, tasks: nextTasks });
  });

  const doneCount = plan.tasks.filter((t) => t.completed).length;

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">活動期間（週間）</label>
          <select
            value={plan.timelineWeeks}
            onChange={(e) => setPlan({ ...plan, timelineWeeks: Number(e.target.value) })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white font-mono tabular-nums"
          >
            <option value={4}>4週間（短期集中）</option>
            <option value={8}>8週間（標準プラン）</option>
            <option value={12}>12週間（じっくり転換）</option>
            <option value={16}>16週間（長期準備）</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">週あたり確保時間</label>
          <input
            type="number"
            min={2}
            max={60}
            value={plan.weeklyHours}
            onChange={(e) => setPlan({ ...plan, weeklyHours: Number(e.target.value) })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">希望入社・開始時期</label>
          <input
            type="date"
            value={plan.targetStartDate}
            onChange={(e) => setPlan({ ...plan, targetStartDate: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">現在の状況</label>
          <input
            type="text"
            value={plan.currentStatus}
            onChange={(e) => setPlan({ ...plan, currentStatus: e.target.value })}
            placeholder="例：在職中で転職活動を開始"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => persistPlan(plan, true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            {savedNotice && <Check className="w-4 h-4 text-emerald-600" />}
            {savedNotice ? '基本設定を保存しました' : '基本設定を保存'}
          </button>
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGeneratePlan}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            AIでパーソナライズ求職プランを生成
          </button>
        </div>
      </section>

      {(plan.strategySummary || plan.kpis.length > 0 || editingStrategy) && (
        <section className="p-5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">全体戦略サマリー & 推奨活動KPI</h3>
            {!editingStrategy && (
              <button
                type="button"
                onClick={startEditStrategy}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                編集
              </button>
            )}
          </div>
          {editingStrategy ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">全体戦略サマリー</label>
                <textarea
                  rows={3}
                  value={strategyDraft}
                  onChange={(e) => setStrategyDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md leading-relaxed"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">推奨活動KPI（1行に1項目）</label>
                <textarea
                  rows={4}
                  value={kpisDraft}
                  onChange={(e) => setKpisDraft(e.target.value)}
                  placeholder="例：週3社以上のカスタマイズ応募"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md leading-relaxed"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingStrategy(false)}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={saveStrategyEdit}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                >
                  変更を保存
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{plan.strategySummary}</p>
              {plan.kpis.length > 0 && (
                <div className="pt-2 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-900 mb-1.5">推奨活動KPI</div>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 pl-4 list-disc text-xs text-slate-700">
                    {plan.kpis.map((kpi, i) => (
                      <li key={i}>{kpi}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <h3 className="text-sm font-semibold text-slate-900">実行タイムライン・マイルストーン</h3>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            完了 {doneCount} / {plan.tasks.length} 件
          </span>
        </div>

        <form onSubmit={addCustomTask} className="flex flex-wrap sm:flex-nowrap gap-2">
          <input
            type="text"
            value={newWeek}
            onChange={(e) => setNewWeek(e.target.value)}
            placeholder="第1週"
            className="w-28 px-3 py-2 text-sm border border-slate-300 rounded-md shrink-0"
          />
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="独自タスクを追加（例：職務経歴書ドラフト完成）"
            className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <select
            value={newTaskCat}
            onChange={(e) => setNewTaskCat(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="自己分析">自己分析</option>
            <option value="書類">書類</option>
            <option value="応募">応募</option>
            <option value="ネットワーキング">ネットワーキング</option>
            <option value="面接">面接</option>
          </select>
          <button
            type="submit"
            disabled={!newTaskTitle.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            追加
          </button>
        </form>

        {plan.tasks.length === 0 ? (
          <div className="py-10 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
            「AIでパーソナライズ求職プランを生成」を押すと、期間と稼働時間に合わせた週次マイルストーンが自動作成されます。
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {plan.tasks.map((task, idx) => {
              const isEditing = editingTaskId === task.id;
              return (
                <div
                  key={task.id}
                  {...taskDrag.getDragProps(task.id, !isEditing && plan.tasks.length > 1)}
                  className={`p-4 hover:bg-slate-50/70 transition-colors ${
                    taskDrag.dragOverId === task.id ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-300' : ''
                  } ${taskDrag.draggingId === task.id ? 'opacity-50' : ''}`}
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <input
                          type="text"
                          value={editTask.week}
                          onChange={(e) => setEditTask({ ...editTask, week: e.target.value })}
                          placeholder="第1週"
                          className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        />
                        <select
                          value={editTask.category}
                          onChange={(e) => setEditTask({ ...editTask, category: e.target.value })}
                          className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        >
                          <option value="自己分析">自己分析</option>
                          <option value="書類">書類</option>
                          <option value="応募">応募</option>
                          <option value="ネットワーキング">ネットワーキング</option>
                          <option value="面接">面接</option>
                        </select>
                        <input
                          type="text"
                          value={editTask.title}
                          onChange={(e) => setEditTask({ ...editTask, title: e.target.value })}
                          placeholder="タスク名 *"
                          className="sm:col-span-2 px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={editTask.detail}
                        onChange={(e) => setEditTask({ ...editTask, detail: e.target.value })}
                        placeholder="具体的なアクション詳細・メモ（任意）"
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingTaskId(null)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                        >
                          キャンセル
                        </button>
                        <button
                          type="button"
                          disabled={!editTask.title.trim()}
                          onClick={() => saveTaskEdit(task)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                        >
                          変更を保存
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => toggleTask(task.id)}
                        className="flex items-start gap-3 text-left flex-1 min-w-0"
                      >
                        {task.completed ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="text-xs text-slate-500 flex items-center gap-2">
                            <span className="font-mono tabular-nums">{task.week}</span>
                            <span aria-hidden="true">·</span>
                            <span>{task.category}</span>
                          </div>
                          <div
                            className={`text-sm font-medium ${
                              task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {task.title}
                          </div>
                          {task.detail && <p className="text-xs text-slate-600 leading-relaxed">{task.detail}</p>}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <ReorderControls
                          index={idx}
                          total={plan.tasks.length}
                          onMoveUp={() => moveTask(idx, -1)}
                          onMoveDown={() => moveTask(idx, 1)}
                          compact
                        />
                        <button
                          type="button"
                          onClick={() => startEditTask(task)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          編集
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTask(task.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md shrink-0"
                          aria-label="タスク削除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================
// STEP 5: 履歴書・カバーレター作成とカスタマイズ
// ============================================================
export function Step5Documents({ workspace, onSync, onError }: PhaseProps) {
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [wordBusy, setWordBusy] = useState(false);
  const [activeDocId, setActiveDocId] = useState<string | null>(workspace.documents[0]?.id ?? null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaDraft, setMetaDraft] = useState({
    company: '',
    role: '',
    atsKeywords: '',
    customizationTips: '',
  });

  useEffect(() => {
    if (!activeDocId && workspace.documents.length > 0) {
      setActiveDocId(workspace.documents[0].id);
    }
  }, [workspace.documents, activeDocId]);

  useEffect(() => {
    setEditingMeta(false);
  }, [activeDocId]);

  const activeDoc = workspace.documents.find((d) => d.id === activeDocId) ?? workspace.documents[0] ?? null;

  const openEditMeta = (doc: TailoredDocument) => {
    setMetaDraft({
      company: doc.company,
      role: doc.role,
      atsKeywords: doc.atsKeywords.join(', '),
      customizationTips: doc.customizationTips.join('\n'),
    });
    setEditingMeta(true);
  };

  const saveEditMeta = async (doc: TailoredDocument) => {
    if (!metaDraft.company.trim()) return;
    await handleUpdateDoc({
      ...doc,
      company: metaDraft.company.trim(),
      role: metaDraft.role.trim(),
      atsKeywords: metaDraft.atsKeywords
        .split(/[,、\n]/)
        .map((k) => k.trim())
        .filter(Boolean),
      customizationTips: metaDraft.customizationTips
        .split('\n')
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setEditingMeta(false);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !jobDescription.trim()) return;
    setAiLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse & { document: TailoredDocument }>('/api/ai/tailor-documents', {
        method: 'POST',
        body: JSON.stringify({ company, role, jobDescription }),
      });
      onSync(res);
      setActiveDocId(res.document.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : '書類のカスタマイズ生成に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const handleUpdateDoc = async (updated: TailoredDocument) => {
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/documents', {
        method: 'POST',
        body: JSON.stringify(updated),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '書類の保存に失敗しました。');
    }
  };

  const handleDeleteDoc = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/documents/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
      if (activeDocId === id) setActiveDocId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : '削除に失敗しました。');
    }
  };

  const handleReorderDocs = async (nextDocs: TailoredDocument[]) => {
    try {
      const res = await reorderEntitiesApi(
        'documents',
        nextDocs.map((d) => d.id)
      );
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '並び替えの保存に失敗しました。');
    }
  };

  const docDrag = useDragReorder((draggedId, targetId) => {
    handleReorderDocs(moveItemById(workspace.documents, draggedId, targetId));
  });

  const copyField = (field: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const exportDocMarkdown = (doc: TailoredDocument) => {
    const md = `# ${doc.company} — ${doc.role} 応募書類セット\n\n## 職務要約\n${doc.resumeSummary}\n\n## 職務経歴書アピール実績\n${doc.resumeBullets}\n\n## カバーレター・志望動機\n${doc.coverLetter}\n\n## 重要キーワード\n${doc.atsKeywords.join(', ')}\n`;
    downloadTextFile(`${doc.company}_${doc.role}_応募書類.md`, md, 'text/markdown;charset=utf-8');
  };

  const exportDocPdf = async (doc: TailoredDocument) => {
    setPdfBusy(true);
    try {
      await exportWorkspaceToPdf(workspace, {
        scope: 'document',
        documentId: doc.id,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'PDF出力に失敗しました。');
    } finally {
      setPdfBusy(false);
    }
  };

  const exportDocWord = async (doc: TailoredDocument) => {
    setWordBusy(true);
    try {
      await exportWorkspaceToOffice('docx', {
        scope: 'document',
        documentId: doc.id,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Word (.docx) の出力に失敗しました。');
    } finally {
      setWordBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={handleGenerate} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">応募先企業名 *</label>
            <input
              type="text"
              required
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="例：株式会社アークAIテクノロジーズ"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">応募ポジション</label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="例：BizOps / 事業推進マネージャー"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            求人票・募集要項（必須要件・歓迎要件・業務内容を貼り付け）*
          </label>
          <textarea
            rows={5}
            required
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="求人サイトの募集要項テキストをそのまま貼り付けると、AIが重要キーワードを抽出し、あなたの経歴・スキルに合わせて書類を最適化します。"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={aiLoading || !company.trim() || !jobDescription.trim()}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            求人向けに履歴書・カバーレターを生成
          </button>
        </div>
      </form>

      <hr className="border-slate-200" />

      {workspace.documents.length === 0 ? (
        <div className="py-10 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
          保存されたカスタマイズ書類はまだありません。求人票を貼り付けて生成すると、企業別にSQLiteへ蓄積されます。
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Saved Documents List */}
          <div className="lg:col-span-4 border border-slate-200 rounded-lg divide-y divide-slate-200">
            {workspace.documents.map((doc, idx) => (
              <div
                key={doc.id}
                {...docDrag.getDragProps(doc.id, workspace.documents.length > 1)}
                className={`p-3.5 flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                  activeDoc?.id === doc.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                } ${docDrag.dragOverId === doc.id ? 'ring-1 ring-inset ring-blue-400 bg-blue-50' : ''} ${
                  docDrag.draggingId === doc.id ? 'opacity-50' : ''
                }`}
                onClick={() => setActiveDocId(doc.id)}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{doc.company}</div>
                  <div className="text-xs text-slate-600 truncate mt-0.5">{doc.role}</div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums mt-1">
                    {doc.createdAt.slice(0, 10)}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <ReorderControls
                    index={idx}
                    total={workspace.documents.length}
                    onMoveUp={() => handleReorderDocs(moveItem(workspace.documents, idx, idx - 1))}
                    onMoveDown={() => handleReorderDocs(moveItem(workspace.documents, idx, idx + 1))}
                    compact
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteDoc(doc.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md shrink-0"
                    aria-label="書類を削除"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Active Document Editor */}
          {activeDoc && (
            <div className="lg:col-span-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{activeDoc.company}</h3>
                  <div className="text-xs text-slate-500">{activeDoc.role}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => (editingMeta ? setEditingMeta(false) : openEditMeta(activeDoc))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {editingMeta ? '編集を閉じる' : '企業名・キーワード編集'}
                  </button>
                  <button
                    type="button"
                    disabled={pdfBusy}
                    onClick={() => exportDocPdf(activeDoc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {pdfBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    PDF出力
                  </button>
                  <button
                    type="button"
                    disabled={wordBusy}
                    onClick={() => exportDocWord(activeDoc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {wordBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    Word出力
                  </button>
                  <button
                    type="button"
                    onClick={() => exportDocMarkdown(activeDoc)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Markdown出力
                  </button>
                </div>
              </div>

              {editingMeta && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">応募先企業名 *</label>
                      <input
                        type="text"
                        value={metaDraft.company}
                        onChange={(e) => setMetaDraft({ ...metaDraft, company: e.target.value })}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">応募ポジション</label>
                      <input
                        type="text"
                        value={metaDraft.role}
                        onChange={(e) => setMetaDraft({ ...metaDraft, role: e.target.value })}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      求人重要キーワード（カンマ区切り）
                    </label>
                    <input
                      type="text"
                      value={metaDraft.atsKeywords}
                      onChange={(e) => setMetaDraft({ ...metaDraft, atsKeywords: e.target.value })}
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      カスタマイズ助言メモ（1行に1項目）
                    </label>
                    <textarea
                      rows={3}
                      value={metaDraft.customizationTips}
                      onChange={(e) => setMetaDraft({ ...metaDraft, customizationTips: e.target.value })}
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingMeta(false)}
                      className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      disabled={!metaDraft.company.trim()}
                      onClick={() => saveEditMeta(activeDoc)}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                    >
                      変更を保存
                    </button>
                  </div>
                </div>
              )}

              {activeDoc.atsKeywords.length > 0 && !editingMeta && (
                <div className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-900 mr-2">求人重要キーワード：</span>
                  {activeDoc.atsKeywords.join(' · ')}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-900">職務要約（最適化版）</label>
                  <button
                    type="button"
                    onClick={() => copyField('summary', activeDoc.resumeSummary)}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    {copiedField === 'summary' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === 'summary' ? 'コピー済' : 'コピー'}
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={activeDoc.resumeSummary}
                  onChange={(e) => handleUpdateDoc({ ...activeDoc, resumeSummary: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-900">職務経歴書アピール箇条書き</label>
                  <button
                    type="button"
                    onClick={() => copyField('bullets', activeDoc.resumeBullets)}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    {copiedField === 'bullets' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === 'bullets' ? 'コピー済' : 'コピー'}
                  </button>
                </div>
                <textarea
                  rows={6}
                  value={activeDoc.resumeBullets}
                  onChange={(e) => handleUpdateDoc({ ...activeDoc, resumeBullets: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-900">カバーレター・志望動機</label>
                  <button
                    type="button"
                    onClick={() => copyField('cover', activeDoc.coverLetter)}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    {copiedField === 'cover' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === 'cover' ? 'コピー済' : 'コピー'}
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={activeDoc.coverLetter}
                  onChange={(e) => handleUpdateDoc({ ...activeDoc, coverLetter: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
                />
              </div>

              {activeDoc.customizationTips.length > 0 && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900">さらに通過率を高めるカスタマイズ助言</div>
                  <ul className="pl-4 list-disc text-xs text-slate-700 space-y-1">
                    {activeDoc.customizationTips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================
// STEP 6: オンラインプレゼンスの構築・管理
// ============================================================
const PLATFORMS = ['LinkedIn', 'Wantedly', 'GitHub / ポートフォリオ', 'X (SNS)'];

export function Step6OnlinePresence({ workspace, onSync, onError }: PhaseProps) {
  const [selectedPlatform, setSelectedPlatform] = useState(PLATFORMS[0]);
  const [goalNote, setGoalNote] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [editingCalendar, setEditingCalendar] = useState(false);
  const [calendarDraft, setCalendarDraft] = useState('');
  const [editingAudit, setEditingAudit] = useState(false);
  const [auditDraft, setAuditDraft] = useState<Array<{ item: string; done: boolean }>>([]);

  const current = workspace.onlinePresence[selectedPlatform];

  useEffect(() => {
    setEditingCalendar(false);
    setEditingAudit(false);
  }, [selectedPlatform]);

  const handleGenerate = async () => {
    setAiLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/ai/online-presence', {
        method: 'POST',
        body: JSON.stringify({ platform: selectedPlatform, goalNote }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'プロフィール生成に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const updateCurrent = async (patch: Partial<NonNullable<typeof current>>) => {
    if (!current) return;
    const next = {
      ...workspace.onlinePresence,
      [selectedPlatform]: { ...current, ...patch, updatedAt: new Date().toISOString() },
    };
    try {
      const res = await saveKvSection('onlinePresence', next);
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '更新に失敗しました。');
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {PLATFORMS.map((pf) => (
          <button
            key={pf}
            type="button"
            onClick={() => setSelectedPlatform(pf)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedPlatform === pf
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {pf}
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={goalNote}
          onChange={(e) => setGoalNote(e.target.value)}
          placeholder={`任意：${selectedPlatform} で特にアピールしたい専門領域や獲得したい機会`}
          className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
        />
        <button
          type="button"
          disabled={aiLoading}
          onClick={handleGenerate}
          className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {selectedPlatform} 向けブランド設計を生成
        </button>
      </div>

      {!current ? (
        <div className="py-10 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
          「{selectedPlatform} 向けブランド設計を生成」を押すと、検索されやすい見出し・自己紹介文・4週間の発信テーマ・プロフィール点検リストを作成します。
        </div>
      ) : (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-900">ヘッドライン・肩書き見出し</label>
              <button
                type="button"
                onClick={() => copyText('hl', current.headline)}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
              >
                {copied === 'hl' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'hl' ? 'コピー済' : 'コピー'}
              </button>
            </div>
            <input
              type="text"
              value={current.headline}
              onChange={(e) => updateCurrent({ headline: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-900">自己紹介（About / プロフィール本文）</label>
              <button
                type="button"
                onClick={() => copyText('bio', current.bio)}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
              >
                {copied === 'bio' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'bio' ? 'コピー済' : 'コピー'}
              </button>
            </div>
            <textarea
              rows={6}
              value={current.bio}
              onChange={(e) => updateCurrent({ bio: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-900">注目実績・ポートフォリオ掲載案</label>
            <textarea
              rows={4}
              value={current.featuredProjects}
              onChange={(e) => updateCurrent({ featuredProjects: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">4週間の発信テーマカレンダー</h3>
                {!editingCalendar && (
                  <button
                    type="button"
                    onClick={() => {
                      setCalendarDraft(current.contentCalendar.join('\n'));
                      setEditingCalendar(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    編集
                  </button>
                )}
              </div>
              {editingCalendar ? (
                <div className="space-y-2.5">
                  <textarea
                    rows={5}
                    value={calendarDraft}
                    onChange={(e) => setCalendarDraft(e.target.value)}
                    placeholder="1行に1テーマずつ入力"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md leading-relaxed"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingCalendar(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const nextCal = calendarDraft
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        await updateCurrent({ contentCalendar: nextCal });
                        setEditingCalendar(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                    >
                      変更を保存
                    </button>
                  </div>
                </div>
              ) : (
                <ol className="space-y-2 pl-4 list-decimal text-sm text-slate-700">
                  {current.contentCalendar.map((topic, i) => (
                    <li key={i} className="leading-relaxed">
                      {topic}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">プロフィール完成度チェック</h3>
                {!editingAudit && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuditDraft(current.auditChecklist.map((c) => ({ ...c })));
                      setEditingAudit(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    編集
                  </button>
                )}
              </div>
              {editingAudit ? (
                <div className="space-y-2.5">
                  <div className="space-y-2">
                    {auditDraft.map((row, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={row.item}
                          onChange={(e) =>
                            setAuditDraft(
                              auditDraft.map((r, i) => (i === idx ? { ...r, item: e.target.value } : r))
                            )
                          }
                          placeholder="チェック項目を入力"
                          className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                        />
                        <ReorderControls
                          index={idx}
                          total={auditDraft.length}
                          onMoveUp={() => setAuditDraft(moveItem(auditDraft, idx, idx - 1))}
                          onMoveDown={() => setAuditDraft(moveItem(auditDraft, idx, idx + 1))}
                          showGrip={false}
                          compact
                        />
                        <button
                          type="button"
                          onClick={() => setAuditDraft(auditDraft.filter((_, i) => i !== idx))}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md shrink-0"
                          aria-label="項目削除"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setAuditDraft([...auditDraft, { item: '', done: false }])}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      項目を追加
                    </button>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingAudit(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                      >
                        キャンセル
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const cleaned = auditDraft
                            .map((r) => ({ ...r, item: r.item.trim() }))
                            .filter((r) => r.item.length > 0);
                          await updateCurrent({ auditChecklist: cleaned });
                          setEditingAudit(false);
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                      >
                        変更を保存
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {current.auditChecklist.map((check, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        const nextList = current.auditChecklist.map((c, idx) =>
                          idx === i ? { ...c, done: !c.done } : c
                        );
                        updateCurrent({ auditChecklist: nextList });
                      }}
                      className="flex items-start gap-2.5 text-left w-full text-sm"
                    >
                      {check.done ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                      )}
                      <span className={check.done ? 'line-through text-slate-400' : 'text-slate-700'}>
                        {check.item}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
