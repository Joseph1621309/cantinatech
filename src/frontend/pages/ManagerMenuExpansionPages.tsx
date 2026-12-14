import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Check,
  Edit3,
  Plus,
  Search,
  Sparkles,
  StopCircle,
  Tag,
  X,
} from 'lucide-react';
import { formatCurrencyBRL } from '../../shared/constants.ts';
import { DISH_GALLERY } from '../../shared/menuImages.ts';
import type { DiscountType, Product, Promotion, WeeklySpecial } from '../../shared/types.ts';
import { ProductVisual } from '../components/ProductVisual.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

const DAY_NAMES = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIsoUtc(localValue: string): string {
  if (!localValue) return '';
  const d = new Date(localValue);
  if (Number.isNaN(d.getTime())) return localValue;
  return d.toISOString();
}

export const ManagerWeeklySpecialsPage: React.FC = () => {
  const { showToast } = useToast();
  const [specials, setSpecials] = useState<WeeklySpecial[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedDay, setSelectedDay] = useState<number>(new Date().getDay());

  const [productId, setProductId] = useState('');
  const [title, setTitle] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [specialPrice, setSpecialPrice] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [sp, prods] = await Promise.all([
      apiRequest<WeeklySpecial[]>('/specials/all'),
      apiRequest<Product[]>('/products?includeInactive=true'),
    ]);
    setSpecials(sp);
    setProducts(prods);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hydrateDayForm = useCallback(
    (day: number, list: WeeklySpecial[], prods: Product[]) => {
      const existing = list.find((s) => s.dayOfWeek === day);
      if (existing) {
        setProductId(String(existing.productId));
        setTitle(existing.title || '');
        setCustomDescription(existing.customDescription || '');
        setCustomImageUrl(existing.customImageUrl || '');
        setSpecialPrice(existing.specialPrice !== null && existing.specialPrice !== undefined ? String(existing.specialPrice) : '');
        setStartDate(existing.startDate || '');
        setEndDate(existing.endDate || '');
        setIsActive(existing.isActive);
      } else {
        setProductId(prods[0] ? String(prods[0].id) : '');
        setTitle('');
        setCustomDescription('');
        setCustomImageUrl('');
        setSpecialPrice('');
        setStartDate('');
        setEndDate('');
        setIsActive(true);
      }
    },
    []
  );

  useEffect(() => {
    if (products.length > 0) {
      hydrateDayForm(selectedDay, specials, products);
    }
  }, [selectedDay, specials, products, hydrateDayForm]);

  const todayDow = new Date().getDay();
  const selectedProduct = products.find((p) => String(p.id) === productId);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) return;
    setSaving(true);
    try {
      await apiRequest(`/specials/${selectedDay}`, {
        method: 'PUT',
        body: JSON.stringify({
          productId: Number(productId),
          title: title.trim() || null,
          customDescription: customDescription.trim() || null,
          customImageUrl: customImageUrl.trim() || null,
          specialPrice: specialPrice.trim() ? Number(specialPrice) : null,
          startDate: startDate || null,
          endDate: endDate || null,
          isActive,
        }),
      });
      showToast(`Prato especial de ${DAY_NAMES[selectedDay]} atualizado!`, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar prato especial.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F] flex items-center gap-2">
          <CalendarDays className="w-6 h-6" />
          <span>Prato Especial da Semana</span>
        </h1>
        <p className="text-sm text-[#6A6368]">
          Defina o prato em destaque para cada dia da semana, preço especial opcional e período de vigência.
        </p>
      </div>

      {/* 7-day Selector Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {DAY_NAMES.map((dayLabel, dow) => {
          const sp = specials.find((s) => s.dayOfWeek === dow);
          const isToday = dow === todayDow;
          const isSelected = dow === selectedDay;
          const prodUnavailable = sp?.product && (!sp.product.isAvailable || !sp.product.isActive);

          return (
            <button
              key={dow}
              type="button"
              onClick={() => setSelectedDay(dow)}
              className={`text-left rounded-2xl border p-3 transition-all flex flex-col justify-between gap-2 ${
                isSelected
                  ? 'border-[#79364F] bg-[#FFF7F7] shadow-sm'
                  : 'border-[#EBDCDC] bg-white hover:border-[#C96D83]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-[#79364F]">{dayLabel.replace('-feira', '')}</span>
                {isToday && (
                  <span className="px-1.5 py-0.5 rounded bg-[#39877F] text-white text-[10px] font-bold">HOJE</span>
                )}
              </div>

              {sp ? (
                <>
                  <div className="h-20 rounded-xl overflow-hidden bg-[#F5F2F1]">
                    <ProductVisual
                      name={sp.product?.name || sp.title || dayLabel}
                      imageUrl={sp.customImageUrl || sp.product?.imageUrl}
                      className="h-full w-full"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#343238] line-clamp-1">
                      {sp.product?.name || sp.title}
                    </p>
                    <p className="text-[11px] font-bold text-[#39877F] tabular-nums">
                      {formatCurrencyBRL(sp.specialPrice ?? sp.product?.price ?? 0)}
                    </p>
                    <p
                      className={`text-[10px] font-semibold mt-0.5 ${
                        !sp.isActive
                          ? 'text-[#6A6368]'
                          : prodUnavailable
                            ? 'text-[#C85B61]'
                            : 'text-[#356444]'
                      }`}
                    >
                      {!sp.isActive ? 'Desativado' : prodUnavailable ? 'Prato pausado' : 'Ativo'}
                    </p>
                  </div>
                </>
              ) : (
                <div className="py-6 text-center text-[11px] text-[#6A6368]">Não configurado</div>
              )}
            </button>
          );
        })}
      </div>

      {/* Editor for Selected Day */}
      <form onSubmit={handleSave} className="rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F5F2F1] pb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#C96D83]" />
            <h2 className="text-lg font-bold text-[#79364F]">
              Configurar: {DAY_NAMES[selectedDay]}
              {selectedDay === todayDow ? ' (Hoje)' : ''}
            </h2>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#343238]">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="accent-[#79364F]"
            />
            <span>Especial ativo neste dia</span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Prato Vinculado *</label>
                <select
                  required
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatCurrencyBRL(p.price)} {!p.isActive ? '(Inativo)' : !p.isAvailable ? '(Pausado)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Preço Especial do Dia (R$ opcional)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={specialPrice}
                  onChange={(e) => setSpecialPrice(e.target.value)}
                  placeholder={selectedProduct ? `Normal: ${selectedProduct.price.toFixed(2)}` : 'Manter preço normal'}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Título Promocional do Especial</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Quarta da Feijoada Completa"
                className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Descrição Personalizada (opcional)</label>
              <textarea
                rows={2}
                value={customDescription}
                onChange={(e) => setCustomDescription(e.target.value)}
                placeholder="Se vazio, exibe a descrição padrão do prato selecionado."
                className="w-full rounded-xl border border-[#EBDCDC] p-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Vigência Início (opcional)</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Vigência Fim (opcional)</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Foto Personalizada (opcional)</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={customImageUrl}
                  onChange={(e) => setCustomImageUrl(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-xs bg-white"
                >
                  <option value="">Usar foto padrão do prato</option>
                  {DISH_GALLERY.map((g) => (
                    <option key={g.url} value={g.url}>
                      {g.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customImageUrl}
                  onChange={(e) => setCustomImageUrl(e.target.value)}
                  placeholder="Ou cole uma URL de imagem"
                  className="min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#EBDCDC] bg-[#FFF7F7]/70 p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#79364F]">
                Pré-visualização no Cardápio
              </p>
              <div className="rounded-xl overflow-hidden border border-[#EBDCDC] bg-white">
                <ProductVisual
                  name={selectedProduct?.name || title || 'Especial'}
                  imageUrl={customImageUrl || selectedProduct?.imageUrl}
                  categoryName={selectedProduct?.categoryName}
                  className="h-40 w-full"
                />
                <div className="p-3 space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded bg-[#79364F] text-white text-[10px] font-bold">
                    ESPECIAL DE {DAY_NAMES[selectedDay].toUpperCase()}
                  </span>
                  <h3 className="text-sm font-bold text-[#343238]">
                    {title || selectedProduct?.name || 'Selecione um prato'}
                  </h3>
                  <p className="text-xs text-[#6A6368] line-clamp-2">
                    {customDescription || selectedProduct?.description}
                  </p>
                  {selectedProduct && (
                    <div className="pt-1 flex items-baseline gap-2 tabular-nums">
                      {specialPrice && Number(specialPrice) < selectedProduct.price && (
                        <span className="text-xs line-through text-[#6A6368]">
                          {formatCurrencyBRL(selectedProduct.price)}
                        </span>
                      )}
                      <span className="text-base font-bold text-[#39877F]">
                        {formatCurrencyBRL(specialPrice ? Number(specialPrice) : selectedProduct.price)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              {selectedProduct && (!selectedProduct.isAvailable || !selectedProduct.isActive) && (
                <div className="rounded-xl bg-[#FAECEE] border border-[#C85B61]/30 p-2.5 flex items-start gap-2 text-xs text-[#9E3940]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Este prato está atualmente indisponível ou sem estoque; o especial ficará oculto aos clientes até ser reativado.
                  </span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[42px] rounded-xl bg-[#79364F] hover:bg-[#C96D83] text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Salvando...' : `Salvar Especial de ${DAY_NAMES[selectedDay]}`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

const STATUS_BADGE_MAP: Record<Promotion['statusLabel'], { bg: string; text: string }> = {
  ATIVA: { bg: 'bg-[#EEF5F0]', text: 'text-[#356444]' },
  AGENDADA: { bg: 'bg-[#EAF4F3]', text: 'text-[#286660]' },
  EXPIRADA: { bg: 'bg-[#F5F2F1]', text: 'text-[#6A6368]' },
  ENCERRADA: { bg: 'bg-[#FAECEE]', text: 'text-[#9E3940]' },
  ESGOTADA: { bg: 'bg-[#FDF4E3]', text: 'text-[#8B6216]' },
};

export const ManagerPromotionsPage: React.FC = () => {
  const { showToast } = useToast();
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [prodSearch, setProdSearch] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [badgeLabel, setBadgeLabel] = useState('OFERTA');
  const [discountType, setDiscountType] = useState<DiscountType>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('15');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [maxUnits, setMaxUnits] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);

  const load = useCallback(async () => {
    const [promos, prods] = await Promise.all([
      apiRequest<Promotion[]>('/promotions/all'),
      apiRequest<Product[]>('/products?includeInactive=true'),
    ]);
    setPromotions(promos);
    setProducts(prods);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    const now = new Date();
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    setTitle('');
    setDescription('');
    setBadgeLabel('OFERTA');
    setDiscountType('PERCENTAGE');
    setDiscountValue('15');
    setStartsAt(toDatetimeLocalValue(now.toISOString()));
    setEndsAt(toDatetimeLocalValue(nextWeek.toISOString()));
    setMaxUnits('');
    setSelectedProductIds([]);
    setProdSearch('');
    setModalOpen(true);
  };

  const openEdit = (p: Promotion) => {
    setEditing(p);
    setTitle(p.title);
    setDescription(p.description || '');
    setBadgeLabel(p.badgeLabel || 'PROMOÇÃO');
    setDiscountType(p.discountType);
    setDiscountValue(String(p.discountValue));
    setStartsAt(toDatetimeLocalValue(p.startsAt));
    setEndsAt(toDatetimeLocalValue(p.endsAt));
    setMaxUnits(p.maxUnits !== null && p.maxUnits !== undefined ? String(p.maxUnits) : '');
    setSelectedProductIds(p.productIds || []);
    setProdSearch('');
    setModalOpen(true);
  };

  const toggleProductSelection = (id: number) => {
    setSelectedProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const previewDiscounts = useMemo(() => {
    const val = Number(discountValue) || 0;
    return products
      .filter((p) => selectedProductIds.includes(p.id))
      .map((p) => {
        const promoPrice =
          discountType === 'PERCENTAGE'
            ? Number((p.price * (1 - val / 100)).toFixed(2))
            : Number((p.price - val).toFixed(2));
        return {
          id: p.id,
          name: p.name,
          originalPrice: p.price,
          promoPrice,
          invalid: promoPrice <= 0,
        };
      });
  }, [products, selectedProductIds, discountType, discountValue]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedProductIds.length === 0) {
      showToast('Selecione ao menos um prato participante.', 'error');
      return;
    }
    if (previewDiscounts.some((d) => d.invalid)) {
      showToast('O desconto não pode gerar preço menor ou igual a zero em nenhum prato.', 'error');
      return;
    }

    try {
      const payload = {
        title,
        description: description.trim() || null,
        badgeLabel: badgeLabel.trim() || 'PROMOÇÃO',
        discountType,
        discountValue: Number(discountValue),
        startsAt: toIsoUtc(startsAt),
        endsAt: toIsoUtc(endsAt),
        maxUnits: maxUnits.trim() ? Number(maxUnits) : null,
        productIds: selectedProductIds,
      };
      if (editing) {
        await apiRequest(`/promotions/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Promoção atualizada!', 'success');
      } else {
        await apiRequest('/promotions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Promoção criada e publicada!', 'success');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar promoção.', 'error');
    }
  };

  const handleEndEarly = async (promo: Promotion) => {
    try {
      await apiRequest(`/promotions/${promo.id}/end`, { method: 'POST' });
      showToast(`Promoção "${promo.title}" encerrada.`, 'info');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao encerrar promoção.', 'error');
    }
  };

  const filteredProducts = products.filter(
    (p) =>
      p.isActive &&
      (p.name.toLowerCase().includes(prodSearch.toLowerCase()) ||
        (p.categoryName || '').toLowerCase().includes(prodSearch.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#79364F] flex items-center gap-2">
            <Tag className="w-6 h-6" />
            <span>Promoções e Campanhas</span>
          </h1>
          <p className="text-sm text-[#6A6368]">
            Crie descontos percentuais ou em valor fixo, defina vigência e acompanhe o limite de unidades.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#79364F] hover:bg-[#C96D83] text-white text-xs font-semibold inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>Nova Promoção</span>
        </button>
      </div>

      <div className="space-y-3">
        {promotions.map((promo) => {
          const badge = STATUS_BADGE_MAP[promo.statusLabel] || STATUS_BADGE_MAP.ATIVA;
          const canEndEarly = promo.statusLabel === 'ATIVA' || promo.statusLabel === 'AGENDADA';

          return (
            <div
              key={promo.id}
              className="rounded-2xl bg-white border border-[#EBDCDC] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${badge.bg} ${badge.text}`}>
                    {promo.statusLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[#F7DDE1]/70 text-[#79364F] text-[11px] font-bold">
                    {promo.badgeLabel}
                  </span>
                  <span className="text-xs font-bold text-[#39877F] tabular-nums">
                    {promo.discountType === 'PERCENTAGE'
                      ? `${promo.discountValue}% OFF`
                      : `${formatCurrencyBRL(promo.discountValue)} OFF`}
                  </span>
                </div>

                <div>
                  <h2 className="text-base font-bold text-[#343238]">{promo.title}</h2>
                  {promo.description && <p className="text-xs text-[#6A6368] mt-0.5">{promo.description}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#6A6368] tabular-nums">
                  <span>
                    Início: {new Date(promo.startsAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  <span>
                    Fim: {new Date(promo.endsAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  <span>
                    Unidades usadas:{' '}
                    <strong className="text-[#343238]">
                      {promo.usedUnits}
                      {promo.maxUnits ? ` / ${promo.maxUnits}` : ' (Ilimitado)'}
                    </strong>
                  </span>
                </div>

                {promo.products && promo.products.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {promo.products.map((prod) => (
                      <span
                        key={prod.id}
                        className="px-2.5 py-1 rounded-lg bg-[#FFF7F7] border border-[#EBDCDC] text-[11px] text-[#343238] tabular-nums"
                      >
                        {prod.name}:{' '}
                        <span className="line-through text-[#6A6368]">{formatCurrencyBRL(prod.price)}</span>{' '}
                        <strong className="text-[#39877F]">{formatCurrencyBRL(prod.promotionalPrice)}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(promo)}
                  className="min-h-[38px] px-3.5 rounded-xl border border-[#EBDCDC] text-xs font-semibold text-[#79364F] hover:bg-[#FFF7F7] inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
                {canEndEarly && (
                  <button
                    type="button"
                    onClick={() => void handleEndEarly(promo)}
                    className="min-h-[38px] px-3.5 rounded-xl border border-[#C85B61]/40 text-xs font-semibold text-[#C85B61] hover:bg-[#FAECEE] inline-flex items-center gap-1.5"
                  >
                    <StopCircle className="w-3.5 h-3.5" />
                    <span>Encerrar Agora</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {promotions.length === 0 && (
          <div className="rounded-2xl bg-white border border-[#EBDCDC] p-8 text-center text-sm text-[#6A6368]">
            Nenhuma promoção cadastrada ainda.
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl rounded-2xl bg-white border border-[#EBDCDC] p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#EBDCDC] pb-3">
              <h2 className="text-lg font-bold text-[#79364F]">
                {editing ? `Editar Promoção: ${editing.title}` : 'Nova Promoção'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-[#6A6368]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Título da Campanha *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Semana do Strogonoff"
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Selo de Destaque</label>
                <select
                  value={badgeLabel}
                  onChange={(e) => setBadgeLabel(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
                >
                  <option value="OFERTA">OFERTA</option>
                  <option value="PROMOÇÃO">PROMOÇÃO</option>
                  <option value="PREÇO ESPECIAL">PREÇO ESPECIAL</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Descrição</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Desconto válido para almoço durante toda a semana"
                className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tipo de Desconto *</label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
                >
                  <option value="PERCENTAGE">Percentual (%)</option>
                  <option value="FIXED_AMOUNT">Valor Fixo (R$)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {discountType === 'PERCENTAGE' ? 'Desconto (%) *' : 'Desconto (R$) *'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={discountType === 'PERCENTAGE' ? '99.9' : undefined}
                  required
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Limite de Unidades (opcional)</label>
                <input
                  type="number"
                  min="1"
                  value={maxUnits}
                  onChange={(e) => setMaxUnits(e.target.value)}
                  placeholder="Ilimitado"
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Início *</label>
                <input
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Término *</label>
                <input
                  type="datetime-local"
                  required
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm font-mono-tabular"
                />
              </div>
            </div>

            {/* Product Picker */}
            <div className="pt-2 border-t border-[#EBDCDC] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#79364F]">
                  Pratos Participantes ({selectedProductIds.length} selecionado(s))
                </span>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6A6368] absolute left-2.5 top-2.5" />
                  <input
                    type="search"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Filtrar pratos..."
                    className="min-h-[34px] rounded-lg border border-[#EBDCDC] pl-8 pr-3 text-xs"
                  />
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-xl border border-[#EBDCDC] divide-y divide-[#F5F2F1]">
                {filteredProducts.map((p) => {
                  const checked = selectedProductIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleProductSelection(p.id)}
                      className={`w-full px-3 py-2 flex items-center justify-between text-left text-xs transition-colors ${
                        checked ? 'bg-[#FFF7F7]' : 'hover:bg-[#F5F2F1]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center border ${
                            checked ? 'bg-[#79364F] border-[#79364F] text-white' : 'border-[#EBDCDC] bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <div>
                          <span className="font-semibold text-[#343238]">{p.name}</span>
                          <span className="text-[#6A6368] ml-1.5">· {p.categoryName}</span>
                        </div>
                      </div>
                      <span className="font-mono-tabular font-semibold text-[#79364F]">
                        {formatCurrencyBRL(p.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Price Preview */}
            {previewDiscounts.length > 0 && (
              <div className="rounded-xl bg-[#FFF7F7] border border-[#EBDCDC] p-3 space-y-1.5">
                <p className="text-[11px] font-bold text-[#79364F]">Prévia dos Preços com Desconto</p>
                <div className="flex flex-wrap gap-2">
                  {previewDiscounts.map((d) => (
                    <span
                      key={d.id}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] tabular-nums ${
                        d.invalid
                          ? 'bg-[#FAECEE] border-[#C85B61] text-[#9E3940] font-bold'
                          : 'bg-white border-[#EBDCDC] text-[#343238]'
                      }`}
                    >
                      {d.name}: {formatCurrencyBRL(d.originalPrice)} →{' '}
                      <strong>{formatCurrencyBRL(d.promoPrice)}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#EBDCDC]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#EBDCDC] text-xs font-semibold text-[#6A6368]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-[#79364F] text-white text-xs font-semibold"
              >
                {editing ? 'Atualizar Promoção' : 'Publicar Promoção'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
