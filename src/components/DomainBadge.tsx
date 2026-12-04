import React from 'react';
import { Domain, Locale } from '../types/riftbound';
import { DOMAIN_META } from '../utils/i18n';

export const DomainPip: React.FC<{
  domain: Domain;
  size?: 'sm' | 'md';
  showLabel?: boolean;
  locale?: Locale;
}> = ({ domain, size = 'sm', showLabel = false, locale = 'zh-Hant' }) => {
  const meta = DOMAIN_META[domain] ?? DOMAIN_META.Colorless;
  return (
    <span
      className={`domain-pip domain-pip--${size}`}
      style={{
        ['--dom-color' as string]: meta.color,
        ['--dom-bg' as string]: meta.bg,
        ['--dom-border' as string]: meta.border,
      }}
      title={locale === 'zh-Hant' ? meta.zh : meta.en}
    >
      <span className="domain-pip__dot" aria-hidden="true" />
      {showLabel ? (
        <span className="domain-pip__label">{locale === 'zh-Hant' ? meta.zh : meta.en}</span>
      ) : (
        <span className="domain-pip__short">{meta.short}</span>
      )}
    </span>
  );
};

export const CostBadges: React.FC<{
  energy: number | null;
  power: number | null;
  might: number | null;
  compact?: boolean;
}> = ({ energy, power, might, compact = false }) => {
  return (
    <span className={`cost-badges ${compact ? 'cost-badges--compact' : ''}`}>
      {energy !== null && energy !== undefined && (
        <span className="stat-pill stat-pill--energy" title="Energy Cost">
          {energy}
        </span>
      )}
      {power !== null && power !== undefined && power > 0 && (
        <span className="stat-pill stat-pill--power" title="Power Cost">
          +{power}P
        </span>
      )}
      {might !== null && might !== undefined && (
        <span className="stat-pill stat-pill--might" title="Might">
          ⚔ {might}
        </span>
      )}
    </span>
  );
};

const TOKEN_LABELS: Record<string, { label: string; cls: string }> = {
  ':rb_exhaust:': { label: '⟳ Exhaust', cls: 'rb-tok rb-tok--exhaust' },
  ':rb_might:': { label: '⚔ Might', cls: 'rb-tok rb-tok--might' },
  ':rb_rune_rainbow:': { label: '◈ Any Rune', cls: 'rb-tok rb-tok--rainbow' },
  ':rb_rune_fury:': { label: '● Fury', cls: 'rb-tok rb-tok--fury' },
  ':rb_rune_calm:': { label: '● Calm', cls: 'rb-tok rb-tok--calm' },
  ':rb_rune_mind:': { label: '● Mind', cls: 'rb-tok rb-tok--mind' },
  ':rb_rune_body:': { label: '● Body', cls: 'rb-tok rb-tok--body' },
  ':rb_rune_chaos:': { label: '● Chaos', cls: 'rb-tok rb-tok--chaos' },
  ':rb_rune_order:': { label: '● Order', cls: 'rb-tok rb-tok--order' },
};

export const RiftRulesText: React.FC<{ text: string }> = ({ text }) => {
  if (!text || text === '[NO TEXT]') {
    return <span className="muted-text">—</span>;
  }
  const parts = text.split(/(:rb_[a-z0-9_]+:)/g);
  return (
    <span className="rules-text">
      {parts.map((part, idx) => {
        if (part.startsWith(':rb_') && part.endsWith(':')) {
          const energyMatch = part.match(/^:rb_energy_(\d+):$/);
          if (energyMatch) {
            return (
              <span key={idx} className="rb-tok rb-tok--energy">
                {energyMatch[1]}
              </span>
            );
          }
          const tok = TOKEN_LABELS[part];
          if (tok) {
            return (
              <span key={idx} className={tok.cls}>
                {tok.label}
              </span>
            );
          }
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};
