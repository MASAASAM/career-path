import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  GripHorizontal,
  Loader2,
  MessageSquare,
  Minus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { STEPS } from '../constants/steps.ts';
import { apiRequest, saveKvSection, type WorkspaceResponse } from '../lib/api.ts';
import type { StepId, WorkspaceData } from '../types.ts';
import { SimpleMarkdown } from './SimpleMarkdown.tsx';

interface CareerAdvisorChatProps {
  activeStep: StepId;
  workspace: WorkspaceData;
  includeWorkspaceData: boolean;
  onChangeIncludeWorkspaceData: (value: boolean) => void;
  onSync: (res: WorkspaceResponse) => void;
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_W = 300;
const MIN_H = 340;
const MARGIN = 16;

function getDefaultRect(): BoxRect {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const width = Math.min(410, Math.max(MIN_W, vw - MARGIN * 2));
  const height = Math.min(540, Math.max(MIN_H, vh - MARGIN * 2 - 40));
  return {
    x: Math.max(MARGIN, vw - width - 20),
    y: Math.max(MARGIN, vh - height - 20),
    width,
    height,
  };
}

function clampRect(rect: BoxRect): BoxRect {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const maxW = Math.max(MIN_W, vw - 16);
  const maxH = Math.max(MIN_H, vh - 16);
  const width = Math.min(maxW, Math.max(MIN_W, rect.width));
  const height = Math.min(maxH, Math.max(MIN_H, rect.height));
  const x = Math.min(Math.max(8, rect.x), Math.max(8, vw - width - 8));
  const y = Math.min(Math.max(8, rect.y), Math.max(8, vh - height - 8));
  return { x, y, width, height };
}

function getStarterPrompts(stepId: StepId): string[] {
  if (stepId <= 3) {
    return [
      '過去の経験から汎用スキルを見つけるコツを教えてください',
      '異業種へキャリア転換する際の強みの伝え方は？',
      '今のキャリアアイデンティティを改善するアドバイスをください',
    ];
  }
  if (stepId <= 6) {
    return [
      '求人票のどこに注目して履歴書をカスタマイズすべきですか？',
      '在職中で忙しい時の現実的な求職スケジュールの組み方は？',
      'LinkedInやWantedlyで採用担当者の目に留まる工夫は？',
    ];
  }
  if (stepId <= 9) {
    return [
      '応募管理の優先順位はどう判断するのが良いですか？',
      'カジュアル面談をお願いする際の自然なメッセージのコツは？',
      '求人サイト以外で非公開求人に出会う具体的な行動は？',
    ];
  }
  return [
    'STARメソッドで数値成果が少ない経験はどう表現すればいいですか？',
    '面接の逆質問で好印象を残す質問例を提案してください',
    '最終面接前に確認しておくべきポイントを整理してください',
  ];
}

export function CareerAdvisorChat({
  activeStep,
  workspace,
  includeWorkspaceData,
  onChangeIncludeWorkspaceData,
  onSync,
}: CareerAdvisorChatProps) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<BoxRect>(() => getDefaultRect());
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const messages = workspace.advisorChat ?? [];
  const stepDef = STEPS.find((s) => s.id === activeStep) ?? STEPS[0];
  const savedItemCount =
    workspace.experiences.length +
    workspace.skills.length +
    workspace.careerPaths.length +
    workspace.documents.length +
    workspace.applications.length +
    workspace.contacts.length +
    workspace.starStories.length +
    workspace.companyNotebooks.length +
    workspace.mockSessions.length +
    (workspace.identity.selectedStatement ? 1 : 0);

  // Keep window inside viewport on browser resize
  useEffect(() => {
    const handleResize = () => {
      setRect((prev) => clampRect(prev));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Scroll to bottom when new messages arrive or chat opens
  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length, sending]);

  // Dragging by header
  const handleDragStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();

      const startX = e.clientX;
      const startY = e.clientY;
      const initial = rect;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        setRect(clampRect({ ...initial, x: initial.x + dx, y: initial.y + dy }));
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [rect]
  );

  // Resizing from any edge or corner
  const handleResizeStart = useCallback(
    (dir: ResizeDir) => (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const initial = rect;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        let nextX = initial.x;
        let nextY = initial.y;
        let nextW = initial.width;
        let nextH = initial.height;

        if (dir.includes('e')) {
          nextW = Math.min(vw - initial.x - 8, Math.max(MIN_W, initial.width + dx));
        }
        if (dir.includes('s')) {
          nextH = Math.min(vh - initial.y - 8, Math.max(MIN_H, initial.height + dy));
        }
        if (dir.includes('w')) {
          const rightEdge = initial.x + initial.width;
          const proposedX = Math.max(8, Math.min(rightEdge - MIN_W, initial.x + dx));
          nextX = proposedX;
          nextW = rightEdge - proposedX;
        }
        if (dir.includes('n')) {
          const bottomEdge = initial.y + initial.height;
          const proposedY = Math.max(8, Math.min(bottomEdge - MIN_H, initial.y + dy));
          nextY = proposedY;
          nextH = bottomEdge - proposedY;
        }

        setRect({ x: nextX, y: nextY, width: nextW, height: nextH });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [rect]
  );

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;
    setLocalError(null);
    setSending(true);
    if (!textToSend) setInput('');

    try {
      const res = await apiRequest<WorkspaceResponse & { reply: string }>('/api/ai/career-coach', {
        method: 'POST',
        body: JSON.stringify({
          stepId: activeStep,
          includeWorkspaceData,
          message: content,
        }),
      });
      onSync(res);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'AIへの送信に失敗しました。');
      if (!textToSend) setInput(content);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleClearHistory = async () => {
    setLocalError(null);
    try {
      const res = await saveKvSection('advisorChat', []);
      onSync(res);
      setConfirmClear(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '履歴の消去に失敗しました。');
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setRect((prev) => clampRect(prev));
          setOpen(true);
        }}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-md transition-colors whitespace-nowrap"
        aria-label="AIキャリア相談チャットを開く"
      >
        <MessageSquare className="w-4 h-4 shrink-0" />
        <span>AIキャリア相談</span>
      </button>
    );
  }

  return (
    <section
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      }}
      className="fixed z-40 flex flex-col bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden"
      aria-label="AIキャリア相談チャット"
    >
      {/* 8-direction invisible resize handles */}
      <div
        onPointerDown={handleResizeStart('n')}
        className="absolute top-0 left-2 right-2 h-1.5 cursor-ns-resize z-20"
        aria-hidden="true"
      />
      <div
        onPointerDown={handleResizeStart('s')}
        className="absolute bottom-0 left-2 right-2 h-1.5 cursor-ns-resize z-20"
        aria-hidden="true"
      />
      <div
        onPointerDown={handleResizeStart('w')}
        className="absolute left-0 top-2 bottom-2 w-1.5 cursor-ew-resize z-20"
        aria-hidden="true"
      />
      <div
        onPointerDown={handleResizeStart('e')}
        className="absolute right-0 top-2 bottom-2 w-1.5 cursor-ew-resize z-20"
        aria-hidden="true"
      />
      <div
        onPointerDown={handleResizeStart('nw')}
        className="absolute top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize z-30"
        title="ドラッグしてサイズ変更"
        aria-hidden="true"
      />
      <div
        onPointerDown={handleResizeStart('ne')}
        className="absolute top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize z-30"
        title="ドラッグしてサイズ変更"
        aria-hidden="true"
      />
      <div
        onPointerDown={handleResizeStart('sw')}
        className="absolute bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize z-30"
        title="ドラッグしてサイズ変更"
        aria-hidden="true"
      />
      <div
        onPointerDown={handleResizeStart('se')}
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-30 flex items-end justify-end p-0.5 text-slate-300 hover:text-slate-500"
        title="ドラッグしてサイズ変更"
        aria-hidden="true"
      >
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </div>

      {/* Draggable Header */}
      <div
        onPointerDown={handleDragStart}
        className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none touch-none shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 truncate">AIキャリア相談</div>
            <div className="text-[11px] text-slate-500 truncate font-mono tabular-nums">
              ステップ {String(stepDef.id).padStart(2, '0')} · {stepDef.shortTitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setRect(getDefaultRect())}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors"
            title="位置とサイズを元に戻す"
            aria-label="位置とサイズを元に戻す"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {messages.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-slate-200/70 rounded transition-colors"
              title="会話履歴を消去"
              aria-label="会話履歴を消去"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={handleClearHistory}
                className="px-2 py-0.5 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded whitespace-nowrap"
              >
                消去
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-1.5 py-0.5 text-[11px] text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                取消
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors"
            title="最小化"
            aria-label="チャットを最小化"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Opt-in Data Reference Permission Bar */}
      <div className="px-3.5 py-2 bg-white border-b border-slate-200 shrink-0">
        <label className="flex items-start gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeWorkspaceData}
            onChange={(e) => onChangeIncludeWorkspaceData(e.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer shrink-0"
          />
          <span className="min-w-0 leading-snug">
            <span className="block text-[11px] font-medium text-slate-800">
              各ステップの入力内容を読み取ってアドバイスに活用する
            </span>
            <span className="block text-[10px] text-slate-500 font-mono tabular-nums mt-0.5">
              {includeWorkspaceData
                ? `参照許可中 · 登録データ ${savedItemCount} 件（経歴・スキル・書類・応募・STAR等）`
                : 'オフ · 入力内容は送信せず一般的な相談として回答します'}
            </span>
          </span>
        </label>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3 bg-white">
        {messages.length === 0 ? (
          <div className="space-y-4 py-2">
            <p className="text-xs text-slate-600 leading-relaxed">
              キャリアや就活の悩み・文章の壁打ちを相談できます。上のチェックボックスをオンにすると、各ステップに入力した内容を読み取って具体的にアドバイスします。
            </p>
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500">よくある相談例</div>
              {getStarterPrompts(activeStep).map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(prompt)}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors leading-relaxed"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] px-3 py-2 rounded-lg text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-700 text-white whitespace-pre-wrap'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {msg.role === 'user' ? msg.text : <SimpleMarkdown content={msg.text} />}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
            <span>AIが回答を作成しています...</span>
          </div>
        )}

        {localError && (
          <div className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-red-600 mt-0.5 shrink-0" />
            <span>{localError}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="p-2.5 border-t border-slate-200 bg-slate-50 flex items-end gap-2 shrink-0"
      >
        <textarea
          ref={textareaRef}
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="キャリアや就活の悩みを入力（Enterで送信 / Shift+Enterで改行）"
          className="flex-1 resize-none px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="p-2.5 text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-50 shrink-0"
          aria-label="送信"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </section>
  );
}
