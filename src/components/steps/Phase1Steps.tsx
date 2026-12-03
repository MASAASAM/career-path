import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiRequest, saveKvSection, type WorkspaceResponse } from '../../lib/api.ts';
import type { CareerPathItem, ExperienceItem, TransferableSkill, WorkspaceData } from '../../types.ts';

interface PhaseProps {
  workspace: WorkspaceData;
  onSync: (res: WorkspaceResponse) => void;
  onError: (msg: string) => void;
}

// ============================================================
// STEP 1: 汎用スキルの特定と明確化
// ============================================================
export function Step1Skills({ workspace, onSync, onError }: PhaseProps) {
  const [title, setTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [period, setPeriod] = useState('');
  const [description, setDescription] = useState('');
  const [achievements, setAchievements] = useState('');
  const [focusNote, setFocusNote] = useState('');
  const [savingExp, setSavingExp] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  const [manualSkillOpen, setManualSkillOpen] = useState(false);
  const [skillName, setSkillName] = useState('');
  const [skillCat, setSkillCat] = useState('課題解決・分析');
  const [skillEvidence, setSkillEvidence] = useState('');
  const [skillFuture, setSkillFuture] = useState('');
  const [skillPhrasing, setSkillPhrasing] = useState('');

  const handleAddExperience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSavingExp(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/experiences', {
        method: 'POST',
        body: JSON.stringify({ title, organization, period, description, achievements }),
      });
      onSync(res);
      setTitle('');
      setOrganization('');
      setPeriod('');
      setDescription('');
      setAchievements('');
    } catch (err) {
      onError(err instanceof Error ? err.message : '経験の保存に失敗しました。');
    } finally {
      setSavingExp(false);
    }
  };

  const handleDeleteExperience = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/experiences/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '削除に失敗しました。');
    }
  };

  const handleDiscoverSkills = async () => {
    setAiLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/ai/discover-skills', {
        method: 'POST',
        body: JSON.stringify({ focusNote }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'AIスキル抽出に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAddManualSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim()) return;
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/skills', {
        method: 'POST',
        body: JSON.stringify({
          name: skillName,
          category: skillCat,
          evidence: skillEvidence,
          futureApplication: skillFuture,
          phrasing: skillPhrasing,
        }),
      });
      onSync(res);
      setSkillName('');
      setSkillEvidence('');
      setSkillFuture('');
      setSkillPhrasing('');
      setManualSkillOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'スキルの保存に失敗しました。');
    }
  };

  const handleDeleteSkill = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/skills/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'スキルの削除に失敗しました。');
    }
  };

  return (
    <div className="space-y-10">
      {/* Section 1: Experience Input */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3">
          <h2 className="text-base font-semibold text-slate-900">1. 過去の業務・プロジェクト経験を記録</h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            登録済み {workspace.experiences.length} 件
          </span>
        </div>

        <form onSubmit={handleAddExperience} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">職種・役割 *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例：法人営業チームリーダー / 業務改善プロジェクト推進"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">組織・企業名</label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="例：株式会社〇〇"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">期間</label>
              <input
                type="text"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                placeholder="例：2022年4月 - 現在"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">担当業務・背景</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="担当していた範囲、関わったチーム、解決しようとした課題などを記入してください。"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">具体的な成果・工夫した点</label>
            <textarea
              rows={3}
              value={achievements}
              onChange={(e) => setAchievements(e.target.value)}
              placeholder="数値成果（売上、時間短縮、改善率など）や、工夫して周囲を動かした出来事を記入してください。"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={savingExp || !title.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              経験をSQLiteへ保存
            </button>
          </div>
        </form>

        {workspace.experiences.length === 0 ? (
          <div className="py-8 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
            まだ経験が登録されていません。上記のフォームから1件以上入力するか、左下の「データ管理・SQLite」からサンプルデータを読み込めます。
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {workspace.experiences.map((exp: ExperienceItem) => (
              <div key={exp.id} className="p-4 flex items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="text-sm font-semibold text-slate-900">{exp.title}</div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                    <span>{exp.organization || '組織名未設定'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{exp.period || '期間未設定'}</span>
                  </div>
                  {exp.description && <p className="text-sm text-slate-700 leading-relaxed">{exp.description}</p>}
                  {exp.achievements && (
                    <p className="text-sm text-slate-900 leading-relaxed">
                      <span className="font-medium text-slate-500 mr-1.5">成果:</span>
                      {exp.achievements}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteExperience(exp.id)}
                  className="p-2 text-slate-400 hover:text-red-600 rounded-md transition-colors shrink-0"
                  aria-label="経験を削除"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Gemini Transferable Skill Discovery */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">2. Geminiで汎用スキルを抽出・言語化</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              登録済みの経歴を分析し、異業種や次のキャリアでも通用する汎用スキルとアピール表現を抽出します。
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            特定済み {workspace.skills.length} 件
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={focusNote}
            onChange={(e) => setFocusNote(e.target.value)}
            placeholder="任意：今後目指したい方向性や強調したい強み（例：マネジメント、DX推進、企画職など）"
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="button"
            disabled={aiLoading || workspace.experiences.length === 0}
            onClick={handleDiscoverSkills}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            AIで汎用スキルを抽出
          </button>
          <button
            type="button"
            onClick={() => setManualSkillOpen((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            手動追加
          </button>
        </div>

        {manualSkillOpen && (
          <form onSubmit={handleAddManualSkill} className="p-4 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
              placeholder="スキル名 *"
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
            <input
              type="text"
              value={skillCat}
              onChange={(e) => setSkillCat(e.target.value)}
              placeholder="カテゴリ"
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
            <input
              type="text"
              value={skillEvidence}
              onChange={(e) => setSkillEvidence(e.target.value)}
              placeholder="過去の経験に基づく根拠"
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
            <input
              type="text"
              value={skillFuture}
              onChange={(e) => setSkillFuture(e.target.value)}
              placeholder="将来のキャリア機会での活かし方"
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
            <input
              type="text"
              value={skillPhrasing}
              onChange={(e) => setSkillPhrasing(e.target.value)}
              placeholder="履歴書・面接用の明確な表現（1文）"
              className="md:col-span-2 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            />
            <div className="md:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualSkillOpen(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
              >
                スキルを保存
              </button>
            </div>
          </form>
        )}

        {workspace.skills.length === 0 ? (
          <div className="py-8 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
            経験を登録したあと「AIで汎用スキルを抽出」を押すと、ここにあなたの強みとアピール表現が一覧化されます。
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {workspace.skills.map((skill: TransferableSkill) => (
              <article key={skill.id} className="p-5 bg-white border border-slate-200 rounded-lg space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500">{skill.category}</div>
                    <h3 className="text-sm font-semibold text-slate-900 mt-0.5">{skill.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSkill(skill.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md shrink-0"
                    aria-label="スキルを削除"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-slate-900 bg-slate-50 px-3 py-2 rounded-md leading-relaxed">
                  {skill.phrasing}
                </p>
                <div className="space-y-1 text-xs text-slate-600 leading-relaxed pt-1">
                  <div>
                    <span className="font-medium text-slate-800">根拠：</span>
                    {skill.evidence}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">将来の応用：</span>
                    {skill.futureApplication}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================
// STEP 2: キャリアアイデンティティステートメント
// ============================================================
export function Step2Identity({ workspace, onSync, onError }: PhaseProps) {
  const [form, setForm] = useState(workspace.identity);
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setForm(workspace.identity);
  }, [workspace.identity]);

  const handleGenerate = async () => {
    setAiLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/ai/identity-statement', {
        method: 'POST',
        body: JSON.stringify({
          targetRole: form.targetRole,
          targetIndustry: form.targetIndustry,
          coreValues: form.coreValues,
          desiredImpact: form.desiredImpact,
          tone: form.tone,
        }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ステートメント生成に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveManual = async () => {
    setSaving(true);
    try {
      const res = await saveKvSection('identity', form);
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '保存に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="space-y-8">
      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
        <span>ステップ1連携データ</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">経験 {workspace.experiences.length} 件</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">汎用スキル {workspace.skills.length} 件</span>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">目指す職種・ポジション</label>
          <input
            type="text"
            value={form.targetRole}
            onChange={(e) => setForm({ ...form, targetRole: e.target.value })}
            placeholder="例：プロダクトマネージャー / BizOps / DXコンサルタント"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">関心のある業界・領域</label>
          <input
            type="text"
            value={form.targetIndustry}
            onChange={(e) => setForm({ ...form, targetIndustry: e.target.value })}
            placeholder="例：B2B SaaS、生成AI活用、ヘルスケアテック"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">大切にしている価値観・強み</label>
          <input
            type="text"
            value={form.coreValues}
            onChange={(e) => setForm({ ...form, coreValues: e.target.value })}
            placeholder="例：顧客起点、データによる透明性、部門を超えた協働"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">文章トーン</label>
          <select
            value={form.tone}
            onChange={(e) => setForm({ ...form, tone: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="論理的・プロフェッショナル">論理的・プロフェッショナル</option>
            <option value="誠実・協調的">誠実・協調的</option>
            <option value="挑戦的・イノベーティブ">挑戦的・イノベーティブ</option>
            <option value="エグゼクティブ・簡潔">エグゼクティブ・簡潔</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">雇用主・社会に届けたいインパクト</label>
          <textarea
            rows={2}
            value={form.desiredImpact}
            onChange={(e) => setForm({ ...form, desiredImpact: e.target.value })}
            placeholder="例：現場の顧客知見とデータ設計を融合させ、事業の継続的成長と再現性ある仕組みを実現する"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            AIでステートメントを作成
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveManual}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            編集内容を保存
          </button>
        </div>
      </section>

      <hr className="border-slate-200" />

      {/* Main Statement & Elevator Pitch */}
      <section className="space-y-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-900">
              キャリアアイデンティティステートメント（最終版）
            </label>
            {form.selectedStatement && (
              <button
                type="button"
                onClick={() => copyText('main', form.selectedStatement)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900"
              >
                {copiedKey === 'main' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'main' ? 'コピーしました' : 'コピー'}
              </button>
            )}
          </div>
          <textarea
            rows={4}
            value={form.selectedStatement}
            onChange={(e) => setForm({ ...form, selectedStatement: e.target.value })}
            placeholder="AI生成または直接編集で、あなたの独自の価値提案（UVP）を確定してください。ステップ3以降の書類・プロフィール・模擬面接に自動連携されます。"
            className="w-full px-4 py-3 text-sm text-slate-900 leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-slate-900">30秒エレベーターピッチ</label>
            {form.elevatorPitch && (
              <button
                type="button"
                onClick={() => copyText('pitch', form.elevatorPitch)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900"
              >
                {copiedKey === 'pitch' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'pitch' ? 'コピーしました' : 'コピー'}
              </button>
            )}
          </div>
          <textarea
            rows={3}
            value={form.elevatorPitch}
            onChange={(e) => setForm({ ...form, elevatorPitch: e.target.value })}
            placeholder="カジュアル面談やネットワーキングの場で30秒で伝える自己紹介文"
            className="w-full px-4 py-3 text-sm text-slate-900 leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {form.valueProps.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">独自の価値提案（3つの柱）</h3>
            <ul className="space-y-1.5 pl-5 list-disc text-sm text-slate-700">
              {form.valueProps.map((vp, idx) => (
                <li key={idx}>{vp}</li>
              ))}
            </ul>
          </div>
        )}

        {form.alternatives.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">用途別バリエーション（クリックして最終版に採用）</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {form.alternatives.map((alt, idx) => (
                <div key={idx} className="p-4 border border-slate-200 rounded-lg flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-900">{alt.label}</div>
                    <div className="text-xs text-slate-500">{alt.useCase}</div>
                    <p className="text-xs text-slate-700 leading-relaxed pt-1">{alt.statement}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, selectedStatement: alt.statement })}
                    className="self-start text-xs font-medium text-blue-700 hover:underline"
                  >
                    この案を最終版に反映
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================
// STEP 3: キャリア探索・キャリア転換戦略 (Career Dreamer)
// ============================================================
export function Step3CareerDreamer({ workspace, onSync, onError }: PhaseProps) {
  const [prefs, setPrefs] = useState(workspace.careerExplorerPrefs);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    setPrefs(workspace.careerExplorerPrefs);
  }, [workspace.careerExplorerPrefs]);

  const handleExplore = async () => {
    setAiLoading(true);
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/ai/career-dreamer', {
        method: 'POST',
        body: JSON.stringify(prefs),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'キャリア探索の実行に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  };

  const handleToggleBookmark = async (item: CareerPathItem) => {
    try {
      const res = await apiRequest<WorkspaceResponse>('/api/career-paths', {
        method: 'POST',
        body: JSON.stringify({ ...item, bookmarked: !item.bookmarked }),
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '更新に失敗しました。');
    }
  };

  const handleDeletePath = async (id: string) => {
    try {
      const res = await apiRequest<WorkspaceResponse>(`/api/career-paths/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onSync(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : '削除に失敗しました。');
    }
  };

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">興味・関心のあるテーマ</label>
          <input
            type="text"
            value={prefs.interests}
            onChange={(e) => setPrefs({ ...prefs, interests: e.target.value })}
            placeholder="例：AIプロダクト企画、教育、事業開発"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">理想の働き方</label>
          <input
            type="text"
            value={prefs.workStyle}
            onChange={(e) => setPrefs({ ...prefs, workStyle: e.target.value })}
            placeholder="例：ハイブリッド勤務、裁量の大きいチーム"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">重視する条件・優先事項</label>
          <input
            type="text"
            value={prefs.priorities}
            onChange={(e) => setPrefs({ ...prefs, priorities: e.target.value })}
            placeholder="例：市場価値の拡張、年収レンジ、社会的意義"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            ブックマークしたキャリア候補は、ステップ4「求職プラン」およびステップ9「戦略的アプローチ」に自動連携されます。
          </div>
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleExplore}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            AIで新たなキャリア可能性を探索
          </button>
        </div>
      </section>

      {workspace.careerPaths.length === 0 ? (
        <div className="py-10 px-4 border border-dashed border-slate-300 rounded-lg text-center text-sm text-slate-500">
          「AIで新たなキャリア可能性を探索」を実行すると、王道ルートから異業種ピボットまで4つのキャリアパスと90日転換戦略が提案されます。
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {workspace.careerPaths.map((path) => (
            <article key={path.id} className="p-5 border border-slate-200 rounded-lg bg-white space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <span>{path.industry}</span>
                    {path.bookmarked && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-blue-700">ターゲット候補に保存済</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-0.5">{path.title}</h3>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleBookmark(path)}
                    className={`p-2 rounded-md transition-colors ${
                      path.bookmarked
                        ? 'text-blue-700 bg-blue-50 hover:bg-blue-100'
                        : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                    }`}
                    aria-label="ターゲット候補に登録"
                  >
                    {path.bookmarked ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePath(path.id)}
                    className="p-2 text-slate-400 hover:text-red-600 rounded-md"
                    aria-label="削除"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed">{path.fitReason}</p>

              <div className="space-y-1.5 text-xs text-slate-600 pt-1 border-t border-slate-100">
                <div>
                  <span className="font-semibold text-slate-800">活かせるスキル：</span>
                  {path.leveragedSkills.join(' / ')}
                </div>
                <div>
                  <span className="font-semibold text-slate-800">補強ポイント：</span>
                  {path.skillGaps.join(' / ')}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-900 mb-1">90日キャリア転換戦略</div>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">{path.transitionPlan}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
