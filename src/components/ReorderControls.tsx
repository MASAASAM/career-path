import React from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

interface ReorderControlsProps {
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  showGrip?: boolean;
  compact?: boolean;
  disabled?: boolean;
  stopPropagation?: boolean;
}

export function ReorderControls({
  index,
  total,
  onMoveUp,
  onMoveDown,
  showGrip = true,
  compact = false,
  disabled = false,
  stopPropagation = true,
}: ReorderControlsProps) {
  if (total <= 1) return null;

  const isFirst = index <= 0;
  const isLast = index >= total - 1;
  const btnPad = compact ? 'p-1' : 'p-1.5';
  const iconCls = compact ? 'w-3 h-3' : 'w-3.5 h-3.5';

  const handleClick = (e: React.MouseEvent, fn: () => void) => {
    if (stopPropagation) {
      e.preventDefault();
      e.stopPropagation();
    }
    fn();
  };

  return (
    <div
      className="inline-flex items-center gap-0.5 text-slate-400 shrink-0"
      title="ドラッグまたは上下ボタンで並び替え"
    >
      {showGrip && (
        <span
          className={`${btnPad} cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-500`}
          aria-hidden="true"
        >
          <GripVertical className={iconCls} />
        </span>
      )}
      <button
        type="button"
        disabled={disabled || isFirst}
        onClick={(e) => handleClick(e, onMoveUp)}
        className={`${btnPad} rounded hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors`}
        aria-label="上へ移動"
        title="上へ移動"
      >
        <ArrowUp className={iconCls} />
      </button>
      <button
        type="button"
        disabled={disabled || isLast}
        onClick={(e) => handleClick(e, onMoveDown)}
        className={`${btnPad} rounded hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors`}
        aria-label="下へ移動"
        title="下へ移動"
      >
        <ArrowDown className={iconCls} />
      </button>
    </div>
  );
}
