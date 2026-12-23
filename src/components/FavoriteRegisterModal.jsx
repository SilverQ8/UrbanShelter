import React, { useState, useRef, useEffect } from 'react';
import { X, Search, Home, Building2, GraduationCap, Star, MapPin, Loader2, Check } from 'lucide-react';
import { searchAddressLive } from '../services/addressService';
import { setPresetFavorite, addCustomFavorite } from '../utils/favorites';
import { useLanguage } from '../contexts/LanguageContext';

const TYPE_CONFIG = {
  home: { labelKey: 'fav.home', hintKey: 'fav.homeHint', icon: Home, color: '#38bdf8' },
  work: { labelKey: 'fav.work', hintKey: 'fav.workHint', icon: Building2, color: '#f59e0b' },
  school: { labelKey: 'fav.school', hintKey: 'fav.schoolHint', icon: GraduationCap, color: '#10b981' },
  custom: { labelKey: 'fav.custom', hintKey: 'fav.customHint', icon: Star, color: '#a78bfa' }
};

export default function FavoriteRegisterModal({
  presetType = 'home', // 'home' | 'work' | 'school' | 'custom'
  initialPlace = null, // if registering a pre-selected place
  userLocation = null,
  onSaved,
  onClose
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedType, setSelectedType] = useState(presetType);
  const debounceTimerRef = useRef(null);
  const inputRef = useRef(null);

  const cfg = TYPE_CONFIG[selectedType] || TYPE_CONFIG.home;
  const cfgLabel = t(cfg.labelKey);
  const IconComponent = cfg.icon;

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  // If initialPlace is provided, save directly when choosing type
  const handleSaveInitialPlace = (typeToSave) => {
    if (!initialPlace) return;
    if (typeToSave === 'custom') {
      addCustomFavorite(initialPlace);
    } else {
      setPresetFavorite(typeToSave, initialPlace);
    }
    if (onSaved) onSaved(typeToSave, initialPlace);
    onClose();
  };

  const handleQueryChange = (e) => {
    const val = e.target.value;
    setQuery(val);
    clearTimeout(debounceTimerRef.current);

    if (val.trim().length > 0) {
      setIsSearching(true);
      debounceTimerRef.current = setTimeout(async () => {
        const res = await searchAddressLive(val, userLocation);
        setResults(res);
        setIsSearching(false);
      }, 180);
    } else {
      setResults([]);
      setIsSearching(false);
    }
  };

  const handleSelectPlace = (place) => {
    if (selectedType === 'custom') {
      addCustomFavorite(place);
    } else {
      setPresetFavorite(selectedType, place);
    }
    if (onSaved) onSaved(selectedType, place);
    onClose();
  };

  return (
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-labelledby="fav-modal-title">
      <div className="onboarding-card glass-panel fav-register-modal">
        {/* Header */}
        <div className="settings-head" style={{ marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div
              className="fav-type-badge-icon"
              style={{ background: `${cfg.color}22`, color: cfg.color }}
            >
              <IconComponent size={20} />
            </div>
            <div>
              <h2 id="fav-modal-title" className="onboarding-title" style={{ margin: 0, fontSize: '1.18rem' }}>
                {initialPlace ? t('fav.registerTitleInitial') : t('fav.registerTitleType', { label: cfgLabel })}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {initialPlace ? t('fav.registerSubInitial') : t(cfg.hintKey)}
              </p>
            </div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label={t('common.close')}>
            <X size={20} />
          </button>
        </div>

        {/* If registering from an existing search result */}
        {initialPlace ? (
          <div className="fav-initial-place-wrap">
            <div className="fav-place-preview-card">
              <MapPin size={16} color="var(--accent-cyan)" style={{ flexShrink: 0 }} />
              <div>
                <strong>{initialPlace.name}</strong>
                <p>{initialPlace.roadAddress || initialPlace.name}</p>
              </div>
            </div>

            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '14px 0 8px' }}>
              {t('fav.chooseTypePrompt')}
            </p>

            <div className="fav-type-selection-grid">
              <button
                type="button"
                className="fav-type-select-btn"
                onClick={() => handleSaveInitialPlace('home')}
              >
                <Home size={18} color="#38bdf8" />
                <span>{t('fav.home')}</span>
              </button>
              <button
                type="button"
                className="fav-type-select-btn"
                onClick={() => handleSaveInitialPlace('work')}
              >
                <Building2 size={18} color="#f59e0b" />
                <span>{t('fav.work')}</span>
              </button>
              <button
                type="button"
                className="fav-type-select-btn"
                onClick={() => handleSaveInitialPlace('school')}
              >
                <GraduationCap size={18} color="#10b981" />
                <span>{t('fav.school')}</span>
              </button>
              <button
                type="button"
                className="fav-type-select-btn"
                onClick={() => handleSaveInitialPlace('custom')}
              >
                <Star size={18} color="#a78bfa" />
                <span>{t('fav.customFull')}</span>
              </button>
            </div>
          </div>
        ) : (
          /* Search to register */
          <>
            {/* Type selector tabs */}
            <div className="fav-tabs-row">
              {['home', 'work', 'school'].map((tKey) => {
                const tCfg = TYPE_CONFIG[tKey];
                const TIcon = tCfg.icon;
                const isActive = selectedType === tKey;
                return (
                  <button
                    key={tKey}
                    type="button"
                    className={`fav-tab-btn ${isActive ? 'active' : ''}`}
                    onClick={() => setSelectedType(tKey)}
                  >
                    <TIcon size={14} />
                    <span>{t(tCfg.labelKey)}</span>
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="fav-search-input-box">
              <Search size={16} color="var(--text-muted)" />
              <input
                ref={inputRef}
                type="text"
                placeholder={t('fav.searchPlaceholder', { label: cfgLabel })}
                value={query}
                onChange={handleQueryChange}
                className="fav-input"
              />
              {isSearching && <Loader2 size={15} className="spin-anim" color="var(--accent-cyan)" />}
              {query && !isSearching && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setResults([]);
                  }}
                  className="fav-input-clear"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Results List */}
            <div className="fav-search-results-list">
              {results.length > 0 ? (
                results.map((place, idx) => (
                  <div
                    key={idx}
                    className="fav-search-result-item"
                    onClick={() => handleSelectPlace(place)}
                  >
                    <MapPin size={16} color={cfg.color} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <span className="fav-item-name">{place.name}</span>
                        {place.distanceText && (
                          <span className="place-item-dist">{place.distanceText}</span>
                        )}
                      </div>
                      <span className="fav-item-addr">{place.roadAddress}</span>
                    </div>
                    <button
                      type="button"
                      className="fav-select-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectPlace(place);
                      }}
                    >
                      <Check size={14} /> {t('common.select')}
                    </button>
                  </div>
                ))
              ) : query.trim().length > 0 && !isSearching ? (
                <div className="fav-empty-hint">
                  <span>{t('fav.emptyNoResult')}</span>
                </div>
              ) : (
                <div className="fav-empty-hint">
                  <span>{t('fav.emptyPrompt')}</span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

