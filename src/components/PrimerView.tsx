import React, { useState } from 'react';
import { Edit3, Eye } from 'lucide-react';
import { Locale } from '../types/riftbound';
import { t } from '../utils/i18n';

interface PrimerViewProps {
  primer: string;
  locale: Locale;
  onChangePrimer: (next: string) => void;
}

export const PrimerView: React.FC<PrimerViewProps> = ({
  primer,
  locale,
  onChangePrimer,
}) => {
  const [mode, setMode] = useState<'preview' | 'edit'>('preview');

  const renderMarkdown = (md: string) => {
    if (!md.trim()) {
      return (
        <p className="muted-text">
          {locale === 'zh-Hant'
            ? '還沒有攻略筆記。點擊「編輯攻略」撰寫起手留牌、核心連段或對局思路！'
            : 'No primer written yet. Click "Edit Primer" to add mulligan advice, combos, and matchup notes.'}
        </p>
      );
    }

    const lines = md.split(/\r?\n/);
    const elements: React.ReactNode[] = [];
    let listItems: string[] = [];

    const flushList = (key: string) => {
      if (listItems.length > 0) {
        elements.push(
          <ul key={key} className="primer-list">
            {listItems.map((li, i) => (
              <li key={i}>{formatInline(li)}</li>
            ))}
          </ul>
        );
        listItems = [];
      }
    };

    const formatInline = (text: string) => {
      const parts = text.split(/(\*\*[^*]+\*\*)/g);
      return parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <strong key={i}>{p.slice(2, -2)}</strong>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      );
    };

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed) {
        flushList(`ul-${idx}`);
        return;
      }
      if (trimmed.startsWith('## ')) {
        flushList(`ul-${idx}`);
        elements.push(
          <h2 key={idx} className="primer-h2">
            {trimmed.slice(3)}
          </h2>
        );
      } else if (trimmed.startsWith('### ')) {
        flushList(`ul-${idx}`);
        elements.push(
          <h3 key={idx} className="primer-h3">
            {trimmed.slice(4)}
          </h3>
        );
      } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        listItems.push(trimmed.slice(2));
      } else {
        flushList(`ul-${idx}`);
        elements.push(
          <p key={idx} className="primer-p">
            {formatInline(trimmed)}
          </p>
        );
      }
    });
    flushList('ul-end');
    return elements;
  };

  return (
    <div className="primer-page">
      <div className="primer-toolbar">
        <div className="segmented-group">
          <button
            type="button"
            className={`seg-btn ${mode === 'preview' ? 'is-active' : ''}`}
            onClick={() => setMode('preview')}
          >
            <Eye size={14} />
            <span>{t(locale, 'primerPreview')}</span>
          </button>
          <button
            type="button"
            className={`seg-btn ${mode === 'edit' ? 'is-active' : ''}`}
            onClick={() => setMode('edit')}
          >
            <Edit3 size={14} />
            <span>{t(locale, 'primerEdit')}</span>
          </button>
        </div>
      </div>

      {mode === 'edit' ? (
        <textarea
          className="primer-editor"
          value={primer}
          onChange={(e) => onChangePrimer(e.target.value)}
          placeholder="## Game Plan&#10;Write your deck strategy using Markdown (## headings, - bullets, **bold**)..."
          rows={18}
        />
      ) : (
        <article className="primer-article">{renderMarkdown(primer)}</article>
      )}
    </div>
  );
};
