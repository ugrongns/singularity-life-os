'use client';
import { useState, useRef, useEffect } from 'react';
import { 
  ShoppingCart, 
  Plus, 
  Search, 
  Check, 
  Trash2, 
  Edit3, 
  CreditCard, 
  Camera, 
  ChevronDown, 
  ChevronUp, 
  ShoppingBag
} from 'lucide-react';
import {
  SHOPPING_AISLE_ICONS,
  SHOPPING_AISLE_OPTIONS,
  normalizeTurkishText,
  parseQuickShoppingItem
} from '@/lib/shopping-utils';

interface ShoppingItem {
  id: string;
  name: string;
  quantity: string;
  unit: string;
  category: string;
  is_checked: number;
  source?: string;
  estimated_price: number;
}

interface Summary {
  total: number;
  remaining: number;
  done: number;
  totalEstimated: number;
  remainingEstimated: number;
  checkedEstimated?: number;
}

interface Props {
  items: ShoppingItem[];
  summary: Summary;
  byCategory: Record<string, ShoppingItem[]>;
  categoryTotals?: Record<string, number>;
  onOpenAddItem?: (item?: ShoppingItem) => void;
  onOpenCheckout?: () => void;
  onRefresh?: () => void;
  onToast?: (msg: string) => void;
}

const CAT_ICONS: Record<string, string> = SHOPPING_AISLE_ICONS;

const FREQUENT_GROCERY_CHIPS = [
  'Ekmek',
  'Süt 1 lt',
  'Yumurta 10 adet',
  'Yoğurt',
  'Beyaz Peynir',
  'Domates 1 kg',
  'Muz 1 kg',
  'Su 5 lt',
  'Tuvalet Kağıdı'
];

const formatTRY = (v: number) => 
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(v);

const parseQuickItem = parseQuickShoppingItem;

export default function ShoppingListCard({

  items,
  summary,
  categoryTotals,
  onOpenAddItem,
  onOpenCheckout,
  onRefresh,
  onToast
}: Props) {
  const [localItems, setLocalItems] = useState(items);
  useEffect(() => {
    setLocalItems(items);
  }, [items]);
  const [quickInput, setQuickInput] = useState('');
  const [addingQuick, setAddingQuick] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [presetFilter, setPresetFilter] = useState<'all' | 'diet' | 'grocery' | 'produce'>('all');
  const [scanningAI, setScanningAI] = useState(false);
  const [applyingReceipt, setApplyingReceipt] = useState(false);
  const [receiptReview, setReceiptReview] = useState<Array<{
    itemId: string;
    itemName: string;
    receiptName: string;
    suggestedPrice: number;
    selected: boolean;
  }> | null>(null);
  const [confirmBulkAction, setConfirmBulkAction] = useState<'clear_checked' | 'clear_all' | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [isCartExpanded, setIsCartExpanded] = useState(true);

  const quickInputRef = useRef<HTMLInputElement>(null);

  const handleToggle = async (id: string) => {
    const previous = [...localItems];
    setLocalItems(prev =>
      prev.map(item =>
        item.id === id ? { ...item, is_checked: item.is_checked ? 0 : 1 } : item
      )
    );
    try {
      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle', id })
      });
      const json = await res.json();
      if (!json.success) {
        setLocalItems(previous);
      }
      window.dispatchEvent(new CustomEvent('singularity-refresh'));
      if (onRefresh) onRefresh();
    } catch {
      setLocalItems(previous);
    }
  };

  const handleQuickAdd = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!quickInput.trim()) return;

    const parsed = parseQuickItem(quickInput);
    if (!parsed) return;

    setAddingQuick(true);
    try {
      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          name: parsed.name,
          quantity: parsed.quantity,
          unit: parsed.unit,
          category: parsed.category,
          estimated_price: 0
        })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        setQuickInput('');
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        if (onRefresh) onRefresh();
        if (onToast) onToast(`🛒 "${parsed.name}" listeye eklendi!`);
      } else {
        if (onToast) onToast(`❌ ${json.error || 'Ürün listeye eklenemedi.'}`);
      }
    } catch {
      if (onToast) onToast('❌ Ekleme sırasında bağlantı hatası oluştu.');
    } finally {
      setAddingQuick(false);
      if (quickInputRef.current) quickInputRef.current.focus();
    }
  };

  const handleDelete = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        if (onRefresh) onRefresh();
        if (onToast) onToast('Ürün listeden silindi.');
      } else {
        if (onToast) onToast(`❌ ${json.error || 'Ürün silinemedi.'}`);
      }
    } catch {
      if (onToast) onToast('❌ Ürün silinirken bağlantı hatası oluştu.');
    }
  };

  const handleClearChecked = async () => {
    if (bulkBusy) return;
    setBulkBusy(true);
    try {
      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear_checked' })
      });
      const j = await res.json().catch(() => ({ success: false }));
      setConfirmBulkAction(null);
      if (res.ok && j.success) {
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        if (onRefresh) onRefresh();
        if (onToast) onToast(`🧹 ${j.deleted || 0} adet ürün temizlendi.`);
      } else {
        if (onToast) onToast(`❌ ${j.error || 'Alınan ürünler temizlenemedi.'}`);
      }
    } catch {
      if (onToast) onToast('❌ Temizleme sırasında bağlantı hatası oluştu.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleClearAll = async () => {
    if (bulkBusy) return;
    setBulkBusy(true);
    try {
      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear_all' })
      });
      const json = await res.json().catch(() => ({ success: false }));
      setConfirmBulkAction(null);
      if (res.ok && json.success) {
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        if (onRefresh) onRefresh();
        if (onToast) onToast('Tüm alışveriş listesi sıfırlandı.');
      } else {
        if (onToast) onToast(`❌ ${json.error || 'Alışveriş listesi sıfırlanamadı.'}`);
      }
    } catch {
      if (onToast) onToast('❌ Liste sıfırlanırken bağlantı hatası oluştu.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleScanReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setScanningAI(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/shopping-list/scan-receipt', {
        method: 'POST',
        body: formData
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        const suggestions = Array.isArray(json.data?.matchedSuggestions) ? json.data.matchedSuggestions : [];
        if (suggestions.length > 0) {
          setReceiptReview(
            suggestions.map((s: { itemId: string; itemName: string; receiptName: string; suggestedPrice?: number | string }) => ({
              itemId: s.itemId,
              itemName: s.itemName,
              receiptName: s.receiptName,
              suggestedPrice: Number(s.suggestedPrice) || 0,
              selected: true
            }))
          );
        }
        if (onToast) onToast(json.message || '🧾 Fiş tarama tamamlandı.');
      } else {
        if (onToast) onToast(`❌ ${json.error || 'Fiş tarama başarısız oldu.'}`);
      }
    } catch {
      if (onToast) onToast('❌ Fiş AI tarama sırasında bağlantı hatası oluştu.');
    } finally {
      setScanningAI(false);
      e.target.value = '';
    }
  };

  const handleApplyReceiptMatches = async () => {
    if (!receiptReview || applyingReceipt) return;
    const approved = receiptReview.filter((r) => r.selected);
    if (approved.length === 0) {
      setReceiptReview(null);
      return;
    }

    setApplyingReceipt(true);
    try {
      const res = await fetch('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_receipt_matches',
          matches: approved.map((m) => ({
            item_id: m.itemId,
            estimated_price: m.suggestedPrice
          }))
        })
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        setReceiptReview(null);
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        if (onRefresh) onRefresh();
        if (onToast) onToast(json.message || '✅ Onaylanan ürünler sepete işaretlendi.');
      } else {
        if (onToast) onToast(`❌ ${json.error || 'Fiş eşleştirmeleri uygulanamadı.'}`);
      }
    } catch {
      if (onToast) onToast('❌ Fiş onay kaydı sırasında bağlantı hatası oluştu.');
    } finally {
      setApplyingReceipt(false);
    }
  };

  // Filtreleme
  const DIET_KEYWORDS = ['avokado', 'yulaf', 'yumurta', 'badem', 'chia', 'diyet', 'protein', 'kinoa', 'ceviz', 'kefir', 'somon'];
  const GROCERY_KEYWORDS = ['ekmek', 'peynir', 'zeytin', 'tuvalet', 'deterjan', 'süt', 'makarna', 'un', 'şeker', 'pirinç', 'bulgur', 'bakliyat', 'yağ', 'çay', 'kahve', 'salça', 'yoğurt', 'kaşar', 'tuz', 'sabun', 'şampuan', 'peçete'];
  const PRODUCE_KEYWORDS = ['marul', 'domates', 'salatalık', 'zeytinyağı', 'limon', 'elma', 'muz', 'patates', 'soğan', 'biber', 'havuç', 'yeşillik', 'portakal', 'mandalina', 'maydanoz', 'ıspanak'];

  const filteredItems = localItems.filter(item => {
    const nameLower = normalizeTurkishText(item.name);
    const matchesSearch = nameLower.includes(normalizeTurkishText(searchQuery));
    const matchesCat = categoryFilter === 'all' || item.category === categoryFilter;

    let matchesPreset = true;
    if (presetFilter === 'diet') {
      matchesPreset = DIET_KEYWORDS.some(k => nameLower.includes(k)) || item.source === 'diet_plan';
    } else if (presetFilter === 'grocery') {
      matchesPreset =
        GROCERY_KEYWORDS.some(k => nameLower.includes(k)) ||
        item.category === 'Fırın' ||
        item.category === 'Temel Gıda';
    } else if (presetFilter === 'produce') {
      matchesPreset = PRODUCE_KEYWORDS.some(k => nameLower.includes(k)) || (item.category === 'Manav');
    }

    return matchesSearch && matchesCat && matchesPreset;
  });

  // Ayrıştırma: Alınacaklar vs Sepettekiler
  const uncheckedItems = filteredItems.filter(i => i.is_checked === 0);
  const checkedItems = filteredItems.filter(i => i.is_checked === 1);

  // Alınacakları Reyonlara (Kategorilere) göre grupla
  const uncheckedByAisle: Record<string, ShoppingItem[]> = {};
  for (const item of uncheckedItems) {
    const cat = item.category || 'Market';
    if (!uncheckedByAisle[cat]) uncheckedByAisle[cat] = [];
    uncheckedByAisle[cat].push(item);
  }

  const donePercent = summary.total > 0 ? Math.round((summary.done / summary.total) * 100) : 0;
  const checkedEstimated = summary.checkedEstimated || (summary.totalEstimated - summary.remainingEstimated);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
      {/* 2 Sütunlu Masaüstü / Tek Sütunlu Mobil Split Izgara */}
      <div className={`shopping-split-grid ${summary.done > 0 ? 'has-mobile-dock' : ''}`}>
        {/* SOL SÜTUN: ALINACAKLAR & REYONLAR */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0, width: '100%', boxSizing: 'border-box' }}>
          {/* Üst Kart Başlık Barı */}
          <div className="card-header-block" style={{ marginBottom: 0, gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <div className="icon-badge icon-badge-emerald" style={{ flexShrink: 0 }}>
                <ShoppingCart size={18} strokeWidth={1.75} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-muted)' }}>
                  Alışveriş & Kiler
                </div>
                <h2 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-main)', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  Akıllı Market Listesi
                </h2>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <label 
                className="btn-subtle" 
                style={{ 
                  cursor: 'pointer', 
                  display: 'inline-flex', 
                  alignItems: 'center', 
                  gap: '4px',
                  fontSize: '11px',
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-full)',
                  fontWeight: 800,
                  whiteSpace: 'nowrap'
                }}
              >
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleScanReceipt} disabled={scanningAI} />
                <Camera size={13} />
                <span>{scanningAI ? 'Okunuyor...' : 'Fiş Tara (AI)'}</span>
              </label>

              {onOpenAddItem && (
                <button 
                  type="button"
                  onClick={() => onOpenAddItem()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11px',
                    padding: '6px 12px',
                    borderRadius: 'var(--radius-full)',
                    fontWeight: 800,
                    background: 'var(--blue)',
                    color: '#FFFFFF',
                    border: 'none',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <Plus size={14} />
                  <span>Detaylı Ekle</span>
                </button>
              )}
            </div>
          </div>

          {/* 🛡️ AI Fiş Eşleştirme Onay Kalkanı Paneli */}
          {receiptReview && receiptReview.length > 0 && (
            <div
              role="region"
              aria-label="Fiş Eşleştirme Onay Paneli"
              style={{
                padding: '12px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--emerald-bg)',
                border: '1px solid var(--emerald)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)' }}>
                  🧾 Fiş Eşleştirme Onayı ({receiptReview.filter((r) => r.selected).length}/{receiptReview.length} seçili)
                </div>
                <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--emerald)' }}>
                  Onayınız olmadan kaydedilmez
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {receiptReview.map((row, idx) => (
                  <div
                    key={row.itemId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '6px 8px',
                      borderRadius: '8px',
                      background: 'var(--surface)',
                      border: '1px solid var(--border)'
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, minWidth: 0, cursor: 'pointer', fontSize: '12px' }}>
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(ev) =>
                          setReceiptReview((prev) =>
                            prev ? prev.map((it, i) => (i === idx ? { ...it, selected: ev.target.checked } : it)) : prev
                          )
                        }
                      />
                      <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {row.itemName}
                      </span>
                      <span style={{ fontSize: '10px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        ({row.receiptName})
                      </span>
                    </label>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={row.suggestedPrice}
                        onChange={(ev) => {
                          const v = Math.max(0, Number(ev.target.value) || 0);
                          setReceiptReview((prev) =>
                            prev ? prev.map((it, i) => (i === idx ? { ...it, suggestedPrice: v } : it)) : prev
                          );
                        }}
                        style={{
                          width: '74px',
                          padding: '4px 6px',
                          fontSize: '12px',
                          fontWeight: 800,
                          textAlign: 'right',
                          borderRadius: '6px',
                          border: '1px solid var(--border)',
                          background: 'var(--surface-subtle)',
                          color: 'var(--text-main)'
                        }}
                      />
                      <span style={{ fontSize: '11px', fontWeight: 800 }}>₺</span>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  disabled={applyingReceipt}
                  onClick={() => setReceiptReview(null)}
                  className="btn-subtle"
                  style={{ padding: '6px 12px', fontSize: '11px', fontWeight: 700 }}
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={applyingReceipt || receiptReview.every((r) => !r.selected)}
                  onClick={handleApplyReceiptMatches}
                  className="btn-primary"
                  style={{ width: 'auto', padding: '6px 14px', fontSize: '11px', fontWeight: 800 }}
                >
                  {applyingReceipt ? 'Kaydediliyor...' : '✓ Seçilenleri Sepete İşaretle'}
                </button>
              </div>
            </div>
          )}

          {/* Hızlı Seri Ürün Ekleme Girişi (Inline Quick-Add with Enter) */}
          <form autoComplete="off" 
            onSubmit={handleQuickAdd}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: '4px 6px 4px 12px',
              width: '100%',
              minWidth: 0,
              boxSizing: 'border-box'
            }}
          >
            <span style={{ color: 'var(--emerald)', fontSize: '16px', fontWeight: 800, flexShrink: 0 }}>＋</span>
            <input
              ref={quickInputRef}
              type="text"
              placeholder="Ürün adı ve miktar"
              value={quickInput}
              onChange={e => setQuickInput(e.target.value)}
              style={{
                flex: 1,
                minWidth: 0,
                border: 'none',
                background: 'transparent',
                color: 'var(--text-main)',
                fontSize: '13px',
                fontWeight: 600,
                outline: 'none',
                padding: '6px 0',
                width: '100%'
              }}
            />
            <button
              type="submit"
              disabled={addingQuick || !quickInput.trim()}
              style={{
                fontSize: '12px',
                padding: '7px 14px',
                borderRadius: 'var(--radius-sm)',
                fontWeight: 800,
                flexShrink: 0,
                background: 'var(--blue)',
                color: '#FFFFFF',
                border: 'none',
                cursor: 'pointer',
                margin: 0,
                width: 'auto'
              }}
            >
              {addingQuick ? '...' : 'Ekle'}
            </button>
          </form>

          {/* ⚡ Sık Alınanlar Tek Tıkla Çipleri */}
          <div className="no-scrollbar" style={{ display: 'flex', gap: '6px', alignItems: 'center', overflowX: 'auto', paddingBottom: '2px', width: '100%' }}>
            <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
              🛒 Sık Alınanlar:
            </span>
            {FREQUENT_GROCERY_CHIPS.map(chip => {
              const parsedChip = parseQuickItem(chip);
              const alreadyInList = parsedChip && localItems.some(i => i.name.toLocaleLowerCase('tr-TR') === parsedChip.name.toLocaleLowerCase('tr-TR') && i.is_checked === 0);
              return (
                <button
                  key={chip}
                  type="button"
                  disabled={addingQuick || Boolean(alreadyInList)}
                  onClick={async () => {
                    if (!parsedChip || addingQuick || alreadyInList) return;
                    setAddingQuick(true);
                    try {
                      const res = await fetch('/api/shopping-list', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'add',
                          name: parsedChip.name,
                          quantity: parsedChip.quantity,
                          unit: parsedChip.unit,
                          category: parsedChip.category,
                          source: 'quick_chip'
                        })
                      });
                      const json = await res.json();
                      if (json.success) {
                        window.dispatchEvent(new CustomEvent('singularity-refresh'));
                        if (onRefresh) onRefresh();
                        if (onToast) onToast(`🛒 "${parsedChip.name}" listeye eklendi!`);
                      }
                    } finally {
                      setAddingQuick(false);
                    }
                  }}
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '6px 10px',
                    minHeight: '34px',
                    borderRadius: '999px',
                    border: `1px solid ${alreadyInList ? 'rgba(16, 185, 129, 0.4)' : 'var(--border)'}`,
                    background: alreadyInList ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
                    color: alreadyInList ? 'var(--emerald)' : 'var(--text-main)',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    cursor: alreadyInList ? 'default' : 'pointer'
                  }}
                >
                  {alreadyInList ? `✓ ${parsedChip?.name}` : `+ ${chip}`}
                </button>
              );
            })}
          </div>

          {/* Hazır Paket Hapları & Filtreler */}
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', width: '100%', minWidth: 0 }}>
            <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)' }}>⚡ Paketler:</span>
            
            <button
              type="button"
              onClick={() => setPresetFilter('all')}
              style={{
                fontSize: '11px', fontWeight: 800, padding: '4px 10px', borderRadius: 'var(--radius-full)', cursor: 'pointer',
                border: presetFilter === 'all' ? '1px solid var(--blue)' : '1px solid var(--border)',
                background: presetFilter === 'all' ? 'var(--blue-bg)' : 'var(--surface-subtle)',
                color: presetFilter === 'all' ? 'var(--blue)' : 'var(--text-muted)'
              }}
            >
              Tümü
            </button>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
              <button
                type="button"
                onClick={() => setPresetFilter('diet')}
                style={{
                  fontSize: '11px', fontWeight: 800, padding: '4px 8px', borderRadius: 'var(--radius-full)', cursor: 'pointer',
                  border: presetFilter === 'diet' ? '1px solid var(--emerald)' : '1px solid var(--border)',
                  background: presetFilter === 'diet' ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
                  color: presetFilter === 'diet' ? 'var(--emerald)' : 'var(--text-muted)'
                }}
              >
                🥑 Diyet
              </button>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
              <button
                type="button"
                onClick={() => setPresetFilter('grocery')}
                style={{
                  fontSize: '11px', fontWeight: 800, padding: '4px 8px', borderRadius: 'var(--radius-full)', cursor: 'pointer',
                  border: presetFilter === 'grocery' ? '1px solid var(--amber)' : '1px solid var(--border)',
                  background: presetFilter === 'grocery' ? 'var(--amber-bg)' : 'var(--surface-subtle)',
                  color: presetFilter === 'grocery' ? 'var(--amber)' : 'var(--text-muted)'
                }}
              >
                🍞 Temel Gıda
              </button>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
              <button
                type="button"
                onClick={() => setPresetFilter('produce')}
                style={{
                  fontSize: '11px', fontWeight: 800, padding: '4px 8px', borderRadius: 'var(--radius-full)', cursor: 'pointer',
                  border: presetFilter === 'produce' ? '1px solid var(--indigo)' : '1px solid var(--border)',
                  background: presetFilter === 'produce' ? 'var(--indigo-bg)' : 'var(--surface-subtle)',
                  color: presetFilter === 'produce' ? 'var(--indigo)' : 'var(--text-muted)'
                }}
              >
                🥗 Manav
              </button>
            </div>
          </div>

          {/* Arama & Kategori Filtreleme Çubuğu */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', minWidth: 0 }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <input
                type="text"
                placeholder="Listede ara..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px 8px 30px',
                  fontSize: '12px',
                  background: 'var(--surface)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  boxSizing: 'border-box'
                }}
              />
              <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            </div>

            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              style={{
                padding: '8px 10px',
                fontSize: '12px',
                fontWeight: 700,
                background: 'var(--surface-subtle)',
                color: 'var(--text-main)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                flexShrink: 0
              }}
            >
              <option value="all">Tüm Reyonlar</option>
              {SHOPPING_AISLE_OPTIONS.map((aisle) => (
                <option key={aisle} value={aisle}>
                  {CAT_ICONS[aisle] || '📦'} {aisle}
                </option>
              ))}
            </select>
          </div>

          {/* Reyon Bazlı Alınacaklar Listesi */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '4px', width: '100%', minWidth: 0 }}>
            {Object.keys(uncheckedByAisle).length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)', fontSize: '13px', background: 'var(--surface-subtle)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '32px', marginBottom: '8px' }}>🎉</div>
                <div style={{ fontWeight: 800, color: 'var(--text-main)', marginBottom: '4px' }}>Alınacak Ürün Kalmadı!</div>
                Tüm ürünleri sepete attınız veya listeniz boş. Yukarıdan hızlıca yeni ürün ekleyebilirsiniz.
              </div>
            ) : (
              Object.entries(uncheckedByAisle).map(([aisle, aisleItems]) => {
                const aisleIcon = CAT_ICONS[aisle] || '📦';
                const aisleTotal = aisleItems.reduce((sum, item) => sum + (item.estimated_price || 0), 0);

                return (
                  <div key={aisle} style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%', minWidth: 0 }}>
                    {/* Reyon Başlığı */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                      <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{aisleIcon}</span>
                        <span>{aisle} Reyonu</span>
                        <span style={{ fontSize: '10px', background: 'var(--surface-subtle)', color: 'var(--text-muted)', padding: '2px 6px', borderRadius: 'var(--radius-full)', border: '1px solid var(--border)' }}>
                          {aisleItems.length}
                        </span>
                      </div>
                      {aisleTotal > 0 && (
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>
                          {formatTRY(aisleTotal)}
                        </span>
                      )}
                    </div>

                    {/* Reyondaki Ürünler (Genişletilmiş ürün başlık alanı + kompakt aksiyonlar) */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%', minWidth: 0 }}>
                      {aisleItems.map(item => (
                        <div
                          key={item.id}
                          onClick={() => handleToggle(item.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            background: 'var(--surface)',
                            border: '1px solid var(--border)',
                            borderRadius: 'var(--radius-md)',
                            cursor: 'pointer',
                            userSelect: 'none',
                            transition: 'all 0.15s ease',
                            boxShadow: 'var(--shadow-sm)',
                            gap: '8px',
                            width: '100%',
                            minWidth: 0,
                            boxSizing: 'border-box'
                          }}
                        >
                          {/* Sol: Onay Butonu & Geniş Ürün Bilgisi */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                width: '32px',
                                height: '32px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0
                              }}
                            >
                              <div
                                style={{
                                  width: '22px',
                                  height: '22px',
                                  borderRadius: '50%',
                                  border: '2px solid var(--border)',
                                  background: 'var(--surface)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  transition: 'all 0.15s ease'
                                }}
                              />
                            </div>

                            {/* Ürün Adı & Miktar (Artık 180px+ nefes alanına sahip) */}
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {item.name}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px', display: 'flex', gap: '4px', fontWeight: 600 }}>
                                <span style={{ color: 'var(--text-main)', fontWeight: 700 }}>{item.quantity} {item.unit}</span>
                                {item.source === 'diet_plan' && <span style={{ color: 'var(--emerald)', fontWeight: 800 }}>• Diyet</span>}
                              </div>
                            </div>
                          </div>

                          {/* Sağ: Fiyat & Kompakt Eylemler (Maksimum 60px alan kaplar) */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                            {item.estimated_price > 0 && (
                              <span className="tabular-nums" style={{ fontSize: '13px', fontWeight: 900, color: 'var(--text-main)', whiteSpace: 'nowrap', marginRight: '4px' }}>
                                {formatTRY(item.estimated_price)}
                              </span>
                            )}

                            {onOpenAddItem && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenAddItem(item);
                                }}
                                style={{
                                  width: '28px',
                                  height: '28px',
                                  background: 'transparent',
                                  border: 'none',
                                  color: 'var(--text-muted)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: 0
                                }}
                                title="Düzenle"
                              >
                                <Edit3 size={13} />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => handleDelete(item.id, e)}
                              style={{
                                width: '28px',
                                height: '28px',
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: 0
                              }}
                              title="Sil"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* SAĞ SÜTUN: BÜTÇE & SEPETTEKİLER (Masaüstünde Sağ Panel, Mobilde Alt Panel) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
          {/* Bütçe & Sepet İlerleme Kartı */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ShoppingBag size={15} style={{ color: 'var(--emerald)' }} />
                <span>Alışveriş Bütçe Özeti</span>
              </div>
              <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--emerald)', background: 'var(--emerald-bg)', padding: '2px 8px', borderRadius: 'var(--radius-full)' }}>
                %{donePercent} Tamamlandı
              </span>
            </div>

            {/* İlerleme Çubuğu */}
            <div className="budget-bar-track" style={{ height: '8px', width: '100%' }}>
              <div 
                className="budget-bar-fill" 
                style={{ 
                  width: `${donePercent}%`, 
                  backgroundColor: donePercent === 100 ? '#10B981' : '#3B82F6' 
                }} 
              />
            </div>

            {/* 3'lü Tutar Bento Kutuları */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', textAlign: 'center', width: '100%', minWidth: 0 }}>
              <div style={{ background: 'var(--surface-subtle)', padding: '8px 4px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', minWidth: 0 }}>
                <div style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 800 }}>TOPLAM</div>
                <div className="tabular-nums" style={{ fontSize: '12px', fontWeight: 900, color: 'var(--text-main)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {formatTRY(summary.totalEstimated)}
                </div>
              </div>

              <div style={{ background: 'var(--emerald-bg)', padding: '8px 4px', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(16, 185, 129, 0.3)', minWidth: 0 }}>
                <div style={{ fontSize: '9px', color: 'var(--emerald)', fontWeight: 800 }}>SEPETTE</div>
                <div className="tabular-nums" style={{ fontSize: '12px', fontWeight: 900, color: 'var(--text-main)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {formatTRY(checkedEstimated)}
                </div>
              </div>

              <div style={{ background: 'var(--amber-bg)', padding: '8px 4px', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(245, 158, 11, 0.3)', minWidth: 0 }}>
                <div style={{ fontSize: '9px', color: 'var(--amber)', fontWeight: 800 }}>KALAN</div>
                <div className="tabular-nums" style={{ fontSize: '12px', fontWeight: 900, color: 'var(--text-main)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {formatTRY(summary.remainingEstimated)}
                </div>
              </div>
            </div>

            {/* Kategori Bazlı Dağılım */}
            {categoryTotals && Object.keys(categoryTotals).length > 0 && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
                {Object.entries(categoryTotals).map(([cat, total]) => (
                  <span key={cat} style={{ fontSize: '10px', fontWeight: 700, background: 'var(--surface-subtle)', border: '1px solid var(--border)', padding: '2px 6px', borderRadius: '4px', color: 'var(--text-muted)' }}>
                    {CAT_ICONS[cat] || '📦'} {cat}: {formatTRY(total)}
                  </span>
                ))}
              </div>
            )}

            {/* Kasada Öde / Bütçeye Aktar Masaüstü Butonu */}
            <button
              type="button"
              disabled={summary.done === 0}
              onClick={() => onOpenCheckout && onOpenCheckout()}
              style={{
                width: '100%',
                padding: '12px',
                fontSize: '13px',
                fontWeight: 900,
                background: summary.done > 0 ? '#166534' : 'var(--surface-subtle)',
                color: summary.done > 0 ? '#FFFFFF' : 'var(--text-muted)',
                border: 'none',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                cursor: summary.done > 0 ? 'pointer' : 'not-allowed',
                boxShadow: summary.done > 0 ? '0 2px 8px rgba(22, 101, 52, 0.3)' : 'none',
                minHeight: '44px',
                margin: 0
              }}
            >
              <CreditCard size={16} />
              <span>
                {summary.done > 0 
                  ? `Kasada Öde & Cüzdana İşle (${formatTRY(checkedEstimated)})` 
                  : 'Sepete Ürün Ekleyin'}
              </span>
            </button>
          </div>

          {/* Sepettekiler (Alınanlar) Kartı */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
            <div 
              onClick={() => setIsCartExpanded(prev => !prev)}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', userSelect: 'none' }}
            >
              <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>🛒</span>
                <span>Sepettekiler ({checkedItems.length} Ürün)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="tabular-nums" style={{ fontSize: '12px', fontWeight: 800, color: 'var(--emerald)' }}>
                  {formatTRY(checkedEstimated)}
                </span>
                {isCartExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </div>
            </div>

            {isCartExpanded && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '360px', overflowY: 'auto' }}>
                {checkedItems.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--text-muted)', fontSize: '12px' }}>
                    Henüz sepete ürün atmadınız. Sol listeden aldığınız ürünleri işaretleyin.
                  </div>
                ) : (
                  checkedItems.map(item => (
                    <div
                      key={item.id}
                      onClick={() => handleToggle(item.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '6px 10px',
                        background: 'var(--surface-subtle)',
                        border: '1px solid rgba(16, 185, 129, 0.25)',
                        borderRadius: 'var(--radius-md)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        gap: '8px'
                      }}
                      title="Sepetten geri çıkarmak için tıklayın"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            background: 'var(--emerald)',
                            color: '#FFFFFF',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          <Check size={14} strokeWidth={3} />
                        </div>

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-muted)', textDecoration: 'line-through', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.name}
                          </div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            {item.quantity} {item.unit} • {item.category}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        {item.estimated_price > 0 && (
                          <span className="tabular-nums" style={{ fontSize: '12px', fontWeight: 800, color: 'var(--emerald)' }}>
                            {formatTRY(item.estimated_price)}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={(e) => handleDelete(item.id, e)}
                          style={{
                            width: '26px',
                            height: '26px',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                          title="Sil"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Sepet Temizleme Eylemleri (Satır içi 2 adımlı onay) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--border)', flexWrap: 'wrap', gap: '6px' }}>
              {summary.done > 0 ? (
                confirmBulkAction === 'clear_checked' ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--rose)' }}>Alınanlar silinsin mi?</span>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={handleClearChecked}
                      style={{ background: 'var(--rose)', color: '#FFFFFF', border: 'none', borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 800, cursor: 'pointer' }}
                    >
                      {bulkBusy ? '...' : 'Evet, Sil'}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setConfirmBulkAction(null)}
                      style={{ background: 'var(--surface-subtle)', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      İptal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmBulkAction('clear_checked')}
                    style={{ background: 'none', border: 'none', color: 'var(--rose)', fontSize: '11px', fontWeight: 800, cursor: 'pointer' }}
                  >
                    🗑️ Alınanları Temizle
                  </button>
                )
              ) : <div />}

              {summary.total > 0 && (
                confirmBulkAction === 'clear_all' ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--rose)' }}>Tüm liste sıfırlansın mı?</span>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={handleClearAll}
                      style={{ background: 'var(--rose)', color: '#FFFFFF', border: 'none', borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 800, cursor: 'pointer' }}
                    >
                      {bulkBusy ? '...' : 'Evet, Sıfırla'}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setConfirmBulkAction(null)}
                      style={{ background: 'var(--surface-subtle)', color: 'var(--text-muted)', border: '1px solid var(--border)', borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      İptal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmBulkAction('clear_all')}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    🧹 Tüm Listeyi Sıfırla
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 📱 SADECE MOBİLDE GÖRÜNEN YAPIŞKAN KASA & SEPET DOCK BAR (.shopping-mobile-dock) */}
      {summary.done > 0 && (
        <div
          className="shopping-mobile-dock"
          style={{
            background: 'var(--surface)',
            border: '1.5px solid var(--emerald)',
            borderRadius: 'var(--radius-lg)',
            padding: '10px 14px',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 8px 24px rgba(16, 185, 129, 0.25)',
            gap: '12px',
            boxSizing: 'border-box'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1, overflow: 'hidden' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: 'var(--emerald-bg)',
                color: 'var(--emerald)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <ShoppingCart size={18} />
            </div>
            <div style={{ minWidth: 0, overflow: 'hidden' }}>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 800, whiteSpace: 'nowrap' }}>
                🛒 {summary.done} ÜRÜN SEPETTE
              </div>
              <div className="tabular-nums" style={{ fontSize: '15px', fontWeight: 900, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {formatTRY(checkedEstimated)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenCheckout && onOpenCheckout()}
            style={{
              padding: '10px 16px',
              fontSize: '13px',
              fontWeight: 900,
              background: '#166534',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: 'var(--radius-full)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              flexShrink: 0,
              minHeight: '44px',
              whiteSpace: 'nowrap',
              margin: 0,
              width: 'auto'
            }}
          >
            <CreditCard size={15} />
            <span>Kasada Öde</span>
          </button>
        </div>
      )}
    </div>
  );
}
