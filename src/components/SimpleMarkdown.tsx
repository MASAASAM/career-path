import React from 'react';

interface SimpleMarkdownProps {
  content: string;
}

function renderInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function SimpleMarkdown({ content }: SimpleMarkdownProps) {
  if (!content.trim()) return null;

  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`${keyPrefix}-ul`} className="my-2 space-y-1.5 pl-5 list-disc text-sm text-slate-700 leading-relaxed">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`empty-${idx}`);
      return;
    }

    if (line.startsWith('### ')) {
      flushList(`h3-${idx}`);
      blocks.push(
        <h4 key={`h3-${idx}`} className="mt-4 mb-1.5 text-sm font-semibold text-slate-900">
          {renderInline(line.slice(4))}
        </h4>
      );
      return;
    }

    if (line.startsWith('## ') || line.startsWith('# ')) {
      flushList(`h2-${idx}`);
      const clean = line.replace(/^#{1,2}\s+/, '');
      blocks.push(
        <h3 key={`h2-${idx}`} className="mt-5 mb-2 text-base font-semibold text-slate-900 border-b border-slate-200 pb-1">
          {renderInline(clean)}
        </h3>
      );
      return;
    }

    if (/^[-*•]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^([-*•]|\d+\.)\s+/, ''));
      return;
    }

    flushList(`p-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="my-2 text-sm text-slate-700 leading-relaxed">
        {renderInline(line)}
      </p>
    );
  });

  flushList('end');

  return <div className="space-y-0.5">{blocks}</div>;
}
