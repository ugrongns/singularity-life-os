'use client';

import React, { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

// İç içe açılan modallarda (örn. AddBookModal -> LiveBarcodeScannerModal)
// Escape ve odak tuzağının yalnızca en üstteki aktif modalda çalışmasını sağlar.
const activeModalStack: symbol[] = [];

export function getActiveModalStackSize(): number {
  return activeModalStack.length;
}

export interface UseModalAccessibilityOptions {
  isOpen?: boolean;
  onClose?: () => void;
  closeOnEscape?: boolean;
}

/**
 * Ortak modal erişilebilirlik kancası:
 * - En üstteki modalda Escape ile kapatma
 * - Açılışta odağı modal içine alma (autoFocus varsa korur)
 * - Tab / Shift+Tab odak tuzağı (focus trap)
 * - Kapanışta önceki tetikleyici elemana odak geri yükleme
 */
export function useModalAccessibility(
  containerRef: React.RefObject<HTMLElement | null>,
  { isOpen = true, onClose, closeOnEscape = true }: UseModalAccessibilityOptions
) {
  const onCloseRef = useRef(onClose);
  const closeOnEscapeRef = useRef(closeOnEscape);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    closeOnEscapeRef.current = closeOnEscape;
  }, [closeOnEscape]);

  useEffect(() => {
    if (!isOpen) return;

    const modalToken = Symbol('modal-shell');
    activeModalStack.push(modalToken);

    const previousActiveElement =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const focusInitialTarget = () => {
      const container = containerRef.current;
      if (!container) return;
      const currentActive = document.activeElement;
      if (currentActive instanceof HTMLElement && container.contains(currentActive)) {
        return;
      }
      const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      const firstVisible = Array.from(focusables).find(
        (el) => el.offsetParent !== null || el.getClientRects().length > 0
      );
      if (firstVisible) {
        firstVisible.focus({ preventScroll: true });
      } else {
        container.focus({ preventScroll: true });
      }
    };

    const rafId = window.requestAnimationFrame(focusInitialTarget);

    const handleKeyDown = (event: KeyboardEvent) => {
      // Yalnızca yığındaki en üst modal klavye olaylarını tüketir
      if (activeModalStack[activeModalStack.length - 1] !== modalToken) {
        return;
      }

      if (event.key === 'Escape') {
        if (closeOnEscapeRef.current && onCloseRef.current) {
          event.preventDefault();
          event.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (event.key === 'Tab') {
        const container = containerRef.current;
        if (!container) return;

        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);

        if (focusables.length === 0) {
          event.preventDefault();
          container.focus({ preventScroll: true });
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !container.contains(active)) {
            event.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (active === last || !container.contains(active)) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);

      const idx = activeModalStack.lastIndexOf(modalToken);
      if (idx !== -1) {
        activeModalStack.splice(idx, 1);
      }

      if (previousActiveElement && previousActiveElement.isConnected) {
        try {
          previousActiveElement.focus({ preventScroll: true });
        } catch {
          // Eleman odaklanamaz duruma geçmişse sessizce geç
        }
      }
    };
  }, [isOpen, containerRef]);
}

export interface ModalShellProps {
  isOpen?: boolean;
  onClose?: () => void;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  overlayClassName?: string;
  overlayStyle?: React.CSSProperties;
  contentClassName?: string;
  contentStyle?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Uygulama genelinde tüm diyalog / modal bileşenleri için merkezi erişilebilir kabuk.
 * `role="dialog"`, `aria-modal="true"`, Escape ile kapatma ve odak yönetimini sağlar.
 */
export default function ModalShell({
  isOpen = true,
  onClose,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  ariaLabel,
  ariaLabelledBy,
  overlayClassName = 'modal-overlay',
  overlayStyle,
  contentClassName = 'bottom-sheet',
  contentStyle,
  children,
}: ModalShellProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalAccessibility(dialogRef, {
    isOpen,
    onClose,
    closeOnEscape,
  });

  if (!isOpen) return null;

  const handleOverlayClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && closeOnBackdropClick && onClose) {
      onClose();
    }
  };

  return (
    <div
      className={overlayClassName}
      style={overlayStyle}
      onClick={handleOverlayClick}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        tabIndex={-1}
        className={contentClassName}
        style={{ outline: 'none', ...contentStyle }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
