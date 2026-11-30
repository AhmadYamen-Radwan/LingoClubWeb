import React, { useEffect, useMemo, useState } from 'react';
import { DictionaryEntry } from '../types';
import { useApp } from '../context/AppContext';
import {
  CURATED_DICTIONARY,
  getLoadedDictionarySync,
  loadFullDictionary,
} from '../data/dictionary';
import { CEFR_LEVELS } from '../utils/constants';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';

export const DictionaryView: React.FC = () => {
  const { navigate, sfx, tr } = useApp();
  const [entries, setEntries] = useState<DictionaryEntry[]>(() => {
    const sync = getLoadedDictionarySync();
    return sync.length > 0 ? sync : CURATED_DICTIONARY;
  });
  const [query, setQuery] = useState('');
  const [cefrFilter, setCefrFilter] = useState('ALL');
  const [limit, setLimit] = useState(40);

  useEffect(() => {
    let mounted = true;
    void loadFullDictionary().then((all) => {
      if (mounted && all.length > 0) setEntries(all);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((item) => {
      if (cefrFilter !== 'ALL' && item.cefrLevel !== cefrFilter) return false;
      if (!q) return true;
      return (
        item.english.toLowerCase().includes(q) ||
        item.arabic.includes(query.trim()) ||
        String(item.topic || item.category || '').toLowerCase().includes(q)
      );
    });
  }, [cefrFilter, entries, query]);

  const visible = filtered.slice(0, limit);

  return (
    <div className="stack-lg" data-testid="dictionary-view">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className="display-title" style={{ margin: 0 }}>
            {tr('📖 Bilingual Dictionary', '📖 القاموس ثنائي اللغة')}
          </h1>
          <span className="small muted">
            {tr(
              `${entries.length.toLocaleString()} English–Arabic entries searchable offline`,
              `${entries.length.toLocaleString()} كلمة إنجليزي–عربي بتقدر تبحث فيها حتى أوفلاين`
            )}
          </span>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
          {tr('← Home', '← الرئيسية')}
        </button>
      </div>

      <section className="card stack-sm">
        <div className="row-between row-wrap">
          <input
            type="search"
            dir="auto"
            className="field flex-1"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(40);
            }}
            placeholder={tr(
              'Search English or Arabic (e.g. evidence, مقهى, resilient)...',
              'ابحث بالإنجليزي أو بالعربي (متل: evidence، مقهى، resilient)...'
            )}
            aria-label={tr('Search dictionary', 'ابحث بالقاموس')}
          />
          <div className="row-wrap">
            {['ALL', ...CEFR_LEVELS].map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`chip ${cefrFilter === lvl ? 'selected' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setCefrFilter(lvl);
                  setLimit(40);
                }}
              >
                {lvl === 'ALL' ? tr('ALL', 'الكل') : lvl}
              </button>
            ))}
          </div>
        </div>
        <span className="xs muted">
          {tr(
            `Showing ${visible.length} of ${filtered.length.toLocaleString()} matching words`,
            `عرض ${visible.length} من أصل ${filtered.length.toLocaleString()} كلمة مطابقة`
          )}
        </span>
      </section>

      <div className="grid-2">
        {visible.map((entry) => (
          <div key={entry.id} className="card bilingual-pair">
            <div className="row-between row-wrap" dir="ltr">
              <div className="row ltr-text" style={{ gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
                <strong className="card-title" style={{ margin: 0 }}>
                  {entry.english}
                </strong>
                {entry.partOfSpeech ? <span className="xs muted">({entry.partOfSpeech})</span> : null}
              </div>
              <div className="row">
                <CefrBadge level={entry.cefrLevel} />
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={tr(`Pronounce ${entry.english}`, `انطق ${entry.english}`)}
                  onClick={() => ttsSpeaker.speak(entry.english)}
                >
                  🔊
                </button>
              </div>
            </div>
            <div className="small arabic-text" style={{ fontWeight: 700 }} dir="rtl">
              {entry.arabic}
            </div>
            {entry.exampleEn || entry.example ? (
              <div className="xs muted ltr-text" dir="ltr">
                {entry.exampleEn || entry.example}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {filtered.length > visible.length ? (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setLimit((n) => n + 40)}
          >
            {tr(
              `Load 40 More Words (${filtered.length - visible.length} remaining)`,
              `حمّل 40 كلمة زيادة (باقي ${filtered.length - visible.length})`
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
};
