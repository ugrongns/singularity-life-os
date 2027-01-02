'use client';

import React, { useState, useEffect } from 'react';
import ModalShell from '@/components/ui/ModalShell';
import { Sparkles, Scale, ShieldCheck, Flame, HeartPulse, Activity, Plus, Check } from 'lucide-react';

interface NutrientItem {
  label: string;
  value: string;
  daily_percent: number | null;
}

interface NutrientProfileData {
  food_name: string;
  portion_g: number;
  source_info?: {
    type?: string;
    badge?: string;
    reference?: string;
  };
  categories: {
    macros?: NutrientItem[];
    vitamins?: NutrientItem[];
    minerals?: NutrientItem[];
    special_compounds?: NutrientItem[];
  };
}

interface NutrientProfileModalProps {
  isOpen: boolean;
  memberId?: string | null;
  onClose: () => void;
  initialFoodName?: string;
  initialGrams?: number;
  initialProfile?: string | NutrientProfileData | null;
  onSuccess?: (msg: string) => void;
}

export default function NutrientProfileModal({
  isOpen,
  memberId,
  onClose,
  initialFoodName = '',
  initialGrams = 100,
  initialProfile,
  onSuccess
}: NutrientProfileModalProps) {
  const [searchQuery, setSearchQuery] = useState(initialFoodName);
  const [grams, setGrams] = useState(initialGrams);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<NutrientProfileData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'macros' | 'vitamins' | 'minerals' | 'special'>('all');
  const [added, setAdded] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [mealType, setMealType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('snack');
  const [saving, setSaving] = useState(false);

  // Düzenlenebilir Makro Değerleri
  const [editCalories, setEditCalories] = useState<number | string>(0);
  const [editProtein, setEditProtein] = useState<number | string>(0);
  const [editCarbs, setEditCarbs] = useState<number | string>(0);
  const [editFat, setEditFat] = useState<number | string>(0);

  // Data değiştiğinde makroları otomatik ayrıştır ve input state'lerine ata
  const syncMacrosFromData = (profileData: NutrientProfileData) => {
    let cal = 0;
    let pro = 0;
    let carb = 0;
    let fat = 0;

    if (profileData.categories?.macros) {
      profileData.categories.macros.forEach(m => {
        const lbl = String(m.label || '').toLowerCase();
        if (lbl.startsWith('└')) return;
        const num = parseFloat(String(m.value || '').replace(',', '.'));
        if (isNaN(num)) return;
        if (lbl.includes('kalori') || lbl.includes('enerji')) cal = num;
        else if (lbl.includes('protein')) pro = num;
        else if (lbl.includes('karbonhidrat')) carb = num;
        else if (
          lbl.includes('yağ') &&
          !lbl.includes('doymuş') &&
          !lbl.includes('tekli') &&
          !lbl.includes('çoklu') &&
          !lbl.includes('trans')
        ) {
          fat = num;
        }
      });
    }

    setEditCalories(cal);
    setEditProtein(pro);
    setEditCarbs(carb);
    setEditFat(fat);
  };

  const fetchProfile = async (food: string, portionGrams: number) => {
    if (!food.trim()) return;
    setLoading(true);
    setError(null);
    setAdded(false);
    setShowConfirm(false);

    // Eğer doğrudan hazır profil string'i verilmişse hedef gramaja ölçekleyerek göster
    if (initialProfile) {
      try {
        const parsed = typeof initialProfile === 'string' ? JSON.parse(initialProfile) : initialProfile;
        if (parsed && (parsed.categories || parsed.macros)) {
          const baseCats = parsed.categories || parsed;
          const basePortion = Number(parsed.portion_g) || Number(baseCats.portion_g) || 100;
          const ratio = basePortion > 0 ? portionGrams / basePortion : 1;
          const scaleSection = (items?: NutrientItem[]) =>
            Array.isArray(items)
              ? items.map((item) => {
                  let valStr = item.value || '';
                  const m = valStr.match(/([\d.]+)/);
                  if (m && ratio !== 1) {
                    const num = parseFloat(m[1]);
                    const nextNum = Math.round(num * ratio * 10) / 10;
                    valStr = valStr.replace(m[1], String(nextNum));
                  }
                  const dailyPct =
                    typeof item.daily_percent === 'number' && ratio !== 1
                      ? Math.round(item.daily_percent * ratio)
                      : item.daily_percent;
                  return { ...item, value: valStr, daily_percent: dailyPct };
                })
              : items;

          const scaledCategories = ratio === 1
            ? baseCats
            : {
                ...baseCats,
                macros: scaleSection(baseCats.macros),
                vitamins: scaleSection(baseCats.vitamins),
                minerals: scaleSection(baseCats.minerals),
                special_compounds: scaleSection(baseCats.special_compounds)
              };

          const formattedData = {
            food_name: parsed.food_name || food,
            portion_g: portionGrams,
            categories: scaledCategories,
            source_info: parsed.source_info
          };
          setData(formattedData);
          syncMacrosFromData(formattedData);
          setLoading(false);
          return;
        }
      } catch {}
    }

    try {
      const res = await fetch(`/api/health/nutrition-profile?food_name=${encodeURIComponent(food)}&grams=${portionGrams}`);
      const result = await res.json();
      if (result.success && result.data) {
        setData(result.data);
        syncMacrosFromData(result.data);
      } else {
        setError(result.error || 'İçerik bilgisi oluşturuluyor...');
      }
    } catch {
      setError('Bağlantı hatası oluştu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSearchQuery(initialFoodName);
      setGrams(initialGrams);
      fetchProfile(initialFoodName, initialGrams);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Modal açılışında veya başlangıç besini değiştiğinde profil yüklenir
  }, [isOpen, initialFoodName, initialGrams]);

  if (!isOpen) return null;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchProfile(searchQuery, grams);
  };

  const handleGramsChange = (newGrams: number) => {
    setGrams(newGrams);
    fetchProfile(searchQuery, newGrams);
  };

  const handleConfirmAdd = async () => {
    if (!data) return;
    setSaving(true);
    try {
      const calories = Math.max(0, Number(editCalories) || 0);
      const protein = Math.max(0, Number(editProtein) || 0);
      const carbs = Math.max(0, Number(editCarbs) || 0);
      const fat = Math.max(0, Number(editFat) || 0);

      const res = await fetch('/api/health/nutrition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.food_name,
          meal_type: mealType,
          member_id: memberId || undefined,
          grams,
          base_calories: calories,
          base_protein: protein,
          base_carbs: carbs,
          base_fat: fat,
          portion_multiplier: 1.0
        })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (!res.ok || !json.success) {
        alert(json.error || 'Beslenme kaydı eklenemedi.');
        return;
      }
      setAdded(true);
      setShowConfirm(false);
      if (onSuccess) {
        onSuccess(json.message || `🥗 "${data.food_name}" (${calories} kcal) günlük beslenmenize eklendi!`);
      }
    } catch (e) {
      console.error(e);
      alert('Beslenme kaydı eklenirken bağlantı hatası oluştu.');
    } finally {
      setSaving(false);
    }
  };

  const renderPercentBar = (percent: number | null) => {
    if (percent === null) return <span style={{ color: 'var(--text-muted)' }}>-</span>;
    const cappedWidth = Math.min(percent, 100);
    const isSuper = percent >= 100;
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
        <div style={{ width: '60px', height: '6px', background: 'var(--border)', borderRadius: '3px', overflow: 'hidden', marginTop: '5px' }}>
          <div 
            style={{ 
              width: `${cappedWidth}%`, 
              height: '100%', 
              background: isSuper ? '#10B981' : percent >= 30 ? '#06B6D4' : '#3B82F6',
              borderRadius: '3px'
            }} 
          />
        </div>
        <span 
          style={{ 
            fontSize: '11px', 
            fontWeight: 800, 
            color: isSuper ? '#10B981' : percent >= 30 ? '#06B6D4' : 'var(--text-main)',
            background: isSuper ? 'rgba(16, 185, 129, 0.15)' : 'transparent',
            padding: isSuper ? '2px 6px' : '0',
            borderRadius: '10px'
          }}
        >
          %{percent}{isSuper ? '+' : ''}
        </span>
      </div>
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Besin Değerleri ve Mikro Besin Profili"
      contentStyle={{ maxWidth: '680px', maxHeight: '90vh', overflowY: 'auto' }}
    >
        <div className="sheet-handle"></div>

        {/* Modal Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles className="w-5 h-5 text-teal-400" />
            <div style={{ fontSize: '17px', fontWeight: 800 }}>360° Besin, Vitamin & Mineral Profili</div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', color: 'var(--text-muted)' }}>✕</button>
        </div>

        {/* Search & Grams Bar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
          <form autoComplete="off" onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Gıda adı yazın"
              style={{
                flex: 1,
                padding: '10px 14px',
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--text-main)',
                fontSize: '13px'
              }}
            />
            <button
              type="submit"
              className="btn-primary"
              style={{ padding: '10px 18px', fontSize: '12px', whiteSpace: 'nowrap' }}
            >
              Araştır
            </button>
          </form>

          {/* Portion Selector Pills */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Scale className="w-4 h-4 text-teal-400" />
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Porsiyon Miktarı:</span>
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              {[30, 50, 100, 150, 200].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => handleGramsChange(g)}
                  style={{
                    padding: '4px 10px',
                    fontSize: '11px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: grams === g ? '#10B981' : 'var(--surface-subtle)',
                    color: grams === g ? '#091512' : 'var(--text-main)',
                    fontWeight: grams === g ? 800 : 500,
                    cursor: 'pointer'
                  }}
                >
                  {g}g
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Content Area */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 16px' }}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>🧪</div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)' }}>{searchQuery} Analiz Ediliyor...</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>TÜRKOMP & USDA veritabanı sorgulanıyor.</div>
          </div>
        ) : error ? (
          <div style={{ padding: '14px', background: 'var(--rose-bg)', border: '1px solid color-mix(in oklab, var(--rose) 35%, transparent)', color: 'var(--rose)', borderRadius: '8px', fontSize: '13px', textAlign: 'center' }}>
            {error}
          </div>
        ) : data ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Header Banner */}
            <div style={{ padding: '14px', background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)' }}>{data.food_name}</div>
                  <div style={{ fontSize: '12px', color: '#10B981', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{grams} gram porsiyon mikro-besin ve etken madde karnesi</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setShowConfirm(!showConfirm)}
                  disabled={added}
                  style={{ width: 'auto', marginTop: 0, fontSize: '12px', padding: '8px 14px', whiteSpace: 'nowrap', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '5px', background: added ? '#059669' : undefined }}
                >
                  {added ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  <span>{added ? 'Eklendi!' : 'Beslenmeme Ekle'}</span>
                </button>
              </div>

              {/* Onay & Öğün Tipi Seçim Kutusu (Confirm Drawer) */}
              {showConfirm && !added && (
                <div style={{ padding: '12px', background: 'var(--bg-main)', border: '1px solid #10B981', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                    🥗 Öğün Tipi ve Teyit:
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {(
                      [
                        { id: 'breakfast', label: '🍳 Kahvaltı' },
                        { id: 'lunch', label: '🥗 Öğle' },
                        { id: 'dinner', label: '🍲 Akşam' },
                        { id: 'snack', label: '🍎 Ara Öğün' }
                      ] as const
                    ).map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMealType(m.id)}
                        style={{
                          padding: '6px 10px',
                          fontSize: '11px',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                          background: mealType === m.id ? '#10B981' : 'var(--surface-subtle)',
                          color: mealType === m.id ? '#091512' : 'var(--text-main)',
                          fontWeight: mealType === m.id ? 700 : 500,
                          cursor: 'pointer'
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {/* Düzenlenebilir Makro Değerleri (Editable Macro Inputs) */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: '8px', marginTop: '4px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)', marginBottom: '3px', fontWeight: 600 }}>🔥 Kalori (kcal)</label>
                      <input
                        type="number"
                        step="any"
                        value={editCalories}
                        onChange={(e) => setEditCalories(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '6px 8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: 'var(--surface-subtle)',
                          border: '1px solid var(--border)',
                          borderRadius: '6px',
                          color: 'var(--text-main)'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)', marginBottom: '3px', fontWeight: 600 }}>🥩 Protein (g)</label>
                      <input
                        type="number"
                        step="any"
                        value={editProtein}
                        onChange={(e) => setEditProtein(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '6px 8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: 'var(--surface-subtle)',
                          border: '1px solid var(--border)',
                          borderRadius: '6px',
                          color: 'var(--text-main)'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)', marginBottom: '3px', fontWeight: 600 }}>🍞 Karb (g)</label>
                      <input
                        type="number"
                        step="any"
                        value={editCarbs}
                        onChange={(e) => setEditCarbs(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '6px 8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: 'var(--surface-subtle)',
                          border: '1px solid var(--border)',
                          borderRadius: '6px',
                          color: 'var(--text-main)'
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)', marginBottom: '3px', fontWeight: 600 }}>🥑 Yağ (g)</label>
                      <input
                        type="number"
                        step="any"
                        value={editFat}
                        onChange={(e) => setEditFat(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '6px 8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: 'var(--surface-subtle)',
                          border: '1px solid var(--border)',
                          borderRadius: '6px',
                          color: 'var(--text-main)'
                        }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setShowConfirm(false)}
                      style={{ padding: '6px 12px', fontSize: '11px', background: 'transparent', border: '1px solid var(--border)', borderRadius: '6px', color: 'var(--text-muted)', cursor: 'pointer' }}
                    >
                      Vazgeç
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={handleConfirmAdd}
                      disabled={saving}
                      style={{ padding: '6px 14px', fontSize: '11px' }}
                    >
                      {saving ? 'Kaydediliyor...' : `✓ ${grams}g Olarak Günlüğüme İşle`}
                    </button>
                  </div>
                </div>
              )}

              {/* Veri Kaynağı ve Doğrulama Rozeti */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-main)', border: '1px solid var(--border)', borderRadius: '6px', fontSize: '11px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: data.source_info?.type === 'estimated' ? '#D97706' : '#10B981' }}>
                  <span>{data.source_info?.badge || '🏛️ TÜRKOMP & USDA Resmi Veritabanı (%99 Doğrulanmış)'}</span>
                </div>
                <div style={{ color: 'var(--text-muted)', fontSize: '10px' }}>
                  {data.source_info?.reference || 'Laboratuvar Analizli Referans Data'}
                </div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
              {(
                [
                  { key: 'all', label: 'Tüm Profil' },
                  { key: 'macros', label: '🥗 Makrolar' },
                  { key: 'vitamins', label: '💊 Vitaminler' },
                  { key: 'minerals', label: '🧪 Mineraller' },
                  { key: 'special', label: '✨ Etken Maddeler' }
                ] as const
              ).map(t => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  style={{
                    padding: '6px 10px',
                    fontSize: '12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: activeTab === t.key ? 'var(--text-main)' : 'transparent',
                    color: activeTab === t.key ? 'var(--bg-main)' : 'var(--text-muted)',
                    fontWeight: activeTab === t.key ? 700 : 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tables Section */}
            {(activeTab === 'all' || activeTab === 'macros') && data?.categories?.macros && (
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Flame className="w-4 h-4 text-amber-500" />
                  <span>Makro Besinler & Yağ Asidi Profili ({grams}g)</span>
                </div>
                <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)', textTransform: 'uppercase', fontSize: '10px', color: 'var(--text-muted)', textAlign: 'left' }}>
                      <th style={{ padding: '6px 4px' }}>Besin Öğesi</th>
                      <th style={{ padding: '6px 4px' }}>Miktar</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Günlük Karşılama (% RDA)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categories.macros.map((m, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)', opacity: m.label.startsWith('└') ? 0.8 : 1 }}>
                        <td style={{ padding: '6px 4px', fontWeight: m.label.startsWith('└') ? 400 : 700 }}>{m.label}</td>
                        <td style={{ padding: '6px 4px', fontWeight: 600, color: '#10B981' }}>{m.value}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>{renderPercentBar(m.daily_percent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(activeTab === 'all' || activeTab === 'vitamins') && data?.categories?.vitamins && (
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <HeartPulse className="w-4 h-4 text-rose-500" />
                  <span>Önemli Vitaminler ({grams}g)</span>
                </div>
                <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)', textTransform: 'uppercase', fontSize: '10px', color: 'var(--text-muted)', textAlign: 'left' }}>
                      <th style={{ padding: '6px 4px' }}>Vitamin</th>
                      <th style={{ padding: '6px 4px' }}>Miktar</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Günlük Karşılama (% RDA)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categories.vitamins.map((v, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '6px 4px', fontWeight: 600 }}>{v.label}</td>
                        <td style={{ padding: '6px 4px', fontWeight: 600, color: '#10B981' }}>{v.value}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>{renderPercentBar(v.daily_percent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(activeTab === 'all' || activeTab === 'minerals') && data?.categories?.minerals && (
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Activity className="w-4 h-4 text-cyan-500" />
                  <span>Temel Mineraller ({grams}g)</span>
                </div>
                <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)', textTransform: 'uppercase', fontSize: '10px', color: 'var(--text-muted)', textAlign: 'left' }}>
                      <th style={{ padding: '6px 4px' }}>Mineral</th>
                      <th style={{ padding: '6px 4px' }}>Miktar</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Günlük Karşılama (% RDA)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categories.minerals.map((mn, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '6px 4px', fontWeight: 600 }}>{mn.label}</td>
                        <td style={{ padding: '6px 4px', fontWeight: 600, color: '#10B981' }}>{mn.value}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>{renderPercentBar(mn.daily_percent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(activeTab === 'all' || activeTab === 'special') && data?.categories?.special_compounds && data.categories.special_compounds.length > 0 && (
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px', color: '#8B5CF6' }}>
                  <Sparkles className="w-4 h-4 text-purple-500" />
                  <span>Özel Biyo-Aktif Etken Maddeler, Antioksidanlar & Polifenoller ({grams}g)</span>
                </div>
                <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)', textTransform: 'uppercase', fontSize: '10px', color: 'var(--text-muted)', textAlign: 'left' }}>
                      <th style={{ padding: '6px 4px' }}>Bileşen</th>
                      <th style={{ padding: '6px 4px' }}>Miktar</th>
                      <th style={{ padding: '6px 4px', textAlign: 'right' }}>Durum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categories.special_compounds?.map((sc, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '6px 4px', fontWeight: 600, color: '#8B5CF6' }}>{sc.label}</td>
                        <td style={{ padding: '6px 4px', fontWeight: 600, color: '#10B981' }}>{sc.value}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>{renderPercentBar(sc.daily_percent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
    </ModalShell>
  );
}
