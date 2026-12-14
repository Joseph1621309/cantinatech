import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  Link2,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { formatCurrencyBRL, ROLE_LABELS } from '../../shared/constants.ts';
import type {
  BusinessSettings,
  Ingredient,
  InventoryMovement,
  OperatingHour,
  Order,
  Supplier,
  User,
  UserRole,
} from '../../shared/types.ts';
import { InventoryAlertBadge, OrderStatusBadge } from '../components/StatusBadge.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { apiRequest } from '../services/api.ts';

export const ManagerInventoryPage: React.FC = () => {
  const { showToast } = useToast();
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [tab, setTab] = useState<'STOCK' | 'MOVEMENTS'>('STOCK');

  // Entry / Exit forms
  const [entryIngId, setEntryIngId] = useState('');
  const [entryQty, setEntryQty] = useState('10');
  const [entryCost, setEntryCost] = useState('');
  const [entrySupplierId, setEntrySupplierId] = useState('');
  const [entryDoc, setEntryDoc] = useState('');

  const [exitIngId, setExitIngId] = useState('');
  const [exitQty, setExitQty] = useState('1');
  const [exitReason, setExitReason] = useState('Consumo operacional');

  const [newIngName, setNewIngName] = useState('');
  const [newIngUnit, setNewIngUnit] = useState('un');
  const [newIngMin, setNewIngMin] = useState('15');
  const [newIngQty, setNewIngQty] = useState('20');
  const [newIngCost, setNewIngCost] = useState('1.50');
  const [newIngAllergen, setNewIngAllergen] = useState(false);
  const [newIngAllergenInfo, setNewIngAllergenInfo] = useState('');

  // Edit & Linked Products Modals
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editCost, setEditCost] = useState('0');
  const [editAllergen, setEditAllergen] = useState(false);
  const [editAllergenInfo, setEditAllergenInfo] = useState('');
  const [linkedModalIng, setLinkedModalIng] = useState<Ingredient | null>(null);
  const [linkedProducts, setLinkedProducts] = useState<Array<{ id: number; name: string; usageType: string }>>([]);

  const load = useCallback(async () => {
    const [ing, mov, sup] = await Promise.all([
      apiRequest<Ingredient[]>('/inventory'),
      apiRequest<InventoryMovement[]>('/inventory/movements'),
      apiRequest<Supplier[]>('/suppliers'),
    ]);
    setIngredients(ing);
    setMovements(mov);
    setSuppliers(sup);
    if (ing.length && !entryIngId) setEntryIngId(String(ing[0].id));
    if (ing.length && !exitIngId) setExitIngId(String(ing[0].id));
    if (sup.length && !entrySupplierId) setEntrySupplierId(String(sup[0].id));
  }, [entryIngId, entrySupplierId, exitIngId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/inventory/entries', {
        method: 'POST',
        body: JSON.stringify({
          ingredientId: Number(entryIngId),
          quantity: Number(entryQty),
          supplierId: entrySupplierId ? Number(entrySupplierId) : null,
          unitCost: entryCost ? Number(entryCost) : undefined,
          referenceDoc: entryDoc,
        }),
      });
      showToast('Entrada de estoque registrada!', 'success');
      setEntryDoc('');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro na entrada de estoque.', 'error');
    }
  };

  const handleExit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/inventory/exits', {
        method: 'POST',
        body: JSON.stringify({
          ingredientId: Number(exitIngId),
          quantity: Number(exitQty),
          reason: exitReason,
        }),
      });
      showToast('Saída de estoque registrada!', 'info');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro na saída de estoque.', 'error');
    }
  };

  const handleMinLevel = async (ing: Ingredient, min: number) => {
    try {
      await apiRequest(`/inventory/${ing.id}/minimum-level`, {
        method: 'PATCH',
        body: JSON.stringify({ minimumQuantity: min }),
      });
      showToast(`Nível mínimo de ${ing.name} atualizado`, 'success');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro.', 'error');
    }
  };

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/inventory', {
        method: 'POST',
        body: JSON.stringify({
          name: newIngName,
          unit: newIngUnit,
          currentQuantity: Number(newIngQty),
          minimumQuantity: Number(newIngMin),
          unitCost: Number(newIngCost) || 0,
          supplierId: entrySupplierId ? Number(entrySupplierId) : null,
          isAllergen: newIngAllergen,
          allergenInfo: newIngAllergen ? newIngAllergenInfo.trim() || null : null,
        }),
      });
      showToast('Insumo cadastrado!', 'success');
      setNewIngName('');
      setNewIngAllergen(false);
      setNewIngAllergenInfo('');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao cadastrar insumo.', 'error');
    }
  };

  const openEditIng = (ing: Ingredient) => {
    setEditingIng(ing);
    setEditName(ing.name);
    setEditUnit(ing.unit);
    setEditCost(String(ing.unitCost));
    setEditAllergen(Boolean(ing.isAllergen));
    setEditAllergenInfo(ing.allergenInfo || '');
  };

  const saveEditIng = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIng) return;
    try {
      await apiRequest(`/inventory/${editingIng.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          unit: editUnit,
          unitCost: Number(editCost),
          isAllergen: editAllergen,
          allergenInfo: editAllergen ? editAllergenInfo.trim() || null : null,
        }),
      });
      showToast('Ingrediente atualizado!', 'success');
      setEditingIng(null);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao atualizar ingrediente.', 'error');
    }
  };

  const toggleIngActive = async (ing: Ingredient) => {
    try {
      const next = ing.isActive === false;
      await apiRequest(`/inventory/${ing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: next }),
      });
      showToast(`${ing.name}: ${next ? 'Reativado' : 'Desativado'}`, 'info');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao alterar status do ingrediente.', 'error');
    }
  };

  const openLinkedProducts = async (ing: Ingredient) => {
    setLinkedModalIng(ing);
    try {
      const res = await apiRequest<Array<{ id: number; name: string; usageType: string }>>(
        `/inventory/${ing.id}/products`
      );
      setLinkedProducts(res);
    } catch {
      setLinkedProducts([]);
    }
  };

  const alertsCount = ingredients.filter((i) => i.alertLevel !== 'NORMAL').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#79364F]">Controle de Estoque e Insumos</h1>
          <p className="text-sm text-[#6A6368]">
            {alertsCount > 0
              ? `${alertsCount} insumo(s) abaixo ou próximo do nível mínimo exigindo atenção.`
              : 'Todos os insumos estão em níveis operacionais normais.'}
          </p>
        </div>

        <div className="flex gap-1 p-1 rounded-xl bg-white border border-[#EBDCDC]">
          <button
            type="button"
            onClick={() => setTab('STOCK')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold ${
              tab === 'STOCK' ? 'bg-[#79364F] text-white' : 'text-[#6A6368]'
            }`}
          >
            Insumos & Níveis
          </button>
          <button
            type="button"
            onClick={() => setTab('MOVEMENTS')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold ${
              tab === 'MOVEMENTS' ? 'bg-[#79364F] text-white' : 'text-[#6A6368]'
            }`}
          >
            Histórico Rastreável ({movements.length})
          </button>
        </div>
      </div>

      {/* Entry & Exit Operations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form onSubmit={handleEntry} className="rounded-2xl bg-white border border-[#EBDCDC] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#39877F] flex items-center gap-2">
            <ArrowUpCircle className="w-4 h-4" />
            <span>Entrada de Estoque</span>
          </h2>
          <select
            value={entryIngId}
            onChange={(e) => setEntryIngId(e.target.value)}
            className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs bg-white"
          >
            {ingredients.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.currentQuantity} {i.unit})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.1"
              min="0.1"
              required
              value={entryQty}
              onChange={(e) => setEntryQty(e.target.value)}
              placeholder="Quantidade"
              className="min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs tabular-nums"
            />
            <input
              type="number"
              step="0.01"
              min="0"
              value={entryCost}
              onChange={(e) => setEntryCost(e.target.value)}
              placeholder="Custo unit. (opc)"
              className="min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs tabular-nums"
            />
          </div>
          <select
            value={entrySupplierId}
            onChange={(e) => setEntrySupplierId(e.target.value)}
            className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs bg-white"
          >
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={entryDoc}
            onChange={(e) => setEntryDoc(e.target.value)}
            placeholder="Nota Fiscal / Documento"
            className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs"
          />
          <button type="submit" className="w-full min-h-[40px] rounded-xl bg-[#39877F] text-white text-xs font-semibold">
            Registrar Entrada
          </button>
        </form>

        <form onSubmit={handleExit} className="rounded-2xl bg-white border border-[#EBDCDC] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#C85B61] flex items-center gap-2">
            <ArrowDownCircle className="w-4 h-4" />
            <span>Saída / Perda / Ajuste</span>
          </h2>
          <select
            value={exitIngId}
            onChange={(e) => setExitIngId(e.target.value)}
            className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs bg-white"
          >
            {ingredients.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.currentQuantity} {i.unit})
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.1"
            min="0.1"
            required
            value={exitQty}
            onChange={(e) => setExitQty(e.target.value)}
            placeholder="Quantidade"
            className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs tabular-nums"
          />
          <select
            value={exitReason}
            onChange={(e) => setExitReason(e.target.value)}
            className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs bg-white"
          >
            <option value="Consumo operacional">Consumo operacional</option>
            <option value="Perda">Perda</option>
            <option value="Desperdício">Desperdício</option>
            <option value="Ajuste de inventário">Ajuste de inventário</option>
          </select>
          <button type="submit" className="w-full min-h-[40px] rounded-xl bg-[#C85B61] text-white text-xs font-semibold">
            Registrar Saída
          </button>
        </form>

        <form onSubmit={handleCreateIngredient} className="rounded-2xl bg-white border border-[#EBDCDC] p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-[#79364F] flex items-center gap-2">
            <Boxes className="w-4 h-4" />
            <span>Cadastrar Novo Insumo</span>
          </h2>
          <input
            type="text"
            required
            value={newIngName}
            onChange={(e) => setNewIngName(e.target.value)}
            placeholder="Nome do insumo (ex: Bacon)"
            className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-xs"
          />
          <div className="grid grid-cols-4 gap-1.5">
            <input
              type="text"
              required
              value={newIngUnit}
              onChange={(e) => setNewIngUnit(e.target.value)}
              placeholder="Un"
              className="min-h-[38px] rounded-xl border border-[#EBDCDC] px-2 text-xs"
            />
            <input
              type="number"
              min="0"
              value={newIngQty}
              onChange={(e) => setNewIngQty(e.target.value)}
              placeholder="Qtd"
              className="min-h-[38px] rounded-xl border border-[#EBDCDC] px-2 text-xs tabular-nums"
            />
            <input
              type="number"
              min="0"
              value={newIngMin}
              onChange={(e) => setNewIngMin(e.target.value)}
              placeholder="Mín"
              className="min-h-[38px] rounded-xl border border-[#EBDCDC] px-2 text-xs tabular-nums"
            />
            <input
              type="number"
              step="0.01"
              min="0"
              value={newIngCost}
              onChange={(e) => setNewIngCost(e.target.value)}
              placeholder="R$"
              className="min-h-[38px] rounded-xl border border-[#EBDCDC] px-2 text-xs tabular-nums"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#343238]">
            <input
              type="checkbox"
              checked={newIngAllergen}
              onChange={(e) => setNewIngAllergen(e.target.checked)}
              className="accent-[#79364F]"
            />
            <span>Ingrediente alergênico</span>
          </label>
          {newIngAllergen && (
            <input
              type="text"
              value={newIngAllergenInfo}
              onChange={(e) => setNewIngAllergenInfo(e.target.value)}
              placeholder="Detalhe (ex: Contém lactose)"
              className="w-full min-h-[36px] rounded-xl border border-[#EBDCDC] px-3 text-xs"
            />
          )}
          <button
            type="submit"
            className="w-full min-h-[40px] rounded-xl bg-[#79364F] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Insumo</span>
          </button>
        </form>
      </div>

      {tab === 'STOCK' ? (
        <div className="rounded-2xl bg-white border border-[#EBDCDC] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#EBDCDC] bg-[#FFF7F7] text-[#79364F]">
                <th className="py-3 px-4 font-semibold">Insumo</th>
                <th className="py-3 px-4 font-semibold">Fornecedor</th>
                <th className="py-3 px-4 font-semibold text-right">Saldo Atual</th>
                <th className="py-3 px-4 font-semibold text-right">Mínimo</th>
                <th className="py-3 px-4 font-semibold text-right">Custo Unit.</th>
                <th className="py-3 px-4 font-semibold">Situação</th>
                <th className="py-3 px-4 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F2F1]">
              {ingredients.map((i) => (
                <tr key={i.id} className={`hover:bg-[#FFF7F7]/50 ${i.isActive === false ? 'opacity-60' : ''}`}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#343238] flex flex-wrap items-center gap-1.5">
                      <span>{i.name}</span>
                      {i.isAllergen && (
                        <span
                          title={i.allergenInfo || 'Alergênico'}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FDF4E3] text-[#8B6216] text-[10px] font-bold"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{i.allergenInfo || 'Alergênico'}</span>
                        </span>
                      )}
                      {i.isActive === false && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FAECEE] text-[#9E3940] text-[10px] font-bold">
                          Inativo
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-[#6A6368]">{i.supplierName || '—'}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#343238]">
                    {i.currentQuantity} {i.unit}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <input
                      type="number"
                      min="0"
                      defaultValue={i.minimumQuantity}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (val !== i.minimumQuantity) void handleMinLevel(i, val);
                      }}
                      className="w-20 text-right rounded border border-[#EBDCDC] px-2 py-1 font-mono-tabular"
                    />
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular">{formatCurrencyBRL(i.unitCost)}</td>
                  <td className="py-3 px-4">
                    <InventoryAlertBadge level={i.alertLevel} />
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => openEditIng(i)}
                      title="Editar ingrediente"
                      className="px-2 py-1 rounded-lg border border-[#EBDCDC] text-[#79364F] hover:bg-[#FFF7F7] inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void openLinkedProducts(i)}
                      title="Pratos vinculados"
                      className="px-2 py-1 rounded-lg border border-[#EBDCDC] text-[#39877F] hover:bg-[#EAF4F3] inline-flex items-center gap-1"
                    >
                      <Link2 className="w-3 h-3" />
                      <span>Pratos</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleIngActive(i)}
                      className="px-2 py-1 rounded-lg border border-[#EBDCDC] text-[#6A6368] hover:bg-[#F5F2F1]"
                    >
                      {i.isActive === false ? 'Reativar' : 'Desativar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {editingIng && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={saveEditIng}
            className="w-full max-w-md rounded-2xl bg-white border border-[#EBDCDC] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#EBDCDC] pb-3">
              <h2 className="text-base font-bold text-[#79364F]">Editar Insumo: {editingIng.name}</h2>
              <button type="button" onClick={() => setEditingIng(null)} className="p-1 text-[#6A6368]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nome *</label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Unidade *</label>
                <input
                  type="text"
                  required
                  value={editUnit}
                  onChange={(e) => setEditUnit(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Custo Unit. (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editCost}
                  onChange={(e) => setEditCost(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-[#343238]">
              <input
                type="checkbox"
                checked={editAllergen}
                onChange={(e) => setEditAllergen(e.target.checked)}
                className="accent-[#79364F]"
              />
              <span>Insumo alergênico</span>
            </label>
            {editAllergen && (
              <div>
                <label className="block text-xs font-semibold mb-1">Informação do Alergênico</label>
                <input
                  type="text"
                  value={editAllergenInfo}
                  onChange={(e) => setEditAllergenInfo(e.target.value)}
                  placeholder="Ex: Contém glúten, Derivado de leite"
                  className="w-full min-h-[38px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingIng(null)}
                className="min-h-[38px] px-4 rounded-xl border border-[#EBDCDC] text-xs font-semibold text-[#6A6368]"
              >
                Cancelar
              </button>
              <button type="submit" className="min-h-[38px] px-5 rounded-xl bg-[#79364F] text-white text-xs font-semibold">
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {linkedModalIng && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#EBDCDC] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EBDCDC] pb-3">
              <h2 className="text-base font-bold text-[#79364F]">Pratos com "{linkedModalIng.name}"</h2>
              <button type="button" onClick={() => setLinkedModalIng(null)} className="p-1 text-[#6A6368]">
                <X className="w-4 h-4" />
              </button>
            </div>
            {linkedProducts.length === 0 ? (
              <p className="text-xs text-[#6A6368]">Nenhum prato utiliza este ingrediente atualmente.</p>
            ) : (
              <ul className="divide-y divide-[#F5F2F1] text-xs">
                {linkedProducts.map((lp) => (
                  <li key={`${lp.id}-${lp.usageType}`} className="py-2.5 flex items-center justify-between">
                    <span className="font-semibold text-[#343238]">{lp.name}</span>
                    <span className="px-2 py-0.5 rounded bg-[#EAF4F3] text-[#286660] text-[11px] font-medium">
                      {lp.usageType}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {tab === 'MOVEMENTS' && (
        <div className="rounded-2xl bg-white border border-[#EBDCDC] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#EBDCDC] bg-[#FFF7F7] text-[#79364F]">
                <th className="py-3 px-4 font-semibold">Data/Hora</th>
                <th className="py-3 px-4 font-semibold">Tipo</th>
                <th className="py-3 px-4 font-semibold">Insumo</th>
                <th className="py-3 px-4 font-semibold text-right">Qtd</th>
                <th className="py-3 px-4 font-semibold text-right">Saldo Anterior → Novo</th>
                <th className="py-3 px-4 font-semibold">Motivo / Doc</th>
                <th className="py-3 px-4 font-semibold">Responsável</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F2F1]">
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="py-3 px-4 font-mono-tabular text-[#6A6368]">
                    {new Date(m.createdAt.replace(' ', 'T') + 'Z').toLocaleString('pt-BR')}
                  </td>
                  <td className="py-3 px-4 font-semibold text-[#79364F]">{m.movementType}</td>
                  <td className="py-3 px-4 font-medium text-[#343238]">{m.ingredientName}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular">
                    {m.quantity} {m.unit}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular text-[#6A6368]">
                    {m.previousQuantity} → <strong className="text-[#343238]">{m.newQuantity}</strong>
                  </td>
                  <td className="py-3 px-4 text-[#6A6368]">
                    {m.reason} {m.referenceDoc ? `(${m.referenceDoc})` : ''}
                  </td>
                  <td className="py-3 px-4 text-[#6A6368]">{m.performedByName || 'Sistema'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const ManagerUsersPage: React.FC = () => {
  const { showToast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [teamToken, setTeamToken] = useState('');

  const load = useCallback(async () => {
    const q = new URLSearchParams();
    if (search) q.set('search', search);
    if (roleFilter) q.set('role', roleFilter);
    const [list, mgrSettings] = await Promise.all([
      apiRequest<User[]>(`/users?${q.toString()}`),
      apiRequest<{ teamAccessToken: string }>('/settings/manager'),
    ]);
    setUsers(list);
    setTeamToken(mgrSettings.teamAccessToken);
  }, [search, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeRole = async (u: User, newRole: UserRole) => {
    try {
      await apiRequest(`/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      });
      showToast(`Perfil de ${u.name} atualizado para ${ROLE_LABELS[newRole]}`, 'success');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operação bloqueada pelas regras RBAC.', 'error');
    }
  };

  const toggleStatus = async (u: User) => {
    try {
      await apiRequest(`/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      showToast(`Conta ${u.isActive ? 'desativada' : 'ativada'}`, 'info');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operação bloqueada.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#79364F] flex items-center gap-2">
            <Users className="w-6 h-6" />
            <span>Gestão de Usuários e Permissões</span>
          </h1>
          <p className="text-sm text-[#6A6368]">
            Gerentes administram clientes e funcionários da cantina (alteração ou criação de Gerentes e Proprietários é
            exclusiva do Proprietário).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/gerente/equipe"
            className="min-h-[40px] px-3.5 rounded-xl bg-[#39877F] hover:bg-[#286660] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Módulo Equipe</span>
          </Link>
          <div className="relative">
            <Search className="w-4 h-4 text-[#6A6368] absolute left-3 top-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome ou e-mail"
              className="min-h-[40px] rounded-xl border border-[#EBDCDC] bg-white pl-9 pr-3 text-xs"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as UserRole | '')}
            className="min-h-[40px] rounded-xl border border-[#EBDCDC] bg-white px-3 text-xs"
          >
            <option value="">Todos os perfis</option>
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {teamToken && (
        <div className="rounded-2xl bg-white border border-[#39877F]/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#EAF4F3] border border-[#39877F]/25 flex items-center justify-center text-[#39877F]">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#79364F]">Token de acesso da equipe — CantinaTech Gestão</p>
              <p className="text-xs text-[#6A6368]">
                Exigido no login administrativo em <code className="font-mono-tabular">/gestao/login</code>.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <code className="px-3 py-1.5 rounded-lg bg-[#EAF4F3] border border-[#39877F]/25 font-mono-tabular text-sm font-bold text-[#286660]">
              {teamToken}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(teamToken);
                showToast('Token da gestão copiado!', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#39877F]/35 text-xs font-semibold text-[#39877F] hover:bg-[#EAF4F3]"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar</span>
            </button>
            <Link
              to="/gerente/configuracoes"
              className="px-3 py-1.5 rounded-lg bg-[#F5F2F1] text-xs font-semibold text-[#343238] hover:bg-[#EBDCDC]/60"
            >
              Alterar
            </Link>
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-white border border-[#EBDCDC] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#EBDCDC] bg-[#FFF7F7] text-[#79364F]">
              <th className="py-3 px-4 font-semibold">Usuário</th>
              <th className="py-3 px-4 font-semibold">E-mail</th>
              <th className="py-3 px-4 font-semibold">Perfil</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F5F2F1]">
            {users.map((u) => {
              const isPrivileged = u.role === 'PROPRIETARIO' || u.role === 'GERENTE';
              return (
                <tr key={u.id}>
                  <td className="py-3 px-4 font-semibold text-[#343238]">{u.name}</td>
                  <td className="py-3 px-4 text-[#6A6368]">{u.email}</td>
                  <td className="py-3 px-4">
                    <select
                      disabled={isPrivileged}
                      value={u.role}
                      onChange={(e) => void changeRole(u, e.target.value as UserRole)}
                      className="rounded-lg border border-[#EBDCDC] px-2 py-1 text-xs bg-white disabled:bg-[#F5F2F1]"
                    >
                      <option value="CLIENTE_INTERNO">{ROLE_LABELS.CLIENTE_INTERNO}</option>
                      <option value="CLIENTE_EXTERNO">{ROLE_LABELS.CLIENTE_EXTERNO}</option>
                      <option value="FUNCIONARIO_CANTINA">{ROLE_LABELS.FUNCIONARIO_CANTINA}</option>
                      {u.role === 'GERENTE' && <option value="GERENTE">{ROLE_LABELS.GERENTE}</option>}
                      {u.role === 'PROPRIETARIO' && <option value="PROPRIETARIO">{ROLE_LABELS.PROPRIETARIO}</option>}
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <span className={u.isActive ? 'text-[#356444] font-semibold' : 'text-[#C85B61] font-semibold'}>
                      {u.isActive ? 'Ativo' : 'Desativado'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {!isPrivileged && (
                      <button
                        type="button"
                        onClick={() => void toggleStatus(u)}
                        className="px-3 py-1 rounded-lg border border-[#EBDCDC] text-xs font-semibold text-[#79364F] hover:bg-[#FFF7F7]"
                      >
                        {u.isActive ? 'Desativar' : 'Reativar'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ManagerOrdersPage: React.FC = () => {
  const { showToast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);

  const load = useCallback(async () => {
    setOrders(await apiRequest<Order[]>('/orders'));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const validateContingency = async (o: Order) => {
    await apiRequest(`/orders/${o.id}/validate-contingency`, { method: 'POST' });
    showToast(`Pedido de contingência #${o.publicOrderNumber} validado!`, 'success');
    void load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F]">Supervisão de Pedidos</h1>
        <p className="text-sm text-[#6A6368]">
          Acompanhe todos os pedidos e valide registros manuais de contingência (RN06).
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-[#EBDCDC] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#EBDCDC] bg-[#FFF7F7] text-[#79364F]">
              <th className="py-3 px-4 font-semibold">Nº Pedido</th>
              <th className="py-3 px-4 font-semibold">Cliente</th>
              <th className="py-3 px-4 font-semibold">Itens</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Valor</th>
              <th className="py-3 px-4 font-semibold text-right">Contingência</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F5F2F1]">
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="py-3 px-4 font-mono-tabular font-bold text-[#79364F]">#{o.publicOrderNumber}</td>
                <td className="py-3 px-4">{o.customerName}</td>
                <td className="py-3 px-4 text-[#6A6368]">
                  {o.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                </td>
                <td className="py-3 px-4">
                  <OrderStatusBadge status={o.status} />
                </td>
                <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                  {formatCurrencyBRL(o.totalAmount)}
                </td>
                <td className="py-3 px-4 text-right">
                  {o.isContingency ? (
                    o.contingencyValidated ? (
                      <span className="inline-flex items-center gap-1 text-[#356444] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Validado
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void validateContingency(o)}
                        className="px-2.5 py-1 rounded-lg bg-[#E5B75B] text-[#343238] font-semibold"
                      >
                        Validar Contingência
                      </button>
                    )
                  ) : (
                    <span className="text-[#6A6368]">Normal</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ManagerSettingsPage: React.FC = () => {
  const { showToast } = useToast();
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [hours, setHours] = useState<OperatingHour[]>([]);
  const [teamToken, setTeamToken] = useState('5121295');

  useEffect(() => {
    void apiRequest<{
      settings: BusinessSettings;
      operatingHours: OperatingHour[];
      teamAccessToken: string;
    }>('/settings/manager').then((res) => {
      setSettings(res.settings);
      setHours(res.operatingHours);
      setTeamToken(res.teamAccessToken);
    });
  }, []);

  if (!settings) return null;

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<BusinessSettings & { teamAccessToken?: string }>('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ ...settings, teamAccessToken: teamToken }),
      });
      setSettings({
        canteenName: updated.canteenName,
        maxOrdersPerEmployeePerDay: updated.maxOrdersPerEmployeePerDay,
        preorderCutoffTime: updated.preorderCutoffTime,
        enforceOperatingHours: updated.enforceOperatingHours,
        allowDemoCheckoutInstant: updated.allowDemoCheckoutInstant,
      });
      if (updated.teamAccessToken) setTeamToken(updated.teamAccessToken);
      showToast('Regras operacionais atualizadas!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Falha ao salvar configurações.', 'error');
    }
  };

  const saveHour = async (h: OperatingHour) => {
    const updated = await apiRequest<OperatingHour[]>(`/settings/operating-hours/${h.dayOfWeek}`, {
      method: 'PATCH',
      body: JSON.stringify({ isOpen: h.isOpen, openTime: h.openTime, closeTime: h.closeTime }),
    });
    setHours(updated);
    showToast(`Horário de ${h.dayName} atualizado`, 'success');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#79364F] flex items-center gap-2">
          <Settings className="w-6 h-6" />
          <span>Configurações e Regras Operacionais</span>
        </h1>
        <p className="text-sm text-[#6A6368]">
          Configure limite diário de pedidos (RN01), horário-limite (RN02), funcionamento (RF30) e token de acesso da
          equipe (CantinaTech Gestão).
        </p>
      </div>

      <form onSubmit={saveSettings} className="rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Nome da Cantina</label>
            <input
              type="text"
              value={settings.canteenName}
              onChange={(e) => setSettings({ ...settings, canteenName: e.target.value })}
              className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Limite pedidos/colaborador/dia (RN01)</label>
            <input
              type="number"
              min="1"
              max="50"
              value={settings.maxOrdersPerEmployeePerDay}
              onChange={(e) => setSettings({ ...settings, maxOrdersPerEmployeePerDay: Number(e.target.value) })}
              className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Horário-limite antecipado (RN02)</label>
            <input
              type="time"
              value={settings.preorderCutoffTime}
              onChange={(e) => setSettings({ ...settings, preorderCutoffTime: e.target.value })}
              className="w-full min-h-[40px] rounded-xl border border-[#EBDCDC] px-3 text-sm font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Token acesso Gestão (padrão 5121295)</label>
            <input
              type="text"
              required
              minLength={4}
              maxLength={32}
              value={teamToken}
              onChange={(e) => setTeamToken(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-[#39877F]/40 px-3 text-sm font-mono-tabular"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-xs font-medium text-[#343238]">
          <input
            type="checkbox"
            checked={settings.enforceOperatingHours}
            onChange={(e) => setSettings({ ...settings, enforceOperatingHours: e.target.checked })}
            className="accent-[#79364F]"
          />
          <span>Bloquear novos pedidos automaticamente fora dos horários de funcionamento (RF30)</span>
        </label>

        <button type="submit" className="min-h-[42px] px-5 rounded-xl bg-[#79364F] text-white text-xs font-semibold">
          Salvar Políticas
        </button>
      </form>

      <div className="rounded-2xl bg-white border border-[#EBDCDC] p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#79364F]">
          <ShieldCheck className="w-4 h-4" />
          <span>Horários de Funcionamento por Dia da Semana</span>
        </div>
        <div className="divide-y divide-[#F5F2F1]">
          {hours.map((h) => (
            <div key={h.dayOfWeek} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <label className="flex items-center gap-2 w-40 font-semibold">
                <input
                  type="checkbox"
                  checked={h.isOpen}
                  onChange={(e) => {
                    const updated = { ...h, isOpen: e.target.checked };
                    setHours((prev) => prev.map((x) => (x.dayOfWeek === h.dayOfWeek ? updated : x)));
                  }}
                  className="accent-[#79364F]"
                />
                <span>{h.dayName}</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={h.openTime}
                  onChange={(e) =>
                    setHours((prev) =>
                      prev.map((x) => (x.dayOfWeek === h.dayOfWeek ? { ...x, openTime: e.target.value } : x))
                    )
                  }
                  className="rounded-lg border border-[#EBDCDC] px-2 py-1 font-mono-tabular"
                />
                <span>às</span>
                <input
                  type="time"
                  value={h.closeTime}
                  onChange={(e) =>
                    setHours((prev) =>
                      prev.map((x) => (x.dayOfWeek === h.dayOfWeek ? { ...x, closeTime: e.target.value } : x))
                    )
                  }
                  className="rounded-lg border border-[#EBDCDC] px-2 py-1 font-mono-tabular"
                />
              </div>
              <button
                type="button"
                onClick={() => void saveHour(h)}
                className="px-3 py-1.5 rounded-lg border border-[#EBDCDC] font-semibold text-[#79364F] hover:bg-[#FFF7F7]"
              >
                Aplicar
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
