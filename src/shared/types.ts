export type UserRole =
  | 'CLIENTE_INTERNO'
  | 'CLIENTE_EXTERNO'
  | 'FUNCIONARIO_CANTINA'
  | 'GERENTE'
  | 'PROPRIETARIO';

export type OrderStatus =
  | 'AGUARDANDO_PAGAMENTO'
  | 'AGUARDANDO_PREPARO'
  | 'EM_PREPARO'
  | 'PRONTO_PARA_RETIRADA'
  | 'ENTREGUE'
  | 'CANCELADO';

export type PaymentMethod = 'PIX' | 'CARTAO';

export type PaymentStatus =
  | 'PENDENTE'
  | 'PROCESSANDO'
  | 'APROVADO'
  | 'RECUSADO'
  | 'CANCELADO'
  | 'ESTORNADO';

export type InventoryMovementType = 'ENTRADA' | 'SAIDA' | 'AJUSTE' | 'BAIXA_PEDIDO' | 'ESTORNO_PEDIDO';

export type TicketStatus = 'ABERTO' | 'EM_ANALISE' | 'RESOLVIDO' | 'FECHADO';

export type IncidentSeverity = 'BAIXA' | 'MEDIA' | 'ALTA' | 'CRITICA';

export type CustomizationGroupType =
  | 'REMOCAO'
  | 'ACOMPANHAMENTO'
  | 'SUBSTITUICAO'
  | 'MOLHO'
  | 'ADICIONAL'
  | 'TAMANHO';

export type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  cpf?: string | null;
  department?: string | null;
  operationalFunction?: string | null;
  phone?: string | null;
  isActive: boolean;
  mustChangePassword?: boolean;
  lgpdConsentAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: number;
  name: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface ProductCustomizationGroup {
  id: number;
  productId: number;
  name: string;
  groupType: CustomizationGroupType;
  selectionMode: 'SINGLE' | 'MULTIPLE';
  minSelections: number;
  maxSelections: number;
  sortOrder: number;
  options: ProductOption[];
}

export interface ProductOption {
  id: number;
  productId: number;
  groupId?: number | null;
  groupName?: string | null;
  groupType?: CustomizationGroupType | null;
  name: string;
  optionType: 'REMOVER' | 'ADICIONAR' | 'ESCOLHA';
  priceDelta: number;
  isAvailable: boolean;
  ingredientId?: number | null;
  ingredientName?: string | null;
  replacesIngredientName?: string | null;
  isDefault?: boolean;
  sortOrder?: number;
}

export interface ProductIngredientBOM {
  id: number;
  productId: number;
  ingredientId: number;
  ingredientName?: string;
  unit?: string;
  quantityRequired: number;
}

export interface ActivePromotionSummary {
  id: number;
  title: string;
  description?: string | null;
  badgeLabel: string;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  originalPrice: number;
  promotionalPrice: number;
  startsAt: string;
  endsAt: string;
  source: 'PROMOTION' | 'DAILY_SPECIAL';
}

export interface WeeklySpecial {
  id: number;
  dayOfWeek: number; // 0 = Domingo .. 6 = Sábado
  dayName: string;
  productId: number;
  title?: string | null;
  customDescription?: string | null;
  customImageUrl?: string | null;
  specialPrice?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  isActive: boolean;
  updatedAt: string;
  product?: Product | null;
}

export interface Promotion {
  id: number;
  title: string;
  description?: string | null;
  badgeLabel: string;
  discountType: DiscountType;
  discountValue: number;
  startsAt: string;
  endsAt: string;
  maxUnits?: number | null;
  usedUnits: number;
  isActive: boolean;
  endedEarlyAt?: string | null;
  statusLabel: 'ATIVA' | 'AGENDADA' | 'EXPIRADA' | 'ENCERRADA' | 'ESGOTADA';
  productIds: number[];
  products?: Array<{ id: number; name: string; price: number; promotionalPrice: number; isAvailable: boolean }>;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: number;
  categoryId: number;
  categoryName?: string;
  name: string;
  description: string;
  price: number;
  effectivePrice: number;
  unitCost: number;
  imageUrl?: string | null;
  prepTimeMinutes: number;
  isAvailable: boolean;
  manualAvailable?: boolean;
  isActive: boolean;
  isFeatured: boolean;
  ingredientsSummary?: string | null;
  allergens?: string | null;
  dietaryTags?: string[];
  allowCustomization?: boolean;
  customizationGroups?: ProductCustomizationGroup[];
  options?: ProductOption[];
  bom?: ProductIngredientBOM[];
  stockAvailable?: boolean;
  activePromotion?: ActivePromotionSummary | null;
  isDailySpecial?: boolean;
  dailySpecial?: WeeklySpecial | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItemCustomization {
  id?: number;
  optionId?: number | null;
  groupName?: string | null;
  optionType?: string | null;
  optionName: string;
  replacesIngredientName?: string | null;
  priceDelta: number;
}

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  productName: string;
  quantity: number;
  originalUnitPrice?: number | null;
  unitPrice: number;
  discountAmount?: number;
  appliedPromotionId?: number | null;
  appliedPromotionLabel?: string | null;
  totalPrice: number;
  notes?: string | null;
  customizations: OrderItemCustomization[];
}

export interface OrderStatusHistoryEntry {
  id: number;
  orderId: number;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByUserId?: number | null;
  changedByName?: string | null;
  reason?: string | null;
  createdAt: string;
}

export interface Payment {
  id: number;
  orderId: number;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  transactionCode: string;
  pixCopyPaste?: string | null;
  cardBrand?: string | null;
  cardLast4?: string | null;
  confirmedAt?: string | null;
  refundedAt?: string | null;
  createdAt: string;
}

export interface Order {
  id: number;
  publicOrderNumber: number; // RN10: Strictly even number distinct from internal ID
  pickupCode: string; // RN05: 4-digit pickup verification code
  userId: number;
  customerName?: string;
  customerRole?: UserRole;
  status: OrderStatus;
  subtotal: number;
  totalAmount: number;
  notes?: string | null;
  isContingency: boolean;
  contingencyValidated: boolean;
  contingencyValidatedBy?: number | null;
  stockDeducted: boolean;
  stockRestored: boolean;
  items: OrderItem[];
  payment?: Payment | null;
  statusHistory?: OrderStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PublicMonitorOrder {
  publicOrderNumber: number;
  status: OrderStatus;
  updatedAt: string;
}

export interface Supplier {
  id: number;
  name: string;
  document: string;
  email: string;
  phone: string;
  address?: string | null;
  suppliedItemsNote?: string | null;
  notes?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Ingredient {
  id: number;
  name: string;
  description?: string | null;
  unit: string;
  currentQuantity: number;
  minimumQuantity: number;
  unitCost: number;
  supplierId?: number | null;
  supplierName?: string | null;
  isActive?: boolean;
  isAllergen?: boolean;
  allergenInfo?: string | null;
  alertLevel: 'NORMAL' | 'BAIXO' | 'CRITICO' | 'ESGOTADO';
  updatedAt: string;
}

export interface InventoryMovement {
  id: number;
  ingredientId: number;
  ingredientName?: string;
  unit?: string;
  movementType: InventoryMovementType;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  unitCost?: number | null;
  totalCost?: number | null;
  supplierId?: number | null;
  supplierName?: string | null;
  orderId?: number | null;
  reason?: string | null;
  referenceDoc?: string | null;
  notes?: string | null;
  performedByUserId?: number | null;
  performedByName?: string | null;
  createdAt: string;
}

export interface SupportTicket {
  id: number;
  userId: number;
  userName?: string;
  orderId?: number | null;
  publicOrderNumber?: number | null;
  subject: string;
  description: string;
  status: TicketStatus;
  resolutionNotes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Incident {
  id: number;
  reportedByUserId: number;
  reportedByName?: string;
  orderId?: number | null;
  publicOrderNumber?: number | null;
  productId?: number | null;
  productName?: string | null;
  ingredientId?: number | null;
  ingredientName?: string | null;
  incidentType: 'INDISPONIBILIDADE' | 'PROBLEMA_PEDIDO' | 'CONTINGENCIA' | 'OUTRO';
  severity: IncidentSeverity;
  description: string;
  isResolved: boolean;
  isContingency: boolean;
  validatedByManager: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  userId?: number | null;
  targetRole?: UserRole | null;
  title: string;
  message: string;
  eventType: string;
  relatedOrderId?: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface OperatingHour {
  id: number;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  dayName: string;
  isOpen: boolean;
  openTime: string; // HH:MM
  closeTime: string; // HH:MM
}

export interface BusinessSettings {
  canteenName: string;
  maxOrdersPerEmployeePerDay: number; // RN01
  preorderCutoffTime: string; // RN02 HH:MM
  enforceOperatingHours: boolean; // RF30
  allowDemoCheckoutInstant: boolean;
}

export interface FinancialDashboardData {
  period: string;
  startDate: string;
  endDate: string;
  totalRevenue: number;
  totalCosts: number;
  estimatedProfit: number;
  orderCount: number;
  cancelledCount: number;
  averageTicket: number;
  previousPeriodRevenue: number;
  revenueGrowthPercent: number;
  revenueSeries: Array<{ date: string; revenue: number; orders: number; costs: number }>;
  topProducts: Array<{ productId: number; name: string; quantitySold: number; revenue: number }>;
  categoryDistribution: Array<{ categoryName: string; orderItemsCount: number; revenue: number }>;
}
