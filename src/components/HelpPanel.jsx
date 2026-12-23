import React from 'react';
import { X, Compass, Sun, Moon, Car, CloudSun, MapPin, Palette } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

// 화면에 길게 쓰던 설명을 모아 둔 사용 안내. 헤더의 ? 아이콘으로 연다.
const ITEMS = [
  { key: 'standard', icon: Compass, color: '#a1a1aa' },
  { key: 'shade', icon: Sun, color: '#f59e0b' },
  { key: 'night', icon: Moon, color: '#6ee7b0' },
  { key: 'car', icon: Car, color: '#38bdf8' },
  { key: 'auto', icon: CloudSun, color: '#a78bfa' },
  { key: 'poi', icon: MapPin, color: '#f43f5e' },
  { key: 'colors', icon: Palette, color: '#34d399' }
];

export default function HelpPanel({ onClose }) {
  const { t } = useLanguage();
  return (
    <div className="onboarding-backdrop" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={onClose}>
      <div className="onboarding-card glass-panel settings-card" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="help-title" className="onboarding-title" style={{ marginBottom: 0 }}>{t('help.title')}</h2>
          <button type="button" className="settings-close" onClick={onClose} aria-label={t('help.closeAria')} title={t('common.close')}>
            <X size={22} />
          </button>
        </div>
        <ul className="help-list">
          {ITEMS.map(({ key, icon: Icon, color }) => (
            <li key={key} className="help-item">
              <span className="help-icon" style={{ color }}><Icon size={18} /></span>
              <div><strong>{t(`help.${key}.title`)}</strong><p>{t(`help.${key}.text`)}</p></div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
