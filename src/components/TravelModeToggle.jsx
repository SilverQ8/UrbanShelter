import React from 'react';
import { Footprints, Bus, Car } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

const OPTIONS = [
  { id: 'foot', icon: Footprints },
  { id: 'transit', icon: Bus },
  { id: 'car', icon: Car }
];

export default function TravelModeToggle({ travelMode, setTravelMode }) {
  const { t } = useLanguage();
  return (
    <div className="travel-toggle" role="group" aria-label={t('travel.group')}>
      {OPTIONS.map(({ id, icon: Icon }) => {
        const label = t(`travel.${id}`);
        return (
          <button
            key={id}
            type="button"
            className={travelMode === id ? 'active' : ''}
            aria-pressed={travelMode === id}
            aria-label={label}
            title={label}
            onClick={() => setTravelMode(id)}
          >
            <Icon size={22} />
          </button>
        );
      })}
    </div>
  );
}
