'use client';

import React from 'react';
import Link from 'next/link';
import { Car, Home as HomeIcon, ArrowUpRight, AlertTriangle } from 'lucide-react';

interface VehiclesHomeWidgetCardProps {
  vehiclesData?: {
    vehicles?: Array<{
      id: string;
      make?: string;
      brand?: string;
      model?: string;
      plate?: string;
      current_km?: number;
      inspection_date?: string | null;
      insurance_date?: string | null;
    }>;
    legalReminders?: Array<{
      id: string;
      vehicle_id?: string;
      type?: string;
      due_date?: string | null;
      days_left?: number;
    }>;
  } | null;
  homeData?: {
    maintenanceRecords?: Array<{
      id: string;
      title: string;
      days_left?: number;
      status?: string;
    }>;
  } | null;
}

export default function VehiclesHomeWidgetCard({
  vehiclesData,
  homeData
}: VehiclesHomeWidgetCardProps) {
  const vehicles = Array.isArray(vehiclesData?.vehicles) ? vehiclesData.vehicles : [];
  const legalReminders = Array.isArray(vehiclesData?.legalReminders) ? vehiclesData.legalReminders : [];
  const maintenance = Array.isArray(homeData?.maintenanceRecords)
    ? homeData.maintenanceRecords.slice(0, 3)
    : [];

  const getInspectionDateForVehicle = (v: { id: string; inspection_date?: string | null }) => {
    const matchedReminder = legalReminders.find(
      (rem) =>
        rem.vehicle_id === v.id &&
        (rem.type === 'muayene' || rem.type === 'inspection') &&
        Boolean(rem.due_date)
    );
    return matchedReminder?.due_date || v.inspection_date || null;
  };

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px 20px' }}>
      <div className="card-header-block" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div className="icon-badge icon-badge-cyan">
            <Car size={18} strokeWidth={1.75} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
              Araç &amp; Ev Operasyonları
            </h2>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {vehicles.length} araç • {maintenance.length} bakım kaydı
            </div>
          </div>
        </div>
        <Link
          href="/vehicles"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '11px', fontWeight: 700, color: '#06B6D4', textDecoration: 'none', whiteSpace: 'nowrap' }}
        >
          <span>Detay</span>
          <ArrowUpRight size={13} />
        </Link>
      </div>

      {vehicles.length === 0 && maintenance.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', borderRadius: '8px', background: 'var(--surface-subtle)', border: '1px dashed var(--border)', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
          Kayıtlı araç veya yaklaşan ev bakımı bulunmuyor.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
          {vehicles.slice(0, 2).map((v) => {
            const inspectionDate = getInspectionDateForVehicle(v);
            return (
              <div
                key={v.id}
                style={{
                  padding: '9px 11px',
                  borderRadius: '8px',
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    🚗 {[v.make || v.brand, v.model].filter(Boolean).join(' ') || v.plate || 'Araç'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {v.plate ? `${v.plate} • ` : ''}{Number(v.current_km || 0).toLocaleString('tr-TR')} km
                  </div>
                </div>
                {inspectionDate && (
                  <span className="tabular-nums" style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    Muayene: {inspectionDate}
                  </span>
                )}
              </div>
            );
          })}

          {maintenance.map((m) => {
            const isUrgent = m.status === 'urgent' || (m.days_left !== undefined && m.days_left <= 7);
            return (
              <div
                key={m.id}
                style={{
                  padding: '8px 11px',
                  borderRadius: '8px',
                  background: isUrgent ? 'rgba(244, 63, 94, 0.08)' : 'var(--surface-subtle)',
                  border: `1px solid ${isUrgent ? 'rgba(244, 63, 94, 0.3)' : 'var(--border)'}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', minWidth: 0 }}>
                  {isUrgent ? <AlertTriangle size={13} style={{ color: 'var(--rose)', flexShrink: 0 }} /> : <HomeIcon size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</span>
                </span>
                {m.days_left !== undefined && (
                  <span className="tabular-nums" style={{ fontSize: '10px', fontWeight: 800, color: isUrgent ? 'var(--rose)' : 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {m.days_left <= 0 ? 'Vadesi Geldi' : `${m.days_left} gün`}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
