import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest, reorderEntitiesApi, saveKvSection, type WorkspaceResponse } from '../../lib/api.ts';
import {
  applicationsToCsv,
  applicationsToTsv,
  downloadTextFile,
  parseCsvApplications,
} from '../../lib/csv.ts';
import { exportWorkspaceToOffice } from '../../lib/officeExport.ts';
import { moveItem, moveItemById, useDragReorder } from '../../lib/reorder.ts';
import type {
  ApplicationPriority,
  ApplicationStatus,
  JobApplication,
  NetworkContact,
  WorkspaceData,
} from '../../types.ts';
import { ReorderControls } from '../ReorderControls.tsx';
import { SimpleMarkdown } from '../SimpleMarkdown.tsx';

interface PhaseProps {
  workspace: WorkspaceData;
  onSync: (res: WorkspaceResponse) => void;
  onError: (msg: string) => void;
}

const APP_STATUSES: ApplicationStatus[] = [
  '検討中',
  '応募済',
  '書類通過',
  '一次面接',
  '最終面接',
  '内定',
  '見送り',
];

const PLATFORMS = ['LinkedIn', 'Wantedly', 'Green', 'ビズリーチ', 'リクナビNEXT', '企業直接応募', 'リファラル', 'その他'];

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function statusTextColor(status: ApplicationStatus): string {
  switch (status) {
    case '内定':
      return 'text-emerald-700 font-semibold';
    case '最終面接':
    case '一次面接':
    case '書類通過':
      return 'text-blue-700 font-medium';
    case '応募済':
      return 'text-amber-700 font-medium';
    case '見送り':
      return 'text-slate-400';
    default:
      return 'text-slate-600';
  }
}

// ============================================================
// STEP 7: 応募状況の体系的追跡システム (Googleスプレッドシート互換)
// ============================================================
export function Step7Tracker({ workspace, onSync, onError }: PhaseProps) {
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'すべて' | ApplicationStatus>('すべて');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    company: '',
    role: '',
    platform: 'LinkedIn',
    status: '検討中' as ApplicationStatus,
    appliedDate: new Date().toISOString().slice(0, 10),
    nextActionDate: '',
    priority: '中' as ApplicationPriority,
    url: '',
    notes: '',
  });
  const [tsvCopied, setTsvCopied] = useState(false);
  const [excelBusy, setExcelBusy] = useState(false);
  const [aiAdvice, setAiAdvice] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.applications.filter((app) => {
      if (statusFilter !== 'すべて' && app.status !== statusFilter) return false;
      if (!q) return true;
      return (
        app.company.toLowerCase().includes(q) ||
        app.role.toLowerCase().includes(q) ||
        app.platform.toLowerCase().includes(q) ||
        app.notes.toLowerCase().includes(q)
      );
    });
  }, [workspace.applications, search, statusFilter]);

  const counts = useMemo(() => {
    const total = workspace.applications.length;
    const interviewing = workspace.applications.filter((a) =>
      ['書類通過', '一次面接', '最終面接'].includes(a.status)
    ).length;
    const offers = workspace.applications.filter((a) => a.status === '内定').length;
    return { total, interviewing, offers };
  }, [workspace.applications]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      company: '',
      role: '',
      platform: 'LinkedIn',
      status: '検討中',
      appliedDate: new Date().toISOString().slice(0, 10),
      nextActionDate: '',
      priority: '中',
      url: '',
      notes: '',
    });
    setShowForm(false);
  };

  const openEdit = (app: JobApplication) => {
    setEditingId(app.id);
    setForm({
      company: app.company,
      role: app.role,
      platform: app.platform,
      status: app.status,
      appliedDate: app.appliedDate,
      nextActionDate: app.nextActionDate,
      priority: app.priority,
      url: app.url,
      notes: app.notes,
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.company.trim()) return;
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/applications', {
        method: 'POST',
        body: JSON.stringify({ id: editingId ?? undefined, ...form }),
      });
      onSync(res);
      resetForm();
    } catch (err) {
      onError(err instanceof Error ? err.message : '応募データの保存に失敗しました。');
    }
  };

  const handleInlineStatus = async (app: JobApplication, status: ApplicationStatus) => {
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/applications', {
        method: 'POST',
        body: JSON.stringify({ ...app, status }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ステータス更新に失敗しました。');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/applications/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '削除に失敗しました。');
    }
  };

  const isFiltered = search.trim() !== '' || statusFilter !== 'すべて';

  const handleReorderApps = async (nextApps: JobApplication[]) => {
    try {
      const res = await reorderEntitiesApi(
        'applications',
        nextApps.map((a) => a.id)
      );
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '並び替えの保存に失敗しました。');
    }
  };

  const appDrag = useDragReorder((draggedId, targetId) => {
    if (isFiltered) return;
    handleReorderApps(moveItemById(workspace.applications, draggedId, targetId));
  });

  const handleExportCsv = () => {
    const csv = applicationsToCsv(workspace.applications);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`job_applications_${stamp}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleExportExcel = async () => {
    setExcelBusy(true);
    try {
      await exportWorkspaceToOffice('xlsx', {
        scope: 'current',
        activeStep: 7,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Excel (.xlsx) の出力に失敗しました。');
    } finally {
      setExcelBusy(false);
    }
  };

  const handleCopyTsv = () => {
    navigator.clipboard.writeText(applicationsToTsv(workspace.applications));
    setTsvCopied(true);
    setTimeout(() => setTsvCopied(false), 2000);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rows = parseCsvApplications(text);
      if (rows.length === 0) {
        onError('インポートできるデータ行が見つかりませんでした。');
        return;
      }
      const res = await apiRequest<WorkspaceResponse>('/api/applications/bulk', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'CSVインポートに失敗しました。');
    } finally {
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  const handleAiAdvice = async () => {
    setAiLoading(true);
    try {
      const res = await apiRequest<{ advice: string }>('/api/ai/tracker-advice', { method: 'POST' });
      setAiAdvice(res.advice);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'AI分析に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact KPI Row */}
      <div className="grid grid-cols-3 gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="text-xs text-slate-500">管理中の応募機会</div>
          <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">{counts.total}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">書類通過・選考進行中</div>
          <div className="text-2xl font-semibold text-blue-700 font-mono tabular-nums mt-0.5">{counts.interviewing}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">内定獲得</div>
          <div className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums mt-0.5">{counts.offers}</div>
        </div>
      </div>

      {/* Toolbar: Spreadsheet Actions + Add */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (showForm) resetForm();
              else setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            応募を追加
          </button>
          <button
            type="button"
            onClick={handleCopyTsv}
            disabled={workspace.applications.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {tsvCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Table2 className="w-3.5 h-3.5" />}
            {tsvCopied ? 'シート貼付用TSVをコピー済' : 'Googleスプレッドシートへ貼付コピー'}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={excelBusy || workspace.applications.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {excelBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            )}
            Excel出力
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={workspace.applications.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            CSV出力
          </button>
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            CSV取込
          </button>
          <input ref={csvInputRef} type="file" accept=".csv,text/csv" onChange={handleImportCsv} className="hidden" />
        </div>

        <button
          type="button"
          onClick={handleAiAdvice}
          disabled={aiLoading || workspace.applications.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          AIパイプライン分析
        </button>
      </div>

      {/* Add/Edit Form */}
      {showForm && (
        <form onSubmit={handleSave} className="p-5 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">企業名 *</label>
            <input
              type="text"
              required
              value={form.company}
              onChange={(e) => setForm({ ...form, company: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ポジション</label>
            <input
              type="text"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">求人プラットフォーム</label>
            <select
              value={form.platform}
              onChange={(e) => setForm({ ...form, platform: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ステータス</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as ApplicationStatus })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            >
              {APP_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">応募日</label>
            <input
              type="date"
              value={form.appliedDate}
              onChange={(e) => setForm({ ...form, appliedDate: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">次回アクション期限</label>
            <input
              type="date"
              value={form.nextActionDate}
              onChange={(e) => setForm({ ...form, nextActionDate: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">優先度</label>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as ApplicationPriority })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            >
              <option value="高">高</option>
              <option value="中">中</option>
              <option value="低">低</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">求人URL（https://）</label>
            <input
              type="url"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">メモ・次回アクション内容</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="面接官メモ、紹介者名、提出書類バージョンなど"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>
          <div className="md:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
            >
              キャンセル
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
            >
              {editingId ? '変更を保存' : 'SQLiteへ登録'}
            </button>
          </div>
        </form>
      )}

      {aiAdvice && (
        <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">AIパイプライン分析・今週の優先アクション</h3>
            <button
              type="button"
              onClick={() => setAiAdvice(null)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              閉じる
            </button>
          </div>
          <SimpleMarkdown content={aiAdvice} />
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="企業名・職種・メモで検索"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['すべて', ...APP_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Spreadsheet Table */}
      {filtered.length === 0 ? (
        <div className="py-10 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
          条件に一致する応募データがありません。「応募を追加」または「CSV取込」から管理を開始してください。
        </div>
      ) : (
        <div className="space-y-2">
          {isFiltered && workspace.applications.length > 1 && (
            <p className="text-xs text-slate-500">
              検索・ステータス絞り込みを解除すると、行のドラッグまたは上下ボタンで並び替えができます。
            </p>
          )}
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  {workspace.applications.length > 1 && (
                    <th className="py-2.5 pl-2.5 pr-1 whitespace-nowrap">順序</th>
                  )}
                  <th className="py-2.5 px-3.5 whitespace-nowrap">企業 / ポジション</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">経路</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ステータス</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">優先</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">応募日</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">次回期限</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">メモ</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((app, idx) => (
                  <tr
                    key={app.id}
                    {...appDrag.getDragProps(app.id, !isFiltered && workspace.applications.length > 1)}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      appDrag.dragOverId === app.id ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-300' : ''
                    } ${appDrag.draggingId === app.id ? 'opacity-50' : ''}`}
                  >
                    {workspace.applications.length > 1 && (
                      <td className="py-2.5 pl-2 pr-1 whitespace-nowrap">
                        <ReorderControls
                          index={idx}
                          total={filtered.length}
                          disabled={isFiltered}
                          showGrip={!isFiltered}
                          compact
                          onMoveUp={() => handleReorderApps(moveItem(workspace.applications, idx, idx - 1))}
                          onMoveDown={() => handleReorderApps(moveItem(workspace.applications, idx, idx + 1))}
                        />
                      </td>
                    )}
                    <td className="py-2.5 px-3.5 min-w-[200px]">
                    <div className="font-medium text-slate-900 flex items-center gap-1.5">
                      <span>{app.company}</span>
                      {app.url && isSafeHttpUrl(app.url) && (
                        <a
                          href={app.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-400 hover:text-blue-700"
                          aria-label="求人リンクを開く"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">{app.role}</div>
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">{app.platform}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <select
                      value={app.status}
                      onChange={(e) => handleInlineStatus(app, e.target.value as ApplicationStatus)}
                      className={`text-xs bg-transparent border border-slate-200 rounded px-2 py-1 ${statusTextColor(
                        app.status
                      )}`}
                    >
                      {APP_STATUSES.map((s) => (
                        <option key={s} value={s} className="text-slate-900 font-normal">
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">{app.priority}</td>
                  <td className="py-2.5 px-3 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
                    {app.appliedDate || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
                    {app.nextActionDate || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-600 max-w-[220px] truncate" title={app.notes}>
                    {app.notes || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(app)}
                      className="text-xs font-medium text-blue-700 hover:underline mr-3"
                    >
                      編集
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(app.id)}
                      className="text-slate-400 hover:text-red-600 align-middle"
                      aria-label="削除"
                    >
                      <Trash2 className="w-3.5 h-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// STEP 8: ネットワーキングとアウトリーチメッセージ作成
// ============================================================
export function Step8Networking({ workspace, onSync, onError }: PhaseProps) {
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [relationship, setRelationship] = useState('前職の同僚・知人');
  const [channel, setChannel] = useState('LinkedIn');
  const [notes, setNotes] = useState('');

  const [selectedContactId, setSelectedContactId] = useState<string>('');
  const [purpose, setPurpose] = useState('情報収集インタビュー（カジュアル面談）の依頼');
  const [aiLoading, setAiLoading] = useState(false);
  const [generated, setGenerated] = useState<{
    subject: string;
    message: string;
    followUpMessage: string;
    tips: string[];
  } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [editContact, setEditContact] = useState<{
    name: string;
    company: string;
    role: string;
    relationship: string;
    channel: string;
    status: string;
    lastContactDate: string;
    notes: string;
    outreachDraft: string;
  }>({
    name: '',
    company: '',
    role: '',
    relationship: '前職の同僚・知人',
    channel: 'LinkedIn',
    status: 'アプローチ前',
    lastContactDate: '',
    notes: '',
    outreachDraft: '',
  });

  const selectedContact = workspace.contacts.find((c) => c.id === selectedContactId) ?? null;

  const startEditContact = (c: NetworkContact) => {
    setEditingContactId(c.id);
    setEditContact({
      name: c.name,
      company: c.company,
      role: c.role,
      relationship: c.relationship,
      channel: c.channel,
      status: c.status,
      lastContactDate: c.lastContactDate,
      notes: c.notes,
      outreachDraft: c.outreachDraft,
    });
  };

  const handleSaveEditContact = async (c: NetworkContact) => {
    if (!editContact.name.trim()) return;
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({
          ...c,
          name: editContact.name.trim(),
          company: editContact.company.trim(),
          role: editContact.role.trim(),
          relationship: editContact.relationship,
          channel: editContact.channel,
          status: editContact.status,
          lastContactDate: editContact.lastContactDate,
          notes: editContact.notes.trim(),
          outreachDraft: editContact.outreachDraft,
        }),
      });
      onSync(res);
      setEditingContactId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : '連絡先の更新に失敗しました。');
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({
          name,
          company,
          role,
          relationship,
          channel,
          status: 'アプローチ前',
          lastContactDate: new Date().toISOString().slice(0, 10),
          notes,
          outreachDraft: '',
        }),
      });
      onSync(res);
      setName('');
      setCompany('');
      setRole('');
      setNotes('');
    } catch (err) {
      onError(err instanceof Error ? err.message : '連絡先の保存に失敗しました。');
    }
  };

  const handleUpdateContactStatus = async (c: NetworkContact, status: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ ...c, status, lastContactDate: new Date().toISOString().slice(0, 10) }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '更新に失敗しました。');
    }
  };

  const handleDeleteContact = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/contacts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
      if (selectedContactId === id) setSelectedContactId('');
    } catch (err) {
      onError(err instanceof Error ? err.message : '削除に失敗しました。');
    }
  };

  const handleReorderContacts = async (nextContacts: NetworkContact[]) => {
    try {
      const res = await reorderEntitiesApi(
        'contacts',
        nextContacts.map((c) => c.id)
      );
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '並び替えの保存に失敗しました。');
    }
  };

  const contactDrag = useDragReorder((draggedId, targetId) => {
    handleReorderContacts(moveItemById(workspace.contacts, draggedId, targetId));
  });

  const handleGenerateOutreach = async () => {
    setAiLoading(true);
    try {
      const target = selectedContact ?? {
        name: name || '担当者様',
        company: company || '志望企業',
        role: role || '現場マネージャー',
        relationship,
        channel,
        notes,
      };
      const result = await apiRequest<{
        subject: string;
        message: string;
        followUpMessage: string;
        tips: string[];
      }>('/api/ai/outreach-message', {
        method: 'POST',
        body: JSON.stringify({
          contactName: target.name,
          company: target.company,
          role: target.role,
          relationship: target.relationship,
          channel: target.channel,
          purpose,
          notes: target.notes,
        }),
      });
      setGenerated(result);
      if (selectedContact) {
        const res = await apiRequest<WorkspaceResponse>('/api/contacts', {
          method: 'POST',
          body: JSON.stringify({
            ...selectedContact,
            outreachDraft: `件名: ${result.subject}\n\n${result.message}`,
          }),
        });
        onSync(res);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'メッセージ作成に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="space-y-8">
      {/* Add Contact */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900 border-b border-slate-200 pb-2">
          1. 専門的なつながり（コンタクト）を記録
        </h2>
        <form onSubmit={handleAddContact} className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="氏名 *"
            className="px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <input
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="企業・組織名"
            className="px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <input
            type="text"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="役職・専門"
            className="px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <select
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="前職の同僚・知人">前職の同僚・知人</option>
            <option value="アルムナイ・卒業生">アルムナイ・卒業生</option>
            <option value="勉強会・イベントでの接点">勉強会・イベントでの接点</option>
            <option value="採用担当者・リクルーター">採用担当者・リクルーター</option>
            <option value="新規アプローチ（コールド）">新規アプローチ（コールド）</option>
          </select>
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="LinkedIn">LinkedIn</option>
            <option value="メール">メール</option>
            <option value="Wantedly / YOUTRUST">Wantedly / YOUTRUST</option>
            <option value="X (DM)">X (DM)</option>
            <option value="紹介経由">紹介経由</option>
          </select>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="共通点・話したいテーマ"
            className="px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <div className="md:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={!name.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              コンタクトを保存
            </button>
          </div>
        </form>

        {workspace.contacts.length > 0 && (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {workspace.contacts.map((c, idx) => {
              const isEditing = editingContactId === c.id;
              return (
                <div
                  key={c.id}
                  {...contactDrag.getDragProps(c.id, !isEditing && workspace.contacts.length > 1)}
                  className={`p-3.5 transition-colors ${
                    selectedContactId === c.id && !isEditing ? 'bg-blue-50/60' : ''
                  } ${contactDrag.dragOverId === c.id ? 'bg-blue-50/80 ring-1 ring-inset ring-blue-300' : ''} ${
                    contactDrag.draggingId === c.id ? 'opacity-50' : ''
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">氏名 *</label>
                          <input
                            type="text"
                            value={editContact.name}
                            onChange={(e) => setEditContact({ ...editContact, name: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">企業・組織名</label>
                          <input
                            type="text"
                            value={editContact.company}
                            onChange={(e) => setEditContact({ ...editContact, company: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">役職・専門</label>
                          <input
                            type="text"
                            value={editContact.role}
                            onChange={(e) => setEditContact({ ...editContact, role: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">関係性</label>
                          <select
                            value={editContact.relationship}
                            onChange={(e) => setEditContact({ ...editContact, relationship: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                          >
                            <option value="前職の同僚・知人">前職の同僚・知人</option>
                            <option value="アルムナイ・卒業生">アルムナイ・卒業生</option>
                            <option value="勉強会・イベントでの接点">勉強会・イベントでの接点</option>
                            <option value="採用担当者・リクルーター">採用担当者・リクルーター</option>
                            <option value="新規アプローチ（コールド）">新規アプローチ（コールド）</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">連絡チャネル</label>
                          <select
                            value={editContact.channel}
                            onChange={(e) => setEditContact({ ...editContact, channel: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                          >
                            <option value="LinkedIn">LinkedIn</option>
                            <option value="メール">メール</option>
                            <option value="Wantedly / YOUTRUST">Wantedly / YOUTRUST</option>
                            <option value="X (DM)">X (DM)</option>
                            <option value="紹介経由">紹介経由</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">最終連絡日</label>
                          <input
                            type="date"
                            value={editContact.lastContactDate}
                            onChange={(e) => setEditContact({ ...editContact, lastContactDate: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md font-mono tabular-nums"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">共通点・メモ</label>
                        <input
                          type="text"
                          value={editContact.notes}
                          onChange={(e) => setEditContact({ ...editContact, notes: e.target.value })}
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">保存済み文面ドラフト</label>
                        <textarea
                          rows={3}
                          value={editContact.outreachDraft}
                          onChange={(e) => setEditContact({ ...editContact, outreachDraft: e.target.value })}
                          placeholder="下部のAI文面作成で自動保存されるほか、直接編集もできます"
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingContactId(null)}
                          className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                        >
                          キャンセル
                        </button>
                        <button
                          type="button"
                          disabled={!editContact.name.trim()}
                          onClick={() => handleSaveEditContact(c)}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                        >
                          変更を保存
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-semibold text-slate-900">
                          {c.name}{' '}
                          <span className="font-normal text-slate-500 text-xs">
                            {c.company} {c.role}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                          <span>{c.relationship}</span>
                          <span aria-hidden="true">·</span>
                          <span>{c.channel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">最終連絡 {c.lastContactDate || '—'}</span>
                        </div>
                        {c.notes && <p className="text-xs text-slate-600">{c.notes}</p>}
                        {c.outreachDraft && (
                          <p className="text-xs text-slate-500 line-clamp-2 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200 whitespace-pre-line">
                            {c.outreachDraft}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <ReorderControls
                          index={idx}
                          total={workspace.contacts.length}
                          onMoveUp={() => handleReorderContacts(moveItem(workspace.contacts, idx, idx - 1))}
                          onMoveDown={() => handleReorderContacts(moveItem(workspace.contacts, idx, idx + 1))}
                          compact
                        />
                        <select
                          value={c.status}
                          onChange={(e) => handleUpdateContactStatus(c, e.target.value)}
                          className="text-xs border border-slate-300 rounded px-2 py-1 bg-white"
                        >
                          <option value="アプローチ前">アプローチ前</option>
                          <option value="送信済み">送信済み</option>
                          <option value="返信待ち">返信待ち</option>
                          <option value="面談設定済">面談設定済</option>
                          <option value="関係維持中">関係維持中</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setSelectedContactId(c.id)}
                          className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                        >
                          文面作成に選択
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditContact(c)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          編集
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteContact(c.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600"
                          aria-label="削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* AI Outreach Message Generator */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900 border-b border-slate-200 pb-2">
          2. AIアウトリーチ・関係維持メッセージ作成
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">送信先の選択</label>
            <select
              value={selectedContactId}
              onChange={(e) => setSelectedContactId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="">（上の入力欄の内容で作成）</option>
              {workspace.contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.company} ({c.role})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">メッセージの目的</label>
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="情報収集インタビュー（カジュアル面談）の依頼">情報収集インタビュー（カジュアル面談）の依頼</option>
              <option value="リファラル・社内紹介の相談">リファラル・社内紹介の相談</option>
              <option value="採用担当者・現場責任者への直接アプローチ">採用担当者・現場責任者への直接アプローチ</option>
              <option value="面談後のお礼と定期的な関係維持">面談後のお礼と定期的な関係維持</option>
            </select>
          </div>
          <div className="md:col-span-2 flex justify-end">
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleGenerateOutreach}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              アウトリーチ文面を生成
            </button>
          </div>
        </div>

        {generated && (
          <div className="space-y-4 pt-2">
            <div className="p-4 border border-slate-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-slate-900">初回アウトリーチ文面</div>
                <button
                  type="button"
                  onClick={() => copyText('outreach', `件名: ${generated.subject}\n\n${generated.message}`)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                >
                  {copied === 'outreach' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'outreach' ? 'コピー済' : 'コピー'}
                </button>
              </div>
              <div className="text-xs text-slate-500">件名：{generated.subject}</div>
              <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">{generated.message}</p>
            </div>

            <div className="p-4 border border-slate-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-slate-900">フォローアップ・関係維持メッセージ</div>
                <button
                  type="button"
                  onClick={() => copyText('follow', generated.followUpMessage)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                >
                  {copied === 'follow' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'follow' ? 'コピー済' : 'コピー'}
                </button>
              </div>
              <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">{generated.followUpMessage}</p>
            </div>

            {generated.tips.length > 0 && (
              <div className="text-xs text-slate-600 space-y-1">
                <div className="font-semibold text-slate-900">返信率を高めるポイント</div>
                <ul className="pl-4 list-disc space-y-1">
                  {generated.tips.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================
// STEP 9: ネットワーク拡大による戦略的アプローチ
// ============================================================
export function Step9StrategicApproach({ workspace, onSync, onError }: PhaseProps) {
  const [data, setData] = useState(workspace.strategicApproach);
  const [aiLoading, setAiLoading] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Inline edit states
  const [editingOverview, setEditingOverview] = useState(false);
  const [overviewDraft, setOverviewDraft] = useState('');
  const [editingChannels, setEditingChannels] = useState(false);
  const [channelsDraft, setChannelsDraft] = useState<Array<{ name: string; tactics: string; frequency: string }>>([]);
  const [editingQuestions, setEditingQuestions] = useState(false);
  const [questionsDraft, setQuestionsDraft] = useState('');
  const [editingActions, setEditingActions] = useState(false);
  const [actionsDraft, setActionsDraft] = useState<Array<{ id: string; text: string; done: boolean }>>([]);

  useEffect(() => {
    setData(workspace.strategicApproach);
  }, [workspace.strategicApproach]);

  const persistStrategic = async (next: typeof data, showNotice = false) => {
    setData(next);
    try {
      const res = await saveKvSection('strategicApproach', next);
      onSync(res);
      if (showNotice) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 1800);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : '保存に失敗しました。');
    }
  };

  const handleGenerate = async () => {
    setAiLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/ai/networking-strategy', {
        method: 'POST',
        body: JSON.stringify({
          targetCompaniesNote: data.targetCompaniesNote,
          networkingGoal: data.networkingGoal,
        }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '戦略生成に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const toggleAction = async (id: string) => {
    const next = {
      ...data,
      actionItems: data.actionItems.map((a) => (a.id === id ? { ...a, done: !a.done } : a)),
    };
    await persistStrategic(next);
  };

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">ターゲット企業群・関心コミュニティ</label>
          <input
            type="text"
            value={data.targetCompaniesNote}
            onChange={(e) => setData({ ...data, targetCompaniesNote: e.target.value })}
            placeholder="例：シリーズB以降のB2B SaaS、AIプロダクト開発企業、プロダクト系コミュニティ"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">ネットワーキング目標</label>
          <input
            type="text"
            value={data.networkingGoal}
            onChange={(e) => setData({ ...data, networkingGoal: e.target.value })}
            placeholder="例：月4回のカジュアル面談と、リファラル経由の選考ルート2件確保"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div className="md:col-span-2 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => persistStrategic(data, true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            {savedNotice && <Check className="w-4 h-4 text-emerald-600" />}
            {savedNotice ? '基本設定を保存しました' : '基本設定を保存'}
          </button>
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            AIでネットワーク拡大戦略を設計
          </button>
        </div>
      </section>

      {!data.strategyOverview && data.channels.length === 0 && !editingOverview ? (
        <div className="py-10 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
          求人サイト応募以外のチャネル（アルムナイ・勉強会・カジュアル面談・リファラル）を活用した戦略的アプローチをAIで設計します。
        </div>
      ) : (
        <div className="space-y-6">
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">全体アプローチ方針</h3>
              {!editingOverview && (
                <button
                  type="button"
                  onClick={() => {
                    setOverviewDraft(data.strategyOverview);
                    setEditingOverview(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  編集
                </button>
              )}
            </div>
            {editingOverview ? (
              <div className="space-y-2.5">
                <textarea
                  rows={4}
                  value={overviewDraft}
                  onChange={(e) => setOverviewDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md leading-relaxed"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingOverview(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await persistStrategic({ ...data, strategyOverview: overviewDraft.trim() });
                      setEditingOverview(false);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                  >
                    変更を保存
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{data.strategyOverview}</p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">チャネル別アプローチ戦術</h3>
              {!editingChannels && (
                <button
                  type="button"
                  onClick={() => {
                    setChannelsDraft(data.channels.map((ch) => ({ ...ch })));
                    setEditingChannels(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  編集
                </button>
              )}
            </div>
            {editingChannels ? (
              <div className="p-4 border border-slate-200 rounded-lg space-y-3 bg-slate-50">
                {channelsDraft.map((ch, idx) => (
                  <div key={idx} className="p-3 bg-white border border-slate-200 rounded-md space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ch.name}
                        onChange={(e) =>
                          setChannelsDraft(
                            channelsDraft.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                          )
                        }
                        placeholder="チャネル名（例：アルムナイ・勉強会）"
                        className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={ch.frequency}
                        onChange={(e) =>
                          setChannelsDraft(
                            channelsDraft.map((c, i) => (i === idx ? { ...c, frequency: e.target.value } : c))
                          )
                        }
                        placeholder="頻度（例：週2回）"
                        className="w-36 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                      />
                      <ReorderControls
                        index={idx}
                        total={channelsDraft.length}
                        onMoveUp={() => setChannelsDraft(moveItem(channelsDraft, idx, idx - 1))}
                        onMoveDown={() => setChannelsDraft(moveItem(channelsDraft, idx, idx + 1))}
                        showGrip={false}
                        compact
                      />
                      <button
                        type="button"
                        onClick={() => setChannelsDraft(channelsDraft.filter((_, i) => i !== idx))}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md shrink-0"
                        aria-label="チャネル削除"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={ch.tactics}
                      onChange={(e) =>
                        setChannelsDraft(
                          channelsDraft.map((c, i) => (i === idx ? { ...c, tactics: e.target.value } : c))
                        )
                      }
                      placeholder="具体的な戦術"
                      className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setChannelsDraft([...channelsDraft, { name: '', frequency: '', tactics: '' }])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    チャネルを追加
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingChannels(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const cleaned = channelsDraft
                          .map((c) => ({
                            name: c.name.trim(),
                            frequency: c.frequency.trim(),
                            tactics: c.tactics.trim(),
                          }))
                          .filter((c) => c.name || c.tactics);
                        await persistStrategic({ ...data, channels: cleaned });
                        setEditingChannels(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                    >
                      変更を保存
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.channels.map((ch, idx) => (
                  <div key={idx} className="p-4 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900">{ch.name}</h4>
                      <span className="text-xs text-slate-500 font-mono">{ch.frequency}</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{ch.tactics}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">情報収集面談（カジュアル面談）の質問バンク</h3>
                {!editingQuestions && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionsDraft(data.informationalQuestions.join('\n'));
                      setEditingQuestions(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    編集
                  </button>
                )}
              </div>
              {editingQuestions ? (
                <div className="space-y-2.5">
                  <textarea
                    rows={6}
                    value={questionsDraft}
                    onChange={(e) => setQuestionsDraft(e.target.value)}
                    placeholder="1行に1質問ずつ入力"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md leading-relaxed"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingQuestions(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const cleaned = questionsDraft
                          .split('\n')
                          .map((q) => q.trim())
                          .filter(Boolean);
                        await persistStrategic({ ...data, informationalQuestions: cleaned });
                        setEditingQuestions(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                    >
                      変更を保存
                    </button>
                  </div>
                </div>
              ) : (
                <ol className="pl-4 list-decimal space-y-2 text-sm text-slate-700">
                  {data.informationalQuestions.map((q, i) => (
                    <li key={i} className="leading-relaxed">
                      {q}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">ネットワーク拡大アクションチェックリスト</h3>
                {!editingActions && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsDraft(data.actionItems.map((a) => ({ ...a })));
                      setEditingActions(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    編集
                  </button>
                )}
              </div>
              {editingActions ? (
                <div className="space-y-2.5">
                  <div className="space-y-2">
                    {actionsDraft.map((row, idx) => (
                      <div key={row.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={row.text}
                          onChange={(e) =>
                            setActionsDraft(
                              actionsDraft.map((r, i) => (i === idx ? { ...r, text: e.target.value } : r))
                            )
                          }
                          placeholder="アクション項目を入力"
                          className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                        />
                        <ReorderControls
                          index={idx}
                          total={actionsDraft.length}
                          onMoveUp={() => setActionsDraft(moveItem(actionsDraft, idx, idx - 1))}
                          onMoveDown={() => setActionsDraft(moveItem(actionsDraft, idx, idx + 1))}
                          showGrip={false}
                          compact
                        />
                        <button
                          type="button"
                          onClick={() => setActionsDraft(actionsDraft.filter((_, i) => i !== idx))}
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
                      onClick={() =>
                        setActionsDraft([...actionsDraft, { id: `na-${Date.now()}`, text: '', done: false }])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      項目を追加
                    </button>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingActions(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                      >
                        キャンセル
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const cleaned = actionsDraft
                            .map((r) => ({ ...r, text: r.text.trim() }))
                            .filter((r) => r.text.length > 0);
                          await persistStrategic({ ...data, actionItems: cleaned });
                          setEditingActions(false);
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
                  {data.actionItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleAction(item.id)}
                      className="flex items-start gap-2.5 text-left w-full text-sm"
                    >
                      {item.done ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                      )}
                      <span className={item.done ? 'line-through text-slate-400' : 'text-slate-700'}>
                        {item.text}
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
