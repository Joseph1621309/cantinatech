import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Layers,
  PauseCircle,
  PlayCircle,
  Plus,
  Sliders,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { formatCurrencyBRL } from '../../shared/constants.ts';
import { DISH_GALLERY } from '../../shared/menuImages.ts';
import type {
  Category,
  CustomizationGroupType,
  Ingredient,
  Product,
  Supplier,
} from '../../shared/types.ts';
import { ProductVisual } from '../components/ProductVisual.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

const DIETARY_TAG_PRESETS = ['Vegetariano', 'Sem Glúten', 'Leve', 'Proteico', 'Clássico', 'Caseiro'];

const GROUP_TYPE_LABELS: Record<CustomizationGroupType, string> = {
  TAMANHO: 'Tamanho',
  ACOMPANHAMENTO: 'Acompanhamento',
  SUBSTITUICAO: 'Substituição',
  REMOCAO: 'Remoção de ingrediente',
  ADICIONAL: 'Adicional pago',
  MOLHO: 'Molho / Tempero',
};

interface EditableOptionRow {
  name: string;
  optionType: 'REMOVER' | 'ADICIONAR' | 'ESCOLHA';
  priceDelta: number;
  ingredientId: number | null;
  replacesIngredientName: string;
  isDefault: boolean;
  isAvailable: boolean;
}

interface EditableGroupRow {
  name: string;
  groupType: CustomizationGroupType;
  selectionMode: 'SINGLE' | 'MULTIPLE';
  minSelections: number;
  maxSelections: number;
  options: EditableOptionRow[];
}

export const ManagerProductsPage: React.FC = () => {
  const { showToast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [editing, setEditing] = useState<Product | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('22.00');
  const [unitCost, setUnitCost] = useState('7.00');
  const [prepTimeMinutes, setPrepTimeMinutes] = useState('15');
  const [imageUrl, setImageUrl] = useState(DISH_GALLERY[0].url);
  const [ingredientsSummary, setIngredientsSummary] = useState('');
  const [allergens, setAllergens] = useState('');
  const [dietaryTags, setDietaryTags] = useState<string[]>([]);
  const [allowCustomization, setAllowCustomization] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [bomRows, setBomRows] = useState<Array<{ ingredientId: number; quantityRequired: number }>>([]);
  const [customGroups, setCustomGroups] = useState<EditableGroupRow[]>([]);

  const load = useCallback(async () => {
    const [p, c, i] = await Promise.all([
      apiRequest<Product[]>('/products?includeInactive=true'),
      apiRequest<Category[]>('/categories?includeInactive=true'),
      apiRequest<Ingredient[]>('/inventory'),
    ]);
    setProducts(p);
    setCategories(c);
    setIngredients(i);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setIsCreating(true);
    setName('');
    setDescription('');
    setCategoryId(categories[0] ? String(categories[0].id) : '');
    setPrice('22.00');
    setUnitCost('7.00');
    setPrepTimeMinutes('15');
    setImageUrl(DISH_GALLERY[0].url);
    setIngredientsSummary('');
    setAllergens('');
    setDietaryTags([]);
    setAllowCustomization(true);
    setIsFeatured(false);
    setBomRows([]);
    setCustomGroups([]);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setIsCreating(true);
    setName(p.name);
    setDescription(p.description);
    setCategoryId(String(p.categoryId));
    setPrice(String(p.price));
    setUnitCost(String(p.unitCost));
    setPrepTimeMinutes(String(p.prepTimeMinutes));
    setImageUrl(p.imageUrl || '');
    setIngredientsSummary(p.ingredientsSummary || '');
    setAllergens(p.allergens || '');
    setDietaryTags(p.dietaryTags || []);
    setAllowCustomization(p.allowCustomization !== false);
    setIsFeatured(p.isFeatured);
    setBomRows((p.bom || []).map((b) => ({ ingredientId: b.ingredientId, quantityRequired: b.quantityRequired })));
    setCustomGroups(
      (p.customizationGroups || []).map((g) => ({
        name: g.name,
        groupType: g.groupType,
        selectionMode: g.selectionMode,
        minSelections: g.minSelections,
        maxSelections: g.maxSelections,
        options: (g.options || []).map((o) => ({
          name: o.name,
          optionType: o.optionType,
          priceDelta: o.priceDelta,
          ingredientId: o.ingredientId ?? null,
          replacesIngredientName: o.replacesIngredientName || '',
          isDefault: Boolean(o.isDefault),
          isAvailable: o.isAvailable !== false,
        })),
      }))
    );
  };

  const toggleDietaryTag = (tag: string) => {
    setDietaryTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const addCustomizationGroup = () => {
    setCustomGroups((prev) => [
      ...prev,
      {
        name: 'Acompanhamentos',
        groupType: 'ACOMPANHAMENTO',
        selectionMode: 'SINGLE',
        minSelections: 0,
        maxSelections: 1,
        options: [
          {
            name: 'Arroz e feijão tradicional',
            optionType: 'ESCOLHA',
            priceDelta: 0,
            ingredientId: null,
            replacesIngredientName: '',
            isDefault: true,
            isAvailable: true,
          },
        ],
      },
    ]);
  };

  const addOptionToGroup = (groupIndex: number) => {
    setCustomGroups((prev) =>
      prev.map((g, gi) =>
        gi === groupIndex
          ? {
              ...g,
              options: [
                ...g.options,
                {
                  name: '',
                  optionType: g.groupType === 'REMOCAO' ? 'REMOVER' : g.groupType === 'ADICIONAL' ? 'ADICIONAR' : 'ESCOLHA',
                  priceDelta: 0,
                  ingredientId: null,
                  replacesIngredientName: '',
                  isDefault: false,
                  isAvailable: true,
                },
              ],
            }
          : g
      )
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const cleanedGroups = customGroups
        .filter((g) => g.name.trim())
        .map((g, gi) => ({
          name: g.name.trim(),
          groupType: g.groupType,
          selectionMode: g.selectionMode,
          minSelections: Number(g.minSelections) || 0,
          maxSelections: g.selectionMode === 'SINGLE' ? 1 : Math.max(1, Number(g.maxSelections) || 1),
          sortOrder: gi + 1,
          options: g.options
            .filter((o) => o.name.trim())
            .map((o, oi) => ({
              name: o.name.trim(),
              optionType: o.optionType,
              priceDelta: Number(o.priceDelta) || 0,
              ingredientId: o.ingredientId || null,
              replacesIngredientName: o.replacesIngredientName.trim() || null,
              isDefault: o.isDefault,
              isAvailable: o.isAvailable,
              sortOrder: oi + 1,
            })),
        }));

      const payload = {
        name,
        description,
        categoryId: Number(categoryId),
        price: Number(price),
        unitCost: Number(unitCost),
        prepTimeMinutes: Number(prepTimeMinutes),
        imageUrl: imageUrl.trim() || null,
        ingredientsSummary,
        allergens: allergens.trim() || null,
        dietaryTags,
        allowCustomization,
        isFeatured,
        bom: bomRows.filter((b) => b.ingredientId && b.quantityRequired > 0),
        customizationGroups: cleanedGroups,
      };
      if (editing) {
        await apiRequest(`/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('Prato atualizado com sucesso', 'success');
      } else {
        await apiRequest('/products', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Novo prato cadastrado', 'success');
      }
      setIsCreating(false);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar prato.', 'error');
    }
  };

  const handleDeactivateOrDelete = async (p: Product) => {
    try {
      const res = await apiRequest<{ deactivated?: boolean; deleted?: boolean }>(`/products/${p.id}`, {
        method: 'DELETE',
      });
      if (res.deactivated) {
        showToast('Prato desativado', 'info', 'Histórico de vendas preservado por integridade referencial.');
      } else {
        showToast('Prato removido', 'success');
      }
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao remover prato.', 'error');
    }
  };

  const addBomLine = () => {
    if (!ingredients.length) return;
    setBomRows((prev) => [...prev, { ingredientId: ingredients[0].id, quantityRequired: 1 }]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#79364F]">Cardápio, Pratos e Personalizações</h1>
          <p className="text-sm text-[#6A6368]">
            Cadastre refeições, fotos, restrições alimentares, ficha técnica e opções de personalização.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#79364F] hover:bg-[#C96D83] text-white text-xs font-semibold inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Prato / Item</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {products.map((p) => (
          <div
            key={p.id}
            className={`rounded-2xl bg-white border border-[#EBDCDC] overflow-hidden flex flex-col ${
              !p.isActive ? 'opacity-60' : ''
            }`}
          >
            <ProductVisual name={p.name} imageUrl={p.imageUrl} categoryName={p.categoryName} className="h-36" />
            <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs text-[#6A6368]">
                  <span>{p.categoryName}</span>
                  <span className={p.isAvailable ? 'text-[#356444] font-semibold' : 'text-[#C85B61] font-semibold'}>
                    {!p.isActive ? 'Desativado' : p.isAvailable ? 'Disponível' : 'Pausado'}
                  </span>
                </div>
                <h2 className="text-base font-bold text-[#343238] mt-1">{p.name}</h2>
                <p className="text-xs text-[#6A6368] mt-1 line-clamp-2">{p.description}</p>

                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs tabular-nums">
                  <span className="font-bold text-[#79364F]">
                    Venda: {formatCurrencyBRL(p.effectivePrice ?? p.price)}
                    {p.activePromotion && (
                      <span className="ml-1 text-[11px] font-normal line-through text-[#6A6368]">
                        {formatCurrencyBRL(p.price)}
                      </span>
                    )}
                  </span>
                  <span className="text-[#6A6368]">Custo: {formatCurrencyBRL(p.unitCost)}</span>
                </div>

                {p.dietaryTags && p.dietaryTags.length > 0 && (
                  <p className="text-[11px] font-semibold text-[#39877F] mt-1.5">{p.dietaryTags.join(' · ')}</p>
                )}

                {p.allergens && (
                  <p className="text-[11px] text-[#8B6216] mt-1 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>Alergênicos: {p.allergens}</span>
                  </p>
                )}

                {p.customizationGroups && p.customizationGroups.length > 0 && (
                  <p className="text-[11px] text-[#79364F] mt-1">
                    {p.customizationGroups.length} grupo(s) de personalização
                  </p>
                )}

                {p.bom && p.bom.length > 0 && (
                  <p className="text-[11px] text-[#6A6368] mt-1">
                    Ficha técnica: {p.bom.map((b) => `${b.quantityRequired} ${b.unit} ${b.ingredientName}`).join(', ')}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-[#F5F2F1] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#EBDCDC] text-xs font-semibold text-[#79364F] inline-flex items-center gap-1.5 hover:bg-[#FFF7F7]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
                {p.isActive && (
                  <button
                    type="button"
                    onClick={() => void handleDeactivateOrDelete(p)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#C85B61]/40 text-xs font-semibold text-[#C85B61] inline-flex items-center gap-1.5 hover:bg-[#FAECEE]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Desativar</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {isCreating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-3xl rounded-2xl bg-white border border-[#EBDCDC] p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#EBDCDC] pb-3">
              <h2 className="text-lg font-bold text-[#79364F]">
                {editing ? `Editar: ${editing.name}` : 'Cadastrar Novo Prato'}
              </h2>
              <button type="button" onClick={() => setIsCreating(false)} className="p-1 text-[#6A6368]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Nome do Prato / Item *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Categoria *</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Descrição *</label>
              <textarea
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-[#EBDCDC] p-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Preço (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Custo unit. (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Preparo (min)</label>
                <input
                  type="number"
                  min="0"
                  value={prepTimeMinutes}
                  onChange={(e) => setPrepTimeMinutes(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            {/* Image picker */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-9 space-y-2">
                <label className="block text-xs font-semibold">Fotografia do Prato</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={DISH_GALLERY.some((g) => g.url === imageUrl) ? imageUrl : ''}
                    onChange={(e) => {
                      if (e.target.value) setImageUrl(e.target.value);
                    }}
                    className="min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs bg-white"
                  >
                    <option value="">Selecionar foto da galeria...</option>
                    {DISH_GALLERY.map((g) => (
                      <option key={g.url} value={g.url}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Ou caminho/URL da foto"
                    className="min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs"
                  />
                </div>
              </div>
              <div className="sm:col-span-3 h-20 rounded-xl overflow-hidden border border-[#EBDCDC]">
                <ProductVisual name={name || 'Prévia'} imageUrl={imageUrl} className="h-full w-full" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Resumo de Ingredientes</label>
                <input
                  type="text"
                  value={ingredientsSummary}
                  onChange={(e) => setIngredientsSummary(e.target.value)}
                  placeholder="Ex: Arroz branco, feijão carioca, bife acebolado"
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Alergênicos (opcional)</label>
                <input
                  type="text"
                  value={allergens}
                  onChange={(e) => setAllergens(e.target.value)}
                  placeholder="Ex: Glúten, Lactose, Ovo"
                  className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
            </div>

            {/* Dietary tags */}
            <div>
              <label className="block text-xs font-semibold mb-1.5">Perfil / Restrições Alimentares</label>
              <div className="flex flex-wrap gap-2">
                {DIETARY_TAG_PRESETS.map((tag) => {
                  const active = dietaryTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleDietaryTag(tag)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#39877F] border-[#39877F] text-white'
                          : 'bg-white border-[#EBDCDC] text-[#544D52] hover:bg-[#FFF7F7]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 text-xs font-medium text-[#343238]">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="accent-[#79364F]"
                />
                <span>Destacar na página inicial do cliente</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#343238]">
                <input
                  type="checkbox"
                  checked={allowCustomization}
                  onChange={(e) => setAllowCustomization(e.target.checked)}
                  className="accent-[#79364F]"
                />
                <span>Permitir personalização pelo cliente</span>
              </label>
            </div>

            {/* Ficha Técnica (BOM) */}
            <div className="pt-3 border-t border-[#EBDCDC] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#79364F]">Ficha Técnica (Baixa de Estoque)</span>
                <button
                  type="button"
                  onClick={addBomLine}
                  className="text-xs font-semibold text-[#39877F] hover:underline"
                >
                  + Adicionar Insumo
                </button>
              </div>
              {bomRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={row.ingredientId}
                    onChange={(e) =>
                      setBomRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, ingredientId: Number(e.target.value) } : r))
                      )
                    }
                    className="flex-1 min-h-[38px] rounded-lg border border-[#EBDCDC] px-2 text-xs bg-white"
                  >
                    {ingredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name} ({ing.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={row.quantityRequired}
                    onChange={(e) =>
                      setBomRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, quantityRequired: Number(e.target.value) } : r))
                      )
                    }
                    className="w-24 min-h-[38px] rounded-lg border border-[#EBDCDC] px-2 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setBomRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#C85B61]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Personalização Estruturada */}
            {allowCustomization && (
              <div className="pt-3 border-t border-[#EBDCDC] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#79364F] flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Grupos de Personalização Estruturada</span>
                  </span>
                  <button
                    type="button"
                    onClick={addCustomizationGroup}
                    className="text-xs font-semibold text-[#39877F] hover:underline"
                  >
                    + Novo Grupo de Opções
                  </button>
                </div>

                {customGroups.map((group, gi) => (
                  <div key={gi} className="rounded-xl border border-[#EBDCDC] bg-[#FFF7F7]/60 p-3 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={group.name}
                        onChange={(e) =>
                          setCustomGroups((prev) =>
                            prev.map((g, idx) => (idx === gi ? { ...g, name: e.target.value } : g))
                          )
                        }
                        placeholder="Nome do grupo (ex: Acompanhamento)"
                        className="sm:col-span-4 min-h-[36px] rounded-lg border border-[#EBDCDC] bg-white px-2.5 text-xs font-semibold"
                      />
                      <select
                        value={group.groupType}
                        onChange={(e) =>
                          setCustomGroups((prev) =>
                            prev.map((g, idx) =>
                              idx === gi ? { ...g, groupType: e.target.value as CustomizationGroupType } : g
                            )
                          )
                        }
                        className="sm:col-span-3 min-h-[36px] rounded-lg border border-[#EBDCDC] bg-white px-2 text-xs"
                      >
                        {(Object.keys(GROUP_TYPE_LABELS) as CustomizationGroupType[]).map((gt) => (
                          <option key={gt} value={gt}>
                            {GROUP_TYPE_LABELS[gt]}
                          </option>
                        ))}
                      </select>
                      <select
                        value={group.selectionMode}
                        onChange={(e) => {
                          const mode = e.target.value as 'SINGLE' | 'MULTIPLE';
                          setCustomGroups((prev) =>
                            prev.map((g, idx) =>
                              idx === gi
                                ? { ...g, selectionMode: mode, maxSelections: mode === 'SINGLE' ? 1 : Math.max(2, g.maxSelections) }
                                : g
                            )
                          );
                        }}
                        className="sm:col-span-2 min-h-[36px] rounded-lg border border-[#EBDCDC] bg-white px-2 text-xs"
                      >
                        <option value="SINGLE">Única</option>
                        <option value="MULTIPLE">Múltipla</option>
                      </select>
                      <div className="sm:col-span-2 flex items-center gap-1 text-[11px]">
                        <input
                          type="number"
                          min="0"
                          max="10"
                          title="Mínimo"
                          value={group.minSelections}
                          onChange={(e) =>
                            setCustomGroups((prev) =>
                              prev.map((g, idx) => (idx === gi ? { ...g, minSelections: Number(e.target.value) } : g))
                            )
                          }
                          className="w-12 min-h-[36px] rounded-lg border border-[#EBDCDC] bg-white px-1.5 text-center tabular-nums"
                        />
                        <span>a</span>
                        <input
                          type="number"
                          min="1"
                          max="20"
                          title="Máximo"
                          disabled={group.selectionMode === 'SINGLE'}
                          value={group.selectionMode === 'SINGLE' ? 1 : group.maxSelections}
                          onChange={(e) =>
                            setCustomGroups((prev) =>
                              prev.map((g, idx) => (idx === gi ? { ...g, maxSelections: Number(e.target.value) } : g))
                            )
                          }
                          className="w-12 min-h-[36px] rounded-lg border border-[#EBDCDC] bg-white px-1.5 text-center tabular-nums disabled:bg-[#F5F2F1]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setCustomGroups((prev) => prev.filter((_, idx) => idx !== gi))}
                        className="sm:col-span-1 p-1.5 text-[#C85B61] justify-self-end"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-1.5 pl-2 border-l-2 border-[#EBDCDC]">
                      {group.options.map((opt, oi) => (
                        <div key={oi} className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
                          <input
                            type="text"
                            value={opt.name}
                            onChange={(e) =>
                              setCustomGroups((prev) =>
                                prev.map((g, idx) =>
                                  idx === gi
                                    ? {
                                        ...g,
                                        options: g.options.map((o, oIdx) =>
                                          oIdx === oi ? { ...o, name: e.target.value } : o
                                        ),
                                      }
                                    : g
                                )
                              )
                            }
                            placeholder="Nome da opção (ex: Batata rústica)"
                            className="sm:col-span-4 min-h-[34px] rounded-lg border border-[#EBDCDC] bg-white px-2 text-xs"
                          />
                          <select
                            value={opt.optionType}
                            onChange={(e) =>
                              setCustomGroups((prev) =>
                                prev.map((g, idx) =>
                                  idx === gi
                                    ? {
                                        ...g,
                                        options: g.options.map((o, oIdx) =>
                                          oIdx === oi
                                            ? { ...o, optionType: e.target.value as EditableOptionRow['optionType'] }
                                            : o
                                        ),
                                      }
                                    : g
                                )
                              )
                            }
                            className="sm:col-span-2 min-h-[34px] rounded-lg border border-[#EBDCDC] bg-white px-1.5 text-xs"
                          >
                            <option value="ESCOLHA">Escolha</option>
                            <option value="ADICIONAR">Adicional</option>
                            <option value="REMOVER">Remoção</option>
                          </select>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            value={opt.priceDelta}
                            onChange={(e) =>
                              setCustomGroups((prev) =>
                                prev.map((g, idx) =>
                                  idx === gi
                                    ? {
                                        ...g,
                                        options: g.options.map((o, oIdx) =>
                                          oIdx === oi ? { ...o, priceDelta: Number(e.target.value) } : o
                                        ),
                                      }
                                    : g
                                )
                              )
                            }
                            placeholder="R$ +"
                            className="sm:col-span-2 min-h-[34px] rounded-lg border border-[#EBDCDC] bg-white px-2 text-xs tabular-nums"
                          />
                          <select
                            value={opt.ingredientId ?? ''}
                            onChange={(e) =>
                              setCustomGroups((prev) =>
                                prev.map((g, idx) =>
                                  idx === gi
                                    ? {
                                        ...g,
                                        options: g.options.map((o, oIdx) =>
                                          oIdx === oi
                                            ? { ...o, ingredientId: e.target.value ? Number(e.target.value) : null }
                                            : o
                                        ),
                                      }
                                    : g
                                )
                              )
                            }
                            className="sm:col-span-3 min-h-[34px] rounded-lg border border-[#EBDCDC] bg-white px-1.5 text-[11px]"
                          >
                            <option value="">Sem vínculo estoque</option>
                            {ingredients.map((ing) => (
                              <option key={ing.id} value={ing.id}>
                                {ing.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setCustomGroups((prev) =>
                                prev.map((g, idx) =>
                                  idx === gi ? { ...g, options: g.options.filter((_, oIdx) => oIdx !== oi) } : g
                                )
                              )
                            }
                            className="sm:col-span-1 p-1 text-[#C85B61] justify-self-end"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addOptionToGroup(gi)}
                        className="text-[11px] font-semibold text-[#39877F] hover:underline"
                      >
                        + Adicionar Opção
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#EBDCDC]">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#EBDCDC] text-xs font-semibold text-[#6A6368]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-[#79364F] text-white text-xs font-semibold"
              >
                Salvar Prato
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const ManagerCategoriesPage: React.FC = () => {
  const { showToast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const load = useCallback(async () => {
    setCategories(await apiRequest<Category[]>('/categories?includeInactive=true'));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/categories', {
        method: 'POST',
        body: JSON.stringify({ name, description, sortOrder: categories.length + 1 }),
      });
      showToast('Categoria criada!', 'success');
      setName('');
      setDescription('');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao criar categoria.', 'error');
    }
  };

  const toggleActive = async (c: Category) => {
    await apiRequest(`/categories/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    showToast(`Categoria ${c.isActive ? 'desativada' : 'reativada'}`, 'info');
    void load();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={handleCreate} className="lg:col-span-4 rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-4 h-fit">
        <h1 className="text-lg font-bold text-[#79364F] flex items-center gap-2">
          <Layers className="w-5 h-5" />
          <span>Nova Categoria</span>
        </h1>
        <div>
          <label className="block text-xs font-semibold mb-1">Nome *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Refeições, Combos"
            className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Descrição</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full min-h-[42px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
          />
        </div>
        <button type="submit" className="w-full min-h-[42px] rounded-xl bg-[#79364F] text-white text-xs font-semibold">
          Cadastrar Categoria
        </button>
      </form>

      <div className="lg:col-span-8 rounded-2xl bg-white border border-[#EBDCDC] p-6">
        <h2 className="text-base font-bold text-[#79364F] mb-4">Categorias Cadastradas</h2>
        <div className="divide-y divide-[#F5F2F1]">
          {categories.map((c) => (
            <div key={c.id} className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-[#343238]">{c.name}</p>
                <p className="text-xs text-[#6A6368]">{c.description || 'Sem descrição'}</p>
              </div>
              <button
                type="button"
                onClick={() => void toggleActive(c)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  c.isActive
                    ? 'bg-[#EEF5F0] text-[#356444] hover:bg-[#FAECEE] hover:text-[#9E3940]'
                    : 'bg-[#FAECEE] text-[#9E3940]'
                }`}
              >
                {c.isActive ? 'Ativa (Desativar)' : 'Inativa (Reativar)'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ManagerAvailabilityPage: React.FC = () => {
  const { showToast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);

  const load = useCallback(async () => {
    setProducts(await apiRequest<Product[]>('/products'));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (p: Product) => {
    await apiRequest(`/products/${p.id}/availability`, {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable: !p.isAvailable }),
    });
    showToast(`${p.name}: ${!p.isAvailable ? 'Disponível' : 'Pausado'}`, 'info');
    void load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F]">Controle Rápido de Disponibilidade</h1>
        <p className="text-sm text-[#6A6368]">
          Pause ou reative pratos e itens instantaneamente no cardápio conforme o andamento da cozinha.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-[#EBDCDC] divide-y divide-[#F5F2F1]">
        {products.map((p) => (
          <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#343238]">
                {p.name}{' '}
                <span className="text-xs font-normal text-[#6A6368]">· {p.categoryName}</span>
              </p>
              <p className="text-xs text-[#6A6368] mt-0.5 tabular-nums">
                {formatCurrencyBRL(p.effectivePrice ?? p.price)} · Estoque insumos:{' '}
                <strong className={p.stockAvailable ? 'text-[#356444]' : 'text-[#C85B61]'}>
                  {p.stockAvailable ? 'Suficiente' : 'Insuficiente'}
                </strong>
              </p>
            </div>

            <button
              type="button"
              onClick={() => void toggle(p)}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 ${
                p.isAvailable
                  ? 'border border-[#C85B61]/40 text-[#C85B61] hover:bg-[#FAECEE]'
                  : 'bg-[#39877F] text-white'
              }`}
            >
              {p.isAvailable ? (
                <>
                  <PauseCircle className="w-4 h-4" />
                  <span>Pausar Item</span>
                </>
              ) : (
                <>
                  <PlayCircle className="w-4 h-4" />
                  <span>Reativar Item</span>
                </>
              )}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ManagerSuppliersPage: React.FC = () => {
  const { showToast } = useToast();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [name, setName] = useState('');
  const [document, setDocument] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [suppliedItemsNote, setSuppliedItemsNote] = useState('');

  const load = useCallback(async () => {
    setSuppliers(await apiRequest<Supplier[]>('/suppliers'));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = (s: Supplier) => {
    setEditing(s);
    setName(s.name);
    setDocument(s.document);
    setEmail(s.email);
    setPhone(s.phone);
    setAddress(s.address || '');
    setSuppliedItemsNote(s.suppliedItemsNote || '');
  };

  const resetForm = () => {
    setEditing(null);
    setName('');
    setDocument('');
    setEmail('');
    setPhone('');
    setAddress('');
    setSuppliedItemsNote('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { name, document, email, phone, address, suppliedItemsNote };
      if (editing) {
        await apiRequest(`/suppliers/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('Fornecedor atualizado!', 'success');
      } else {
        await apiRequest('/suppliers', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Fornecedor cadastrado!', 'success');
      }
      resetForm();
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar fornecedor.', 'error');
    }
  };

  const toggleStatus = async (s: Supplier) => {
    await apiRequest(`/suppliers/${s.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !s.isActive }),
    });
    showToast(`Fornecedor ${s.isActive ? 'desativado' : 'reativado'}`, 'info');
    void load();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={handleSubmit} className="lg:col-span-5 rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-3 h-fit">
        <h1 className="text-lg font-bold text-[#79364F] flex items-center gap-2">
          <Truck className="w-5 h-5" />
          <span>{editing ? 'Editar Fornecedor' : 'Cadastrar Fornecedor'}</span>
        </h1>
        <div>
          <label className="block text-xs font-semibold mb-1">Razão Social / Nome *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">CNPJ ou CPF *</label>
            <input
              type="text"
              required
              value={document}
              onChange={(e) => setDocument(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Telefone *</label>
            <input
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">E-mail *</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Endereço</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Insumos fornecidos</label>
          <input
            type="text"
            value={suppliedItemsNote}
            onChange={(e) => setSuppliedItemsNote(e.target.value)}
            className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
          />
        </div>
        <div className="flex gap-2 pt-2">
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 min-h-[42px] rounded-xl border border-[#EBDCDC] text-xs font-semibold text-[#6A6368]"
            >
              Cancelar
            </button>
          )}
          <button type="submit" className="flex-1 min-h-[42px] rounded-xl bg-[#79364F] text-white text-xs font-semibold">
            {editing ? 'Atualizar Fornecedor' : 'Salvar Fornecedor'}
          </button>
        </div>
      </form>

      <div className="lg:col-span-7 space-y-3">
        {suppliers.map((s) => (
          <div key={s.id} className="rounded-2xl bg-white border border-[#EBDCDC] p-5 flex flex-wrap justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#343238]">{s.name}</h2>
                <span className={`text-xs font-semibold ${s.isActive ? 'text-[#356444]' : 'text-[#C85B61]'}`}>
                  {s.isActive ? 'Ativo' : 'Inativo'}
                </span>
              </div>
              <p className="text-xs text-[#6A6368] font-mono-tabular">
                {s.document} · {s.phone} · {s.email}
              </p>
              {s.suppliedItemsNote && <p className="text-xs text-[#79364F]">{s.suppliedItemsNote}</p>}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => startEdit(s)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#EBDCDC] text-xs font-semibold text-[#79364F]"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => void toggleStatus(s)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#EBDCDC] text-xs font-semibold text-[#6A6368]"
              >
                {s.isActive ? 'Desativar' : 'Ativar'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
