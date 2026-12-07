'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Sparkles, Dumbbell, User, Users, Check, Droplets, Edit2 } from 'lucide-react';

export type HealthHubTab = 'nutrition' | 'wellness' | 'body';

export interface FamilyMemberItem {
  id: string;
  name: string;
  relationship_type?: string;
  family_role?: string;
  avatar_url?: string | null;
}

export interface UnifiedWaterSummary {
  consumed_ml: number;
  target_ml: number;
  percentage: number;
}

interface HealthSubNavProps {
  activeTab?: HealthHubTab;
  onSelectTab?: (tab: HealthHubTab) => void;
  members?: FamilyMemberItem[];
  selectedMemberId?: string | null;
  onSelectMember?: (memberId: string | null) => void;
  waterSummary?: UnifiedWaterSummary | null;
  waterUpdating?: boolean;
  onQuickWaterDelta?: (deltaMl: number) => void;
  onUpdateWaterGoal?: (newGoalMl: number) => Promise<void> | void;
  tabBadges?: Partial<Record<HealthHubTab, string | null>>;
}

const TAB_ITEMS: Array<{
  key: HealthHubTab;
  label: string;
  href: string;
  icon: typeof Activity;
  activeColor: string;
}> = [
  {
    key: 'nutrition',
    label: 'Beslenme & Oruç',
    href: '/health?tab=nutrition',
    icon: Activity,
    activeColor: 'var(--blue)'
  },
  {
    key: 'wellness',
    label: 'Rutin & Takviye',
    href: '/health?tab=wellness',
    icon: Sparkles,
    activeColor: 'var(--emerald)'
  },
  {
    key: 'body',
    label: 'Antrenman & Vücut',
    href: '/health?tab=body',
    icon: Dumbbell,
    activeColor: '#8B5CF6'
  }
];

export default function HealthSubNav({
  activeTab,
  onSelectTab,
  members = [],
  selectedMemberId = null,
  onSelectMember,
  waterSummary,
  waterUpdating = false,
  onQuickWaterDelta,
  onUpdateWaterGoal,
  tabBadges
}: HealthSubNavProps) {
  const pathname = usePathname();
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');

  const resolvedTab: HealthHubTab =
    activeTab ||
    (pathname === '/wellness' || pathname === '/boost' ? 'wellness' : 'nutrition');

  const consumedMl = waterSummary?.consumed_ml ?? 0;
  const targetMl = waterSummary?.target_ml ?? 2500;
  const waterPct = Math.min(100, Math.max(0, waterSummary?.percentage ?? (targetMl > 0 ? Math.round((consumedMl / targetMl) * 100) : 0)));

  const handleOpenGoalEdit = () => {
    setGoalInput(String(targetMl));
    setIsEditingGoal(prev => !prev);
  };

  const handleSaveGoal = async () => {
    const parsed = parseInt(goalInput, 10);
    if (!Number.isFinite(parsed) || parsed < 500 || parsed > 10000) return;
    if (onUpdateWaterGoal) {
      await onUpdateWaterGoal(parsed);
    }
    setIsEditingGoal(false);
  };

  return (
    <div
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 25,
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        backgroundColor: 'var(--glass-surface)',
        borderBottom: '1px solid var(--border)',
        margin: '0 -16px 18px',
        padding: '10px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        transition: 'all 0.2s ease-in-out'
      }}
    >
      {/* Üst Satır: 3'lü Sekme Seçici + Aile Üyesi Seçici */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          rowGap: '8px',
          columnGap: '10px',
          width: '100%',
          boxSizing: 'border-box'
        }}
      >
        {/* Sol Segmented Control: Anlık Sayfa İçi 3 Sekme */}
        <div
          role="tablist"
          aria-label="Sağlık ve Yaşam Sekmeleri"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '2px',
            backgroundColor: 'var(--surface-subtle)',
            padding: '3px',
            borderRadius: '10px',
            border: '1px solid var(--border)',
            maxWidth: '100%'
          }}
        >
          {TAB_ITEMS.map((tab) => {
            const isActive = resolvedTab === tab.key;
            const Icon = tab.icon;
            const badge = tabBadges?.[tab.key];

            const sharedStyle: React.CSSProperties = {
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 11px',
              fontSize: '11px',
              fontWeight: 800,
              borderRadius: '7px',
              textDecoration: 'none',
              backgroundColor: isActive ? 'var(--surface)' : 'transparent',
              color: isActive ? tab.activeColor : 'var(--text-muted)',
              border: isActive ? '1px solid var(--border)' : '1px solid transparent',
              boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              transition: 'all 0.15s ease',
              whiteSpace: 'nowrap',
              cursor: 'pointer'
            };

            const innerContent = (
              <>
                <Icon size={14} />
                <span>{tab.label}</span>
                {badge && (
                  <span
                    className="tabular-nums"
                    style={{
                      fontSize: '10px',
                      fontWeight: 800,
                      padding: '1px 6px',
                      borderRadius: '999px',
                      backgroundColor: isActive ? 'rgba(16, 185, 129, 0.14)' : 'var(--surface)',
                      color: isActive ? tab.activeColor : 'var(--text-muted)',
                      border: '1px solid var(--border)'
                    }}
                  >
                    {badge}
                  </span>
                )}
              </>
            );

            if (onSelectTab) {
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelectTab(tab.key)}
                  style={sharedStyle}
                >
                  {innerContent}
                </button>
              );
            }

            return (
              <Link key={tab.key} href={tab.href} style={sharedStyle}>
                {innerContent}
              </Link>
            );
          })}
        </div>

        {/* Sağ Segment: Aile Üyesi Seçici (Family Member Picker) */}
        {onSelectMember && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              flexWrap: 'wrap',
              maxWidth: '100%'
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '2px',
                backgroundColor: 'var(--surface-subtle)',
                padding: '2px',
                borderRadius: '9px',
                border: '1px solid var(--border)'
              }}
            >
              {/* Tümü / Kendi Profilim Hapı */}
              <button
                type="button"
                onClick={() => onSelectMember(null)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '4px 8px',
                  fontSize: '11px',
                  fontWeight: 700,
                  borderRadius: '6px',
                  cursor: 'pointer',
                  backgroundColor: selectedMemberId === null ? 'var(--surface)' : 'transparent',
                  color: selectedMemberId === null ? 'var(--text-main)' : 'var(--text-muted)',
                  boxShadow: selectedMemberId === null ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                  borderWidth: '1px',
                  borderStyle: 'solid',
                  borderColor: selectedMemberId === null ? 'var(--border)' : 'transparent',
                  transition: 'all 0.15s ease',
                  whiteSpace: 'nowrap'
                }}
              >
                <Users size={13} />
                <span>Tümü</span>
              </button>

              {/* Dinamik Üyeler */}
              {members.map(member => {
                const isSelected = selectedMemberId === member.id;
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => onSelectMember(member.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 8px',
                      fontSize: '11px',
                      fontWeight: 700,
                      borderRadius: '6px',
                      cursor: 'pointer',
                      backgroundColor: isSelected ? 'var(--surface)' : 'transparent',
                      color: isSelected ? 'var(--text-main)' : 'var(--text-muted)',
                      boxShadow: isSelected ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                      borderWidth: '1px',
                      borderStyle: 'solid',
                      borderColor: isSelected ? 'var(--border)' : 'transparent',
                      transition: 'all 0.15s ease',
                      whiteSpace: 'nowrap'
                    }}
                    title={member.relationship_type || member.family_role || ''}
                  >
                    <div
                      style={{
                        width: '16px',
                        height: '16px',
                        borderRadius: '50%',
                        backgroundColor: isSelected ? 'rgba(99, 102, 241, 0.2)' : 'var(--border)',
                        color: isSelected ? '#6366F1' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '9px',
                        fontWeight: 900
                      }}
                    >
                      {member.name ? member.name.charAt(0).toUpperCase() : <User size={9} />}
                    </div>
                    <span>{member.name?.split(' ')[0] || 'Üye'}</span>
                    {isSelected && <Check size={12} color="#6366F1" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Alt Şerit: Tüm Sekmelerden Erişilebilir Tekilleştirilmiş Hızlı Su Kokpiti */}
      {waterSummary && onQuickWaterDelta && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px 14px',
            padding: '7px 12px',
            borderRadius: '10px',
            backgroundColor: 'rgba(14, 165, 233, 0.08)',
            border: '1px solid rgba(14, 165, 233, 0.24)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 220px', minWidth: 0 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#0284C7', fontWeight: 800, fontSize: '12px', whiteSpace: 'nowrap' }}>
              <Droplets size={15} />
              <span>Günlük Su</span>
            </div>

            {isEditingGoal ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="number"
                  min={500}
                  max={10000}
                  step={100}
                  value={goalInput}
                  onChange={e => setGoalInput(e.target.value)}
                  aria-label="Günlük su hedefi ml"
                  style={{
                    width: '84px',
                    padding: '3px 7px',
                    fontSize: '11px',
                    fontWeight: 700,
                    borderRadius: '6px',
                    border: '1px solid rgba(14, 165, 233, 0.45)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text-main)'
                  }}
                />
                <button
                  type="button"
                  onClick={handleSaveGoal}
                  style={{
                    padding: '3px 8px',
                    fontSize: '11px',
                    fontWeight: 800,
                    backgroundColor: '#0284C7',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer'
                  }}
                >
                  Kaydet
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
                <span className="tabular-nums" style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>
                  {consumedMl} <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>/ {targetMl} ml</span>
                </span>
                <div style={{ flex: 1, minWidth: '50px', maxWidth: '160px', height: '6px', backgroundColor: 'rgba(14, 165, 233, 0.2)', borderRadius: '999px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${waterPct}%`,
                      height: '100%',
                      backgroundColor: '#0284C7',
                      borderRadius: '999px',
                      transition: 'width 0.35s ease'
                    }}
                  />
                </div>
                <span className="tabular-nums" style={{ fontSize: '11px', fontWeight: 800, color: '#0284C7', whiteSpace: 'nowrap' }}>
                  %{waterPct}
                </span>
                {onUpdateWaterGoal && (
                  <button
                    type="button"
                    onClick={handleOpenGoalEdit}
                    title="Günlük Su Hedefini Düzenle"
                    aria-label="Günlük Su Hedefini Düzenle"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#0284C7',
                      cursor: 'pointer',
                      padding: '2px',
                      display: 'inline-flex',
                      alignItems: 'center'
                    }}
                  >
                    <Edit2 size={12} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
            {consumedMl > 0 && (
              <button
                type="button"
                disabled={waterUpdating}
                onClick={() => onQuickWaterDelta(-250)}
                title="250 ml Geri Al"
                style={{
                  padding: '4px 8px',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  backgroundColor: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  cursor: waterUpdating ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                -250
              </button>
            )}
            <button
              type="button"
              disabled={waterUpdating}
              onClick={() => onQuickWaterDelta(250)}
              style={{
                padding: '4px 9px',
                fontSize: '11px',
                fontWeight: 800,
                color: '#0284C7',
                backgroundColor: 'var(--surface)',
                border: '1px solid rgba(14, 165, 233, 0.35)',
                borderRadius: '6px',
                cursor: waterUpdating ? 'wait' : 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              +250 ml
            </button>
            <button
              type="button"
              disabled={waterUpdating}
              onClick={() => onQuickWaterDelta(500)}
              style={{
                padding: '4px 9px',
                fontSize: '11px',
                fontWeight: 800,
                color: '#0284C7',
                backgroundColor: 'var(--surface)',
                border: '1px solid rgba(14, 165, 233, 0.35)',
                borderRadius: '6px',
                cursor: waterUpdating ? 'wait' : 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              +500 ml
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
