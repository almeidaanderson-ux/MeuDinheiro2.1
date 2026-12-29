export interface ExpenseItem {
  id: number;
  name: string;
  value: string;
}

export interface FinanceState {
  salary: string;
  savingsGoal: string;
  selectedYears: number;
  expenses: ExpenseItem[];
  updatedAt: string | null;
}

export const STORAGE_KEY = 'meu_dinheiro_2_1_data';
export const THEME_KEY = 'meu_dinheiro_2_1_theme';

export const DEFAULT_EXPENSE_NAMES: readonly string[] = [
  'Moradia',
  'Água',
  'Energia',
  'Internet e telefone',
  'Alimentação',
  'Transporte e combustível',
  'Cartão de crédito',
  'Outras despesas',
  'Escola Filhos',
  'Transporte Escolar',
] as const;

export const PROJECTION_YEARS = [1, 2, 3, 4, 5] as const;

export function createEmptyFinanceState(): FinanceState {
  return {
    salary: '',
    savingsGoal: '',
    selectedYears: 1,
    expenses: DEFAULT_EXPENSE_NAMES.map((name, index) => ({
      id: index + 1,
      name,
      value: '',
    })),
    updatedAt: null,
  };
}

/**
 * Parses a Brazilian currency string safely into a non-negative number.
 * Supports: "3500", "3500,50", "3.500,50", "3500.50", "R$ 3.500,50"
 */
export function parseCurrencyInput(raw: string): number {
  if (!raw) return 0;
  let cleaned = raw.replace(/[^\d.,-]/g, '').trim();
  if (!cleaned) return 0;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // Whichever appears last is the decimal separator
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (hasDot) {
    // Treat dot as decimal only if there's one dot with 1-2 trailing digits (e.g. 120.5 or 120.50)
    const parts = cleaned.split('.');
    if (parts.length === 2 && parts[1].length <= 2) {
      // keep dot as decimal
    } else {
      cleaned = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const plainNumberFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return brlFormatter.format(safe === 0 ? 0 : safe);
}

export function formatInputOnBlur(raw: string): string {
  const num = parseCurrencyInput(raw);
  if (!raw.trim() || num === 0) return '';
  return plainNumberFormatter.format(num);
}

export function calculateFinanceMetrics(state: FinanceState) {
  const salary = parseCurrencyInput(state.salary);
  const savingsGoal = parseCurrencyInput(state.savingsGoal);
  const totalExpenses = state.expenses.reduce(
    (sum, item) => sum + parseCurrencyInput(item.value),
    0
  );
  const filledExpenses = state.expenses.filter(
    (item) => parseCurrencyInput(item.value) > 0
  );

  const rawBalance = salary - totalExpenses;
  const remaining = rawBalance > 0 ? rawBalance : 0;
  const deficit = rawBalance < 0 ? Math.abs(rawBalance) : 0;
  const isNegative = rawBalance < 0;

  const canAffordGoal = savingsGoal > 0 ? rawBalance >= savingsGoal : true;
  const freeToSpendAfterGoal = rawBalance - savingsGoal;
  const goalShortfall = freeToSpendAfterGoal < 0 ? Math.abs(freeToSpendAfterGoal) : 0;

  const rule50 = salary * 0.5;
  const rule30 = salary * 0.3;
  const rule20 = salary * 0.2;

  const projections = PROJECTION_YEARS.map((years) => ({
    years,
    months: years * 12,
    total: savingsGoal * years * 12,
  }));

  const selectedProjection =
    projections.find((p) => p.years === state.selectedYears) ?? projections[0];

  const expenseRatio = salary > 0 ? Math.min((totalExpenses / salary) * 100, 999) : 0;

  return {
    salary,
    savingsGoal,
    totalExpenses,
    filledExpenses,
    rawBalance,
    remaining,
    deficit,
    isNegative,
    canAffordGoal,
    freeToSpendAfterGoal,
    goalShortfall,
    rule50,
    rule30,
    rule20,
    projections,
    selectedProjection,
    expenseRatio,
  };
}

export function buildWhatsAppSummary(state: FinanceState): string {
  const metrics = calculateFinanceMetrics(state);
  const today = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  const lines: string[] = [
    `*MEU DINHEIRO 2.1 — Resumo Financeiro*`,
    `Data: ${today}`,
    ``,
    `Salário líquido mensal: ${formatBRL(metrics.salary)}`,
    `Total de despesas: ${formatBRL(metrics.totalExpenses)}`,
  ];

  if (metrics.isNegative) {
    lines.push(`Situação mensal: NEGATIVO (faltam ${formatBRL(metrics.deficit)})`);
  } else {
    lines.push(`Sobra mensal: ${formatBRL(metrics.remaining)}`);
  }

  lines.push(``);
  lines.push(`*Meta de economia mensal:* ${formatBRL(metrics.savingsGoal)}`);

  if (metrics.savingsGoal > 0) {
    if (metrics.canAffordGoal) {
      lines.push(
        `Status da meta: Cabe no orçamento (ainda pode gastar ${formatBRL(metrics.freeToSpendAfterGoal)})`
      );
    } else {
      lines.push(
        `Status da meta: Excede o saldo disponível em ${formatBRL(metrics.goalShortfall)}`
      );
    }
  }

  lines.push(``);
  lines.push(`*Projeção de economia (1 a 5 anos):*`);
  metrics.projections.forEach((p) => {
    const label = p.years === 1 ? '1 ano (12 meses)' : `${p.years} anos (${p.months} meses)`;
    lines.push(`• ${label}: ${formatBRL(p.total)}`);
  });

  if (metrics.filledExpenses.length > 0) {
    lines.push(``);
    lines.push(`*Despesas lançadas:*`);
    metrics.filledExpenses.forEach((item) => {
      const val = parseCurrencyInput(item.value);
      lines.push(`• ${item.name.trim() || 'Despesa sem nome'}: ${formatBRL(val)}`);
    });
  }

  lines.push(``);
  lines.push(`*Regra 50/30/20 (sobre o salário):*`);
  lines.push(`• 50% Necessidades: ${formatBRL(metrics.rule50)}`);
  lines.push(`• 30% Desejos: ${formatBRL(metrics.rule30)}`);
  lines.push(`• 20% Economias: ${formatBRL(metrics.rule20)}`);

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.setAttribute('readonly', '');
    textArea.style.position = 'fixed';
    textArea.style.top = '-9999px';
    textArea.style.left = '-9999px';
    document.body.appendChild(textArea);
    textArea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textArea);
    return ok;
  } catch {
    return false;
  }
}
