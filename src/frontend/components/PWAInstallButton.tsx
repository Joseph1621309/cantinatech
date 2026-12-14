import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 rounded-lg border border-[#E98F9A] bg-[#FFF7F7] px-3 py-1.5 text-xs font-semibold text-[#79364F] hover:bg-[#F7DDE1] transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#EBDCDC] bg-white px-3 py-1.5 text-xs font-medium text-[#79364F] hover:bg-[#FFF7F7] whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Instalar no iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 border border-[#EBDCDC] shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#79364F]">Instalar CantinaTech</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar"
                  className="p-1 text-[#6A6368] hover:text-[#343238]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-[#343238] leading-relaxed">
                1. Toque no ícone <strong>Compartilhar</strong> na barra do Safari.
                <br />
                2. Selecione <strong>Adicionar à Tela de Início</strong> para usar em modo app.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#79364F] py-2.5 text-sm font-semibold text-white hover:bg-[#642B40]"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

const OFFLINE_SUPPORT_QUEUE_KEY = 'cantinatech_offline_support_queue_v1';

export function queueOfflineSupportDraft(draft: { subject: string; description: string; orderId?: number | null }) {
  try {
    const prev = JSON.parse(localStorage.getItem(OFFLINE_SUPPORT_QUEUE_KEY) || '[]') as Array<{
      subject: string;
      description: string;
      orderId?: number | null;
      queuedAt: string;
    }>;
    prev.push({ ...draft, queuedAt: new Date().toISOString() });
    localStorage.setItem(OFFLINE_SUPPORT_QUEUE_KEY, JSON.stringify(prev));
  } catch {
    // Ignore storage error
  }
}

export function getOfflineSupportDraftsCount(): number {
  try {
    const prev = JSON.parse(localStorage.getItem(OFFLINE_SUPPORT_QUEUE_KEY) || '[]') as unknown[];
    return prev.length;
  } catch {
    return 0;
  }
}

export async function syncOfflineSupportDrafts(
  submitFn: (draft: { subject: string; description: string; orderId?: number | null }) => Promise<unknown>
): Promise<number> {
  try {
    const prev = JSON.parse(localStorage.getItem(OFFLINE_SUPPORT_QUEUE_KEY) || '[]') as Array<{
      subject: string;
      description: string;
      orderId?: number | null;
      queuedAt: string;
    }>;
    if (prev.length === 0) return 0;
    const remaining: typeof prev = [];
    let synced = 0;
    for (const draft of prev) {
      try {
        await submitFn({ subject: draft.subject, description: draft.description, orderId: draft.orderId ?? null });
        synced++;
      } catch {
        remaining.push(draft);
      }
    }
    localStorage.setItem(OFFLINE_SUPPORT_QUEUE_KEY, JSON.stringify(remaining));
    return synced;
  } catch {
    return 0;
  }
}

export const OfflineBanner: React.FC<{ onSyncDrafts?: () => Promise<void> }> = ({ onSyncDrafts }) => {
  const isOnline = useOnlineStatus();
  const [queuedCount, setQueuedCount] = useState(getOfflineSupportDraftsCount());

  useEffect(() => {
    setQueuedCount(getOfflineSupportDraftsCount());
    if (isOnline && onSyncDrafts) {
      void onSyncDrafts().then(() => setQueuedCount(getOfflineSupportDraftsCount()));
    }
  }, [isOnline, onSyncDrafts]);

  if (isOnline && queuedCount === 0) return null;

  return (
    <div className="bg-[#FCF6E8] border-b border-[#E5B75B]/60 px-4 py-2 text-xs text-[#735112] flex items-center justify-center gap-2">
      <WifiOff className="w-4 h-4 shrink-0" />
      {!isOnline ? (
        <span>
          Modo offline — Rascunhos salvos localmente. Pagamentos e baixas de estoque requerem conexão com o servidor.
        </span>
      ) : (
        <span>Conexão restabelecida — Sincronizando {queuedCount} registro(s) pendente(s).</span>
      )}
    </div>
  );
};
