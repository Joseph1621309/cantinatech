import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Copy, CreditCard, Minus, Plus, QrCode, ShieldCheck, Trash2, X } from 'lucide-react';
import { formatCurrencyBRL } from '../../shared/constants.ts';
import type { Order, PaymentMethod } from '../../shared/types.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useCart } from '../contexts/CartContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

export const CartDrawer: React.FC = () => {
  const { items, subtotal, isDrawerOpen, setDrawerOpen, updateQuantity, removeItem, clearCart } = useCart();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState<'CART' | 'PAYMENT' | 'CONFIRMED'>('CART');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX');
  const [selectedCard, setSelectedCard] = useState<'Visa Corporate •••• 4242' | 'Mastercard Demo •••• 8819'>(
    'Visa Corporate •••• 4242'
  );
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);

  if (!isDrawerOpen) return null;

  const resetAndClose = () => {
    setDrawerOpen(false);
    setStep('CART');
    setCreatedOrder(null);
  };

  const handleCreateOrder = async () => {
    if (items.length === 0) return;
    setSubmitting(true);
    try {
      const created = await apiRequest<Order>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            optionIds: i.selectedOptions.map((o) => o.id),
            notes: i.notes,
          })),
          paymentMethod,
          cardBrand: paymentMethod === 'CARTAO' ? selectedCard.split(' •')[0] : undefined,
          cardLast4: paymentMethod === 'CARTAO' ? selectedCard.slice(-4) : undefined,
          notes: orderNotes,
        }),
      });
      setCreatedOrder(created);
      clearCart();
      setStep('PAYMENT');
      showToast(`Pedido #${created.publicOrderNumber} registrado`, 'info', 'Confirme o pagamento para liberar à cozinha.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao criar pedido.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDemoPayment = async () => {
    if (!createdOrder?.payment) return;
    setSubmitting(true);
    try {
      const confirmed = await apiRequest<Order>(`/payments/${createdOrder.payment.id}/confirm`, {
        method: 'POST',
      });
      setCreatedOrder(confirmed);
      setStep('CONFIRMED');
      showToast(`Pagamento aprovado! Pedido #${confirmed.publicOrderNumber}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Falha na confirmação do pagamento.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const copyPix = async () => {
    if (!createdOrder?.payment?.pixCopyPaste) return;
    await navigator.clipboard?.writeText(createdOrder.payment.pixCopyPaste);
    showToast('Código PIX demonstrativo copiado', 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl border-l border-[#EBDCDC]">
        <div className="px-5 py-4 border-b border-[#EBDCDC] flex items-center justify-between">
          <h2 className="text-base font-bold text-[#79364F]">
            {step === 'CART'
              ? 'Seu Carrinho'
              : step === 'PAYMENT'
              ? 'Pagamento Demonstrativo'
              : 'Pedido Confirmado'}
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Fechar carrinho"
            className="p-2 rounded-lg text-[#6A6368] hover:bg-[#FFF7F7]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {step === 'CART' && (
            <>
              {items.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm font-medium text-[#343238]">Seu carrinho está vazio</p>
                  <p className="text-xs text-[#6A6368] mt-1">
                    Explore o cardápio e adicione seus lanches e bebidas para retirar sem filas.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {items.map((item) => {
                    const optDelta = item.selectedOptions.reduce((s, o) => s + o.priceDelta, 0);
                    const basePrice = item.product.effectivePrice ?? item.product.price;
                    const hasPromo = basePrice < item.product.price;
                    const originalUnit = item.product.price + optDelta;
                    const unit = Math.max(0.01, basePrice + optDelta);
                    return (
                      <div key={item.key} className="p-3.5 rounded-xl border border-[#EBDCDC] bg-[#FFF7F7]/50">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-semibold text-[#343238]">{item.product.name}</p>
                              {item.product.activePromotion && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FAECEE] text-[#79364F]">
                                  {item.product.activePromotion.badgeLabel}
                                </span>
                              )}
                            </div>
                            {item.selectedOptions.length > 0 && (
                              <p className="text-xs text-[#6A6368] mt-0.5 leading-relaxed">
                                {item.selectedOptions
                                  .map((o) =>
                                    o.replacesIngredientName
                                      ? `${o.name} (substitui ${o.replacesIngredientName})`
                                      : o.name
                                  )
                                  .join(' · ')}
                              </p>
                            )}
                            {item.notes && <p className="text-xs text-[#79364F] mt-0.5">Obs: {item.notes}</p>}
                            <p className="text-xs font-medium text-[#6A6368] mt-1 tabular-nums flex items-center gap-1.5">
                              {hasPromo && (
                                <span className="line-through text-[#9A9096]">{formatCurrencyBRL(originalUnit)}</span>
                              )}
                              <span className={hasPromo ? 'text-[#39877F] font-semibold' : ''}>
                                {formatCurrencyBRL(unit)} un
                              </span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(item.key)}
                            aria-label="Remover item"
                            className="p-1.5 text-[#6A6368] hover:text-[#C85B61]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="mt-3 flex items-center justify-between">
                          <div className="inline-flex items-center border border-[#EBDCDC] rounded-lg bg-white">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.key, item.quantity - 1)}
                              aria-label="Diminuir quantidade"
                              className="w-9 h-9 flex items-center justify-center text-[#79364F] hover:bg-[#FFF7F7]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-8 text-center text-sm font-semibold tabular-nums">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.key, item.quantity + 1)}
                              aria-label="Aumentar quantidade"
                              className="w-9 h-9 flex items-center justify-center text-[#79364F] hover:bg-[#FFF7F7]"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <span className="text-sm font-bold text-[#79364F] tabular-nums">
                            {formatCurrencyBRL(unit * item.quantity)}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  <div className="pt-2 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#343238] mb-1.5">
                        Forma de pagamento (ambiente demonstrativo)
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('PIX')}
                          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                            paymentMethod === 'PIX'
                              ? 'border-[#39877F] bg-[#EAF4F3] text-[#286660]'
                              : 'border-[#EBDCDC] bg-white text-[#343238]'
                          }`}
                        >
                          <QrCode className="w-4 h-4" />
                          <span>PIX</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('CARTAO')}
                          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                            paymentMethod === 'CARTAO'
                              ? 'border-[#79364F] bg-[#F7DDE1]/70 text-[#79364F]'
                              : 'border-[#EBDCDC] bg-white text-[#343238]'
                          }`}
                        >
                          <CreditCard className="w-4 h-4" />
                          <span>Cartão Demo</span>
                        </button>
                      </div>
                    </div>

                    {paymentMethod === 'CARTAO' && (
                      <div>
                        <label className="block text-xs font-medium text-[#6A6368] mb-1">
                          Cartão fictício de demonstração (sem coleta de CVV)
                        </label>
                        <select
                          value={selectedCard}
                          onChange={(e) => setSelectedCard(e.target.value as typeof selectedCard)}
                          className="w-full rounded-lg border border-[#EBDCDC] bg-white px-3 py-2 text-xs text-[#343238]"
                        >
                          <option value="Visa Corporate •••• 4242">Visa Corporate •••• 4242</option>
                          <option value="Mastercard Demo •••• 8819">Mastercard Demo •••• 8819</option>
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-[#6A6368] mb-1">
                        Observações gerais do pedido
                      </label>
                      <textarea
                        rows={2}
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Ex: Retirada às 12h15, talheres descartáveis..."
                        className="w-full rounded-lg border border-[#EBDCDC] px-3 py-2 text-xs text-[#343238]"
                      />
                    </div>

                    <div className="p-3 rounded-lg bg-[#F5F2F1] text-xs text-[#6A6368]">
                      Consumidor: <strong className="text-[#343238]">{user?.name}</strong>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {step === 'PAYMENT' && createdOrder && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FFF7F7] border border-[#EBDCDC] text-center">
                <p className="text-xs text-[#6A6368]">Número público do pedido</p>
                <p className="text-3xl font-bold font-mono-tabular text-[#79364F] mt-1">
                  #{createdOrder.publicOrderNumber}
                </p>
                <p className="text-sm font-semibold text-[#343238] mt-2 tabular-nums">
                  Total a pagar: {formatCurrencyBRL(createdOrder.totalAmount)}
                </p>
              </div>

              {createdOrder.payment?.method === 'PIX' ? (
                <div className="p-4 rounded-xl border border-[#EBDCDC] text-center space-y-3">
                  <div className="mx-auto w-36 h-36 rounded-xl bg-[#F5F2F1] border border-[#EBDCDC] flex flex-col items-center justify-center text-[#79364F]">
                    <QrCode className="w-20 h-20" />
                    <span className="text-[10px] font-medium mt-1">QR Code Demonstrativo</span>
                  </div>
                  <div className="text-left">
                    <p className="text-[11px] font-semibold text-[#6A6368] mb-1">Código PIX Copia e Cola</p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 truncate rounded-lg bg-[#F5F2F1] px-2.5 py-2 text-[11px] font-mono-tabular">
                        {createdOrder.payment.pixCopyPaste}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyPix()}
                        className="p-2 rounded-lg border border-[#EBDCDC] hover:bg-[#FFF7F7]"
                        title="Copiar"
                      >
                        <Copy className="w-4 h-4 text-[#79364F]" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-[#EBDCDC] space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#79364F]">
                    <CreditCard className="w-4 h-4" />
                    <span>
                      {createdOrder.payment?.cardBrand} ·••• {createdOrder.payment?.cardLast4}
                    </span>
                  </div>
                  <p className="text-xs text-[#6A6368]">
                    Adaptador de pagamento simulado: nenhum número real de cartão ou CVV é coletado.
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmDemoPayment()}
                className="w-full min-h-[44px] rounded-xl bg-[#39877F] hover:bg-[#2F716A] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {submitting ? 'Processando confirmação...' : 'Simular Confirmação de Pagamento'}
              </button>
            </div>
          )}

          {step === 'CONFIRMED' && createdOrder && (
            <div className="py-6 text-center space-y-4">
              <div className="mx-auto w-14 h-14 rounded-full bg-[#EEF5F0] text-[#6D9D7B] flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#79364F]">Pagamento Aprovado!</h3>
                <p className="text-xs text-[#6A6368] mt-1">
                  Seu pedido foi enviado para a fila da cozinha e o estoque foi atualizado.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[#FFF7F7] border border-[#EBDCDC]">
                <div>
                  <p className="text-[11px] text-[#6A6368]">Nº de Retirada</p>
                  <p className="text-2xl font-bold font-mono-tabular text-[#79364F]">
                    #{createdOrder.publicOrderNumber}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#6A6368]">Código de Segurança</p>
                  <p className="text-2xl font-bold font-mono-tabular text-[#39877F]">
                    {createdOrder.pickupCode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetAndClose();
                  navigate('/cliente/pedidos');
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#79364F] hover:bg-[#642B40] text-white text-sm font-semibold"
              >
                Acompanhar meu pedido
              </button>
            </div>
          )}
        </div>

        {step === 'CART' && items.length > 0 && (
          <div className="p-5 border-t border-[#EBDCDC] bg-[#FFF7F7] space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#6A6368]">Total estimado (validado no servidor)</span>
              <span className="text-lg font-bold text-[#79364F] tabular-nums">{formatCurrencyBRL(subtotal)}</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#6A6368]">
              <ShieldCheck className="w-4 h-4 text-[#39877F] shrink-0" />
              <span>Preços e disponibilidade verificados no servidor no momento da confirmação.</span>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCreateOrder()}
              className="w-full min-h-[46px] rounded-xl bg-[#C96D83] hover:bg-[#79364F] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {submitting ? 'Gerando pedido...' : 'Confirmar Pedido e Pagar'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
