'use client';
import { useState, useEffect } from 'react';
import ModalShell from '@/components/ui/ModalShell';

interface Supplement {
  id?: string;
  name: string;
  dose: string;
  timing: string;
  frequency_type?: string;
  interval_days?: number;
  total_pills?: number;
  remaining_pills?: number;
  notes?: string;
  form_type?: string;
  unit?: string;
}

interface AddSupplementModalProps {
  isOpen: boolean;
  item?: Supplement | null;
  memberId?: string | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

interface FormTypeConfig {
  label: string;
  icon: string;
  defaultUnit: string;
  dosePlaceholder: string;
  totalLabel: string;
  remainingLabel: string;
}

const FORM_TYPES: Record<string, FormTypeConfig> = {
  capsule: {
    label: '💊 Kapsül / Tablet',
    icon: '💊',
    defaultUnit: 'kapsül',
    dosePlaceholder: 'Ör. 1 Kapsül, 1 Tablet, 500 mg',
    totalLabel: 'KUTU KAPSÜL / TABLET SAYISI',
    remainingLabel: 'KALAN KAPSÜL / TABLET (STOK)'
  },
  spray: {
    label: '💨 Sprey',
    icon: '💨',
    defaultUnit: 'puf',
    dosePlaceholder: 'Ör. 1 Puf, 2 Fıs',
    totalLabel: 'KUTU PUF / FIS SAYISI',
    remainingLabel: 'KALAN PUF / FIS (STOK)'
  },
  drop: {
    label: '💧 Damla',
    icon: '💧',
    defaultUnit: 'damla',
    dosePlaceholder: 'Ör. 5 Damla, 10 Damla',
    totalLabel: 'TOPLAM DAMLA SAYISI',
    remainingLabel: 'KALAN DAMLA (STOK)'
  },
  powder: {
    label: '🥄 Toz',
    icon: '🥄',
    defaultUnit: 'ölçek',
    dosePlaceholder: 'Ör. 1 Ölçek (5g), 1 Çay Kaşığı',
    totalLabel: 'TOPLAM ÖLÇEK / GRAM',
    remainingLabel: 'KALAN ÖLÇEK / GRAM (STOK)'
  },
  sachet: {
    label: '📦 Saşe',
    icon: '📦',
    defaultUnit: 'saşe',
    dosePlaceholder: 'Ör. 1 Saşe',
    totalLabel: 'KUTU SAŞE SAYISI',
    remainingLabel: 'KALAN SAŞE (STOK)'
  },
  liquid: {
    label: '🍶 Sıvı / Şurup',
    icon: '🍶',
    defaultUnit: 'ölçek',
    dosePlaceholder: 'Ör. 1 Ölçek (5 ml), 1 Kaşık',
    totalLabel: 'TOPLAM ÖLÇEK / ML',
    remainingLabel: 'KALAN ÖLÇEK / ML (STOK)'
  },
  ampoule: {
    label: '💉 Ampul',
    icon: '💉',
    defaultUnit: 'ampul',
    dosePlaceholder: 'Ör. 1 Ampul',
    totalLabel: 'KUTU AMPUL SAYISI',
    remainingLabel: 'KALAN AMPUL (STOK)'
  },
  other: {
    label: '🏷️ Diğer',
    icon: '🏷️',
    defaultUnit: 'adet',
    dosePlaceholder: 'Ör. 1 Adet, 1 Doz',
    totalLabel: 'TOPLAM MİKTAR / DOZ',
    remainingLabel: 'KALAN MİKTAR (STOK)'
  }
};

export default function AddSupplementModal({ isOpen, item, memberId = null, onClose, onSuccess }: AddSupplementModalProps) {
  const isEditing = Boolean(item?.id);
  const normalizeSelectableTiming = (t?: string) => (t && t !== 'as_needed' ? t : 'morning');
  const [name, setName] = useState(item?.name || '');
  const [formType, setFormType] = useState(item?.form_type || 'capsule');
  const [unit, setUnit] = useState(item?.unit || FORM_TYPES[item?.form_type || 'capsule']?.defaultUnit || 'kapsül');
  const [dose, setDose] = useState(item?.dose || '');
  const [timing, setTiming] = useState(normalizeSelectableTiming(item?.timing));
  const [frequencyType, setFrequencyType] = useState(item?.frequency_type || 'daily');
  const [intervalDays, setIntervalDays] = useState(String(item?.interval_days || 2));
  const [totalPills, setTotalPills] = useState(item?.total_pills !== undefined && item?.total_pills !== null ? String(item.total_pills) : '');
  const [remainingPills, setRemainingPills] = useState(item?.remaining_pills !== undefined && item?.remaining_pills !== null ? String(item.remaining_pills) : '');
  const [notes, setNotes] = useState(item?.notes || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName(item?.name || '');
      const fType = item?.form_type || 'capsule';
      setFormType(fType);
      setUnit(item?.unit || FORM_TYPES[fType]?.defaultUnit || 'kapsül');
      setDose(item?.dose || '');
      setTiming(normalizeSelectableTiming(item?.timing));
      setFrequencyType(item?.frequency_type || 'daily');
      setIntervalDays(String(item?.interval_days || 2));
      setTotalPills(item?.total_pills !== undefined && item?.total_pills !== null ? String(item.total_pills) : '');
      setRemainingPills(item?.remaining_pills !== undefined && item?.remaining_pills !== null ? String(item.remaining_pills) : '');
      setNotes(item?.notes || '');
      setErrorMsg(null);
    }
  }, [isOpen, item]);

  if (!isOpen) return null;

  const currentConfig = FORM_TYPES[formType] || FORM_TYPES.capsule;

  const handleFormTypeChange = (newType: string) => {
    setFormType(newType);
    const newConfig = FORM_TYPES[newType] || FORM_TYPES.capsule;
    setUnit(newConfig.defaultUnit);
  };

  const parseOptionalInt = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = parseInt(trimmed, 10);
    return Number.isNaN(parsed) ? null : Math.max(0, parsed);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const action = isEditing ? 'update_supplement' : 'add_supplement';
      const parsedTotal = parseOptionalInt(totalPills);
      const parsedRemaining = parseOptionalInt(remainingPills);
      const res = await fetch('/api/wellness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          id: item?.id,
          member_id: memberId,
          name: name.trim(),
          form_type: formType,
          unit: unit.trim() || currentConfig.defaultUnit,
          dose: dose.trim(),
          timing: frequencyType === 'as_needed' ? 'as_needed' : normalizeSelectableTiming(timing),
          frequency_type: frequencyType,
          interval_days: frequencyType === 'interval' ? (parseInt(intervalDays, 10) || 2) : 1,
          total_pills: parsedTotal,
          remaining_pills: parsedRemaining,
          notes
        })
      });

      const json = await res.json();
      if (res.ok && json.success) {
        onSuccess(isEditing ? `${currentConfig.icon} Takviye güncellendi!` : `${currentConfig.icon} Yeni takviye eklendi!`);
        onClose();
      } else {
        setErrorMsg(json.error || 'İşlem başarısız.');
      }
    } catch {
      setErrorMsg('Kayıt hatası.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={isEditing ? 'Takviyeyi Düzenle' : 'Yeni Takviye veya İlaç Ekle'}
      contentStyle={{ maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto' }}
    >
        <div className="sheet-handle"></div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-main)' }}>
            {isEditing ? `✏️ Takviyeyi Düzenle` : `${currentConfig.icon} Yeni Takviye / İlaç Ekle`}
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: 'var(--text-muted)' }}>✕</button>
        </div>

        <form autoComplete="off" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: '9px 12px',
                borderRadius: '8px',
                background: 'rgba(244, 63, 94, 0.1)',
                border: '1px solid rgba(244, 63, 94, 0.35)',
                color: '#F43F5E',
                fontSize: '12px',
                fontWeight: 700
              }}
            >
              ⚠️ {errorMsg}
            </div>
          )}
          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>TAKVİYE / İLAÇ ADI *</label>
            <input
              type="text"
              placeholder="Ör. D3 Vitamini, Magnezyum, B12 Sprey, Kreatin Toz"
              value={name}
              onChange={e => setName(e.target.value)}
              required
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px', fontSize: '14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>FORM / İLAÇ TÜRÜ *</label>
              <select
                value={formType}
                onChange={e => handleFormTypeChange(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '9px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
              >
                {Object.entries(FORM_TYPES).map(([key, config]) => (
                  <option key={key} value={key}>{config.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>BİRİM</label>
              <input
                type="text"
                placeholder={currentConfig.defaultUnit}
                value={unit}
                onChange={e => setUnit(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '9px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>DOZAJ *</label>
              <input
                type="text"
                placeholder={currentConfig.dosePlaceholder}
                value={dose}
                onChange={e => setDose(e.target.value)}
                required
                style={{ width: '100%', boxSizing: 'border-box', padding: '9px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>KULLANIM SIKLIĞI *</label>
              <select
                value={frequencyType}
                onChange={e => setFrequencyType(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '9px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
              >
                <option value="daily">☀️ Her Gün Düzenli</option>
                <option value="interval">⏳ Periyodik / Belirli Aralıkla</option>
                <option value="as_needed">🚑 İhtiyaç Halinde / Düzensiz</option>
              </select>
            </div>
          </div>

          {/* Periyodik Süre Ayarı */}
          {frequencyType === 'interval' && (
            <div style={{ background: 'var(--indigo-bg)', padding: '10px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--indigo)' }}>
              <label style={{ fontSize: '11px', color: 'var(--indigo)', fontWeight: 800 }}>KAÇ GÜNDE BİR ALINACAK? *</label>
              <div style={{ display: 'flex', gap: '8px', marginTop: '6px', alignItems: 'center' }}>
                <input
                  type="number"
                  inputMode="numeric"
                  min="2"
                  max="365"
                  placeholder="0"
                  value={intervalDays}
                  onChange={e => setIntervalDays(e.target.value)}
                  required
                  style={{ width: '100px', boxSizing: 'border-box', padding: '8px', fontSize: '14px', fontWeight: 800, border: '1px solid var(--border)', borderRadius: '6px', textAlign: 'center', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                  günde bir ({intervalDays === '7' ? 'Haftalık' : intervalDays === '30' ? 'Aylık' : `${intervalDays} Günde Bir`})
                </span>
              </div>
            </div>
          )}

          {frequencyType !== 'as_needed' && (
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>GÜN İÇİ ALINMA ZAMANI *</label>
              <select
                value={timing}
                onChange={e => setTiming(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '9px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
              >
                <option value="morning">🌅 Sabah</option>
                <option value="with_meal">🥗 Yemekle Birlikte</option>
                <option value="evening">🌙 Akşam / Gece</option>
              </select>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>{currentConfig.totalLabel}</label>
              <input
                type="number"
                inputMode="numeric"
                placeholder="0"
                value={totalPills}
                onChange={e => setTotalPills(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '9px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>{currentConfig.remainingLabel}</label>
              <input
                type="number"
                inputMode="numeric"
                placeholder="0"
                value={remainingPills}
                onChange={e => setRemainingPills(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '9px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface)', color: 'var(--text-main)' }}
              />
            </div>
          </div>

          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>NOTLAR & KULLANIM TALİMATI</label>
            <textarea
              rows={2}
              placeholder="Aç karınla alınacak, bol su ile içilecek..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', padding: '8px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: '4px', background: 'var(--surface-subtle)', color: 'var(--text-main)' }}
            />
          </div>

          <button type="submit" className="btn-primary" disabled={submitting} style={{ padding: '12px', fontSize: '14px', fontWeight: 800, marginTop: '4px' }}>
            {submitting ? 'Kaydediliyor...' : isEditing ? '💾 Güncelle' : `➕ ${currentConfig.label.split(' ')[1] || 'Takviye'} Ekle`}
          </button>
        </form>
    </ModalShell>
  );
}
