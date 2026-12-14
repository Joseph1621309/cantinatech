import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Beef,
  CakeSlice,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coffee,
  CupSoda,
  Download,
  Drumstick,
  Fish,
  HelpCircle,
  Leaf,
  Minus,
  Plus,
  Printer,
  Salad,
  Sandwich,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { formatCPF, formatCurrencyBRL, maskCPF, ROLE_LABELS } from '../../shared/constants.ts';
import type {
  BusinessSettings,
  Category,
  OperatingHour,
  Order,
  Product,
  ProductCustomizationGroup,
  ProductOption,
  Promotion,
  SupportTicket,
  WeeklySpecial,
} from '../../shared/types.ts';
import { ProductVisual } from '../components/ProductVisual.tsx';
import { queueOfflineSupportDraft } from '../components/PWAInstallButton.tsx';
import { OrderStatusBadge, PaymentStatusBadge } from '../components/StatusBadge.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useCart } from '../contexts/CartContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useOnlineStatus } from '../hooks/usePWAInstall.ts';
import { apiRequest } from '../services/api.ts';

interface MenuPayload {
  todaySpecial: WeeklySpecial | null;
  promotions: Promotion[];
  categories: Category[];
  products: Product[];
}

export type FoodTypeKey =
  | 'ALL'
  | 'CARNE'
  | 'FRANGO'
  | 'LANCHE'
  | 'SALADA'
  | 'BEBIDA'
  | 'SOBREMESA'
  | 'PEIXE'
  | 'VEGETARIANO';

const FOOD_TYPE_OPTIONS: Array<{
  key: FoodTypeKey;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'ALL', label: 'Todos', description: 'Cardápio completo', icon: UtensilsCrossed },
  { key: 'CARNE', label: 'Carne', description: 'Bifes, bolonhesa, feijoada e panela', icon: Beef },
  { key: 'FRANGO', label: 'Frango', description: 'Grelhados, empanados e strogonoff', icon: Drumstick },
  { key: 'LANCHE', label: 'Lanche', description: 'Hambúrgueres, mistos e salgados', icon: Sandwich },
  { key: 'SALADA', label: 'Salada', description: 'Saladas completas, bowls e leves', icon: Salad },
  { key: 'BEBIDA', label: 'Bebida', description: 'Sucos naturais, refrigerantes, águas e cafés', icon: CupSoda },
  { key: 'SOBREMESA', label: 'Sobremesas', description: 'Pudim, mousses, tortas, bolos e frutas', icon: CakeSlice },
  { key: 'PEIXE', label: 'Peixe', description: 'Filés grelhados e empanados', icon: Fish },
  { key: 'VEGETARIANO', label: 'Vegetariano', description: 'Pratos sem carne e massas leves', icon: Leaf },
];

function matchesFoodType(product: Product, foodType: FoodTypeKey): boolean {
  if (foodType === 'ALL') return true;
  const cat = (product.categoryName || '').toLowerCase();
  const text = `${product.name} ${product.description} ${product.ingredientsSummary || ''}`.toLowerCase();
  const tags = (product.dietaryTags || []).map((t) => t.toLowerCase());

  switch (foodType) {
    case 'CARNE':
      return (
        cat !== 'lanches' &&
        cat !== 'salgados' &&
        cat !== 'bebidas' &&
        cat !== 'café & doces' &&
        cat !== 'sobremesas' &&
        !tags.includes('vegetariano') &&
        (text.includes('carne') ||
          text.includes('bife') ||
          text.includes('bolonhesa') ||
          text.includes('almôndega') ||
          text.includes('almondega') ||
          text.includes('feijoada') ||
          text.includes('parmegiana') ||
          text.includes('picanha') ||
          text.includes('bovino') ||
          text.includes('costela'))
      );
    case 'FRANGO':
      return (
        cat !== 'salgados' &&
        cat !== 'bebidas' &&
        cat !== 'café & doces' &&
        cat !== 'sobremesas' &&
        (text.includes('frango') || text.includes('sobrecoxa') || text.includes('galinha'))
      );
    case 'LANCHE':
      return (
        cat === 'lanches' ||
        cat === 'salgados' ||
        text.includes('hambúrguer') ||
        text.includes('burger') ||
        text.includes('sanduíche') ||
        text.includes('misto') ||
        text.includes('coxinha') ||
        text.includes('salgado')
      );
    case 'SALADA':
      return (
        cat !== 'lanches' &&
        cat !== 'salgados' &&
        cat !== 'sobremesas' &&
        !text.includes('salada de frutas') &&
        (cat.includes('leves') ||
          text.includes('salada') ||
          text.includes('bowl') ||
          text.includes('mix de folhas'))
      );
    case 'BEBIDA':
      return (
        cat === 'bebidas' ||
        text.includes('refrigerante') ||
        text.includes('suco') ||
        text.includes('água') ||
        text.includes('agua') ||
        product.name.toLowerCase().startsWith('café')
      );
    case 'SOBREMESA':
      return (
        cat === 'sobremesas' ||
        text.includes('brownie') ||
        text.includes('pudim') ||
        text.includes('mousse') ||
        text.includes('torta') ||
        text.includes('bolo') ||
        text.includes('salada de frutas')
      );
    case 'PEIXE':
      return (
        text.includes('peixe') ||
        text.includes('tilápia') ||
        text.includes('salmão') ||
        text.includes('pescada') ||
        text.includes('atum')
      );
    case 'VEGETARIANO':
      return (
        (cat.includes('vegetariana') || tags.includes('vegetariano')) &&
        cat !== 'sobremesas'
      );
    default:
      return true;
  }
}

function useCanteenStatus() {
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [hours, setHours] = useState<OperatingHour[]>([]);

  useEffect(() => {
    void apiRequest<{ settings: BusinessSettings; operatingHours: OperatingHour[] }>('/settings')
      .then((res) => {
        setSettings(res.settings);
        setHours(res.operatingHours);
      })
      .catch(() => {});
  }, []);

  const todayHour = hours.find((h) => h.dayOfWeek === new Date().getDay());
  const nowHHMM = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
  const isOpenNow =
    !settings?.enforceOperatingHours ||
    Boolean(todayHour?.isOpen && nowHHMM >= todayHour.openTime && nowHHMM <= todayHour.closeTime);

  return { settings, todayHour, isOpenNow };
}

function getDefaultOptionIds(prod: Product): number[] {
  const defaults: number[] = [];
  for (const g of prod.customizationGroups || []) {
    const def = g.options.find((o) => o.isDefault && o.isAvailable);
    if (def) defaults.push(def.id);
    else if (g.minSelections > 0) {
      const firstAvail = g.options.find((o) => o.isAvailable);
      if (firstAvail) defaults.push(firstAvail.id);
    }
  }
  return defaults;
}

const ProductCustomizeModal: React.FC<{
  product: Product | null;
  onClose: () => void;
}> = ({ product, onClose }) => {
  const { addItem, setDrawerOpen } = useCart();
  const { showToast } = useToast();
  const [selectedOptIds, setSelectedOptIds] = useState<number[]>([]);
  const [itemQty, setItemQty] = useState(1);
  const [itemNotes, setItemNotes] = useState('');

  useEffect(() => {
    if (product) {
      setSelectedOptIds(getDefaultOptionIds(product));
      setItemQty(1);
      setItemNotes('');
    }
  }, [product]);

  if (!product) return null;

  const groups = product.customizationGroups || [];
  const ungroupedOptions = (product.options || []).filter((o) => !o.groupId);
  const allOptions = product.options || [];
  const selectedOptions = allOptions.filter((o) => selectedOptIds.includes(o.id));
  const optDelta = selectedOptions.reduce((sum, o) => sum + o.priceDelta, 0);
  const baseEffective = product.effectivePrice ?? product.price;
  const hasPromo = baseEffective < product.price;
  const unitFinal = Math.max(0.01, baseEffective + optDelta);
  const unitOriginal = product.price + optDelta;

  const toggleGroupOption = (group: ProductCustomizationGroup, opt: ProductOption) => {
    if (!opt.isAvailable) return;
    setSelectedOptIds((prev) => {
      const groupOptIds = new Set(group.options.map((o) => o.id));
      const isChecked = prev.includes(opt.id);

      if (group.selectionMode === 'SINGLE') {
        const withoutGroup = prev.filter((id) => !groupOptIds.has(id));
        if (isChecked && group.minSelections === 0) return withoutGroup;
        return [...withoutGroup, opt.id];
      }

      if (isChecked) {
        const currentInGroup = prev.filter((id) => groupOptIds.has(id)).length;
        if (currentInGroup <= group.minSelections) return prev;
        return prev.filter((id) => id !== opt.id);
      }

      const currentInGroup = prev.filter((id) => groupOptIds.has(id)).length;
      if (currentInGroup >= group.maxSelections) {
        showToast(`Limite de ${group.maxSelections} opção(ões) em "${group.name}".`, 'info');
        return prev;
      }
      return [...prev, opt.id];
    });
  };

  const handleConfirm = () => {
    for (const g of groups) {
      const count = selectedOptions.filter((o) => o.groupId === g.id).length;
      if (count < g.minSelections) {
        showToast(`Selecione pelo menos ${g.minSelections} opção(ões) em "${g.name}".`, 'error');
        return;
      }
    }
    addItem(product, itemQty, selectedOptions, itemNotes);
    showToast(`${itemQty}x ${product.name} adicionado ao carrinho`, 'success');
    onClose();
    setDrawerOpen(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl bg-white border border-[#EBDCDC] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-[#EBDCDC] flex items-center justify-between bg-[#FFF7F7]/60">
          <div className="min-w-0 pr-3">
            <p className="text-[11px] font-medium text-[#6A6368]">
              {product.categoryName} · ~{product.prepTimeMinutes} min
            </p>
            <h3 className="text-lg font-bold text-[#79364F] truncate">{product.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-2 rounded-lg text-[#6A6368] hover:bg-[#FFF7F7]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {product.imageUrl && (
            <div className="rounded-xl overflow-hidden border border-[#EBDCDC] h-44 bg-[#F5F2F1]">
              <img
                src={product.imageUrl}
                alt={product.name}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          )}

          <div>
            <p className="text-sm text-[#343238] leading-relaxed">{product.description}</p>
            {product.ingredientsSummary && (
              <p className="text-xs text-[#6A6368] mt-2">
                <strong className="text-[#79364F]">Ingredientes:</strong> {product.ingredientsSummary}
              </p>
            )}
            {(product.allergens || (product.dietaryTags && product.dietaryTags.length > 0)) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                {product.allergens && (
                  <span className="inline-flex items-center gap-1 text-[#9E3D43] font-medium">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Alergênicos: {product.allergens}
                  </span>
                )}
                {product.dietaryTags && product.dietaryTags.length > 0 && (
                  <span className="text-[#39877F] font-medium">{product.dietaryTags.join(' · ')}</span>
                )}
              </div>
            )}
          </div>

          {/* Structured Customization Groups */}
          {groups.map((group) => (
            <div key={group.id} className="space-y-2 pt-2 border-t border-[#F5F2F1]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[#79364F]">{group.name}</p>
                <span className="text-[11px] text-[#6A6368]">
                  {group.selectionMode === 'SINGLE'
                    ? group.minSelections > 0
                      ? 'Escolha obrigatória (1)'
                      : 'Escolha até 1'
                    : `Até ${group.maxSelections} opções`}
                </span>
              </div>
              <div className="space-y-1.5">
                {group.options.map((opt) => {
                  const checked = selectedOptIds.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                        !opt.isAvailable
                          ? 'opacity-50 cursor-not-allowed bg-[#F5F2F1] border-[#EBDCDC]'
                          : checked
                            ? 'border-[#79364F] bg-[#FFF7F7] cursor-pointer'
                            : 'border-[#EBDCDC] hover:border-[#E98F9A] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type={group.selectionMode === 'SINGLE' ? 'radio' : 'checkbox'}
                          name={group.selectionMode === 'SINGLE' ? `group-${group.id}` : undefined}
                          disabled={!opt.isAvailable}
                          checked={checked}
                          onChange={() => toggleGroupOption(group, opt)}
                          className="accent-[#79364F] mt-0.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="text-sm text-[#343238] font-medium block">{opt.name}</span>
                          {opt.replacesIngredientName && (
                            <span className="text-[11px] text-[#39877F]">
                              Substitui: {opt.replacesIngredientName}
                            </span>
                          )}
                          {!opt.isAvailable && (
                            <span className="text-[11px] text-[#C85B61] block">Ingrediente indisponível</span>
                          )}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-[#79364F] tabular-nums shrink-0">
                        {opt.priceDelta > 0 ? `+ ${formatCurrencyBRL(opt.priceDelta)}` : 'Incluso'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Legacy ungrouped options fallback */}
          {ungroupedOptions.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#F5F2F1]">
              <p className="text-xs font-bold uppercase tracking-wide text-[#79364F]">Opções de personalização</p>
              <div className="space-y-1.5">
                {ungroupedOptions.map((opt) => {
                  const checked = selectedOptIds.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                        checked ? 'border-[#79364F] bg-[#FFF7F7]' : 'border-[#EBDCDC]'
                      } ${!opt.isAvailable ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          disabled={!opt.isAvailable}
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedOptIds((p) => [...p, opt.id]);
                            else setSelectedOptIds((p) => p.filter((id) => id !== opt.id));
                          }}
                          className="accent-[#79364F]"
                        />
                        <span className="text-sm text-[#343238]">{opt.name}</span>
                      </div>
                      <span className="text-xs font-semibold text-[#79364F] tabular-nums">
                        {opt.priceDelta > 0 ? `+ ${formatCurrencyBRL(opt.priceDelta)}` : 'Incluso'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">
              Observações do preparo (opcional)
            </label>
            <input
              type="text"
              value={itemNotes}
              onChange={(e) => setItemNotes(e.target.value)}
              placeholder="Ex: Carne bem passada, molho separado..."
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>

          {/* Live Summary */}
          <div className="p-3.5 rounded-xl bg-[#FFF7F7] border border-[#EBDCDC] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#79364F]">Resumo da sua seleção</span>
              {hasPromo && product.activePromotion && (
                <span className="text-[11px] font-bold text-[#39877F]">
                  {product.activePromotion.badgeLabel}: -{formatCurrencyBRL(product.price - baseEffective)}
                </span>
              )}
            </div>
            <p className="text-xs text-[#6A6368]">
              {selectedOptions.length > 0
                ? selectedOptions
                    .map((o) => (o.replacesIngredientName ? `${o.name} (sem ${o.replacesIngredientName})` : o.name))
                    .join(' · ')
                : 'Preparo padrão original da receita'}
              {itemNotes.trim() ? ` · Obs: ${itemNotes.trim()}` : ''}
            </p>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-[#EBDCDC]/70">
              <span className="text-[#6A6368]">Valor unitário personalizado</span>
              <span className="font-bold text-[#79364F] tabular-nums flex items-center gap-1.5">
                {hasPromo && <span className="line-through text-[#9A9096] font-normal">{formatCurrencyBRL(unitOriginal)}</span>}
                <span>{formatCurrencyBRL(unitFinal)}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="p-5 border-t border-[#EBDCDC] bg-[#FFF7F7] flex items-center justify-between gap-4">
          <div className="inline-flex items-center border border-[#EBDCDC] rounded-xl bg-white">
            <button
              type="button"
              onClick={() => setItemQty((q) => Math.max(1, q - 1))}
              aria-label="Diminuir quantidade"
              className="w-11 h-11 flex items-center justify-center text-[#79364F]"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-8 text-center text-sm font-bold tabular-nums">{itemQty}</span>
            <button
              type="button"
              onClick={() => setItemQty((q) => Math.min(20, q + 1))}
              aria-label="Aumentar quantidade"
              className="w-11 h-11 flex items-center justify-center text-[#79364F]"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 min-h-[44px] rounded-xl bg-[#79364F] hover:bg-[#C96D83] text-white text-sm font-semibold transition-colors tabular-nums"
          >
            Adicionar ao Carrinho · {formatCurrencyBRL(unitFinal * itemQty)}
          </button>
        </div>
      </div>
    </div>
  );
};

const MenuDishCard: React.FC<{
  product: Product;
  onSelect: (prod: Product) => void;
}> = ({ product, onSelect }) => {
  const effective = product.effectivePrice ?? product.price;
  const hasPromo = effective < product.price;
  const offerLabel = product.activePromotion?.badgeLabel || (product.isDailySpecial ? 'PRATO DO DIA' : null);

  return (
    <article
      className={`group rounded-2xl bg-white border border-[#EBDCDC] overflow-hidden flex flex-col transition-colors hover:border-[#E98F9A] ${
        !product.isAvailable ? 'opacity-70' : ''
      }`}
    >
      <div className="relative">
        <ProductVisual
          name={product.name}
          imageUrl={product.imageUrl}
          categoryName={product.categoryName}
          className="h-48"
        />
        {offerLabel && product.isAvailable && (
          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#79364F] text-white text-[10px] font-bold tracking-wider uppercase shadow-sm">
            {offerLabel}
          </span>
        )}
      </div>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
        <div>
          <p className="text-[11px] font-medium text-[#6A6368]">
            {product.categoryName} · ~{product.prepTimeMinutes} min
            {product.dietaryTags && product.dietaryTags.length > 0 ? ` · ${product.dietaryTags.slice(0, 2).join(', ')}` : ''}
          </p>
          <h3 className="text-base sm:text-lg font-bold text-[#343238] mt-1">{product.name}</h3>
          <p className="text-xs text-[#6A6368] mt-1.5 leading-relaxed line-clamp-2">{product.description}</p>
          {product.allergens && (
            <p className="text-[11px] text-[#9E3D43] mt-2">Alergênicos: {product.allergens}</p>
          )}
        </div>

        <div className="mt-4 pt-3.5 border-t border-[#F5F2F1] flex items-end justify-between gap-3">
          <div>
            {hasPromo && (
              <p className="text-xs text-[#9A9096] line-through tabular-nums">{formatCurrencyBRL(product.price)}</p>
            )}
            <p className={`text-lg font-bold tabular-nums ${hasPromo ? 'text-[#39877F]' : 'text-[#79364F]'}`}>
              {formatCurrencyBRL(effective)}
            </p>
            {!product.isAvailable && (
              <p className="text-[11px] font-semibold text-[#C85B61]">Indisponível no momento</p>
            )}
          </div>
          <button
            type="button"
            disabled={!product.isAvailable}
            onClick={() => onSelect(product)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#C96D83] hover:bg-[#79364F] text-white text-xs font-semibold transition-colors disabled:bg-[#D8CECE] disabled:text-[#6A6368] disabled:cursor-not-allowed whitespace-nowrap"
          >
            {product.isAvailable
              ? (product.customizationGroups?.length || product.options?.length)
                ? 'Personalizar / Pedir'
                : 'Pedir agora'
              : 'Indisponível'}
          </button>
        </div>
      </div>
    </article>
  );
};

export const ClientHomePage: React.FC = () => {
  const { user, lastRealtimeTick } = useAuth();
  const navigate = useNavigate();
  const { settings, todayHour, isOpenNow } = useCanteenStatus();

  const [menu, setMenu] = useState<MenuPayload | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [customizing, setCustomizing] = useState<Product | null>(null);

  const load = useCallback(async () => {
    try {
      const [menuData, ords] = await Promise.all([
        apiRequest<MenuPayload>('/menu'),
        apiRequest<Order[]>('/orders/history'),
      ]);
      setMenu(menuData);
      setRecentOrders(ords.slice(0, 4));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, lastRealtimeTick]);

  const products = menu?.products ?? [];
  const categories = menu?.categories ?? [];
  const todaySpecial = menu?.todaySpecial ?? null;

  const promoDishes = products.filter((p) => p.isAvailable && p.activePromotion && p.effectivePrice < p.price).slice(0, 4);
  const featured = products.filter((p) => p.isFeatured && p.isAvailable).slice(0, 4);
  const activeOrder = recentOrders.find((o) =>
    ['AGUARDANDO_PAGAMENTO', 'AGUARDANDO_PREPARO', 'EM_PREPARO', 'PRONTO_PARA_RETIRADA'].includes(o.status)
  );
  const availableCount = products.filter((p) => p.isAvailable).length;

  return (
    <div className="space-y-8">
      {/* Hero & Canteen Status */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-white border border-[#EBDCDC] p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#6A6368]">
              <span className={isOpenNow ? 'font-semibold text-[#39877F]' : 'font-semibold text-[#C85B61]'}>
                {isOpenNow ? 'Cantina Aberta' : 'Cantina Fechada'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Horário hoje: {todayHour?.isOpen ? `${todayHour.openTime} às ${todayHour.closeTime}` : 'Fechado'}
              </span>
              {settings && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Limite pedidos até {settings.preorderCutoffTime}</span>
                </>
              )}
            </div>

            <h1 className="mt-3 text-2xl sm:text-3xl font-bold text-[#79364F] text-balance">
              Olá, {user?.name.split(' ')[0]}! Refeições completas e lanches preparados na hora.
            </h1>
            <p className="mt-2 text-sm text-[#6A6368] max-w-xl">
              {availableCount} de {products.length} opções disponíveis hoje entre pratos feitos, massas, comidas
              brasileiras, refeições leves, opções vegetarianas e lanches.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to="/cliente/cardapio"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#C96D83] hover:bg-[#79364F] text-white text-sm font-semibold transition-colors inline-flex items-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Explorar Cardápio Completo</span>
            </Link>
            {activeOrder && (
              <button
                type="button"
                onClick={() => navigate('/cliente/pedidos')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#39877F]/50 bg-[#EAF4F3] text-[#286660] text-sm font-semibold inline-flex items-center gap-2"
              >
                <Clock className="w-4 h-4" />
                <span>Acompanhar #{activeOrder.publicOrderNumber}</span>
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-[#EBDCDC] min-h-[220px] bg-white">
          <img
            src="/src/assets/images/hero_cantina_counter_1797183191831.jpg"
            alt="Ambiente CantinaTech"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Prato Especial do Dia Spotlight */}
      {todaySpecial && todaySpecial.product && todaySpecial.product.isAvailable && (
        <section className="rounded-2xl bg-white border border-[#E98F9A] overflow-hidden shadow-xs">
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-5 min-h-[220px] bg-[#F5F2F1] relative">
              <img
                src={todaySpecial.customImageUrl || todaySpecial.product.imageUrl || '/src/assets/images/meal_prato_feito_1797187100902.jpg'}
                alt={todaySpecial.product.name}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              <span className="absolute top-3 left-3 px-3 py-1 rounded-md bg-[#79364F] text-white text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5" />
                Prato Especial · {todaySpecial.dayName}
              </span>
            </div>
            <div className="md:col-span-7 p-6 flex flex-col justify-between bg-gradient-to-br from-white to-[#FFF7F7]">
              <div>
                <p className="text-xs font-semibold text-[#39877F]">
                  {todaySpecial.product.categoryName} · ~{todaySpecial.product.prepTimeMinutes} min
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-[#79364F] mt-1">
                  {todaySpecial.title || todaySpecial.product.name}
                </h2>
                <p className="text-sm font-medium text-[#343238] mt-0.5">{todaySpecial.product.name}</p>
                <p className="text-xs sm:text-sm text-[#6A6368] mt-2 leading-relaxed">
                  {todaySpecial.customDescription || todaySpecial.product.description}
                </p>
                {todaySpecial.product.allergens && (
                  <p className="text-xs text-[#9E3D43] mt-2">Alergênicos: {todaySpecial.product.allergens}</p>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-[#EBDCDC] flex flex-wrap items-center justify-between gap-4">
                <div>
                  {todaySpecial.product.effectivePrice < todaySpecial.product.price && (
                    <span className="text-xs text-[#9A9096] line-through tabular-nums mr-2">
                      {formatCurrencyBRL(todaySpecial.product.price)}
                    </span>
                  )}
                  <span className="text-2xl font-bold text-[#39877F] tabular-nums">
                    {formatCurrencyBRL(todaySpecial.product.effectivePrice)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomizing(todaySpecial.product!)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#79364F] hover:bg-[#C96D83] text-white text-sm font-semibold transition-colors"
                >
                  Personalizar Especial do Dia
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Promoções e Ofertas */}
      {promoDishes.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#79364F] flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#C96D83]" />
              <span>Promoções e Ofertas de Hoje</span>
            </h2>
            <Link to="/cliente/cardapio?promocoes=1" className="text-xs font-semibold text-[#C96D83] hover:underline">
              Ver todas as ofertas
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {promoDishes.map((prod) => (
              <MenuDishCard key={prod.id} product={prod} onSelect={setCustomizing} />
            ))}
          </div>
        </section>
      )}

      {/* Quick Food Types Strip */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-[#79364F]">Escolha por Tipo de Comida</h2>
          <Link to="/cliente/cardapio" className="text-xs font-semibold text-[#C96D83] hover:underline">
            Ver todo o cardápio
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {FOOD_TYPE_OPTIONS.filter((t) =>
            ['CARNE', 'FRANGO', 'LANCHE', 'SALADA', 'BEBIDA', 'SOBREMESA'].includes(t.key)
          ).map((ft) => {
            const Icon = ft.icon;
            const count = products.filter((p) => matchesFoodType(p, ft.key)).length;
            return (
              <button
                key={ft.key}
                type="button"
                onClick={() => navigate(`/cliente/cardapio?tipo=${ft.key}`)}
                className="text-left p-4 rounded-xl bg-white border border-[#EBDCDC] hover:border-[#E98F9A] transition-colors flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-lg bg-[#FFF7F7] border border-[#EBDCDC] flex items-center justify-center text-[#79364F] shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#79364F]">{ft.label}</p>
                  <p className="text-[11px] text-[#6A6368] tabular-nums">{count} opções</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Categories Strip */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-[#79364F]">Categorias de Refeições e Lanches</h2>
          <Link to="/cliente/cardapio" className="text-xs font-semibold text-[#C96D83] hover:underline">
            Ver todas
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => navigate(`/cliente/cardapio?categoria=${cat.id}`)}
              className="text-left p-4 rounded-xl bg-white border border-[#EBDCDC] hover:border-[#E98F9A] transition-colors min-h-[72px]"
            >
              <p className="text-sm font-bold text-[#79364F]">{cat.name}</p>
              <p className="text-xs text-[#6A6368] mt-0.5 line-clamp-1">{cat.description}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Featured Products */}
      <section>
        <h2 className="text-base font-bold text-[#79364F] mb-3 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#C96D83]" />
          <span>Mais Pedidos da Cantina</span>
        </h2>
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-64 rounded-xl bg-white border border-[#EBDCDC] animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {featured.map((prod) => (
              <MenuDishCard key={prod.id} product={prod} onSelect={setCustomizing} />
            ))}
          </div>
        )}
      </section>

      {/* Recent Orders */}
      <section className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-[#79364F]">Seus Pedidos Recentes</h2>
          <Link to="/cliente/pedidos" className="text-xs font-semibold text-[#C96D83] hover:underline">
            Ver todos
          </Link>
        </div>
        {recentOrders.length === 0 ? (
          <p className="text-sm text-[#6A6368]">Você ainda não realizou pedidos.</p>
        ) : (
          <div className="divide-y divide-[#F5F2F1]">
            {recentOrders.map((o) => (
              <div key={o.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#343238] font-mono-tabular">
                    Pedido #{o.publicOrderNumber}{' '}
                    <span className="text-xs font-normal text-[#6A6368]">· Cód. {o.pickupCode}</span>
                  </p>
                  <p className="text-xs text-[#6A6368] mt-0.5">
                    {o.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <OrderStatusBadge status={o.status} />
                  <span className="text-sm font-bold text-[#79364F] tabular-nums">
                    {formatCurrencyBRL(o.totalAmount)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ProductCustomizeModal product={customizing} onClose={() => setCustomizing(null)} />
    </div>
  );
};

export const ClientMenuPage: React.FC = () => {
  const { lastRealtimeTick } = useAuth();
  const [menu, setMenu] = useState<MenuPayload | null>(null);
  const [search, setSearch] = useState('');
  const [selectedFoodType, setSelectedFoodType] = useState<FoodTypeKey>(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tipo')?.toUpperCase() as FoodTypeKey | undefined;
    return t && FOOD_TYPE_OPTIONS.some((o) => o.key === t) ? t : 'ALL';
  });
  const [selectedCategory, setSelectedCategory] = useState<number | 'ALL'>(() => {
    const params = new URLSearchParams(window.location.search);
    const c = params.get('categoria');
    return c ? Number(c) : 'ALL';
  });
  const [onlyPromotions, setOnlyPromotions] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('promocoes') === '1';
  });
  const [dietaryFilter, setDietaryFilter] = useState<string>('ALL');
  const [maxPrice, setMaxPrice] = useState<string>('ALL');
  const [sort, setSort] = useState<'default' | 'price_asc' | 'price_desc' | 'name'>('default');
  const [customizing, setCustomizing] = useState<Product | null>(null);

  useEffect(() => {
    void apiRequest<MenuPayload>('/menu').then(setMenu);
  }, [lastRealtimeTick]);

  const products = menu?.products ?? [];
  const categories = menu?.categories ?? [];
  const todaySpecial = menu?.todaySpecial ?? null;

  const foodTypeCounts = useMemo(() => {
    const map: Record<FoodTypeKey, number> = {
      ALL: products.length,
      CARNE: 0,
      FRANGO: 0,
      LANCHE: 0,
      SALADA: 0,
      BEBIDA: 0,
      SOBREMESA: 0,
      PEIXE: 0,
      VEGETARIANO: 0,
    };
    for (const opt of FOOD_TYPE_OPTIONS) {
      if (opt.key !== 'ALL') {
        map[opt.key] = products.filter((p) => matchesFoodType(p, opt.key)).length;
      }
    }
    return map;
  }, [products]);

  const handleSelectFoodType = (typeKey: FoodTypeKey) => {
    setSelectedFoodType(typeKey);
    if (selectedCategory !== 'ALL') {
      const hasOverlap = products.some(
        (p) => p.categoryId === selectedCategory && matchesFoodType(p, typeKey)
      );
      if (!hasOverlap) setSelectedCategory('ALL');
    }
  };

  const handleSelectCategory = (catId: number | 'ALL') => {
    setSelectedCategory(catId);
    if (catId !== 'ALL' && selectedFoodType !== 'ALL') {
      const hasOverlap = products.some(
        (p) => p.categoryId === catId && matchesFoodType(p, selectedFoodType)
      );
      if (!hasOverlap) setSelectedFoodType('ALL');
    }
  };

  const resetAllFilters = () => {
    setSelectedFoodType('ALL');
    setSelectedCategory('ALL');
    setOnlyPromotions(false);
    setDietaryFilter('ALL');
    setMaxPrice('ALL');
    setSearch('');
    setSort('default');
  };

  const hasActiveFilter =
    selectedFoodType !== 'ALL' ||
    selectedCategory !== 'ALL' ||
    onlyPromotions ||
    dietaryFilter !== 'ALL' ||
    maxPrice !== 'ALL' ||
    search.trim().length > 0 ||
    sort !== 'default';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const ceiling = maxPrice === 'ALL' ? null : Number(maxPrice);
    const list = products.filter((p) => {
      if (selectedFoodType !== 'ALL' && !matchesFoodType(p, selectedFoodType)) return false;
      if (selectedCategory !== 'ALL' && p.categoryId !== selectedCategory) return false;
      if (onlyPromotions && !p.activePromotion && !p.isDailySpecial) return false;
      if (dietaryFilter === 'SEM_LACTOSE') {
        if ((p.allergens || '').toLowerCase().includes('lactose')) return false;
      } else if (dietaryFilter !== 'ALL') {
        if (!(p.dietaryTags || []).some((t) => t.toLowerCase() === dietaryFilter.toLowerCase())) return false;
      }
      if (ceiling !== null && (p.effectivePrice ?? p.price) > ceiling) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.description.toLowerCase().includes(q) &&
        !(p.ingredientsSummary || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (sort === 'price_asc') return [...list].sort((a, b) => a.effectivePrice - b.effectivePrice);
    if (sort === 'price_desc') return [...list].sort((a, b) => b.effectivePrice - a.effectivePrice);
    if (sort === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return list;
  }, [products, search, selectedFoodType, selectedCategory, onlyPromotions, dietaryFilter, maxPrice, sort]);

  const promoItems = useMemo(
    () => products.filter((p) => p.isAvailable && (p.activePromotion || p.isDailySpecial)),
    [products]
  );

  const activeFoodMeta = FOOD_TYPE_OPTIONS.find((f) => f.key === selectedFoodType);
  const activeCatMeta = categories.find((c) => c.id === selectedCategory);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#79364F]">Cardápio Completo</h1>
          <p className="text-sm text-[#6A6368]">
            Selecione o tipo de comida na barra lateral e personalize ingredientes conforme sua preferência.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[#6A6368] absolute left-3 top-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar prato ou ingrediente..."
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] bg-white pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={dietaryFilter}
            onChange={(e) => setDietaryFilter(e.target.value)}
            aria-label="Filtrar preferência alimentar"
            className="min-h-[42px] rounded-xl border border-[#EBDCDC] bg-white px-3 text-xs font-medium text-[#343238]"
          >
            <option value="ALL">Todas preferências</option>
            <option value="Vegetariano">Vegetariano</option>
            <option value="Sem Glúten">Sem Glúten</option>
            <option value="SEM_LACTOSE">Sem Lactose</option>
            <option value="Leve">Refeições Leves</option>
            <option value="Proteico">Rico em Proteínas</option>
          </select>
          <select
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            aria-label="Faixa de preço"
            className="min-h-[42px] rounded-xl border border-[#EBDCDC] bg-white px-3 text-xs font-medium text-[#343238]"
          >
            <option value="ALL">Qualquer preço</option>
            <option value="15">Até R$ 15,00</option>
            <option value="25">Até R$ 25,00</option>
            <option value="30">Até R$ 30,00</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            aria-label="Ordenar por"
            className="min-h-[42px] rounded-xl border border-[#EBDCDC] bg-white px-3 text-xs font-medium text-[#343238]"
          >
            <option value="default">Ordenação por categoria</option>
            <option value="price_asc">Menor preço</option>
            <option value="price_desc">Maior preço</option>
            <option value="name">Nome (A–Z)</option>
          </select>
          <button
            type="button"
            onClick={() => setOnlyPromotions((v) => !v)}
            className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              onlyPromotions
                ? 'bg-[#79364F] border-[#79364F] text-white'
                : 'bg-white border-[#EBDCDC] text-[#79364F] hover:bg-[#FFF7F7]'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Ofertas</span>
          </button>
        </div>
      </div>

      {/* Mobile Compact Food Type & Category Selector */}
      <div className="md:hidden space-y-2.5">
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#79364F] mb-2">
            Tipos de Comida
          </p>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {FOOD_TYPE_OPTIONS.map((ft) => {
              const Icon = ft.icon;
              const active = selectedFoodType === ft.key;
              return (
                <button
                  key={ft.key}
                  type="button"
                  onClick={() => handleSelectFoodType(ft.key)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors ${
                    active
                      ? 'bg-[#79364F] border-[#79364F] text-white'
                      : 'bg-[#FFF7F7] border-[#EBDCDC] text-[#343238]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{ft.label}</span>
                  <span className={`text-[10px] tabular-nums ${active ? 'text-white/80' : 'text-[#6A6368]'}`}>
                    ({foodTypeCounts[ft.key]})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => handleSelectCategory('ALL')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedCategory === 'ALL'
                ? 'bg-[#39877F] text-white'
                : 'bg-white border border-[#EBDCDC] text-[#343238]'
            }`}
          >
            Todas categorias
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-[#39877F] text-white'
                  : 'bg-white border border-[#EBDCDC] text-[#343238]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Lateral Selection Sidebar (Desktop/Tablet) + Menu Content */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <aside
          aria-label="Seleção lateral de tipos de comida"
          className="hidden md:block md:col-span-4 lg:col-span-3 md:sticky md:top-20 rounded-2xl bg-white border border-[#EBDCDC] p-4 space-y-5"
        >
          <div>
            <div className="flex items-center justify-between mb-2.5 px-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#79364F]">Tipos de Comida</h2>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-[11px] font-semibold text-[#C96D83] hover:underline"
                >
                  Limpar
                </button>
              )}
            </div>
            <div className="space-y-1">
              {FOOD_TYPE_OPTIONS.map((ft) => {
                const Icon = ft.icon;
                const active = selectedFoodType === ft.key;
                const count = foodTypeCounts[ft.key];
                return (
                  <button
                    key={ft.key}
                    type="button"
                    onClick={() => handleSelectFoodType(ft.key)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#79364F] text-white shadow-xs'
                        : 'text-[#343238] hover:bg-[#FFF7F7] hover:text-[#79364F]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{ft.label}</span>
                    </span>
                    <span
                      className={`text-[11px] font-mono-tabular px-1.5 py-0.5 rounded ${
                        active ? 'bg-white/20 text-white' : 'bg-[#FFF7F7] text-[#6A6368]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-[#F5F2F1]">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#79364F] mb-2.5 px-1">Categorias</h2>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => handleSelectCategory('ALL')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-medium transition-colors ${
                  selectedCategory === 'ALL'
                    ? 'bg-[#EAF4F3] text-[#286660] font-semibold'
                    : 'text-[#544D52] hover:bg-[#FFF7F7]'
                }`}
              >
                <span className="truncate">Todas as categorias</span>
              </button>
              {categories.map((cat) => {
                const active = selectedCategory === cat.id;
                const catCount = products.filter((p) => p.categoryId === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#EAF4F3] text-[#286660] font-semibold'
                        : 'text-[#544D52] hover:bg-[#FFF7F7]'
                    }`}
                  >
                    <span className="truncate">{cat.name}</span>
                    <span className="text-[11px] font-mono-tabular text-[#6A6368]">{catCount}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <div className="md:col-span-8 lg:col-span-9 space-y-6 min-w-0">
          {/* Active Food Type / Category Header */}
          {hasActiveFilter && (
            <div className="rounded-2xl bg-white border border-[#EBDCDC] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#79364F]">
                  {selectedFoodType !== 'ALL' && activeFoodMeta ? activeFoodMeta.label : ''}
                  {selectedFoodType !== 'ALL' && activeCatMeta ? ' · ' : ''}
                  {activeCatMeta ? activeCatMeta.name : ''}
                  {selectedFoodType === 'ALL' && !activeCatMeta ? 'Resultados filtrados' : ''}
                </p>
                <p className="text-xs text-[#6A6368]">
                  {selectedFoodType !== 'ALL' && activeFoodMeta
                    ? `${activeFoodMeta.description} · `
                    : ''}
                  {filtered.length} opção(ões) encontrada(s)
                </p>
              </div>
              <button
                type="button"
                onClick={resetAllFilters}
                className="min-h-[34px] px-3 rounded-lg border border-[#EBDCDC] text-xs font-semibold text-[#79364F] hover:bg-[#FFF7F7]"
              >
                Mostrar tudo
              </button>
            </div>
          )}

          {/* Prato Especial do Dia Banner when showing full menu */}
          {!hasActiveFilter && todaySpecial && todaySpecial.product && todaySpecial.product.isAvailable && (
            <section className="rounded-2xl bg-white border border-[#E98F9A] p-5 flex flex-col lg:flex-row items-center gap-5">
              <img
                src={
                  todaySpecial.customImageUrl ||
                  todaySpecial.product.imageUrl ||
                  '/src/assets/images/meal_prato_feito_1797187100902.jpg'
                }
                alt={todaySpecial.product.name}
                className="w-full lg:w-52 h-40 object-cover rounded-xl border border-[#EBDCDC] shrink-0"
                referrerPolicy="no-referrer"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-[#39877F] uppercase tracking-wide">
                  Prato Especial da Semana · {todaySpecial.dayName}
                </p>
                <h2 className="text-lg font-bold text-[#79364F] mt-0.5">
                  {todaySpecial.title || todaySpecial.product.name}
                </h2>
                <p className="text-xs text-[#6A6368] mt-1 leading-relaxed">
                  {todaySpecial.customDescription || todaySpecial.product.description}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {todaySpecial.product.effectivePrice < todaySpecial.product.price && (
                    <span className="text-xs text-[#9A9096] line-through tabular-nums">
                      {formatCurrencyBRL(todaySpecial.product.price)}
                    </span>
                  )}
                  <span className="text-xl font-bold text-[#39877F] tabular-nums">
                    {formatCurrencyBRL(todaySpecial.product.effectivePrice)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomizing(todaySpecial.product!)}
                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#79364F] hover:bg-[#C96D83] text-white text-xs font-semibold"
                  >
                    Personalizar Especial
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Promoções e Ofertas section on full menu */}
          {!hasActiveFilter && promoItems.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#79364F] flex items-center gap-2">
                  <Tag className="w-4 h-4 text-[#C96D83]" />
                  <span>Promoções e Ofertas Ativas</span>
                </h2>
                <span className="text-xs text-[#6A6368]">{promoItems.length} item(ns) em oferta</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {promoItems.map((prod) => (
                  <MenuDishCard key={`promo-${prod.id}`} product={prod} onSelect={setCustomizing} />
                ))}
              </div>
            </section>
          )}

          {/* Filtered grid OR organized by category */}
          {filtered.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#EBDCDC] p-10 text-center">
              <p className="text-sm font-semibold text-[#343238]">Nenhum prato encontrado para os filtros aplicados.</p>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="mt-3 text-xs font-semibold text-[#79364F] underline"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : hasActiveFilter ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {filtered.map((prod) => (
                <MenuDishCard key={prod.id} product={prod} onSelect={setCustomizing} />
              ))}
            </div>
          ) : (
            <div className="space-y-10">
              {categories.map((cat) => {
                const catItems = filtered.filter((p) => p.categoryId === cat.id);
                if (catItems.length === 0) return null;
                return (
                  <section key={cat.id} className="space-y-3">
                    <div className="border-b border-[#EBDCDC] pb-2 flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-[#79364F]">{cat.name}</h2>
                        {cat.description && <p className="text-xs text-[#6A6368]">{cat.description}</p>}
                      </div>
                      <span className="text-xs text-[#6A6368] tabular-nums">{catItems.length} opções</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                      {catItems.map((prod) => (
                        <MenuDishCard key={prod.id} product={prod} onSelect={setCustomizing} />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ProductCustomizeModal product={customizing} onClose={() => setCustomizing(null)} />
    </div>
  );
};

export const ClientOrdersPage: React.FC<{ mode: 'active' | 'history' | 'receipts' }> = ({ mode }) => {
  const { lastRealtimeTick } = useAuth();
  const { showToast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedReceipt, setSelectedReceipt] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    try {
      const data = await apiRequest<Order[]>('/orders/history');
      setOrders(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders, lastRealtimeTick]);

  const filtered = useMemo(() => {
    if (mode === 'active') {
      return orders.filter((o) =>
        ['AGUARDANDO_PAGAMENTO', 'AGUARDANDO_PREPARO', 'EM_PREPARO', 'PRONTO_PARA_RETIRADA'].includes(o.status)
      );
    }
    if (mode === 'receipts') {
      return orders.filter((o) => o.payment && o.payment.status !== 'PENDENTE');
    }
    return orders;
  }, [orders, mode]);

  const handleConfirmPendingPayment = async (order: Order) => {
    if (!order.payment) return;
    try {
      await apiRequest(`/payments/${order.payment.id}/confirm`, { method: 'POST' });
      showToast(`Pagamento do pedido #${order.publicOrderNumber} confirmado!`, 'success');
      void loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao confirmar pagamento.', 'error');
    }
  };

  const handleCancelOrder = async (order: Order) => {
    try {
      await apiRequest(`/orders/${order.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelado pelo cliente antes do preparo' }),
      });
      showToast(`Pedido #${order.publicOrderNumber} cancelado`, 'info');
      void loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Não foi possível cancelar.', 'error');
    }
  };

  const title =
    mode === 'active'
      ? 'Meus Pedidos em Andamento'
      : mode === 'receipts'
        ? 'Comprovantes de Pagamento'
        : 'Histórico Completo de Pedidos';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F]">{title}</h1>
        <p className="text-sm text-[#6A6368]">
          {mode === 'active'
            ? 'Acompanhe o preparo em tempo real e utilize seu código de retirada no balcão.'
            : 'Consulte valores praticados, promoções aplicadas, personalizações e comprovantes.'}
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-white border border-[#EBDCDC] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-10 text-center">
          <p className="text-sm font-medium text-[#343238]">Nenhum registro encontrado nesta seção.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((o) => {
            const canCancel = o.status === 'AGUARDANDO_PAGAMENTO' || o.status === 'AGUARDANDO_PREPARO';
            return (
              <div key={o.id} className="rounded-2xl bg-white border border-[#EBDCDC] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-lg font-bold font-mono-tabular text-[#79364F]">
                        Pedido #{o.publicOrderNumber}
                      </span>
                      <OrderStatusBadge status={o.status} />
                      {o.payment && <PaymentStatusBadge status={o.payment.status} />}
                    </div>
                    <p className="text-xs text-[#6A6368] mt-1 tabular-nums">
                      {new Date(o.createdAt.replace(' ', 'T') + 'Z').toLocaleString('pt-BR')} · Código de retirada:{' '}
                      <strong className="font-mono-tabular text-[#39877F]">{o.pickupCode}</strong>
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-lg font-bold text-[#79364F] tabular-nums">
                      {formatCurrencyBRL(o.totalAmount)}
                    </p>
                    <p className="text-xs text-[#6A6368]">{o.payment?.method}</p>
                  </div>
                </div>

                {/* Progress Stepper for Active Orders */}
                {mode === 'active' && o.status !== 'CANCELADO' && (
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {[
                      { key: 'AGUARDANDO_PAGAMENTO', label: 'Pagamento' },
                      { key: 'AGUARDANDO_PREPARO', label: 'Na Fila' },
                      { key: 'EM_PREPARO', label: 'Em Preparo' },
                      { key: 'PRONTO_PARA_RETIRADA', label: 'Pronto' },
                    ].map((st, idx) => {
                      const orderSteps = [
                        'AGUARDANDO_PAGAMENTO',
                        'AGUARDANDO_PREPARO',
                        'EM_PREPARO',
                        'PRONTO_PARA_RETIRADA',
                        'ENTREGUE',
                      ];
                      const currentIdx = orderSteps.indexOf(o.status);
                      const active = currentIdx >= idx;
                      return (
                        <div key={st.key} className="space-y-1">
                          <div className={`h-1.5 rounded-full ${active ? 'bg-[#39877F]' : 'bg-[#F5F2F1]'}`} />
                          <p className={`text-[11px] font-medium ${active ? 'text-[#39877F]' : 'text-[#6A6368]'}`}>
                            {st.label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="border-t border-[#F5F2F1] pt-3 space-y-2">
                  {o.items.map((it) => (
                    <div key={it.id} className="flex items-start justify-between gap-3 text-xs">
                      <div className="text-[#343238]">
                        <strong className="tabular-nums">{it.quantity}x</strong> {it.productName}
                        {it.appliedPromotionLabel && (
                          <span className="ml-2 text-[10px] font-semibold text-[#39877F]">
                            ({it.appliedPromotionLabel})
                          </span>
                        )}
                        {it.customizations.length > 0 && (
                          <p className="text-[11px] text-[#6A6368] mt-0.5">
                            {it.customizations
                              .map((c) =>
                                c.replacesIngredientName
                                  ? `${c.optionName} (substitui ${c.replacesIngredientName})`
                                  : c.optionName
                              )
                              .join(' · ')}
                          </p>
                        )}
                        {it.notes && <p className="text-[11px] text-[#79364F]">Obs: {it.notes}</p>}
                      </div>
                      <div className="text-right shrink-0">
                        {(it.discountAmount ?? 0) > 0 && it.originalUnitPrice && (
                          <span className="text-[10px] text-[#9A9096] line-through tabular-nums block">
                            {formatCurrencyBRL(it.originalUnitPrice * it.quantity)}
                          </span>
                        )}
                        <span className="font-medium tabular-nums text-[#343238]">
                          {formatCurrencyBRL(it.totalPrice)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  {o.status === 'AGUARDANDO_PAGAMENTO' && o.payment && (
                    <button
                      type="button"
                      onClick={() => void handleConfirmPendingPayment(o)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#39877F] text-white text-xs font-semibold"
                    >
                      Confirmar Pagamento Demo
                    </button>
                  )}
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => void handleCancelOrder(o)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#C85B61]/50 text-[#C85B61] text-xs font-semibold hover:bg-[#FAECEE]"
                    >
                      Cancelar Pedido
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedReceipt(o)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#EBDCDC] text-[#79364F] text-xs font-semibold hover:bg-[#FFF7F7]"
                  >
                    Ver Comprovante
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Receipt Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#EBDCDC] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EBDCDC] pb-3">
              <div>
                <p className="text-xs text-[#6A6368]">Comprovante de Consumo · CantinaTech</p>
                <h3 className="text-lg font-bold text-[#79364F] font-mono-tabular">
                  Pedido #{selectedReceipt.publicOrderNumber}
                </h3>
              </div>
              <button type="button" onClick={() => setSelectedReceipt(null)} className="p-1 text-[#6A6368]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs space-y-1 text-[#6A6368]">
              <p>
                Transação:{' '}
                <span className="font-mono-tabular text-[#343238]">
                  {selectedReceipt.payment?.transactionCode || '—'}
                </span>
              </p>
              <p>
                Método: <span className="text-[#343238]">{selectedReceipt.payment?.method}</span> ·{' '}
                {selectedReceipt.payment?.status}
              </p>
              <p>
                Código de retirada:{' '}
                <strong className="font-mono-tabular text-[#39877F]">{selectedReceipt.pickupCode}</strong>
              </p>
            </div>

            <div className="border-y border-dashed border-[#EBDCDC] py-3 space-y-2">
              {selectedReceipt.items.map((it) => (
                <div key={it.id} className="text-xs space-y-0.5">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#343238]">
                      {it.quantity}x {it.productName}
                    </span>
                    <span className="font-mono-tabular">{formatCurrencyBRL(it.totalPrice)}</span>
                  </div>
                  {it.customizations.length > 0 && (
                    <p className="text-[11px] text-[#6A6368]">
                      {it.customizations.map((c) => c.optionName).join(' · ')}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-between items-center text-sm font-bold text-[#79364F]">
              <span>Total Pago</span>
              <span className="tabular-nums">{formatCurrencyBRL(selectedReceipt.totalAmount)}</span>
            </div>

            <div className="flex gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 min-h-[42px] rounded-xl border border-[#EBDCDC] text-xs font-semibold text-[#79364F] inline-flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="flex-1 min-h-[42px] rounded-xl bg-[#79364F] text-white text-xs font-semibold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ClientSupportPage: React.FC = () => {
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderId, setOrderId] = useState<string>('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  const load = useCallback(async () => {
    const [t, o] = await Promise.all([
      apiRequest<SupportTicket[]>('/support/tickets'),
      apiRequest<Order[]>('/orders/history'),
    ]);
    setTickets(t);
    setOrders(o);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      queueOfflineSupportDraft({ subject, description, orderId: orderId ? Number(orderId) : null });
      showToast('Sem conexão: solicitação salva localmente para envio posterior.', 'warning');
      setSubject('');
      setDescription('');
      return;
    }
    try {
      await apiRequest('/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          orderId: orderId ? Number(orderId) : null,
          subject,
          description,
        }),
      });
      showToast('Solicitação enviada à equipe da cantina!', 'success');
      setSubject('');
      setDescription('');
      setOrderId('');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao abrir suporte.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 rounded-2xl bg-white border border-[#EBDCDC] p-6">
        <h1 className="text-xl font-bold text-[#79364F] flex items-center gap-2">
          <HelpCircle className="w-5 h-5" />
          <span>Suporte ao Consumidor</span>
        </h1>
        <p className="text-xs text-[#6A6368] mt-1">
          Relate dúvidas ou problemas com algum pedido para atendimento rápido.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Pedido relacionado (opcional)</label>
            <select
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
            >
              <option value="">Nenhum pedido específico</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  Pedido #{o.publicOrderNumber} ({formatCurrencyBRL(o.totalAmount)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Assunto *</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ex: Item trocado, dúvida no comprovante..."
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Descrição detalhada *</label>
            <textarea
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-[#EBDCDC] p-3 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-[#79364F] hover:bg-[#C96D83] text-white text-sm font-semibold"
          >
            Enviar Solicitação
          </button>
        </form>
      </div>

      <div className="lg:col-span-7 rounded-2xl bg-white border border-[#EBDCDC] p-6">
        <h2 className="text-base font-bold text-[#79364F] mb-4">Minhas Solicitações</h2>
        {tickets.length === 0 ? (
          <p className="text-sm text-[#6A6368]">Você ainda não abriu solicitações de suporte.</p>
        ) : (
          <div className="space-y-3">
            {tickets.map((t) => (
              <div key={t.id} className="p-4 rounded-xl border border-[#EBDCDC] bg-[#FFF7F7]/40">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#343238]">{t.subject}</h3>
                  <span className="text-xs font-semibold text-[#39877F]">{t.status}</span>
                </div>
                {t.publicOrderNumber && (
                  <p className="text-xs text-[#79364F] font-mono-tabular mt-0.5">
                    Referente ao Pedido #{t.publicOrderNumber}
                  </p>
                )}
                <p className="text-xs text-[#6A6368] mt-1.5">{t.description}</p>
                {t.resolutionNotes && (
                  <p className="text-xs text-[#356444] mt-2 pt-2 border-t border-[#EBDCDC]">
                    <strong>Resposta:</strong> {t.resolutionNotes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const ProfilePage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [name, setName] = useState(user?.name || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name, department, phone }),
      });
      await refreshUser();
      showToast('Dados do perfil atualizados!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar perfil.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLgpdExport = async () => {
    const data = await apiRequest<unknown>('/auth/lgpd-export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meus-dados-cantinatech.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Cópia dos seus dados pessoais exportada (LGPD).', 'success');
  };

  const handleLgpdDeletion = async () => {
    const res = await apiRequest<{ message: string }>('/auth/lgpd-deletion-request', { method: 'POST' });
    showToast('Solicitação registrada', 'info', res.message);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F]">Meu Perfil e Privacidade (LGPD)</h1>
        <p className="text-sm text-[#6A6368]">Gerencie suas informações pessoais e direitos de transparência.</p>
      </div>

      <form onSubmit={handleSave} className="rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Nome completo</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Perfil de acesso</label>
            <input
              type="text"
              disabled
              value={ROLE_LABELS[user.role]}
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] bg-[#F5F2F1] px-3 text-sm text-[#6A6368]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">E-mail</label>
            <input
              type="text"
              disabled
              value={user.email}
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] bg-[#F5F2F1] px-3 text-sm text-[#6A6368]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Telefone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#343238] mb-1">Setor</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          {user.cpf && (
            <div>
              <label className="block text-xs font-semibold text-[#343238] mb-1">CPF cadastrado</label>
              <input
                type="text"
                disabled
                value={maskCPF(user.cpf)}
                title={formatCPF(user.cpf)}
                className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] bg-[#F5F2F1] px-3 text-sm font-mono-tabular text-[#6A6368]"
              />
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[42px] px-5 py-2 rounded-xl bg-[#79364F] text-white text-sm font-semibold hover:bg-[#C96D83]"
        >
          {saving ? 'Salvando...' : 'Salvar Alterações'}
        </button>
      </form>

      <div className="rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#39877F]">
          <CheckCircle2 className="w-4 h-4" />
          <span>Transparência e Direitos LGPD</span>
        </div>
        <p className="text-xs text-[#6A6368] leading-relaxed">
          Seus dados são utilizados exclusivamente para processamento de pedidos, emissão de comprovantes e controle de
          acesso. Consentimento registrado em:{' '}
          <span className="font-mono-tabular">{user.lgpdConsentAt || 'Cadastro inicial'}</span>.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => void handleLgpdExport()}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#39877F]/50 bg-[#EAF4F3] text-[#286660] text-xs font-semibold inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Baixar Meus Dados (JSON)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLgpdDeletion()}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#C85B61]/50 text-[#C85B61] text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#FAECEE]"
          >
            <Trash2 className="w-4 h-4" />
            <span>Solicitar Exclusão de Dados</span>
          </button>
        </div>
      </div>
    </div>
  );
};
