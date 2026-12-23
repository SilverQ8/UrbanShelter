import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { getNeedOptions } from '../utils/profile';
import { useLanguage } from '../contexts/LanguageContext';

export default function Onboarding({ initialNeeds = [], isFirstRun, onConfirm, onSkip }) {
  const { lang, setLang, t } = useLanguage();
  const [needs, setNeeds] = useState(initialNeeds);
  const needOptions = getNeedOptions(lang);

  const toggle = (id) => {
    setNeeds((prev) => (prev.includes(id) ? prev.filter((n) => n !== id) : [...prev, id]));
  };

  return (
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="onboarding-card glass-panel">
        <div className="onboarding-lang-row" role="group" aria-label={t('lang.label')}>
          <button
            type="button"
            className={`onboarding-lang-btn ${lang === 'ko' ? 'active' : ''}`}
            aria-pressed={lang === 'ko'}
            onClick={() => setLang('ko')}
          >
            한국어
          </button>
          <button
            type="button"
            className={`onboarding-lang-btn ${lang === 'en' ? 'active' : ''}`}
            aria-pressed={lang === 'en'}
            onClick={() => setLang('en')}
          >
            English
          </button>
          <button
            type="button"
            className={`onboarding-lang-btn ${lang === 'ja' ? 'active' : ''}`}
            aria-pressed={lang === 'ja'}
            onClick={() => setLang('ja')}
          >
            日本語
          </button>
        </div>

        <h2 id="onboarding-title" className="onboarding-title">
          {t('onboarding.title')}
        </h2>
        <p className="onboarding-desc">
          {t('onboarding.desc')}
        </p>

        <div className="onboarding-options">
          {needOptions.map((opt) => {
            const selected = needs.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                className={`onboarding-option ${selected ? 'selected' : ''}`}
                onClick={() => opt.available && toggle(opt.id)}
                disabled={!opt.available}
                aria-pressed={selected}
              >
                <span className="onboarding-check">{selected && <Check size={18} strokeWidth={3} />}</span>
                <span className="onboarding-option-text">
                  <strong>{opt.label}</strong>
                  <span>{opt.desc}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="onboarding-actions">
          <button type="button" className="onboarding-btn secondary" onClick={onSkip}>
            {isFirstRun ? t('onboarding.skipFirst') : t('common.close')}
          </button>
          <button type="button" className="onboarding-btn primary" onClick={() => onConfirm(needs)}>
            {t('onboarding.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
