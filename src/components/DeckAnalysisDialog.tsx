import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Minus,
  Plus,
  ShieldAlert,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  Deck,
  DeckEntry,
  Domain,
  Locale,
  RiftCard,
  Top4MetaDataset,
} from '../types/riftbound';
import {
  requestByokGeminiAnalysis,
  requestEdgeAiAnalysis,
} from '../lib/supabase';
import {
  AiDeckReport,
  analyzeDeckLocally,
  buildAiDeckContext,
  SuggestedCardAction,
  validateAiReport,
} from '../utils/deckAnalysis';
import { t } from '../utils/i18n';
import { NativeDialog } from './NativeDialog';

const STORAGE_BYOK_KEY = 'riftfield-gemini-api-key-v1';

interface DeckAnalysisDialogProps {
  open: boolean;
  onClose: () => void;
  deck: Deck;
  allCards: RiftCard[];
  cardMap: Map<string, RiftCard>;
  allowedDomains: Domain[];
  top4Meta: Top4MetaDataset | null;
  locale: Locale;
  isCloudSignedIn: boolean;
  onApplySuggestedCard: (action: SuggestedCardAction) => void;
  onApplyRuneSplit: (entries: DeckEntry[]) => void;
  onOpenAuth: () => void;
}

export const DeckAnalysisDialog: React.FC<DeckAnalysisDialogProps> = ({
  open,
  onClose,
  deck,
  allCards,
  cardMap,
  allowedDomains,
  top4Meta,
  locale,
  isCloudSignedIn,
  onApplySuggestedCard,
  onApplyRuneSplit,
  onOpenAuth,
}) => {
  const zh = locale === 'zh-Hant';
  const [focusQuestion, setFocusQuestion] = useState('');
  const [personalKey, setPersonalKey] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_BYOK_KEY) || '';
    } catch {
      return '';
    }
  });
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [needsKeyHint, setNeedsKeyHint] = useState(false);
  const [aiReport, setAiReport] = useState<AiDeckReport | null>(null);

  const localAnalysis = useMemo(() => {
    if (!open) return null;
    return analyzeDeckLocally(deck, cardMap, allCards, top4Meta, locale);
  }, [open, deck, cardMap, allCards, top4Meta, locale]);

  const handleSavePersonalKey = (val: string) => {
    setPersonalKey(val);
    try {
      if (val.trim()) {
        localStorage.setItem(STORAGE_BYOK_KEY, val.trim());
      } else {
        localStorage.removeItem(STORAGE_BYOK_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleRunDeepAi = async () => {
    if (!localAnalysis) return;
    setAiError(null);
    setNeedsKeyHint(false);
    setAiLoading(true);

    try {
      const contextPayload = buildAiDeckContext(
        deck,
        localAnalysis,
        cardMap,
        locale,
        focusQuestion
      );

      // Prefer user-provided personal Gemini key if entered, otherwise use Supabase Edge Function
      const trimmedKey = personalKey.trim();
      if (trimmedKey) {
        const res = await requestByokGeminiAnalysis(trimmedKey, contextPayload);
        if (!res.ok) {
          setAiError(res.message);
          return;
        }
        setAiReport(
          validateAiReport(res.report, deck, cardMap, allowedDomains, 'byok', res.model)
        );
        return;
      }

      const edgeRes = await requestEdgeAiAnalysis(contextPayload);
      if (!edgeRes.ok) {
        if (edgeRes.code === 'missing_api_key' || edgeRes.code === 'not_signed_in') {
          setNeedsKeyHint(true);
          setShowKeyBox(true);
        }
        setAiError(edgeRes.message);
        return;
      }

      setAiReport(
        validateAiReport(
          edgeRes.report,
          deck,
          cardMap,
          allowedDomains,
          'edge',
          edgeRes.model
        )
      );
    } finally {
      setAiLoading(false);
    }
  };

  if (!localAnalysis) {
    return (
      <NativeDialog
        open={open}
        onClose={onClose}
        title={t(locale, 'aiAnalysisTitle')}
        maxWidth="780px"
      >
        <div />
      </NativeDialog>
    );
  }

  const scoreTone =
    localAnalysis.healthScore >= 85
      ? 'is-good'
      : localAnalysis.healthScore >= 65
        ? 'is-warn'
        : 'is-issue';

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={t(locale, 'aiAnalysisTitle')}
      maxWidth="780px"
    >
      <div className="ai-analysis-modal">
        {/* Top Score & Archetype Overview */}
        <div className="ai-overview-grid">
          <div className={`ai-score-card ${scoreTone}`}>
            <span className="ai-score-card__label">{t(locale, 'aiHealthScore')}</span>
            <strong className="ai-score-card__value">{localAnalysis.healthScore}</strong>
            <span className="ai-score-card__sub">/ 100</span>
          </div>

          <div className="ai-metrics-grid">
            <div className="ai-metric-tile">
              <span className="ai-metric-tile__label">{t(locale, 'aiArchetype')}</span>
              <strong>{localAnalysis.archetypeLabel}</strong>
            </div>
            <div className="ai-metric-tile">
              <span className="ai-metric-tile__label">{t(locale, 'aiOpeningOdds')}</span>
              <strong>
                {localAnalysis.openingEarlyPlayPct}%
                <small> (T2: {localAnalysis.turn2EarlyPlayPct}%)</small>
              </strong>
            </div>
            <div className="ai-metric-tile">
              <span className="ai-metric-tile__label">{t(locale, 'aiAvgEnergy')}</span>
              <strong>{localAnalysis.avgEnergy}</strong>
            </div>
            <div className="ai-metric-tile">
              <span className="ai-metric-tile__label">{t(locale, 'aiComposition')}</span>
              <strong>
                {localAnalysis.unitCount}U / {localAnalysis.spellCount}S / {localAnalysis.gearCount}G
              </strong>
            </div>
          </div>
        </div>

        {/* Instant Local Diagnostics */}
        <section className="ai-section">
          <h4 className="ai-section__title">{t(locale, 'aiInstantChecks')}</h4>
          <div className="ai-diag-list">
            {localAnalysis.diagnostics.map((d) => (
              <div key={d.id} className={`ai-diag-item is-${d.level}`}>
                <div className="ai-diag-item__icon">
                  {d.level === 'good' ? (
                    <CheckCircle2 size={16} />
                  ) : d.level === 'warn' ? (
                    <AlertTriangle size={16} />
                  ) : (
                    <ShieldAlert size={16} />
                  )}
                </div>
                <div className="ai-diag-item__body">
                  <strong>{d.title}</strong>
                  <p>{d.detail}</p>
                </div>
                {d.actionKind === 'apply_runes' && localAnalysis.runePlan.entries.length > 0 && (
                  <button
                    type="button"
                    className="btn btn--primary btn--xs"
                    onClick={() => onApplyRuneSplit(localAnalysis.runePlan.entries)}
                  >
                    <Wand2 size={13} />
                    <span>{t(locale, 'aiApplyRuneSplit')}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Top 4 Missing Staples */}
        <section className="ai-section">
          <div className="ai-section__head">
            <h4 className="ai-section__title">{t(locale, 'aiTop4StaplesTitle')}</h4>
            <span className="muted-sm">{localAnalysis.top4ScopeNote}</span>
          </div>

          {localAnalysis.missingStaples.length === 0 ? (
            <p className="muted-sm">{t(locale, 'aiTop4NoneMissing')}</p>
          ) : (
            <div className="ai-staples-grid">
              {localAnalysis.missingStaples.map((item) => (
                <div key={item.card.id} className="ai-staple-card">
                  <div className="ai-staple-card__info">
                    <div className="ai-staple-card__head">
                      <strong>{item.card.name}</strong>
                      {item.top4 && (
                        <span
                          className={`top4-inline-pill ${
                            item.top4.pct >= 70
                              ? 'top4-badge--high'
                              : item.top4.pct >= 35
                                ? 'top4-badge--mid'
                                : 'top4-badge--low'
                          }`}
                        >
                          Top4 {item.top4.pct}%
                        </span>
                      )}
                    </div>
                    <span className="muted-sm">
                      {item.card.type} · E:{item.card.energy ?? '-'} · {item.reason}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn--primary btn--xs"
                    onClick={() =>
                      onApplySuggestedCard({
                        ...item,
                        delta: 1,
                      })
                    }
                  >
                    <Plus size={13} />
                    <span>
                      {item.targetZone === 'battlefield'
                        ? t(locale, 'aiAddBattlefield')
                        : t(locale, 'aiAddMain')}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Deep Gemini AI Coach */}
        <section className="ai-section ai-coach-box">
          <div className="ai-section__head">
            <h4 className="ai-section__title">
              <Sparkles size={15} />
              <span>{t(locale, 'aiDeepCoachTitle')}</span>
            </h4>
            <button
              type="button"
              className="btn btn--ghost btn--xs"
              onClick={() => setShowKeyBox((v) => !v)}
            >
              <KeyRound size={13} />
              <span>{t(locale, 'aiKeyToggle')}</span>
            </button>
          </div>

          <div className="ai-coach-controls">
            <input
              type="text"
              value={focusQuestion}
              onChange={(e) => setFocusQuestion(e.target.value)}
              placeholder={
                zh
                  ? '選填問題（例：對抗快攻怎麼調整備牌？曲線會不會太高？）'
                  : 'Optional question (e.g. How do I tune sideboard vs aggro?)'
              }
            />
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={aiLoading}
              onClick={() => void handleRunDeepAi()}
            >
              {aiLoading ? <Loader2 size={15} className="spin-icon" /> : <Sparkles size={15} />}
              <span>{aiLoading ? t(locale, 'aiRunning') : t(locale, 'aiRunDeepBtn')}</span>
            </button>
          </div>

          {showKeyBox && (
            <div className="ai-key-box">
              <label className="auth-field">
                <span>{t(locale, 'aiPersonalKeyLabel')}</span>
                <input
                  type="password"
                  value={personalKey}
                  onChange={(e) => handleSavePersonalKey(e.target.value)}
                  placeholder="AIza..."
                />
              </label>
              <p className="muted-sm">{t(locale, 'aiPersonalKeyHint')}</p>
            </div>
          )}

          {aiError && (
            <div className="ai-error-card" role="alert">
              <p>{aiError}</p>
              {needsKeyHint && !isCloudSignedIn && !personalKey.trim() && (
                <button type="button" className="btn btn--secondary btn--xs" onClick={onOpenAuth}>
                  {t(locale, 'authLoginRegister')}
                </button>
              )}
            </div>
          )}

          {aiReport && (
            <div className="ai-report-body">
              {aiReport.archetypeSummary && (
                <div className="ai-report-block">
                  <strong>{t(locale, 'aiGameplanTitle')}</strong>
                  <p>
                    {aiReport.archetypeSummary} {aiReport.gameplan}
                  </p>
                </div>
              )}

              <div className="ai-sw-grid">
                {aiReport.strengths.length > 0 && (
                  <div className="ai-report-block">
                    <strong>{t(locale, 'aiStrengthsTitle')}</strong>
                    <ul>
                      {aiReport.strengths.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {aiReport.weaknesses.length > 0 && (
                  <div className="ai-report-block">
                    <strong>{t(locale, 'aiWeaknessesTitle')}</strong>
                    <ul>
                      {aiReport.weaknesses.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {(aiReport.mulliganGuide || aiReport.sideboardPlan) && (
                <div className="ai-sw-grid">
                  {aiReport.mulliganGuide && (
                    <div className="ai-report-block">
                      <strong>{t(locale, 'aiMulliganTitle')}</strong>
                      <p>{aiReport.mulliganGuide}</p>
                    </div>
                  )}
                  {aiReport.sideboardPlan && (
                    <div className="ai-report-block">
                      <strong>{t(locale, 'aiSideboardTitle')}</strong>
                      <p>{aiReport.sideboardPlan}</p>
                    </div>
                  )}
                </div>
              )}

              {(aiReport.validatedCuts.length > 0 || aiReport.validatedAdds.length > 0) && (
                <div className="ai-swaps-grid">
                  {aiReport.validatedCuts.length > 0 && (
                    <div className="ai-report-block">
                      <strong>{t(locale, 'aiSuggestedCuts')}</strong>
                      <div className="ai-swap-list">
                        {aiReport.validatedCuts.map((item) => (
                          <div key={`cut-${item.card.id}`} className="ai-swap-row">
                            <div>
                              <strong>{item.card.name}</strong>
                              <span className="muted-sm">{item.reason}</span>
                            </div>
                            <button
                              type="button"
                              className="btn btn--secondary btn--xs"
                              onClick={() => onApplySuggestedCard(item)}
                            >
                              <Minus size={12} />
                              <span>-1</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {aiReport.validatedAdds.length > 0 && (
                    <div className="ai-report-block">
                      <strong>{t(locale, 'aiSuggestedAdds')}</strong>
                      <div className="ai-swap-list">
                        {aiReport.validatedAdds.map((item) => (
                          <div key={`add-${item.card.id}`} className="ai-swap-row">
                            <div>
                              <strong>{item.card.name}</strong>
                              <span className="muted-sm">{item.reason}</span>
                            </div>
                            <button
                              type="button"
                              className="btn btn--primary btn--xs"
                              onClick={() => onApplySuggestedCard(item)}
                            >
                              <Plus size={12} />
                              <span>+1</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <p className="muted-sm">
                Model: {aiReport.model}
                {aiReport.rejectedCount > 0
                  ? zh
                    ? ` · 已自動過濾 ${aiReport.rejectedCount} 項不合規／不存在建議`
                    : ` · Filtered ${aiReport.rejectedCount} invalid/out-of-domain suggestion(s)`
                  : ''}
              </p>
            </div>
          )}
        </section>
      </div>
    </NativeDialog>
  );
};
