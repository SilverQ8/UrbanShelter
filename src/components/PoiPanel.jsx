import React, { useState } from 'react';
import { MapPin } from 'lucide-react';
import { POI_CATEGORIES, getPoiCategoryLabel } from '../data/poiCategories';
import { useLanguage } from '../contexts/LanguageContext';

export default function PoiPanel({ selected, onToggle, counts, status, isRouteBased = false }) {
  const { lang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const selectedCount = POI_CATEGORIES.filter((c) => selected[c.id]).length;

  return (
    <aside className="glass-panel poi-panel" aria-label={t('poi.label')}>
      <button
        type="button"
        className="poi-panel-header"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t('poi.label')}
        title={t('poi.label')}
      >
        <MapPin size={18} />
        {selectedCount > 0 && <span className="poi-panel-badge">{selectedCount}</span>}
      </button>

      {open && (
        <div className="poi-dropdown">
          <div className="poi-chip-grid">
            {POI_CATEGORIES.map((cat) => {
              const on = Boolean(selected[cat.id]);
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`poi-chip ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => onToggle(cat.id)}
                  style={{ '--c': cat.color }}
                >
                  <span className="poi-chip-emoji" aria-hidden="true">{cat.emoji}</span>
                  <span className="poi-chip-label">{getPoiCategoryLabel(cat.id, lang)}</span>
                  <span className="poi-chip-count">{counts[cat.id] ?? 0}</span>
                </button>
              );
            })}
          </div>
          <p className="poi-panel-note">
            {status === 'loading' && t('poi.loading')}
            {status === 'error' && t('poi.error')}
            {status === 'skipped' && t('poi.skipped')}
          </p>
        </div>
      )}
    </aside>
  );
}
