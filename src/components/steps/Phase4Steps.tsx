import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Pencil,
  PhoneOff,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { apiRequest, reorderEntitiesApi, saveKvSection, type WorkspaceResponse } from '../../lib/api.ts';
import { moveItem, moveItemById, useDragReorder } from '../../lib/reorder.ts';
import type {
  CompanyNotebook,
  CustomInterviewerPersona,
  MockSession,
  MockTurn,
  StarStory,
  WorkspaceData,
} from '../../types.ts';
import { ReorderControls } from '../ReorderControls.tsx';
import { SimpleMarkdown } from '../SimpleMarkdown.tsx';

interface PhaseProps {
  workspace: WorkspaceData;
  onSync: (res: WorkspaceResponse) => void;
  onError: (msg: string) => void;
}

interface Step12Props extends PhaseProps {
  includeWorkspaceData: boolean;
  customPersonas: CustomInterviewerPersona[];
  personasCacheKey: string;
  onUpdateCustomPersonas: (personas: CustomInterviewerPersona[], cacheKey: string) => void;
}

const DEFAULT_PERSONAS = [
  '丁寧で構造的な人事・採用責任者',
  '実績を鋭く深掘りする現場マネージャー',
  '視座とカルチャーを問う役員・最終面接官',
];

const INTERVIEW_FORMATS = [
  'オンライン個人面接（構造化・行動面接）',
  '対面パネル面接（複数面接官）',
  'ケース・課題プレゼンテーション面接',
  '技術・実務ディスカッション面接',
  '役員・最終面接（カルチャー・ビジョン適合）',
];

const COMMON_STAR_QUESTIONS = [
  '複数部門が関わる困難な課題をどのように解決しましたか？',
  '目標達成が危ぶまれた状況で、どのように立て直しましたか？',
  '周囲の反対や意見の対立をどう合意形成へ導きましたか？',
  '限られたリソースや時間の中で大きな成果を出した経験は？',
  '過去の失敗から学び、仕組みを改善したエピソードを教えてください。',
];

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// Manual PCM helpers for Gemini Live API (16kHz input, 24kHz output)
function float32ToPcm16Base64(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

// ============================================================
// STEP 10: 面接形式への準備とプレゼンテーション作成
// ============================================================
export function Step10InterviewPrep({ workspace, onSync, onError }: PhaseProps) {
  const [prep, setPrep] = useState(workspace.interviewPrep);
  const [aiLoading, setAiLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const [editingChecklist, setEditingChecklist] = useState(false);
  const [checklistDraft, setChecklistDraft] = useState<Array<{ id: string; item: string; done: boolean }>>([]);
  const [editingTips, setEditingTips] = useState(false);
  const [tipsDraft, setTipsDraft] = useState('');

  useEffect(() => {
    setPrep(workspace.interviewPrep);
  }, [workspace.interviewPrep]);

  const handleGenerate = async () => {
    setAiLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/ai/interview-prep', {
        method: 'POST',
        body: JSON.stringify({
          selectedFormat: prep.selectedFormat,
          targetRoleContext: prep.targetRoleContext,
        }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '面接プレゼン生成に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const persistPrep = async (next: typeof prep, showNotice = false) => {
    setPrep(next);
    try {
      const res = await saveKvSection('interviewPrep', next);
      onSync(res);
      if (showNotice) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 1800);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : '保存に失敗しました。');
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">対策する面接形式</label>
          <select
            value={prep.selectedFormat}
            onChange={(e) => setPrep({ ...prep, selectedFormat: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            {INTERVIEW_FORMATS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">想定する企業・ポジション・テーマ</label>
          <input
            type="text"
            value={prep.targetRoleContext}
            onChange={(e) => setPrep({ ...prep, targetRoleContext: e.target.value })}
            placeholder="例：SaaS企業のBizOpsマネージャー一次面接"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div className="md:col-span-2 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => persistPrep(prep, true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            {savedNotice && <Check className="w-4 h-4 text-emerald-600" />}
            {savedNotice ? '保存しました' : '編集を保存'}
          </button>
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            AIで準備チェックリストとプレゼンを作成
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">形式別の事前準備チェックリスト</h3>
            {!editingChecklist && (
              <button
                type="button"
                onClick={() => {
                  setChecklistDraft(prep.formatChecklist.map((c) => ({ ...c })));
                  setEditingChecklist(true);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                編集
              </button>
            )}
          </div>
          {editingChecklist ? (
            <div className="space-y-2.5">
              <div className="space-y-2">
                {checklistDraft.map((row, idx) => (
                  <div key={row.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.item}
                      onChange={(e) =>
                        setChecklistDraft(
                          checklistDraft.map((r, i) => (i === idx ? { ...r, item: e.target.value } : r))
                        )
                      }
                      placeholder="準備項目を入力"
                      className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                    />
                    <ReorderControls
                      index={idx}
                      total={checklistDraft.length}
                      onMoveUp={() => setChecklistDraft(moveItem(checklistDraft, idx, idx - 1))}
                      onMoveDown={() => setChecklistDraft(moveItem(checklistDraft, idx, idx + 1))}
                      showGrip={false}
                      compact
                    />
                    <button
                      type="button"
                      onClick={() => setChecklistDraft(checklistDraft.filter((_, i) => i !== idx))}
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
                    setChecklistDraft([...checklistDraft, { id: `ip-${Date.now()}`, item: '', done: false }])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  項目を追加
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingChecklist(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const cleaned = checklistDraft
                        .map((r) => ({ ...r, item: r.item.trim() }))
                        .filter((r) => r.item.length > 0);
                      await persistPrep({ ...prep, formatChecklist: cleaned });
                      setEditingChecklist(false);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                  >
                    変更を保存
                  </button>
                </div>
              </div>
            </div>
          ) : prep.formatChecklist.length === 0 ? (
            <p className="text-xs text-slate-500">AI生成を実行するか「編集」から準備項目を追加できます。</p>
          ) : (
            <div className="space-y-2">
              {prep.formatChecklist.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() =>
                    persistPrep({
                      ...prep,
                      formatChecklist: prep.formatChecklist.map((x) =>
                        x.id === c.id ? { ...x, done: !x.done } : x
                      ),
                    })
                  }
                  className="flex items-start gap-2.5 text-left w-full text-sm"
                >
                  {c.done ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  )}
                  <span className={c.done ? 'line-through text-slate-400' : 'text-slate-700'}>{c.item}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">強い第一印象を与える実践ポイント</h3>
            {!editingTips && (
              <button
                type="button"
                onClick={() => {
                  setTipsDraft(prep.firstImpressionTips.join('\n'));
                  setEditingTips(true);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                編集
              </button>
            )}
          </div>
          {editingTips ? (
            <div className="space-y-2.5">
              <textarea
                rows={5}
                value={tipsDraft}
                onChange={(e) => setTipsDraft(e.target.value)}
                placeholder="1行に1ポイントずつ入力"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md leading-relaxed"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTips(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const cleaned = tipsDraft
                      .split('\n')
                      .map((t) => t.trim())
                      .filter(Boolean);
                    await persistPrep({ ...prep, firstImpressionTips: cleaned });
                    setEditingTips(false);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                >
                  変更を保存
                </button>
              </div>
            </div>
          ) : prep.firstImpressionTips.length === 0 ? (
            <p className="text-xs text-slate-500">開始3分の印象設計ポイントがここに表示されます。「編集」から手動追加も可能です。</p>
          ) : (
            <ul className="pl-4 list-disc space-y-2 text-sm text-slate-700">
              {prep.firstImpressionTips.map((tip, i) => (
                <li key={i} className="leading-relaxed">
                  {tip}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <section className="space-y-5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-900">1分自己紹介スクリプト（冒頭アイスブレイク用）</label>
            {prep.pitch1Min && (
              <button
                type="button"
                onClick={() => copyText('p1', prep.pitch1Min)}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
              >
                {copied === 'p1' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'p1' ? 'コピー済' : 'コピー'}
              </button>
            )}
          </div>
          <textarea
            rows={4}
            value={prep.pitch1Min}
            onChange={(e) => setPrep({ ...prep, pitch1Min: e.target.value })}
            placeholder="AI生成または手動入力で1分間の自己紹介台本を整えましょう。"
            className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-900">3分キャリアプレゼンスクリプト</label>
            {prep.pitch3Min && (
              <button
                type="button"
                onClick={() => copyText('p3', prep.pitch3Min)}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
              >
                {copied === 'p3' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'p3' ? 'コピー済' : 'コピー'}
              </button>
            )}
          </div>
          <textarea
            rows={5}
            value={prep.pitch3Min}
            onChange={(e) => setPrep({ ...prep, pitch3Min: e.target.value })}
            placeholder="過去の実績・現在の強み・入社後の貢献をつなぐ3分プレゼン台本"
            className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-900">5分課題・ポートフォリオプレゼン構成案（スライド設計）</label>
          <textarea
            rows={6}
            value={prep.presentationOutline}
            onChange={(e) => setPrep({ ...prep, presentationOutline: e.target.value })}
            placeholder="スライド1〜5枚の構成と話す要点"
            className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
          />
        </div>
      </section>
    </div>
  );
}

// ============================================================
// STEP 11: STARメソッド回答構成 & 企業調査ノート (Search Grounding)
// ============================================================
export function Step11StarAndResearch({ workspace, onSync, onError }: PhaseProps) {
  const [activeTab, setActiveTab] = useState<'star' | 'research'>('star');

  // STAR state
  const [question, setQuestion] = useState('');
  const [situation, setSituation] = useState('');
  const [task, setTask] = useState('');
  const [action, setAction] = useState('');
  const [result, setResult] = useState('');
  const [polishedAnswer, setPolishedAnswer] = useState('');
  const [followUpQuestions, setFollowUpQuestions] = useState<string[]>([]);
  const [tags, setTags] = useState('');
  const [editingStarId, setEditingStarId] = useState<string | null>(null);
  const [starAiLoading, setStarAiLoading] = useState(false);

  const starFormRef = useRef<HTMLFormElement>(null);

  // Company Research Notebook state
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [userNotes, setUserNotes] = useState('');
  const [researchLoading, setResearchLoading] = useState(false);
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(
    workspace.companyNotebooks[0]?.id ?? null
  );
  const [editingNotebook, setEditingNotebook] = useState(false);
  const [notebookDraft, setNotebookDraft] = useState({
    company: '',
    role: '',
    userNotes: '',
    researchMarkdown: '',
    reverseQuestions: '',
  });

  useEffect(() => {
    setEditingNotebook(false);
  }, [activeNotebookId]);

  const activeNotebook: CompanyNotebook | null =
    workspace.companyNotebooks.find((n) => n.id === activeNotebookId) ?? workspace.companyNotebooks[0] ?? null;

  const openEditNotebook = (nb: CompanyNotebook) => {
    setNotebookDraft({
      company: nb.company,
      role: nb.role,
      userNotes: nb.userNotes,
      researchMarkdown: nb.researchMarkdown,
      reverseQuestions: nb.reverseQuestions.join('\n'),
    });
    setEditingNotebook(true);
  };

  const handleSaveNotebookEdit = async (nb: CompanyNotebook) => {
    if (!notebookDraft.company.trim()) return;
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/company-notebooks', {
        method: 'POST',
        body: JSON.stringify({
          ...nb,
          company: notebookDraft.company.trim(),
          role: notebookDraft.role.trim(),
          userNotes: notebookDraft.userNotes.trim(),
          researchMarkdown: notebookDraft.researchMarkdown,
          reverseQuestions: notebookDraft.reverseQuestions
            .split('\n')
            .map((q) => q.trim())
            .filter(Boolean),
        }),
      });
      onSync(res);
      setEditingNotebook(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : '企業調査ノートの更新に失敗しました。');
    }
  };

  const handleStarPolish = async () => {
    if (!question.trim()) return;
    setStarAiLoading(true);
    try {
      const res = await apiRequest<{
        situation: string;
        task: string;
        action: string;
        result: string;
        polishedAnswer: string;
        followUpQuestions: string[];
      }>('/api/ai/star-polish', {
        method: 'POST',
        body: JSON.stringify({ question, situation, task, action, result }),
      });
      setSituation(res.situation);
      setTask(res.task);
      setAction(res.action);
      setResult(res.result);
      setPolishedAnswer(res.polishedAnswer);
      setFollowUpQuestions(res.followUpQuestions);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'STAR回答の構成に失敗しました。');
    } finally {
      setStarAiLoading(false);
    }
  };

  const handleSaveStar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/star-stories', {
        method: 'POST',
        body: JSON.stringify({
          id: editingStarId ?? undefined,
          question,
          situation,
          task,
          action,
          result,
          polishedAnswer,
          followUpQuestions,
          tags,
        }),
      });
      onSync(res);
      setEditingStarId(null);
      setQuestion('');
      setSituation('');
      setTask('');
      setAction('');
      setResult('');
      setPolishedAnswer('');
      setFollowUpQuestions([]);
      setTags('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'STAR回答の保存に失敗しました。');
    }
  };

  const resetStarForm = () => {
    setEditingStarId(null);
    setQuestion('');
    setSituation('');
    setTask('');
    setAction('');
    setResult('');
    setPolishedAnswer('');
    setFollowUpQuestions([]);
    setTags('');
  };

  const loadStarForEdit = (s: StarStory) => {
    setEditingStarId(s.id);
    setQuestion(s.question);
    setSituation(s.situation);
    setTask(s.task);
    setAction(s.action);
    setResult(s.result);
    setPolishedAnswer(s.polishedAnswer);
    setFollowUpQuestions(s.followUpQuestions);
    setTags(s.tags);
    starFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDeleteStar = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/star-stories/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '削除に失敗しました。');
    }
  };

  const handleCompanyResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim()) return;
    setResearchLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse & { notebook: CompanyNotebook }>('/api/ai/company-research', {
        method: 'POST',
        body: JSON.stringify({ company, role, userNotes }),
      });
      onSync(res);
      setActiveNotebookId(res.notebook.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : '企業調査の実行に失敗しました。');
    } finally {
      setResearchLoading(false);
    }
  };

  const handleDeleteNotebook = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/company-notebooks/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
      if (activeNotebookId === id) setActiveNotebookId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : '削除に失敗しました。');
    }
  };

  const handleReorderStars = async (nextStories: StarStory[]) => {
    try {
      const res = await reorderEntitiesApi(
        'starStories',
        nextStories.map((s) => s.id)
      );
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '並び替えの保存に失敗しました。');
    }
  };

  const starDrag = useDragReorder((draggedId, targetId) => {
    handleReorderStars(moveItemById(workspace.starStories, draggedId, targetId));
  });

  const handleReorderNotebooks = async (nextNotebooks: CompanyNotebook[]) => {
    try {
      const res = await reorderEntitiesApi(
        'companyNotebooks',
        nextNotebooks.map((n) => n.id)
      );
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '並び替えの保存に失敗しました。');
    }
  };

  const notebookDrag = useDragReorder((draggedId, targetId) => {
    handleReorderNotebooks(moveItemById(workspace.companyNotebooks, draggedId, targetId));
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('star')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'star' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          STARメソッド回答ビルダー ({workspace.starStories.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('research')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'research' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          企業調査ノート・検索連携 ({workspace.companyNotebooks.length})
        </button>
      </div>

      {activeTab === 'star' ? (
        <div className="space-y-8">
          <form ref={starFormRef} onSubmit={handleSaveStar} className="space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">想定面接質問 *</label>
              <input
                type="text"
                required
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="例：複数部門が関わる困難な課題をどのように解決しましたか？"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <div className="flex flex-wrap gap-2 text-xs">
                {COMMON_STAR_QUESTIONS.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setQuestion(q)}
                    className="text-left text-blue-700 hover:underline"
                  >
                    + 定番質問{idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">S：状況（Situation）</label>
                <textarea
                  rows={2}
                  value={situation}
                  onChange={(e) => setSituation(e.target.value)}
                  placeholder="いつ・どのチームで・何が起きていたか"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">T：課題・役割（Task）</label>
                <textarea
                  rows={2}
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                  placeholder="自分に求められていた責任・解決すべき目標"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">A：具体的な行動（Action）</label>
                <textarea
                  rows={3}
                  value={action}
                  onChange={(e) => setAction(e.target.value)}
                  placeholder="自分が主体的に意思決定し、どう周囲を動かしたか"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">R：結果・学び（Result）</label>
                <textarea
                  rows={3}
                  value={result}
                  onChange={(e) => setResult(e.target.value)}
                  placeholder="定量成果や組織へのインパクト、得られた再現性"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="タグ（例：リーダーシップ, 業務改善）"
                className="w-64 px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
              <div className="flex flex-wrap items-center gap-2">
                {editingStarId && (
                  <button
                    type="button"
                    onClick={resetStarForm}
                    className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                  >
                    編集をキャンセル
                  </button>
                )}
                <button
                  type="button"
                  disabled={starAiLoading || !question.trim()}
                  onClick={handleStarPolish}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
                >
                  {starAiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  AIでSTAR構成にブラッシュアップ
                </button>
                <button
                  type="submit"
                  disabled={!question.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  {editingStarId ? '変更を保存' : 'ライブラリへ保存'}
                </button>
              </div>
            </div>

            {(polishedAnswer || editingStarId) && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="text-xs font-semibold text-slate-900">完成版STAR回答（そのまま話せる台本）</div>
                <textarea
                  rows={4}
                  value={polishedAnswer}
                  onChange={(e) => setPolishedAnswer(e.target.value)}
                  placeholder="完成版の回答台本を直接編集できます"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md leading-relaxed"
                />
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-800">
                    想定される深掘り質問（1行に1質問）
                  </label>
                  <textarea
                    rows={3}
                    value={followUpQuestions.join('\n')}
                    onChange={(e) =>
                      setFollowUpQuestions(
                        e.target.value
                          .split('\n')
                          .map((q) => q.trim())
                          .filter(Boolean)
                      )
                    }
                    placeholder="面接官から想定される深掘り質問"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md leading-relaxed"
                  />
                </div>
              </div>
            )}
          </form>

          <hr className="border-slate-200" />

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">保存済みSTARエピソードライブラリ</h3>
            {workspace.starStories.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg">
                まだSTAR回答が保存されていません。3〜5個の核となるエピソードを蓄えると多くの面接質問に対応できます。
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {workspace.starStories.map((s, idx) => (
                  <div
                    key={s.id}
                    {...starDrag.getDragProps(s.id, workspace.starStories.length > 1)}
                    className={`p-4 space-y-2 transition-colors ${
                      starDrag.dragOverId === s.id ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-300' : ''
                    } ${starDrag.draggingId === s.id ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{s.question}</div>
                        {s.tags && <div className="text-xs text-slate-500 mt-0.5">{s.tags}</div>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <ReorderControls
                          index={idx}
                          total={workspace.starStories.length}
                          onMoveUp={() => handleReorderStars(moveItem(workspace.starStories, idx, idx - 1))}
                          onMoveDown={() => handleReorderStars(moveItem(workspace.starStories, idx, idx + 1))}
                          compact
                        />
                        <button
                          type="button"
                          onClick={() => loadStarForEdit(s)}
                          className="text-xs font-medium text-blue-700 hover:underline"
                        >
                          編集
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStar(s.id)}
                          className="p-1 text-slate-400 hover:text-red-600"
                          aria-label="削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {s.polishedAnswer && (
                      <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-md">
                        {s.polishedAnswer}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-8">
          <form onSubmit={handleCompanyResearch} className="space-y-4">
            {workspace.applications.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span>ステップ7の応募先から選択：</span>
                {workspace.applications.slice(0, 5).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setCompany(a.company);
                      setRole(a.role);
                    }}
                    className="text-blue-700 hover:underline"
                  >
                    {a.company}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">調査する企業名 *</label>
                <input
                  type="text"
                  required
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="例：Google / ソニーグループ / 株式会社メルカリ"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">応募ポジション</label>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="例：プロダクトマネージャー"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  事前メモ・特に調べたいテーマ（IR・新規事業・競合比較など）
                </label>
                <textarea
                  rows={2}
                  value={userNotes}
                  onChange={(e) => setUserNotes(e.target.value)}
                  placeholder="例：直近1年のAI関連の取り組みと、法人向け事業の成長課題を中心に整理したい"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={researchLoading || !company.trim()}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
              >
                {researchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
                Google検索連携で企業調査ノートを作成
              </button>
            </div>
          </form>

          {workspace.companyNotebooks.length === 0 ? (
            <div className="py-10 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
              企業名を入力して調査を実行すると、最新Web検索に基づく企業ブリーフィング・参照元URL・逆質問集がノートとしてSQLiteに保存されます。
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 border border-slate-200 rounded-lg divide-y divide-slate-200">
                {workspace.companyNotebooks.map((nb, idx) => (
                  <div
                    key={nb.id}
                    {...notebookDrag.getDragProps(nb.id, workspace.companyNotebooks.length > 1)}
                    onClick={() => setActiveNotebookId(nb.id)}
                    className={`p-3.5 flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                      activeNotebook?.id === nb.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    } ${notebookDrag.dragOverId === nb.id ? 'ring-1 ring-inset ring-blue-400 bg-blue-50' : ''} ${
                      notebookDrag.draggingId === nb.id ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{nb.company}</div>
                      <div className="text-xs text-slate-600 truncate">{nb.role}</div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums mt-1">
                        {nb.updatedAt.slice(0, 10)} · 参照 {nb.sources.length} 件
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <ReorderControls
                        index={idx}
                        total={workspace.companyNotebooks.length}
                        onMoveUp={() => handleReorderNotebooks(moveItem(workspace.companyNotebooks, idx, idx - 1))}
                        onMoveDown={() => handleReorderNotebooks(moveItem(workspace.companyNotebooks, idx, idx + 1))}
                        compact
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteNotebook(nb.id);
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                        aria-label="ノート削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {activeNotebook && (
                <div className="lg:col-span-8 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {activeNotebook.company} — 企業調査ノート
                      </h3>
                      <div className="text-xs text-slate-500 mt-0.5">{activeNotebook.role}</div>
                    </div>
                    {!editingNotebook && (
                      <button
                        type="button"
                        onClick={() => openEditNotebook(activeNotebook)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        ノートを編集
                      </button>
                    )}
                  </div>

                  {editingNotebook ? (
                    <div className="space-y-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">企業名 *</label>
                          <input
                            type="text"
                            value={notebookDraft.company}
                            onChange={(e) => setNotebookDraft({ ...notebookDraft, company: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">応募ポジション</label>
                          <input
                            type="text"
                            value={notebookDraft.role}
                            onChange={(e) => setNotebookDraft({ ...notebookDraft, role: e.target.value })}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">自分の調査メモ・着眼点</label>
                        <textarea
                          rows={2}
                          value={notebookDraft.userNotes}
                          onChange={(e) => setNotebookDraft({ ...notebookDraft, userNotes: e.target.value })}
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          企業ブリーフィング本文（Markdown対応）
                        </label>
                        <textarea
                          rows={10}
                          value={notebookDraft.researchMarkdown}
                          onChange={(e) => setNotebookDraft({ ...notebookDraft, researchMarkdown: e.target.value })}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md leading-relaxed"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          面接で使える逆質問リスト（1行に1質問）
                        </label>
                        <textarea
                          rows={4}
                          value={notebookDraft.reverseQuestions}
                          onChange={(e) => setNotebookDraft({ ...notebookDraft, reverseQuestions: e.target.value })}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md leading-relaxed"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingNotebook(false)}
                          className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                        >
                          キャンセル
                        </button>
                        <button
                          type="button"
                          disabled={!notebookDraft.company.trim()}
                          onClick={() => handleSaveNotebookEdit(activeNotebook)}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                        >
                          変更を保存
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {activeNotebook.userNotes && (
                        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 space-y-1">
                          <div className="font-semibold text-slate-900">調査メモ・着眼点</div>
                          <p className="whitespace-pre-line leading-relaxed">{activeNotebook.userNotes}</p>
                        </div>
                      )}

                      <SimpleMarkdown content={activeNotebook.researchMarkdown} />

                      {activeNotebook.reverseQuestions.length > 0 && (
                        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                          <h4 className="text-sm font-semibold text-slate-900">面接で使える逆質問リスト</h4>
                          <ol className="pl-4 list-decimal space-y-1.5 text-sm text-slate-700">
                            {activeNotebook.reverseQuestions.map((rq, i) => (
                              <li key={i}>{rq}</li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </>
                  )}

                  {activeNotebook.sources.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 space-y-1.5">
                      <div className="text-xs font-semibold text-slate-900">Google検索 参照ソース</div>
                      <ul className="space-y-1">
                        {activeNotebook.sources
                          .filter((s) => isSafeHttpUrl(s.uri))
                          .map((src, i) => (
                            <li key={i} className="text-xs">
                              <a
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 hover:underline break-all"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                {src.title}
                              </a>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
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
// STEP 12: Gemini Live 模擬面接 & フォローアップ戦略
// ============================================================
export function Step12MockAndFollowUp({
  workspace,
  onSync,
  onError,
  includeWorkspaceData,
  customPersonas,
  personasCacheKey,
  onUpdateCustomPersonas,
}: Step12Props) {
  const [activeTab, setActiveTab] = useState<'mock' | 'followup'>('mock');
  const [mockMode, setMockMode] = useState<'live-voice' | 'text-chat'>('live-voice');

  // Mock Interview Setup
  const [company, setCompany] = useState(workspace.applications[0]?.company ?? '');
  const [role, setRole] = useState(workspace.applications[0]?.role ?? workspace.identity.targetRole ?? '');
  const [persona, setPersona] = useState(DEFAULT_PERSONAS[0]);
  const [personasLoading, setPersonasLoading] = useState(false);
  const [transcript, setTranscript] = useState<MockTurn[]>([]);
  const [feedback, setFeedback] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);

  // Gemini Live Voice Refs & State
  const [liveState, setLiveState] = useState<'idle' | 'connecting' | 'active'>('idle');
  const [micMuted, setMicMuted] = useState(false);
  const [liveTextInput, setLiveTextInput] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const micMutedRef = useRef<boolean>(false);

  // Follow-up state
  const [followUp, setFollowUp] = useState(workspace.followUp);
  const [fuLoading, setFuLoading] = useState(false);
  const [fuSavedNotice, setFuSavedNotice] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [editingFuChecklist, setEditingFuChecklist] = useState(false);
  const [fuChecklistDraft, setFuChecklistDraft] = useState<Array<{ id: string; item: string; done: boolean }>>([]);

  // Saved Mock Session inline edit state
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editSession, setEditSession] = useState({
    company: '',
    role: '',
    persona: '',
    feedbackMarkdown: '',
  });

  const careerFingerprint = [
    workspace.experiences.map((e) => `${e.id}:${e.title}`).join(','),
    workspace.skills.map((s) => s.name).join(','),
    workspace.identity.targetRole,
    workspace.identity.targetIndustry,
    workspace.identity.selectedStatement.slice(0, 60),
    workspace.careerPaths
      .filter((p) => p.bookmarked)
      .map((p) => p.title)
      .join(','),
    workspace.applications.map((a) => `${a.company}:${a.role}`).join(','),
  ].join('|');

  const fetchTailoredPersonas = async (forceKey: string) => {
    setPersonasLoading(true);
    try {
      const res = await apiRequest<{ personas: CustomInterviewerPersona[] }>('/api/ai/interviewer-personas', {
        method: 'POST',
        body: JSON.stringify({ company, role }),
      });
      onUpdateCustomPersonas(res.personas ?? [], forceKey);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'キャリアに合わせた面接官タイプの生成に失敗しました。');
    } finally {
      setPersonasLoading(false);
    }
  };

  // Auto-generate 3 career-tailored interviewer personas when Mock Interview is opened and opt-in is ON
  useEffect(() => {
    if (!includeWorkspaceData || activeTab !== 'mock') return;
    if (customPersonas.length > 0 && personasCacheKey === careerFingerprint) return;

    let cancelled = false;
    setPersonasLoading(true);
    apiRequest<{ personas: CustomInterviewerPersona[] }>('/api/ai/interviewer-personas', {
      method: 'POST',
      body: JSON.stringify({ company, role }),
    })
      .then((res) => {
        if (!cancelled) {
          onUpdateCustomPersonas(res.personas ?? [], careerFingerprint);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          onError(err instanceof Error ? err.message : 'キャリアに合わせた面接官タイプの生成に失敗しました。');
        }
      })
      .finally(() => {
        if (!cancelled) setPersonasLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [includeWorkspaceData, activeTab, careerFingerprint]);

  // Reset to a default persona if opt-in is turned OFF while a custom persona was selected
  useEffect(() => {
    if (!includeWorkspaceData && !DEFAULT_PERSONAS.includes(persona)) {
      setPersona(DEFAULT_PERSONAS[0]);
    }
  }, [includeWorkspaceData, persona]);

  const selectedCustomPersona = includeWorkspaceData
    ? customPersonas.find((p) => p.id === persona) ?? null
    : null;

  const activePersonaLabel = selectedCustomPersona ? selectedCustomPersona.label : persona;
  const activePersonaPrompt = selectedCustomPersona
    ? `${selectedCustomPersona.label}（評価観点: ${selectedCustomPersona.focus} / 質問スタイル: ${selectedCustomPersona.questioningStyle}）`
    : persona;

  useEffect(() => {
    setFollowUp(workspace.followUp);
  }, [workspace.followUp]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  const stopLiveSession = () => {
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current = [];

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    nextStartTimeRef.current = 0;
    setLiveState('idle');
  };

  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, []);

  const appendLiveTranscript = (speaker: 'interviewer' | 'candidate', chunk: string) => {
    const clean = chunk;
    if (!clean) return;
    setTranscript((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === speaker) {
        return [...prev.slice(0, -1), { ...last, text: last.text + clean }];
      }
      return [...prev, { role: speaker, text: clean, timestamp: new Date().toISOString() }];
    });
  };

  const playPcm24kChunk = (base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const samples = pcm16Base64ToFloat32(base64Audio);
    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
  };

  const startLiveInterview = async () => {
    stopLiveSession();
    setTranscript([]);
    setFeedback('');
    setLiveState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await inputCtx.resume();
      await outputCtx.resume();
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ company, role, persona: activePersonaPrompt });
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live-interview?${qs.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          if (micMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const pcmBase64 = float32ToPcm16Base64(ev.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: pcmBase64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            audio?: string;
            text?: string;
            message?: string;
          };
          if (msg.type === 'ready') {
            setLiveState('active');
          } else if (msg.type === 'audio' && msg.audio) {
            playPcm24kChunk(msg.audio);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendLiveTranscript('candidate', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendLiveTranscript('interviewer', msg.text);
          } else if (msg.type === 'interrupted') {
            activeSourcesRef.current.forEach((s) => {
              try {
                s.stop();
              } catch {
                // ignore
              }
            });
            activeSourcesRef.current = [];
            if (outputCtxRef.current) nextStartTimeRef.current = outputCtxRef.current.currentTime;
          } else if (msg.type === 'error') {
            onError(msg.message || 'Gemini Live接続でエラーが発生しました。');
            stopLiveSession();
          } else if (msg.type === 'closed') {
            setLiveState('idle');
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        onError('Gemini Live WebSocket通信でエラーが発生しました。テキスト模擬面接モードもご利用いただけます。');
        stopLiveSession();
      };

      ws.onclose = () => {
        setLiveState('idle');
      };
    } catch (err) {
      onError(
        err instanceof Error
          ? `マイクアクセスまたはLive接続に失敗しました：${err.message}（マイクが使えない環境ではテキスト模擬面接をお試しください）`
          : 'マイクアクセスに失敗しました。'
      );
      stopLiveSession();
    }
  };

  const sendLiveTextMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveTextInput.trim() || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const text = liveTextInput.trim();
    wsRef.current.send(JSON.stringify({ text }));
    setTranscript((prev) => [...prev, { role: 'candidate', text, timestamp: new Date().toISOString() }]);
    setLiveTextInput('');
  };

  // Text Chat Mock Interview handlers
  const startTextMock = async () => {
    setTranscript([]);
    setFeedback('');
    setChatLoading(true);
    try {
      const res = await apiRequest<{ reply: string }>('/api/ai/mock-chat', {
        method: 'POST',
        body: JSON.stringify({ company, role, persona: activePersonaPrompt, history: [] }),
      });
      setTranscript([{ role: 'interviewer', text: res.reply, timestamp: new Date().toISOString() }]);
    } catch (err) {
      onError(err instanceof Error ? err.message : '模擬面接の開始に失敗しました。');
    } finally {
      setChatLoading(false);
    }
  };

  const sendTextTurn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || chatLoading) return;
    const userMsg = chatInput.trim();
    const updatedHistory: MockTurn[] = [
      ...transcript,
      { role: 'candidate', text: userMsg, timestamp: new Date().toISOString() },
    ];
    setTranscript(updatedHistory);
    setChatInput('');
    setChatLoading(true);
    try {
      const res = await apiRequest<{ reply: string }>('/api/ai/mock-chat', {
        method: 'POST',
        body: JSON.stringify({
          company,
          role,
          persona: activePersonaPrompt,
          history: transcript,
          userMessage: userMsg,
        }),
      });
      setTranscript([
        ...updatedHistory,
        { role: 'interviewer', text: res.reply, timestamp: new Date().toISOString() },
      ]);
    } catch (err) {
      onError(err instanceof Error ? err.message : '応答生成に失敗しました。');
    } finally {
      setChatLoading(false);
    }
  };

  const handleFinishAndEvaluate = async () => {
    if (liveState !== 'idle') stopLiveSession();
    if (transcript.length === 0) return;
    setFeedbackLoading(true);
    try {
      const fb = await apiRequest<{ feedbackMarkdown: string }>('/api/ai/mock-feedback', {
        method: 'POST',
        body: JSON.stringify({ company, role, persona: activePersonaPrompt, transcript }),
      });
      setFeedback(fb.feedbackMarkdown);
      const saved = await apiRequest<WorkspaceResponse>('/api/mock-sessions', {
        method: 'POST',
        body: JSON.stringify({
          company: company || '志望企業',
          role: role || '募集ポジション',
          mode: mockMode,
          persona: activePersonaLabel,
          transcript,
          feedbackMarkdown: fb.feedbackMarkdown,
        }),
      });
      onSync(saved);
    } catch (err) {
      onError(err instanceof Error ? err.message : '講評生成と保存に失敗しました。');
    } finally {
      setFeedbackLoading(false);
    }
  };

  const startEditSession = (sess: MockSession) => {
    setEditingSessionId(sess.id);
    setEditSession({
      company: sess.company,
      role: sess.role,
      persona: sess.persona,
      feedbackMarkdown: sess.feedbackMarkdown,
    });
  };

  const handleSaveSessionEdit = async (sess: MockSession) => {
    if (!editSession.company.trim()) return;
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/mock-sessions', {
        method: 'POST',
        body: JSON.stringify({
          ...sess,
          company: editSession.company.trim(),
          role: editSession.role.trim(),
          persona: editSession.persona.trim(),
          feedbackMarkdown: editSession.feedbackMarkdown,
        }),
      });
      onSync(res);
      setEditingSessionId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : '模擬面接履歴の更新に失敗しました。');
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/mock-sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
      if (editingSessionId === id) setEditingSessionId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : '履歴の削除に失敗しました。');
    }
  };

  const handleReorderSessions = async (nextSessions: MockSession[]) => {
    try {
      const res = await reorderEntitiesApi(
        'mockSessions',
        nextSessions.map((s) => s.id)
      );
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '並び替えの保存に失敗しました。');
    }
  };

  const sessionDrag = useDragReorder((draggedId, targetId) => {
    handleReorderSessions(moveItemById(workspace.mockSessions, draggedId, targetId));
  });

  // Follow-up handlers
  const handleGenerateFollowUp = async () => {
    if (!followUp.company.trim()) return;
    setFuLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/ai/follow-up', {
        method: 'POST',
        body: JSON.stringify({
          company: followUp.company,
          role: followUp.role,
          interviewerName: followUp.interviewerName,
          interviewHighlights: followUp.interviewHighlights,
        }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'フォローアップメール生成に失敗しました。');
    } finally {
      setFuLoading(false);
    }
  };

  const persistFollowUp = async (next: typeof followUp, showNotice = false) => {
    setFollowUp(next);
    try {
      const res = await saveKvSection('followUp', next);
      onSync(res);
      if (showNotice) {
        setFuSavedNotice(true);
        setTimeout(() => setFuSavedNotice(false), 1800);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : '保存に失敗しました。');
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('mock')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'mock' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          模擬面接スタジオ ({workspace.mockSessions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('followup')}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'followup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          面接後フォローアップ戦略
        </button>
      </div>

      {activeTab === 'mock' ? (
        <div className="space-y-8">
          {/* Mock Interview Configuration */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">想定企業名</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="例：株式会社アークAI"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">応募ポジション</label>
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="例：プロダクトマネージャー"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-700">面接官タイプ</label>
                {includeWorkspaceData && (
                  <button
                    type="button"
                    disabled={personasLoading}
                    onClick={() => fetchTailoredPersonas(careerFingerprint)}
                    className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline disabled:opacity-50"
                  >
                    {personasLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    {personasLoading ? 'キャリアから生成中...' : '3タイプ再生成'}
                  </button>
                )}
              </div>
              <select
                value={persona}
                onChange={(e) => setPersona(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <optgroup label="標準の面接官タイプ">
                  {DEFAULT_PERSONAS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </optgroup>
                {includeWorkspaceData && customPersonas.length > 0 && (
                  <optgroup label="あなたのキャリアに沿った面接官タイプ（AI追加）">
                    {customPersonas.map((cp) => (
                      <option key={cp.id} value={cp.id}>
                        {cp.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </section>

          {includeWorkspaceData ? (
            selectedCustomPersona ? (
              <div className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 space-y-1">
                <div className="font-semibold text-slate-900">
                  選択中のカスタム面接官：{selectedCustomPersona.label}
                </div>
                <div>
                  <span className="font-medium text-slate-800">評価観点：</span>
                  {selectedCustomPersona.focus}
                </div>
                <div>
                  <span className="font-medium text-slate-800">質問スタイル：</span>
                  {selectedCustomPersona.questioningStyle}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                {personasLoading
                  ? '各ステップの入力内容をもとに、あなたのキャリア・職種に適した面接官タイプを3種類生成しています...'
                  : customPersonas.length > 0
                  ? `あなたのキャリアに沿った面接官タイプ ${customPersonas.length} 種類が「面接官タイプ」プルダウンに追加されています。`
                  : null}
              </p>
            )
          ) : (
            <p className="text-xs text-slate-500">
              右下の「AIキャリア相談」チャットで「各ステップの入力内容を読み取ってアドバイスに活用する」をONにすると、あなたのキャリアに沿った面接官タイプが3種類自動で追加されます。
            </p>
          )}

          {/* Mode Toggle & Action Controls */}
          <section className="flex flex-wrap items-center justify-between gap-4 border-y border-slate-200 py-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  if (liveState !== 'idle') stopLiveSession();
                  setMockMode('live-voice');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mockMode === 'live-voice'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                Gemini Live リアルタイム音声
              </button>
              <button
                type="button"
                onClick={() => {
                  if (liveState !== 'idle') stopLiveSession();
                  setMockMode('text-chat');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mockMode === 'text-chat'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                テキストチャット模擬面接
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mockMode === 'live-voice' ? (
                liveState === 'idle' ? (
                  <button
                    type="button"
                    onClick={startLiveInterview}
                    className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Mic className="w-4 h-4" />
                    Gemini Live 模擬面接を開始
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setMicMuted((m) => !m)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border whitespace-nowrap ${
                        micMuted
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      {micMuted ? 'マイクミュート中' : 'マイクON'}
                    </button>
                    <button
                      type="button"
                      onClick={stopLiveSession}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md whitespace-nowrap"
                    >
                      <PhoneOff className="w-4 h-4" />
                      通話終了
                    </button>
                  </>
                )
              ) : (
                <button
                  type="button"
                  disabled={chatLoading}
                  onClick={startTextMock}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
                >
                  {chatLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {transcript.length > 0 ? '新しい面接を開始' : 'テキスト模擬面接を開始'}
                </button>
              )}

              {transcript.length > 0 && (
                <button
                  type="button"
                  disabled={feedbackLoading}
                  onClick={handleFinishAndEvaluate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md disabled:opacity-50 whitespace-nowrap"
                >
                  {feedbackLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  講評を作成してSQLiteへ保存
                </button>
              )}
            </div>
          </section>

          {/* Live / Chat Transcript Area */}
          <section className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                {mockMode === 'live-voice'
                  ? liveState === 'active'
                    ? 'Gemini Live 接続中 — マイクに向かって回答してください'
                    : liveState === 'connecting'
                    ? 'Gemini Live へ接続中...'
                    : 'Gemini Live 音声模擬面接（待機中）'
                  : 'テキスト模擬面接セッション'}
              </span>
              <span className="font-mono tabular-nums">発言 {transcript.length} 件</span>
            </div>

            <div className="p-4 space-y-4 min-h-[240px] max-h-[420px] overflow-y-auto bg-white">
              {transcript.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  {mockMode === 'live-voice'
                    ? '「Gemini Live 模擬面接を開始」を押すと、AI面接官が音声で挨拶し質問を始めます。文字起こしもリアルタイムに記録されます。'
                    : '「テキスト模擬面接を開始」を押すと、面接官からの最初の質問が表示されます。'}
                </div>
              ) : (
                transcript.map((turn, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${turn.role === 'candidate' ? 'items-end' : 'items-start'}`}
                  >
                    <div className="text-xs text-slate-400 mb-1">
                      {turn.role === 'interviewer' ? '面接官' : 'あなた'}
                    </div>
                    <div
                      className={`max-w-[85%] px-4 py-2.5 rounded-lg text-sm leading-relaxed whitespace-pre-line ${
                        turn.role === 'candidate'
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-900'
                      }`}
                    >
                      {turn.text}
                    </div>
                  </div>
                ))
              )}
            </div>

            {mockMode === 'text-chat' && transcript.length > 0 && (
              <form onSubmit={sendTextTurn} className="p-3 border-t border-slate-200 bg-slate-50 flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="面接官の質問への回答を入力してEnterで送信..."
                  className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  送信
                </button>
              </form>
            )}

            {mockMode === 'live-voice' && liveState === 'active' && (
              <form onSubmit={sendLiveTextMessage} className="p-3 border-t border-slate-200 bg-slate-50 flex gap-2">
                <input
                  type="text"
                  value={liveTextInput}
                  onChange={(e) => setLiveTextInput(e.target.value)}
                  placeholder="補足テキストを送ることもできます（任意）"
                  className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                />
                <button
                  type="submit"
                  disabled={!liveTextInput.trim()}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap"
                >
                  テキスト送信
                </button>
              </form>
            )}
          </section>

          {/* AI Coaching Feedback */}
          {feedback && (
            <section className="p-5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">AI模擬面接フィードバック</h3>
              <SimpleMarkdown content={feedback} />
            </section>
          )}

          {/* Past Mock Interview Sessions stored in SQLite */}
          {workspace.mockSessions.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">SQLiteに保存済みの模擬面接履歴</h3>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {workspace.mockSessions.map((sess, idx) => {
                  const isEditing = editingSessionId === sess.id;
                  return (
                    <details
                      key={sess.id}
                      open={isEditing || undefined}
                      {...sessionDrag.getDragProps(sess.id, !isEditing && workspace.mockSessions.length > 1)}
                      className={`group p-4 transition-colors ${
                        sessionDrag.dragOverId === sess.id ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-300' : ''
                      } ${sessionDrag.draggingId === sess.id ? 'opacity-50' : ''}`}
                    >
                      <summary className="flex items-center justify-between gap-3 cursor-pointer list-none">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">
                            {sess.company} — {sess.role}
                          </div>
                          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                            <span>{sess.mode === 'live-voice' ? 'Gemini Live 音声' : 'テキストチャット'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{sess.persona}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{sess.createdAt.slice(0, 10)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <ReorderControls
                            index={idx}
                            total={workspace.mockSessions.length}
                            onMoveUp={() => handleReorderSessions(moveItem(workspace.mockSessions, idx, idx - 1))}
                            onMoveDown={() => handleReorderSessions(moveItem(workspace.mockSessions, idx, idx + 1))}
                            compact
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              if (isEditing) setEditingSessionId(null);
                              else startEditSession(sess);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            {isEditing ? '閉じる' : '編集'}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              handleDeleteSession(sess.id);
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            aria-label="履歴削除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </summary>
                      <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
                        {isEditing ? (
                          <div className="space-y-3 p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">企業名 *</label>
                                <input
                                  type="text"
                                  value={editSession.company}
                                  onChange={(e) => setEditSession({ ...editSession, company: e.target.value })}
                                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">ポジション</label>
                                <input
                                  type="text"
                                  value={editSession.role}
                                  onChange={(e) => setEditSession({ ...editSession, role: e.target.value })}
                                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">面接官タイプ</label>
                                <input
                                  type="text"
                                  value={editSession.persona}
                                  onChange={(e) => setEditSession({ ...editSession, persona: e.target.value })}
                                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                講評・振り返りメモ（Markdown対応）
                              </label>
                              <textarea
                                rows={6}
                                value={editSession.feedbackMarkdown}
                                onChange={(e) => setEditSession({ ...editSession, feedbackMarkdown: e.target.value })}
                                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md leading-relaxed"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingSessionId(null)}
                                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                              >
                                キャンセル
                              </button>
                              <button
                                type="button"
                                disabled={!editSession.company.trim()}
                                onClick={() => handleSaveSessionEdit(sess)}
                                className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                              >
                                変更を保存
                              </button>
                            </div>
                          </div>
                        ) : (
                          sess.feedbackMarkdown && (
                            <div>
                              <div className="text-xs font-semibold text-slate-900 mb-1">講評</div>
                              <SimpleMarkdown content={sess.feedbackMarkdown} />
                            </div>
                          )
                        )}
                        {sess.transcript.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-slate-900">対話ログ</div>
                            {sess.transcript.map((t, i) => (
                              <p key={i} className="text-xs text-slate-600 leading-relaxed">
                                <span className="font-medium text-slate-900 mr-1.5">
                                  [{t.role === 'interviewer' ? '面接官' : 'あなた'}]
                                </span>
                                {t.text}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* Follow-up Strategy Tab */
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">面接を受けた企業名 *</label>
              <input
                type="text"
                value={followUp.company}
                onChange={(e) => setFollowUp({ ...followUp, company: e.target.value })}
                placeholder="例：株式会社アークAI"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">応募ポジション</label>
              <input
                type="text"
                value={followUp.role}
                onChange={(e) => setFollowUp({ ...followUp, role: e.target.value })}
                placeholder="例：BizOpsマネージャー"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">面接官のお名前・役職</label>
              <input
                type="text"
                value={followUp.interviewerName}
                onChange={(e) => setFollowUp({ ...followUp, interviewerName: e.target.value })}
                placeholder="例：高橋様（事業開発部長）"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                面接で特に印象に残った話題・確認できたポイント
              </label>
              <textarea
                rows={2}
                value={followUp.interviewHighlights}
                onChange={(e) => setFollowUp({ ...followUp, interviewHighlights: e.target.value })}
                placeholder="例：来期の新規顧客オンボーディング自動化プロジェクトのお話を伺い、前職の経験が直結すると実感した"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => persistFollowUp(followUp, true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                {fuSavedNotice && <Check className="w-4 h-4 text-emerald-600" />}
                {fuSavedNotice ? '保存しました' : 'メモを保存'}
              </button>
              <button
                type="button"
                disabled={fuLoading || !followUp.company.trim()}
                onClick={handleGenerateFollowUp}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
              >
                {fuLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                お礼・フォローアップメールを作成
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-900">面接後お礼メール（24時間以内）</label>
                {followUp.thankYouEmail && (
                  <button
                    type="button"
                    onClick={() => copyText('ty', followUp.thankYouEmail)}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    {copied === 'ty' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied === 'ty' ? 'コピー済' : 'コピー'}
                  </button>
                )}
              </div>
              <textarea
                rows={8}
                value={followUp.thankYouEmail}
                onChange={(e) => setFollowUp({ ...followUp, thankYouEmail: e.target.value })}
                placeholder="AI生成または手動入力で作成できます。"
                className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-900">1週間後の状況確認・関係維持メール</label>
                {followUp.checkInEmail && (
                  <button
                    type="button"
                    onClick={() => copyText('ci', followUp.checkInEmail)}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                  >
                    {copied === 'ci' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied === 'ci' ? 'コピー済' : 'コピー'}
                  </button>
                )}
              </div>
              <textarea
                rows={8}
                value={followUp.checkInEmail}
                onChange={(e) => setFollowUp({ ...followUp, checkInEmail: e.target.value })}
                placeholder="選考結果の連絡を待つ間の丁寧なフォローアップ文面"
                className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-900">面接振り返りログ（次回選考への改善メモ）</label>
              <textarea
                rows={4}
                value={followUp.reflectionNotes}
                onChange={(e) => setFollowUp({ ...followUp, reflectionNotes: e.target.value })}
                placeholder="手応えがあった質問、詰まった質問、次回確認したい条件など"
                className="w-full px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-md"
              />
            </div>

            <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">フォローアップ実行チェックリスト</h3>
                {!editingFuChecklist && (
                  <button
                    type="button"
                    onClick={() => {
                      setFuChecklistDraft(followUp.followUpChecklist.map((c) => ({ ...c })));
                      setEditingFuChecklist(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    編集
                  </button>
                )}
              </div>
              {editingFuChecklist ? (
                <div className="space-y-2.5">
                  <div className="space-y-2">
                    {fuChecklistDraft.map((row, idx) => (
                      <div key={row.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={row.item}
                          onChange={(e) =>
                            setFuChecklistDraft(
                              fuChecklistDraft.map((r, i) => (i === idx ? { ...r, item: e.target.value } : r))
                            )
                          }
                          placeholder="チェック項目を入力"
                          className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                        />
                        <ReorderControls
                          index={idx}
                          total={fuChecklistDraft.length}
                          onMoveUp={() => setFuChecklistDraft(moveItem(fuChecklistDraft, idx, idx - 1))}
                          onMoveDown={() => setFuChecklistDraft(moveItem(fuChecklistDraft, idx, idx + 1))}
                          showGrip={false}
                          compact
                        />
                        <button
                          type="button"
                          onClick={() => setFuChecklistDraft(fuChecklistDraft.filter((_, i) => i !== idx))}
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
                        setFuChecklistDraft([...fuChecklistDraft, { id: `fu-${Date.now()}`, item: '', done: false }])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      項目を追加
                    </button>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingFuChecklist(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                      >
                        キャンセル
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const cleaned = fuChecklistDraft
                            .map((r) => ({ ...r, item: r.item.trim() }))
                            .filter((r) => r.item.length > 0);
                          await persistFollowUp({ ...followUp, followUpChecklist: cleaned });
                          setEditingFuChecklist(false);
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
                  {followUp.followUpChecklist.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        persistFollowUp({
                          ...followUp,
                          followUpChecklist: followUp.followUpChecklist.map((x) =>
                            x.id === c.id ? { ...x, done: !x.done } : x
                          ),
                        })
                      }
                      className="flex items-start gap-2.5 text-left w-full text-sm"
                    >
                      {c.done ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                      )}
                      <span className={c.done ? 'line-through text-slate-400' : 'text-slate-700'}>{c.item}</span>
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
