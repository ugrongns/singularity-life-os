'use client';
import { useState, useRef, useEffect } from 'react';
import ModalShell from '@/components/ui/ModalShell';
import { compressImageIfNeeded } from '@/lib/image-compression';

interface VaultItem {
  id?: string;
  title: string;
  type: string;
  owner: string;
  issuer?: string;
  document_number?: string;
  issue_date?: string;
  expiry_date?: string;
  remind_days_before?: number;
  document_image_url?: string;
  is_pdf?: boolean;
  is_family_shared?: number;
  notes?: string;
}

interface AddVaultItemModalProps {
  isOpen: boolean;
  item?: VaultItem | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

export default function AddVaultItemModal({ isOpen, item, onClose, onSuccess }: AddVaultItemModalProps) {
  const isEditing = Boolean(item?.id);
  const [title, setTitle] = useState(item?.title || '');
  const [type, setType] = useState(item?.type || 'passport');
  const [owner, setOwner] = useState(item?.owner || 'Kullanıcı');
  const [issuer, setIssuer] = useState(item?.issuer || '');
  const [documentNumber, setDocumentNumber] = useState(item?.document_number || '');
  const [issueDate, setIssueDate] = useState(item?.issue_date || '');
  const [expiryDate, setExpiryDate] = useState(item?.expiry_date || '');
  const [remindDaysBefore, setRemindDaysBefore] = useState(String(item?.remind_days_before ?? 30));
  const [documentImageUrl, setDocumentImageUrl] = useState(item?.document_image_url || '');
  const [isFamilyShared, setIsFamilyShared] = useState<number>(item?.is_family_shared === 1 ? 1 : 0);
  const [notes, setNotes] = useState(item?.notes || '');

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scanningAI, setScanningAI] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{ type: 'success' | 'warning'; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(item?.title || '');
    setType(item?.type || 'passport');
    setOwner(item?.owner || 'Kullanıcı');
    setIssuer(item?.issuer || '');
    setDocumentNumber(item?.document_number || '');
    setIssueDate(item?.issue_date || '');
    setExpiryDate(item?.expiry_date || '');
    setRemindDaysBefore(String(item?.remind_days_before ?? 30));
    setDocumentImageUrl(item?.document_image_url || '');
    setIsFamilyShared(item?.is_family_shared === 1 ? 1 : 0);
    setNotes(item?.notes || '');
    setIsDragging(false);
    setUploading(false);
    setScanningAI(false);
    setAiFeedback(null);
    setError(null);
    setSubmitting(false);
  }, [isOpen, item]);

  if (!isOpen) return null;

  const isPdfPreview =
    documentImageUrl.startsWith('data:application/pdf') ||
    documentImageUrl.toLowerCase().endsWith('.pdf') ||
    Boolean(item?.is_pdf && documentImageUrl === item?.document_image_url);

  const processAndScanFile = async (rawFile: File) => {
    setScanningAI(true);
    setAiFeedback(null);
    setError(null);
    try {
      const file = await compressImageIfNeeded(rawFile);
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/digital-vault/scan-document', {
        method: 'POST',
        body: formData
      });
      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success && json.data) {
        const d = json.data;
        if (d.title) setTitle(d.title);
        if (d.type && !json.ocr_fallback) setType(d.type);
        if (d.owner) setOwner(d.owner);
        if (d.issuer) setIssuer(d.issuer);
        if (d.document_number) setDocumentNumber(d.document_number);
        if (d.issue_date) setIssueDate(d.issue_date);
        if (d.expiry_date) setExpiryDate(d.expiry_date);
        if (d.notes && !json.ocr_fallback) setNotes(d.notes);
        if (d.document_image_url) setDocumentImageUrl(d.document_image_url);

        setAiFeedback({
          type: json.ocr_fallback ? 'warning' : 'success',
          text: json.message || (json.ocr_fallback
            ? '⚠️ Belge yüklendi ancak AI metni okuyamadı. Bilgileri manuel girebilirsiniz.'
            : '✨ Belge başarıyla tarandı. Lütfen bilgileri kontrol edip kaydedin.')
        });
      } else {
        setError(json.error || 'Belge tarama başarısız.');
      }
    } catch {
      setError('Belge tarama servisine bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setScanningAI(false);
    }
  };

  const handleAIScanInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processAndScanFile(file);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processAndScanFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const method = isEditing ? 'PUT' : 'POST';
      const res = await fetch('/api/digital-vault', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          section: 'vault',
          id: item?.id,
          title,
          type,
          owner,
          issuer,
          document_number: documentNumber,
          issue_date: issueDate,
          expiry_date: expiryDate,
          remind_days_before: parseInt(remindDaysBefore) || 30,
          document_image_url: documentImageUrl,
          is_family_shared: isFamilyShared,
          notes
        })
      });

      const json = await res.json().catch(() => ({ success: false }));
      if (res.ok && json.success) {
        window.dispatchEvent(new CustomEvent('singularity-refresh'));
        onSuccess(isEditing ? '📁 Belge güncellendi!' : '📁 Yeni belge kasaya eklendi!');
        onClose();
      } else {
        setError(json.error || 'İşlem başarısız.');
      }
    } catch {
      setError('Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={isEditing ? 'Belgeyi Düzenle' : 'Kasaya Yeni Belge Ekle'}
      contentClassName="bottom-sheet modal-xl"
      contentStyle={{
        maxHeight: '92vh',
        overflowY: 'auto',
        padding: '24px'
      }}
    >
        <div className="sheet-handle"></div>

        {/* Modal Üst Başlık */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
          <div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>{isEditing ? '✏️' : '📁'}</span>
              <span>{isEditing ? 'Belgeyi Düzenle' : 'Kasaya Yeni Belge / Evrak Ekle'}</span>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              1Password & Apple Wallet standartlarında güvenli saklama ve AI belge ayrıştırma
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'var(--surface-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-full)',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '16px',
              cursor: 'pointer',
              color: 'var(--text-muted)'
            }}
          >
            ✕
          </button>
        </div>

        {/* Hata veya AI Bildirimi */}
        {error && (
          <div style={{
            background: 'var(--rose-bg)',
            color: 'var(--rose)',
            border: '1px solid var(--rose)',
            padding: '10px 14px',
            borderRadius: 'var(--radius-md)',
            fontSize: '12px',
            fontWeight: 700,
            marginBottom: '12px'
          }}>
            ⚠️ {error}
          </div>
        )}

        {aiFeedback && (
          <div style={{
            background: aiFeedback.type === 'success' ? 'var(--emerald-bg)' : 'var(--amber-bg)',
            color: aiFeedback.type === 'success' ? 'var(--emerald)' : 'var(--amber)',
            border: `1px solid ${aiFeedback.type === 'success' ? 'var(--emerald)' : 'var(--amber)'}`,
            padding: '10px 14px',
            borderRadius: 'var(--radius-md)',
            fontSize: '12px',
            fontWeight: 700,
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <span>{aiFeedback.type === 'success' ? '✓' : '⚠️'}</span>
            <span>{aiFeedback.text}</span>
          </div>
        )}

        {/* 2 Sütunlu Responsive Düzen (Desktop Split / Mobile Stack) */}
        <div className="vault-modal-split">
          {/* SOL SÜTUN: Belge Yükleme, Önizleme ve AI Tarama Alanı */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.5px' }}>
              BELGE GÖRSELİ VEYA PDF
            </label>

            {/* Drag & Drop Alanı / Önizleme Kutusu */}
            <div
              className={`vault-dropzone ${isDragging ? 'dragging' : ''}`}
              onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              style={{
                position: 'relative',
                background: documentImageUrl ? 'var(--surface)' : isDragging ? 'rgba(99, 102, 241, 0.08)' : 'var(--surface-subtle)',
                borderColor: isDragging ? '#6366F1' : documentImageUrl ? 'var(--border)' : 'var(--border)'
              }}
            >
              {scanningAI ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '24px 0' }}>
                  <div style={{ fontSize: '32px', animation: 'spin 1.5s linear infinite' }}>✨</div>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#4F46E5' }}>AI Belgeyi İnceliyor...</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center' }}>
                    Metinler okunuyor, belge türü ve tarihler tespit ediliyor.
                  </div>
                </div>
              ) : documentImageUrl ? (
                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '100%', height: '170px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--surface-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {isPdfPreview ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '40px' }}>📄</span>
                        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>PDF Belgesi Yüklendi</span>
                      </div>
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element -- Kullanıcı tarafından yüklenen belge önizlemesi */
                      <img
                        src={documentImageUrl}
                        alt="Yüklenen Belge"
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '8px', width: '100%' }}>
                    <button
                      type="button"
                      onClick={() => setDocumentImageUrl('')}
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        background: 'var(--rose-bg)',
                        color: 'var(--rose)',
                        border: '1px solid var(--rose)',
                        borderRadius: '6px',
                        cursor: 'pointer'
                      }}
                    >
                      🗑️ Görseli Kaldır
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        background: 'var(--surface-subtle)',
                        color: 'var(--text-main)',
                        border: '1px solid var(--border)',
                        borderRadius: '6px',
                        cursor: 'pointer'
                      }}
                    >
                      🔄 Değiştir
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ fontSize: '36px' }}>📂</div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                    Dosyayı Buraya Sürükleyin
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    veya aşağıdaki butonlarla cihazdan seçin
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    PNG, JPG, WEBP veya PDF (Maks. 4.5 MB)
                  </div>
                </>
              )}
            </div>

            {/* Gizli Inputlar */}
            <input
              type="file"
              ref={cameraInputRef}
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
              onChange={handleAIScanInput}
            />
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*,.pdf"
              style={{ display: 'none' }}
              onChange={handleAIScanInput}
            />

            {/* Aksiyon Butonları (Mobil Kamera ve Dosya Seçimi) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={scanningAI || uploading}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  background: 'linear-gradient(135deg, #4F46E5, #3B82F6)',
                  color: '#FFFFFF',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '13px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(79, 70, 229, 0.3)'
                }}
              >
                <span>📸</span>
                <span>Kameradan Çek & AI ile Tara</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={scanningAI || uploading}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '12px',
                  fontWeight: 700,
                  border: '1px solid var(--border)',
                  cursor: 'pointer'
                }}
              >
                <span>📁</span>
                <span>Galeriden / Dosyalardan Seç</span>
              </button>
            </div>

            <div style={{ background: 'var(--surface-subtle)', padding: '10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', fontSize: '11px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
              💡 <strong>AI Vision Avantajı:</strong> Yüklediğiniz pasaport, kimlik veya garanti belgesindeki başlık, kişi adı, seri no ve geçerlilik tarihleri otomatik olarak okunur.
            </div>
          </div>

          {/* SAĞ SÜTUN: Belge Meta Veri Formu */}
          <form autoComplete="off" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
            <fieldset
              disabled={scanningAI}
              style={{
                border: 'none',
                margin: 0,
                padding: 0,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                opacity: scanningAI ? 0.65 : 1,
                transition: 'opacity 0.2s ease'
              }}
            >
              <div>
                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px' }}>BELGE ADI / BAŞLIK *</label>
                <input
                  type="text"
                  placeholder="Belge / varlık adı"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  required
                  style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px' }}>BELGE TÜRÜ *</label>
                  <select
                    value={type}
                    onChange={e => setType(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', height: '38px', padding: '0 10px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)' }}
                  >
                    <option value="passport">🛂 Pasaport</option>
                    <option value="id_card">🪪 Kimlik Kartı</option>
                    <option value="license">📋 Ehliyet / Ruhsat</option>
                    <option value="warranty">🛡️ Garanti Belgesi</option>
                    <option value="contract">📄 Sözleşme / Kontrat</option>
                    <option value="title_deed">🏠 Tapu / Gayrimenkul</option>
                    <option value="health">🩺 Sağlık Raporu / Aşı</option>
                    <option value="insurance">🏥 Sigorta / Kasko / DASK</option>
                    <option value="invoice">🧾 Fatura / Makbuz</option>
                    <option value="other">📁 Diğer Belge</option>
                  </select>
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px' }}>BELGE SAHİBİ</label>
                  <input
                    type="text"
                    placeholder="Sahip bilgisi"
                    value={owner}
                    onChange={e => setOwner(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', height: '38px', padding: '0 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px' }}>BELGE / SERİ NO</label>
                  <input
                    type="text"
                    placeholder="Belge / seri numarası"
                    value={documentNumber}
                    onChange={e => setDocumentNumber(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)', fontFamily: 'monospace' }}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px' }}>VEREN KURUM / MARKA</label>
                  <input
                    type="text"
                    placeholder="Kurum / marka"
                    value={issuer}
                    onChange={e => setIssuer(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', fontSize: '13px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '8px' }}>
                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px', whiteSpace: 'nowrap' }}>VERİLİŞ TARİHİ</label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={e => setIssueDate(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px', whiteSpace: 'nowrap' }}>SON KULLANMA / BİTİŞ</label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={e => setExpiryDate(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px', whiteSpace: 'nowrap' }}>UYARI (GÜN ÖNCE)</label>
                  <input
                    type="number"
                    value={remindDaysBefore}
                    onChange={e => setRemindDaysBefore(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px' }}>GÖRÜNÜRLÜK / MAHREMİYET</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setIsFamilyShared(0)}
                    style={{
                      padding: '8px 10px',
                      fontSize: '12px',
                      fontWeight: 800,
                      borderRadius: 'var(--radius-md)',
                      border: isFamilyShared === 0 ? '1.5px solid var(--blue)' : '1px solid var(--border)',
                      background: isFamilyShared === 0 ? 'var(--blue-bg)' : 'var(--surface-subtle)',
                      color: isFamilyShared === 0 ? 'var(--blue)' : 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >
                    🔒 Kişisel (Sadece Ben)
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFamilyShared(1)}
                    style={{
                      padding: '8px 10px',
                      fontSize: '12px',
                      fontWeight: 800,
                      borderRadius: 'var(--radius-md)',
                      border: isFamilyShared === 1 ? '1.5px solid var(--emerald)' : '1px solid var(--border)',
                      background: isFamilyShared === 1 ? 'var(--emerald-bg)' : 'var(--surface-subtle)',
                      color: isFamilyShared === 1 ? 'var(--emerald)' : 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >
                    👥 Aile Ortak
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800, marginBottom: '4px' }}>NOTLAR & SAKLAMA DETAYLARI</label>
                <textarea
                  rows={3}
                  placeholder="Fiziksel saklama dolabı, poliçe detayları veya önemli şartlar..."
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', fontSize: '12px', lineHeight: '1.45', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', color: 'var(--text-main)', resize: 'vertical' }}
                />
              </div>
            </fieldset>

            {/* Alt Butonlar */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginTop: '8px', paddingTop: '12px', borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '10px 18px',
                  fontSize: '13px',
                  fontWeight: 700,
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={submitting || scanningAI}
                style={{
                  padding: '10px 22px',
                  fontSize: '13px',
                  fontWeight: 800,
                  background: 'var(--text-main)',
                  color: 'var(--surface)',
                  border: 'none',
                  borderRadius: 'var(--radius-md)',
                  cursor: submitting || scanningAI ? 'not-allowed' : 'pointer',
                  opacity: submitting || scanningAI ? 0.65 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                <span>{submitting ? '⏳' : isEditing ? '💾' : '➕'}</span>
                <span>{submitting ? 'Kaydediliyor...' : isEditing ? 'Değişiklikleri Kaydet' : 'Kasaya Kaydet'}</span>
              </button>
            </div>
          </form>
        </div>
    </ModalShell>
  );
}
