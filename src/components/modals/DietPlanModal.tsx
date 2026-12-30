'use client';

import React, { useState, useEffect, useCallback } from 'react';
import ModalShell from '@/components/ui/ModalShell';
import {
  FileText,
  Sparkles,
  Plus,
  ArrowLeft,
  X,
  Edit2,
  Trash2,
  ShoppingCart
} from 'lucide-react';

type MealCategory = 'breakfast' | 'lunch' | 'dinner' | 'snack';
type MealTabFilter = 'all' | MealCategory;

const MEAL_TABS: Array<{ key: MealTabFilter; label: string; emoji: string }> = [
  { key: 'all', label: 'Tümü', emoji: '📋' },
  { key: 'breakfast', label: 'Kahvaltı', emoji: '🌅' },
  { key: 'lunch', label: 'Öğle', emoji: '☀️' },
  { key: 'dinner', label: 'Akşam', emoji: '🌙' },
  { key: 'snack', label: 'Ara Öğün', emoji: '🍎' }
];

const MEAL_TYPE_LABELS: Record<MealCategory, string> = {
  breakfast: 'Kahvaltı',
  lunch: 'Öğle Yemeği',
  dinner: 'Akşam Yemeği',
  snack: 'Ara Öğün'
};

function normalizeMealType(value?: string | null): MealCategory {
  if (value === 'breakfast' || value === 'lunch' || value === 'dinner' || value === 'snack') {
    return value;
  }
  return 'snack';
}

interface DietOption {
  id: string;
  meal_type: string;
  option_number: number;
  title: string;
  description: string;
  checklist: string[];
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

interface DietModalProps {
  isOpen: boolean;
  memberId?: string | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

export default function DietPlanModal({ isOpen, memberId, onClose, onSuccess }: DietModalProps) {
  const [options, setOptions] = useState<DietOption[]>([]);
  const [selectedOption, setSelectedOption] = useState<DietOption | null>(null);
  const [activeMealTab, setActiveMealTab] = useState<MealTabFilter>('all');
  const [applyMealType, setApplyMealType] = useState<MealCategory>('breakfast');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAddingToShopping, setIsAddingToShopping] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Form & Görünüm Durumları
  const [viewMode, setViewMode] = useState<'list' | 'create' | 'edit'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form State
  const [formTitle, setFormTitle] = useState('');
  const [formMealType, setFormMealType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('breakfast');
  const [formDescription, setFormDescription] = useState('');
  const [formChecklistText, setFormChecklistText] = useState('');
  const [formCalories, setFormCalories] = useState<number | ''>('');
  const [formProtein, setFormProtein] = useState<number | ''>('');
  const [formCarbs, setFormCarbs] = useState<number | ''>('');
  const [formFat, setFormFat] = useState<number | ''>('');

  // AI Metin Ayrıştırıcı State
  const [rawDietText, setRawDietText] = useState('');
  const [isParsingAI, setIsParsingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const selectOptionWithDefaults = useCallback((opt: DietOption | null) => {
    setSelectedOption(opt);
    if (!opt) {
      setCheckedItems({});
      return;
    }
    setApplyMealType(normalizeMealType(opt.meal_type));
    const initialCheck: Record<string, boolean> = {};
    opt.checklist?.forEach((item: string) => {
      initialCheck[item] = true;
    });
    setCheckedItems(initialCheck);
  }, []);

  const fetchOptions = useCallback(async (preferredTab: MealTabFilter = 'all') => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/health/diet');
      const json = await res.json();
      if (json.success && json.data) {
        const fetched: DietOption[] = json.data;
        setOptions(fetched);
        const scoped =
          preferredTab === 'all'
            ? fetched
            : fetched.filter(o => normalizeMealType(o.meal_type) === preferredTab);
        selectOptionWithDefaults(scoped[0] ?? null);
      }
    } catch (err) {
      console.error('Diyet menüleri yüklenemedi:', err);
    } finally {
      setIsLoading(false);
    }
  }, [selectOptionWithDefaults]);

  useEffect(() => {
    if (isOpen) {
      setViewMode('list');
      setActiveMealTab('all');
      setFormError(null);
      fetchOptions('all');
    }
  }, [isOpen, fetchOptions]);

  if (!isOpen) return null;

  const filteredOptions =
    activeMealTab === 'all'
      ? options
      : options.filter(opt => normalizeMealType(opt.meal_type) === activeMealTab);

  const mealCounts: Record<MealTabFilter, number> = {
    all: options.length,
    breakfast: options.filter(o => normalizeMealType(o.meal_type) === 'breakfast').length,
    lunch: options.filter(o => normalizeMealType(o.meal_type) === 'lunch').length,
    dinner: options.filter(o => normalizeMealType(o.meal_type) === 'dinner').length,
    snack: options.filter(o => normalizeMealType(o.meal_type) === 'snack').length
  };

  const handleSelectMealTab = (tab: MealTabFilter) => {
    setActiveMealTab(tab);
    const scoped =
      tab === 'all'
        ? options
        : options.filter(opt => normalizeMealType(opt.meal_type) === tab);
    if (selectedOption && scoped.some(o => o.id === selectedOption.id)) {
      return;
    }
    selectOptionWithDefaults(scoped[0] ?? null);
  };

  const handleSelectOption = (opt: DietOption) => {
    selectOptionWithDefaults(opt);
  };

  const toggleCheck = (item: string) => {
    setCheckedItems(prev => ({ ...prev, [item]: !prev[item] }));
  };

  const selectedChecklist = selectedOption?.checklist ?? [];
  const totalChecklistCount = selectedChecklist.length;
  const checkedChecklistCount = selectedChecklist.filter(item => checkedItems[item]).length;
  const checklistRatio = totalChecklistCount > 0 ? checkedChecklistCount / totalChecklistCount : 1;
  const effectiveCalories = selectedOption ? Math.round((selectedOption.calories || 0) * checklistRatio) : 0;
  const effectiveProtein = selectedOption ? Math.round((selectedOption.protein_g || 0) * checklistRatio * 10) / 10 : 0;
  const effectiveCarbs = selectedOption ? Math.round((selectedOption.carbs_g || 0) * checklistRatio * 10) / 10 : 0;
  const effectiveFat = selectedOption ? Math.round((selectedOption.fat_g || 0) * checklistRatio * 10) / 10 : 0;

  const handleApplyDiet = async () => {
    if (!selectedOption) return;
    if (totalChecklistCount > 0 && checkedChecklistCount === 0) {
      setFormError('Lütfen beslenmeye işlemek için kontrol listesinden en az bir malzeme seçin.');
      return;
    }
    setFormError(null);
    setIsSubmitting(true);

    const appliedTitle =
      totalChecklistCount > 0 && checkedChecklistCount < totalChecklistCount
        ? `${selectedOption.title} (${checkedChecklistCount}/${totalChecklistCount} kalem)`
        : selectedOption.title;

    try {
      const res = await fetch('/api/health/diet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          option_id: selectedOption.id,
          member_id: memberId || undefined,
          custom_title: appliedTitle,
          meal_type: applyMealType,
          calories: effectiveCalories,
          protein_g: effectiveProtein,
          carbs_g: effectiveCarbs,
          fat_g: effectiveFat
        })
      });
      const json = await res.json();
      if (json.success) {
        onSuccess(json.message);
        onClose();
      } else {
        setFormError(json.error || 'Menü işlenemedi.');
      }
    } catch {
      setFormError('Menü işlenemedi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenCreate = (presetMealType?: MealCategory) => {
    setEditingId(null);
    setFormTitle('');
    setFormMealType(presetMealType ?? (activeMealTab !== 'all' ? activeMealTab : 'breakfast'));
    setFormDescription('');
    setFormChecklistText('');
    setFormCalories('');
    setFormProtein('');
    setFormCarbs('');
    setFormFat('');
    setRawDietText('');
    setAiError(null);
    setViewMode('create');
  };

  const handleOpenEdit = (opt: DietOption, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(opt.id);
    setFormTitle(opt.title);
    setFormMealType((opt.meal_type as 'breakfast' | 'lunch' | 'dinner' | 'snack') || 'breakfast');
    setFormDescription(opt.description || '');
    setFormChecklistText((opt.checklist || []).join('\n'));
    setFormCalories(opt.calories ?? '');
    setFormProtein(opt.protein_g ?? '');
    setFormCarbs(opt.carbs_g ?? '');
    setFormFat(opt.fat_g ?? '');
    setRawDietText('');
    setAiError(null);
    setViewMode('edit');
  };

  const handleDeleteOption = async (id: string, title: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(`"${title}" diyet menüsünü silmek istediğinize emin misiniz?`)) return;

    try {
      const res = await fetch(`/api/health/diet?id=${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        onSuccess(`🗑️ "${title}" menüsü silindi.`);
        fetchOptions(activeMealTab);
      } else {
        setFormError(json.error || 'Menü silinemedi.');
      }
    } catch {
      setFormError('Silme işlemi başarısız.');
    }
  };

  const handleParseWithAI = async () => {
    if (!rawDietText.trim()) {
      setAiError('Lütfen diyetisyen mesajını veya metnini kutucuğa yapıştırın.');
      return;
    }

    setIsParsingAI(true);
    setAiError(null);

    try {
      const res = await fetch('/api/health/diet/parse-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawDietText.trim() })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        setAiError(
          errJson.error ||
            (res.status === 504
              ? 'AI servisi zaman aşımına uğradı. Lütfen tekrar deneyin.'
              : `AI servisi yanıt vermedi (${res.status}). Lütfen tekrar deneyin.`)
        );
        return;
      }

      const json = await res.json();
      if (json.success && json.data) {
        const d = json.data;
        setFormTitle(d.title || 'Diyetisyen Menüsü');
        setFormMealType(d.meal_type || 'breakfast');
        setFormDescription(d.description || '');
        setFormChecklistText((d.checklist || []).join('\n'));
        setFormCalories(d.calories ?? 0);
        setFormProtein(d.protein_g ?? 0);
        setFormCarbs(d.carbs_g ?? 0);
        setFormFat(d.fat_g ?? 0);
      } else {
        setAiError(json.error || 'Metin çözümlenemedi.');
      }
    } catch {
      setAiError('AI servisine bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setIsParsingAI(false);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      setFormError('Lütfen bir menü başlığı girin.');
      return;
    }

    setFormError(null);
    setIsSubmitting(true);

    const checklistArray = formChecklistText
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);

    try {
      if (viewMode === 'create') {
        const res = await fetch('/api/health/diet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create',
            title: formTitle,
            meal_type: formMealType,
            description: formDescription,
            checklist: checklistArray,
            calories: Number(formCalories) || 0,
            protein_g: Number(formProtein) || 0,
            carbs_g: Number(formCarbs) || 0,
            fat_g: Number(formFat) || 0,
            option_number: options.length + 1
          })
        });
        const json = await res.json();
        if (json.success) {
          onSuccess('✅ Yeni diyet menüsü başarıyla eklendi!');
          const nextTab: MealTabFilter = activeMealTab === 'all' ? 'all' : formMealType;
          setActiveMealTab(nextTab);
          setViewMode('list');
          fetchOptions(nextTab);
        } else {
          setFormError(json.error || 'Menü kaydedilemedi.');
        }
      } else if (viewMode === 'edit' && editingId) {
        const res = await fetch('/api/health/diet', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingId,
            title: formTitle,
            meal_type: formMealType,
            description: formDescription,
            checklist: checklistArray,
            calories: Number(formCalories) || 0,
            protein_g: Number(formProtein) || 0,
            carbs_g: Number(formCarbs) || 0,
            fat_g: Number(formFat) || 0
          })
        });
        const json = await res.json();
        if (json.success) {
          onSuccess('✅ Diyet menüsü güncellendi!');
          const nextTab: MealTabFilter = activeMealTab === 'all' ? 'all' : formMealType;
          setActiveMealTab(nextTab);
          setViewMode('list');
          fetchOptions(nextTab);
        } else {
          setFormError(json.error || 'Güncelleme başarısız.');
        }
      }
    } catch {
      setFormError('Kaydetme hatası.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Diyet ve Beslenme Planları"
      contentClassName={viewMode === 'list' ? 'bottom-sheet modal-flush' : 'bottom-sheet modal-2xl modal-flush'}
      contentStyle={{
        maxHeight: '92vh',
        display: 'flex',
        flexDirection: 'column',
        transition: 'max-width 0.25s ease-in-out'
      }}
    >
        <div className="sheet-handle" style={{ margin: '10px auto 4px' }} />

        {/* Üst Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px 20px',
            borderBottom: '1px solid var(--border)',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: 'rgba(99, 102, 241, 0.15)',
                color: '#6366F1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <FileText className="w-4 h-4" />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {viewMode === 'list' && 'Diyetisyen Menü Planları & Alternatifler'}
                {viewMode === 'create' && 'AI Diyetisyen Sihirbazı & Yeni Menü'}
                {viewMode === 'edit' && 'Diyet Menüsünü Düzenle'}
              </h3>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                {viewMode === 'list' ? 'Kayıtlı alternatifleri seçin veya yenisini ekleyin' : 'WhatsApp/SMS metninden otomatik ayrıştırıcı'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {viewMode === 'list' ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleOpenCreate()}
                style={{ width: 'auto', marginTop: 0, padding: '7px 14px', fontSize: '12px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yeni Menü</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setViewMode('list')}
                style={{ width: 'auto', marginTop: 0, padding: '7px 12px', fontSize: '12px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Menü Listesi</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              style={{
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-full)',
                width: '32px',
                height: '32px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Gövdesi */}
        <div style={{ padding: '18px 20px', overflowY: 'auto', flex: 1 }}>
          {formError && (
            <div
              role="alert"
              style={{
                marginBottom: '12px',
                padding: '9px 12px',
                borderRadius: '8px',
                background: 'rgba(244, 63, 94, 0.1)',
                border: '1px solid rgba(244, 63, 94, 0.35)',
                color: '#F43F5E',
                fontSize: '12px',
                fontWeight: 700
              }}
            >
              ⚠️ {formError}
            </div>
          )}
          {/* ----------------- GÖRÜNÜM 1: LİSTE MODU ----------------- */}
          {viewMode === 'list' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {isLoading && options.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)', fontSize: '13px' }}>
                  Menüler yükleniyor...
                </div>
              ) : options.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '32px 16px',
                    background: 'var(--surface-subtle)',
                    borderRadius: 'var(--radius-lg)',
                    border: '1px solid var(--border)'
                  }}
                >
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>🥗</div>
                  <div style={{ fontWeight: 800, fontSize: '14px', color: 'var(--text-main)' }}>
                    Henüz kayıtlı bir diyet menüsü bulunmuyor
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '6px auto 16px', maxWidth: '340px' }}>
                    Diyetisyeninizin WhatsApp veya SMS mesajını yapıştırarak saniyeler içinde yeni bir alternatif menü oluşturabilirsiniz.
                  </p>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => handleOpenCreate()}
                    style={{ padding: '8px 16px', fontSize: '12px', fontWeight: 800 }}
                  >
                    ✨ İlk Menüyü AI ile Ekle
                  </button>
                </div>
              ) : (
                <>
                  {/* Kategori Sekmeleri */}
                  <div
                    role="tablist"
                    aria-label="Öğün Kategorileri"
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '6px'
                    }}
                  >
                    {MEAL_TABS.map(tab => {
                      const isActive = activeMealTab === tab.key;
                      const count = mealCounts[tab.key];
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => handleSelectMealTab(tab.key)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '6px 10px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            border: isActive ? '1px solid #6366F1' : '1px solid var(--border)',
                            background: isActive ? 'rgba(99, 102, 241, 0.14)' : 'var(--surface-subtle)',
                            color: isActive ? '#6366F1' : 'var(--text-muted)',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <span>{tab.emoji}</span>
                          <span>{tab.label}</span>
                          <span
                            className="tabular-nums"
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              padding: '1px 5px',
                              borderRadius: '999px',
                              background: isActive ? '#6366F1' : 'var(--surface)',
                              color: isActive ? '#FFFFFF' : 'var(--text-muted)'
                            }}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {filteredOptions.length === 0 ? (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '24px 16px',
                        background: 'var(--surface-subtle)',
                        borderRadius: 'var(--radius-md)',
                        border: '1px dashed var(--border)'
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--text-main)' }}>
                        {activeMealTab !== 'all'
                          ? `${MEAL_TYPE_LABELS[activeMealTab]} kategorisinde henüz kayıtlı menü yok`
                          : 'Kayıtlı menü bulunamadı'}
                      </div>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: '4px auto 12px' }}>
                        Bu kategoriye özel yeni bir alternatif ekleyebilirsiniz.
                      </p>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => handleOpenCreate(activeMealTab !== 'all' ? activeMealTab : 'breakfast')}
                        style={{ width: 'auto', marginTop: 0, padding: '7px 14px', fontSize: '12px', fontWeight: 800 }}
                      >
                        + {activeMealTab !== 'all' ? `${MEAL_TYPE_LABELS[activeMealTab]} Menüsü Ekle` : 'Yeni Menü Ekle'}
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {filteredOptions.map(opt => {
                    const isSelected = selectedOption?.id === opt.id;
                    return (
                      <div
                        key={opt.id}
                        onClick={() => handleSelectOption(opt)}
                        style={{
                          padding: '12px',
                          borderRadius: 'var(--radius-md)',
                          border: isSelected ? '2px solid #6366F1' : '1px solid var(--border)',
                          background: isSelected ? 'rgba(99, 102, 241, 0.08)' : 'var(--surface-subtle)',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ flex: 1, paddingRight: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontWeight: 800, fontSize: '14px', color: isSelected ? '#6366F1' : 'var(--text-main)' }}>
                              {opt.title}
                            </span>
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 700,
                                background: 'var(--surface)',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                border: '1px solid var(--border)',
                                color: 'var(--text-muted)'
                              }}
                            >
                              {opt.meal_type === 'breakfast' ? 'Kahvaltı' : opt.meal_type === 'lunch' ? 'Öğle' : opt.meal_type === 'dinner' ? 'Akşam' : 'Ara Öğün'}
                            </span>
                          </div>
                          {opt.description && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              {opt.description}
                            </div>
                          )}
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', display: 'flex', gap: '8px' }}>
                            <span style={{ color: '#6366F1' }}>P: {opt.protein_g}g</span>
                            <span style={{ color: '#F59E0B' }}>C: {opt.carbs_g}g</span>
                            <span style={{ color: '#10B981' }}>Y: {opt.fat_g}g</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
                          <div className="tabular-nums" style={{ fontWeight: 900, fontSize: '14px', color: isSelected ? '#6366F1' : 'var(--text-main)' }}>
                            {opt.calories} kcal
                          </div>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button
                              type="button"
                              title="Menüyü Düzenle"
                              onClick={e => handleOpenEdit(opt, e)}
                              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '2px 4px' }}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Menüyü Sil"
                              onClick={e => handleDeleteOption(opt.id, opt.title, e)}
                              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '2px 4px' }}
                            >
                              <Trash2 className="w-3.5 h-3.5 hover:text-rose-500" />
                            </button>
                          </div>
                        </div>
                      </div>
                      );
                    })}
                    </div>
                  )}
                </>
              )}

              {/* Seçilen Menü Kontrol Listesi (Checklist) */}
              {selectedOption && (
                <div
                  style={{
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                    padding: '12px',
                    borderRadius: 'var(--radius-md)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
                      ⚡ Öğün Kontrol Listesi (Yenmeyenleri Çıkarın):
                    </div>
                    {totalChecklistCount > 0 && (
                      <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 800, color: checkedChecklistCount === 0 ? '#F43F5E' : '#10B981' }}>
                        {checkedChecklistCount}/{totalChecklistCount} seçili • {effectiveCalories} kcal
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {selectedOption.checklist.map(item => (
                      <label key={item} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={!!checkedItems[item]}
                          onChange={() => toggleCheck(item)}
                          style={{ accentColor: '#6366F1' }}
                        />
                        <span style={{ textDecoration: checkedItems[item] ? 'none' : 'line-through', color: checkedItems[item] ? 'var(--text-main)' : 'var(--text-muted)' }}>
                          {item}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Alt Butonlar */}
              {selectedOption && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {/* Uygulama Anında Öğün Kategorisi Seçici */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '8px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border)'
                    }}
                  >
                    <label
                      htmlFor="diet-apply-meal-type"
                      style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
                    >
                      İşlenecek Öğün:
                    </label>
                    <select
                      id="diet-apply-meal-type"
                      value={applyMealType}
                      onChange={e => setApplyMealType(e.target.value as MealCategory)}
                      style={{
                        height: '30px',
                        padding: '0 8px',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        color: 'var(--text-main)',
                        fontSize: '12px',
                        fontWeight: 700
                      }}
                    >
                      <option value="breakfast">🌅 Kahvaltı</option>
                      <option value="lunch">☀️ Öğle Yemeği</option>
                      <option value="dinner">🌙 Akşam Yemeği</option>
                      <option value="snack">🍎 Ara Öğün</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleApplyDiet}
                    disabled={isSubmitting}
                    style={{
                      padding: '12px',
                      fontSize: '13px',
                      fontWeight: 800,
                      background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                      boxShadow: '0 3px 10px rgba(16, 185, 129, 0.25)'
                    }}
                  >
                    {isSubmitting ? 'İşleniyor...' : '✅ Bu Menüyü Uygula ve Beslenmeye İşle'}
                  </button>

                  <button
                    type="button"
                    className="btn-subtle"
                    disabled={isAddingToShopping}
                    onClick={async () => {
                      const ingredients = selectedOption.checklist
                        .filter(item => checkedItems[item])
                        .map(item => ({
                          name: item.replace(/\(.*?\)/g, '').trim(),
                          quantity: '1',
                          unit: 'adet',
                          category: 'Market'
                        }));
                      if (ingredients.length === 0) {
                        setFormError('Lütfen market listesine eklemek için en az bir malzeme seçin.');
                        return;
                      }
                      setFormError(null);
                      setIsAddingToShopping(true);
                      try {
                        const res = await fetch('/api/shopping-list', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            action: 'generate_from_diet',
                            diet_option_id: selectedOption.id,
                            ingredients
                          })
                        });
                        const json = await res.json();
                        if (json.success) {
                          onSuccess(`🛒 ${ingredients.length} adet diyet malzemesi Akıllı Market Listesine başarıyla eklendi!`);
                          onClose();
                        } else {
                          setFormError(json.error || 'Malzemeler market listesine eklenemedi.');
                        }
                      } catch {
                        setFormError('Market listesine ekleme sırasında bağlantı hatası oluştu.');
                      } finally {
                        setIsAddingToShopping(false);
                      }
                    }}
                    style={{ padding: '10px', fontSize: '12px', fontWeight: 700, width: '100%', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  >
                    <ShoppingCart className="w-4 h-4 text-emerald-500" />
                    <span>{isAddingToShopping ? 'Ekleniyor...' : 'Seçilen Malzemeleri Market Listesine Ekle'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ----------------- GÖRÜNÜM 2: MASAÜSTÜ SPLIT-VIEW AI SİHİRBAZI ----------------- */}
          {viewMode !== 'list' && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
                gap: '16px',
                alignItems: 'start',
                minWidth: 0
              }}
            >
              {/* SOL SÜTUN: WHATSAPP / SERBEST METİN VE AI PROMPT */}
              <div
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  minWidth: 0
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#6366F1', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Sparkles className="w-4 h-4 text-indigo-500" />
                    <span>Diyetisyen WhatsApp Mesajı</span>
                  </span>
                  <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--emerald)', backgroundColor: 'var(--emerald-bg)', padding: '2px 6px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
                    Gemini AI Vision
                  </span>
                </div>

                <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0, lineHeight: 1.45 }}>
                  Diyetisyeninizin WhatsApp, e-posta veya SMS ile ilettiği menü listesini aynen yapıştırın. Yapay zeka tüm kaloriyi, makroları ve alışveriş checklist'ini otomatik ayrıştıracaktır.
                </p>

                <textarea
                  value={rawDietText}
                  onChange={e => setRawDietText(e.target.value)}
                  placeholder="Öğün içeriğini yazın"
                  rows={8}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    fontSize: '12px',
                    lineHeight: 1.45,
                    padding: '10px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text-main)',
                    resize: 'vertical',
                    outline: 'none'
                  }}
                />

                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleParseWithAI}
                  disabled={isParsingAI || !rawDietText.trim()}
                  style={{
                    width: '100%',
                    marginTop: 0,
                    padding: '10px 14px',
                    fontSize: '12px',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    background: 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)',
                    boxShadow: '0 2px 8px rgba(99, 102, 241, 0.25)',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isParsingAI ? '⏳ AI Çözümlüyor...' : '⚡ AI ile Ayrıştır ve Canlı Önizle'}</span>
                </button>

                {aiError && (
                  <div style={{ fontSize: '11px', color: '#F43F5E', backgroundColor: 'rgba(244, 63, 94, 0.1)', padding: '6px 8px', borderRadius: '6px' }}>
                    {aiError}
                  </div>
                )}
              </div>

              {/* SAĞ SÜTUN: AI CANLI ÖNİZLEME VE DÜZENLEME FORMU */}
              <form autoComplete="off"
                onSubmit={handleSaveForm}
                style={{
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  minWidth: 0
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>
                    Canlı Menü Kartı & Önizleme
                  </span>
                  <span className="tabular-nums" style={{ fontSize: '14px', fontWeight: 900, color: '#10B981' }}>
                    {formCalories || 0} kcal
                  </span>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Menü Başlığı *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={e => setFormTitle(e.target.value)}
                    placeholder="Alternatif başlığı"
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--text-main)',
                      fontSize: '13px',
                      fontWeight: 700
                    }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div style={{ minWidth: 0 }}>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Öğün Zamanı
                    </label>
                    <select
                      value={formMealType}
                      onChange={e => setFormMealType(e.target.value as 'breakfast' | 'lunch' | 'dinner' | 'snack')}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        height: '36px',
                        padding: '0 10px',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--text-main)',
                        fontSize: '12px',
                        fontWeight: 700
                      }}
                    >
                      <option value="breakfast">Kahvaltı</option>
                      <option value="lunch">Öğle Yemeği</option>
                      <option value="dinner">Akşam Yemeği</option>
                      <option value="snack">Ara Öğün</option>
                    </select>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Toplam Kalori (kcal)
                    </label>
                    <input
                      type="number"
                      value={formCalories}
                      onChange={e => setFormCalories(e.target.value === '' ? '' : Number(e.target.value))}
                      placeholder="420"
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        height: '36px',
                        padding: '0 10px',
                        borderRadius: '6px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--text-main)',
                        fontSize: '12px',
                        fontWeight: 800
                      }}
                    />
                  </div>
                </div>

                {/* 3'lü Makro Dağılımı */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                  <div style={{ backgroundColor: 'rgba(99, 102, 241, 0.08)', padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(99, 102, 241, 0.2)', minWidth: 0 }}>
                    <label style={{ fontSize: '10px', fontWeight: 700, color: '#6366F1', display: 'block', whiteSpace: 'nowrap' }}>
                      🥩 Protein (g)
                    </label>
                    <input
                      type="number"
                      value={formProtein}
                      onChange={e => setFormProtein(e.target.value === '' ? '' : Number(e.target.value))}
                      placeholder="25"
                      style={{ width: '100%', boxSizing: 'border-box', border: 'none', background: 'transparent', fontSize: '13px', fontWeight: 800, color: '#6366F1', outline: 'none' }}
                    />
                  </div>

                  <div style={{ backgroundColor: 'rgba(245, 158, 11, 0.08)', padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(245, 158, 11, 0.2)', minWidth: 0 }}>
                    <label style={{ fontSize: '10px', fontWeight: 700, color: '#F59E0B', display: 'block', whiteSpace: 'nowrap' }}>
                      🌾 Karb (g)
                    </label>
                    <input
                      type="number"
                      value={formCarbs}
                      onChange={e => setFormCarbs(e.target.value === '' ? '' : Number(e.target.value))}
                      placeholder="35"
                      style={{ width: '100%', boxSizing: 'border-box', border: 'none', background: 'transparent', fontSize: '13px', fontWeight: 800, color: '#F59E0B', outline: 'none' }}
                    />
                  </div>

                  <div style={{ backgroundColor: 'rgba(16, 185, 129, 0.08)', padding: '6px 8px', borderRadius: '6px', border: '1px solid rgba(16, 185, 129, 0.2)', minWidth: 0 }}>
                    <label style={{ fontSize: '10px', fontWeight: 700, color: '#10B981', display: 'block', whiteSpace: 'nowrap' }}>
                      🥑 Yağ (g)
                    </label>
                    <input
                      type="number"
                      value={formFat}
                      onChange={e => setFormFat(e.target.value === '' ? '' : Number(e.target.value))}
                      placeholder="14"
                      style={{ width: '100%', boxSizing: 'border-box', border: 'none', background: 'transparent', fontSize: '13px', fontWeight: 800, color: '#10B981', outline: 'none' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Kısa Not / Diyetisyen Önerisi
                  </label>
                  <textarea
                    rows={2}
                    value={formDescription}
                    onChange={e => setFormDescription(e.target.value)}
                    placeholder="Kısa açıklama"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface-subtle)', color: 'var(--text-main)', fontSize: '12px', lineHeight: 1.45, resize: 'vertical' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Malzeme Kontrol Listesi (Checklist - Her satıra bir malzeme)
                  </label>
                  <textarea
                    rows={5}
                    value={formChecklistText}
                    onChange={e => setFormChecklistText(e.target.value)}
                    placeholder="2 adet haşlanmış yumurta&#10;5 adet zeytin&#10;1 dilim tam buğday ekmeği"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border)', backgroundColor: 'var(--surface-subtle)', color: 'var(--text-main)', fontSize: '12px', lineHeight: 1.45, resize: 'vertical' }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={isSubmitting}
                    style={{
                      flex: 1,
                      width: 'auto',
                      marginTop: 0,
                      padding: '10px 14px',
                      fontSize: '12px',
                      fontWeight: 800,
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px'
                    }}
                  >
                    <span>{isSubmitting ? '⏳' : '💾'}</span>
                    <span>{isSubmitting ? 'Kaydediliyor...' : viewMode === 'create' ? 'Menüyü Kaydet ve Listeye Ekle' : 'Güncellemeleri Kaydet'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setViewMode('list')}
                    style={{
                      width: 'auto',
                      marginTop: 0,
                      padding: '10px 16px',
                      fontSize: '12px',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      flexShrink: 0
                    }}
                  >
                    İptal
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
    </ModalShell>
  );
}
