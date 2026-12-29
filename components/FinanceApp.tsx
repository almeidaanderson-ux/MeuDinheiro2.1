'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  Sun,
  Moon,
  Download,
  Wallet,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  PiggyBank,
  Copy,
  Eye,
  EyeOff,
  Trash2,
  X,
  RotateCcw,
  LogOut,
  Lock,
  Menu,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import ConfirmModal from './ConfirmModal';
import Toast, { type ToastMessage } from './Toast';
import LoginScreen from './LoginScreen';
import PermissionsPanel from './PermissionsPanel';
import BrandLogo from './BrandLogo';
import { auth } from '@/lib/firebase';
import {
  type EffectivePermissions,
  ROLE_LABELS,
  ensureUserProfile,
  loadUserBudget,
  resolveEffectivePermissions,
  saveUserBudget,
} from '@/lib/accessControl';
import {
  type FinanceState,
  STORAGE_KEY,
  PROJECTION_YEARS,
  createEmptyFinanceState,
  calculateFinanceMetrics,
  formatBRL,
  formatInputOnBlur,
  parseCurrencyInput,
  buildWhatsAppSummary,
  copyTextToClipboard,
  DEFAULT_EXPENSE_NAMES,
} from '@/lib/finance';
import {
  getServerThemeSnapshot,
  getThemeSnapshot,
  subscribeTheme,
  toggleAppTheme,
} from '@/lib/theme';

const SERVER_EMPTY_STATE: FinanceState = createEmptyFinanceState();

function parseSavedState(raw: string | null): FinanceState {
  if (!raw) return SERVER_EMPTY_STATE;
  try {
    const parsed = JSON.parse(raw) as Partial<FinanceState>;
    const base = createEmptyFinanceState();

    const expenses = base.expenses.map((defaultItem, idx) => {
      const savedItem = Array.isArray(parsed.expenses) ? parsed.expenses[idx] : undefined;
      return {
        id: defaultItem.id,
        name:
          typeof savedItem?.name === 'string' && savedItem.name.length > 0
            ? savedItem.name
            : defaultItem.name,
        value: typeof savedItem?.value === 'string' ? savedItem.value : '',
      };
    });

    const selectedYears =
      typeof parsed.selectedYears === 'number' &&
      PROJECTION_YEARS.includes(parsed.selectedYears as (typeof PROJECTION_YEARS)[number])
        ? parsed.selectedYears
        : 1;

    return {
      salary: typeof parsed.salary === 'string' ? parsed.salary : '',
      savingsGoal: typeof parsed.savingsGoal === 'string' ? parsed.savingsGoal : '',
      selectedYears,
      expenses,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return SERVER_EMPTY_STATE;
  }
}

const emptySubscribe = () => () => {};
const financeListeners = new Set<() => void>();
let cachedRawState: string | null | undefined;
let cachedParsedState: FinanceState = SERVER_EMPTY_STATE;

function subscribeFinance(listener: () => void) {
  financeListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      cachedRawState = undefined;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    financeListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getFinanceSnapshot(): FinanceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== cachedRawState) {
      cachedRawState = raw;
      cachedParsedState = parseSavedState(raw);
    }
    return cachedParsedState;
  } catch {
    return SERVER_EMPTY_STATE;
  }
}

function getServerFinanceSnapshot(): FinanceState {
  return SERVER_EMPTY_STATE;
}

function writeFinanceState(next: FinanceState | null) {
  try {
    if (next === null) {
      localStorage.removeItem(STORAGE_KEY);
      cachedRawState = null;
      cachedParsedState = SERVER_EMPTY_STATE;
    } else {
      const raw = JSON.stringify(next);
      localStorage.setItem(STORAGE_KEY, raw);
      cachedRawState = raw;
      cachedParsedState = next;
    }
  } catch {
    if (next === null) {
      cachedParsedState = SERVER_EMPTY_STATE;
    } else {
      cachedParsedState = next;
    }
  }
  financeListeners.forEach((listener) => listener());
}

function formatSavedTime(iso: string | null): string {
  if (!iso) return 'Ainda não há valores salvos neste navegador';
  try {
    const date = new Date(iso);
    const time = new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
    const day = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
    }).format(date);
    return `Salvo automaticamente no navegador · ${day} às ${time}`;
  } catch {
    return 'Salvo automaticamente no navegador';
  }
}

export default function FinanceApp() {
  const hydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const state = useSyncExternalStore(
    subscribeFinance,
    getFinanceSnapshot,
    getServerFinanceSnapshot
  );
  const isDark = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<EffectivePermissions | null>(null);
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [resumoHighlighted, setResumoHighlighted] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const budgetSyncedFromCloudRef = useRef(false);

  if (asyncError) {
    throw asyncError;
  }

  const showToast = useCallback((type: ToastMessage['type'], text: string) => {
    setToast({ id: Date.now(), type, text });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3400);
  }, []);

  const hydrateAuthenticatedUser = useCallback(async (user: User) => {
    setPermissionsLoading(true);
    try {
      await ensureUserProfile(user);
      const [resolvedPerms, cloudBudget] = await Promise.all([
        resolveEffectivePermissions(user),
        loadUserBudget(user.uid),
      ]);
      setPermissions(resolvedPerms);
      if (cloudBudget) {
        writeFinanceState(cloudBudget);
      }
      budgetSyncedFromCloudRef.current = true;
    } catch (err) {
      setAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setPermissionsLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      if (user && user.emailVerified) {
        void hydrateAuthenticatedUser(user);
      } else {
        setPermissions(null);
        setPermissionsLoading(false);
        budgetSyncedFromCloudRef.current = false;
      }
    });

    return () => {
      unsubscribe();
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, [hydrateAuthenticatedUser]);

  const scheduleCloudBudgetSave = useCallback(
    (nextState: FinanceState) => {
      const uid = currentUser?.uid;
      if (!uid || !currentUser?.emailVerified || !budgetSyncedFromCloudRef.current) return;
      if (permissions && !permissions.canEditBudget && !permissions.canManageGoals) return;

      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        void saveUserBudget(uid, nextState).catch((err) => {
          setAsyncError(err instanceof Error ? err : new Error(String(err)));
        });
      }, 1200);
    },
    [currentUser, permissions]
  );

  const updateState = useCallback(
    (updater: (prev: FinanceState) => FinanceState) => {
      const current = getFinanceSnapshot();
      const updated = updater(current);
      const next: FinanceState = {
        ...updated,
        updatedAt: new Date().toISOString(),
      };
      writeFinanceState(next);
      scheduleCloudBudgetSave(next);
    },
    [scheduleCloudBudgetSave]
  );

  const toggleTheme = useCallback(() => {
    toggleAppTheme();
  }, []);

  const handleVerifiedRefresh = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setCurrentUser(refreshed);
    if (refreshed.emailVerified) {
      await hydrateAuthenticatedUser(refreshed);
      showToast('success', 'E-mail verificado com sucesso!');
    } else {
      showToast('error', 'E-mail ainda não confirmado. Verifique sua caixa de entrada.');
    }
  }, [hydrateAuthenticatedUser, showToast]);

  const handleLogout = useCallback(async () => {
    setMobileMenuOpen(false);
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    await signOut(auth);
    showToast('success', 'Sessão encerrada com segurança.');
  }, [showToast]);

  const handleNavClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
      e.preventDefault();
      setMobileMenuOpen(false);
      if (window.location.hash !== `#${sectionId}`) {
        window.history.replaceState(null, '', `#${sectionId}`);
      }
      if (sectionId === 'resumo') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setResumoHighlighted(true);
        if (highlightTimerRef.current) {
          window.clearTimeout(highlightTimerRef.current);
        }
        highlightTimerRef.current = window.setTimeout(() => {
          setResumoHighlighted(false);
        }, 900);
        return;
      }
      const target = document.getElementById(sectionId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    []
  );

  const metrics = useMemo(() => calculateFinanceMetrics(state), [state]);
  const whatsappSummary = useMemo(() => buildWhatsAppSummary(state), [state]);

  const maxProjection = useMemo(() => {
    const last = metrics.projections[metrics.projections.length - 1]?.total ?? 0;
    return last > 0 ? last : 1;
  }, [metrics.projections]);

  const canEditBudget = permissions ? permissions.canEditBudget : true;
  const canManageGoals = permissions ? permissions.canManageGoals : true;
  const canExport = permissions ? permissions.canExport : true;
  const canManagePermissions = permissions ? permissions.canManagePermissions : false;

  const handleSalaryChange = (raw: string) => {
    if (!canEditBudget) return;
    updateState((prev) => ({ ...prev, salary: raw }));
  };

  const handleSalaryBlur = () => {
    if (!canEditBudget) return;
    const formatted = formatInputOnBlur(state.salary);
    if (formatted !== state.salary) {
      updateState((prev) => ({ ...prev, salary: formatted }));
    }
  };

  const handleSavingsGoalChange = (raw: string) => {
    if (!canManageGoals) return;
    updateState((prev) => ({ ...prev, savingsGoal: raw }));
  };

  const handleSavingsGoalBlur = () => {
    if (!canManageGoals) return;
    const formatted = formatInputOnBlur(state.savingsGoal);
    if (formatted !== state.savingsGoal) {
      updateState((prev) => ({ ...prev, savingsGoal: formatted }));
    }
  };

  const handleApply20PercentGoal = () => {
    if (!canManageGoals || metrics.rule20 <= 0) return;
    const formatted = formatInputOnBlur(metrics.rule20.toFixed(2).replace('.', ','));
    updateState((prev) => ({ ...prev, savingsGoal: formatted }));
    showToast('success', 'Meta ajustada para 20% do salário líquido.');
  };

  const handleExpenseNameChange = (id: number, name: string) => {
    if (!canEditBudget) return;
    updateState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((item) => (item.id === id ? { ...item, name } : item)),
    }));
  };

  const handleExpenseValueChange = (id: number, value: string) => {
    if (!canEditBudget) return;
    updateState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((item) => (item.id === id ? { ...item, value } : item)),
    }));
  };

  const handleExpenseValueBlur = (id: number) => {
    if (!canEditBudget) return;
    const current = state.expenses.find((e) => e.id === id)?.value ?? '';
    const formatted = formatInputOnBlur(current);
    if (formatted !== current) {
      updateState((prev) => ({
        ...prev,
        expenses: prev.expenses.map((item) =>
          item.id === id ? { ...item, value: formatted } : item
        ),
      }));
    }
  };

  const handleClearExpense = (id: number) => {
    if (!canEditBudget) return;
    updateState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((item) => (item.id === id ? { ...item, value: '' } : item)),
    }));
  };

  const handleRestoreExpenseName = (id: number) => {
    if (!canEditBudget) return;
    const defaultName = DEFAULT_EXPENSE_NAMES[id - 1];
    if (!defaultName) return;
    updateState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((item) =>
        item.id === id ? { ...item, name: defaultName } : item
      ),
    }));
  };

  const handleSelectYears = (years: number) => {
    if (!canManageGoals) return;
    updateState((prev) => ({ ...prev, selectedYears: years }));
  };

  const handleCopyWhatsApp = async () => {
    if (!canExport) return;
    const ok = await copyTextToClipboard(whatsappSummary);
    if (ok) {
      showToast('success', 'Resumo copiado. Pronto para colar no WhatsApp.');
    } else {
      showToast('error', 'Não foi possível copiar automaticamente. Use a prévia abaixo.');
      setShowPreview(true);
    }
  };

  const handleConfirmClearAll = () => {
    if (!canEditBudget) return;
    writeFinanceState(null);
    if (currentUser?.uid && currentUser.emailVerified) {
      void saveUserBudget(currentUser.uid, createEmptyFinanceState()).catch((err) => {
        setAsyncError(err instanceof Error ? err : new Error(String(err)));
      });
    }
    setConfirmOpen(false);
    setShowPreview(false);
    showToast('success', 'Todos os dados foram limpos com segurança.');
  };

  const hasAnyData =
    metrics.salary > 0 || metrics.totalExpenses > 0 || metrics.savingsGoal > 0;

  // Gate 1: Auth loading skeleton
  if (!hydrated || !authReady || (currentUser && currentUser.emailVerified && permissionsLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120] p-6">
        <div className="w-full max-w-md space-y-4">
          <div className="h-7 w-44 rounded-md bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
        </div>
      </div>
    );
  }

  // Gate 2: Login / Password / Email Verification Screen
  if (!currentUser || !currentUser.emailVerified) {
    return (
      <>
        <LoginScreen
          isDark={isDark}
          onToggleTheme={toggleTheme}
          unverifiedUser={currentUser && !currentUser.emailVerified ? currentUser : null}
          onVerifiedRefresh={handleVerifiedRefresh}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // Gate 3: Blocked or unlicensed account check
  if (permissions && !permissions.active) {
    const isUnlicensed = permissions.accessReason === 'unlicensed';
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120] p-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                isUnlicensed
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                  : 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
              }`}
            >
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isUnlicensed ? 'Licença Kiwify não localizada' : 'Acesso bloqueado'}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {isUnlicensed ? (
                  <>
                    O e-mail{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {currentUser.email}
                    </span>{' '}
                    ainda não possui licença ativa. Adquira um plano na Kiwify usando este mesmo
                    e-mail ou solicite a liberação ao administrador.
                  </>
                ) : (
                  <>
                    O usuário{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {currentUser.email}
                    </span>{' '}
                    está com o acesso desativado no cadastro de permissões. Solicite a reativação
                    ao administrador.
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            {isUnlicensed && (
              <>
                <Link
                  href="/#planos"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                >
                  Ver planos na Kiwify
                </Link>
                <button
                  type="button"
                  onClick={() => void hydrateAuthenticatedUser(currentUser)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Atualizar status
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sair da conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-clip flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 transition-colors duration-200">
      {/* Top Bar Contract: 3 zones on one single row */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] shadow-xs dark:shadow-slate-950/50">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 lg:gap-6 px-3 sm:px-6 lg:px-8">
          {/* Zone 1: Brand mark */}
          <a
            href="#resumo"
            onClick={(e) => handleNavClick(e, 'resumo')}
            className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-lg"
          >
            <span className="sm:hidden">
              <BrandLogo size="sm" />
            </span>
            <span className="hidden sm:inline-flex">
              <BrandLogo />
            </span>
          </a>

          {/* Zone 2: Clean single-line nav links (shown from lg to prevent tablet clipping) */}
          <nav
            aria-label="Navegação principal"
            className="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            <a
              href="#resumo"
              onClick={(e) => handleNavClick(e, 'resumo')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Resumo
            </a>
            <a
              href="#despesas"
              onClick={(e) => handleNavClick(e, 'despesas')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Despesas
            </a>
            <a
              href="#economia"
              onClick={(e) => handleNavClick(e, 'economia')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Economia
            </a>
            <a
              href="#regra"
              onClick={(e) => handleNavClick(e, 'regra')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Regra 50/30/20
            </a>
            {canManagePermissions && (
              <a
                href="#permissoes"
                onClick={(e) => handleNavClick(e, 'permissoes')}
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                Permissões
              </a>
            )}
          </nav>

          {/* Zone 3: Theme toggle + HTML export + Sign Out + Mobile Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
              className="hidden sm:inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {isDark ? (
                <>
                  <Sun className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <span>Modo claro</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-slate-600 shrink-0" aria-hidden="true" />
                  <span>Modo escuro</span>
                </>
              )}
            </button>

            {canExport && (
              <a
                href="/meu_dinheiro_controle_financeiro_2_1.html"
                download="meu_dinheiro_controle_financeiro_2_1.html"
                aria-label="Baixar arquivo HTML único"
                onClick={() =>
                  showToast('success', 'Baixando meu_dinheiro_controle_financeiro_2_1.html')
                }
                className="inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-lg bg-emerald-600 px-2.5 sm:px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">HTML</span>
                <span className="hidden sm:inline">Baixar HTML</span>
              </a>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title={`Sair (${currentUser.email || ''})`}
              aria-label="Sair da conta"
              className="inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 sm:px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sair</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="app-mobile-menu"
              aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu de seções'}
              className="lg:hidden inline-flex h-9 sm:h-10 w-9 sm:w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Dropdown */}
        {mobileMenuOpen && (
          <nav
            id="app-mobile-menu"
            aria-label="Menu de seções"
            className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-4 py-3 space-y-1"
          >
            <a
              href="#resumo"
              onClick={(e) => handleNavClick(e, 'resumo')}
              className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              Resumo
            </a>
            <a
              href="#despesas"
              onClick={(e) => handleNavClick(e, 'despesas')}
              className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              Despesas
            </a>
            <a
              href="#economia"
              onClick={(e) => handleNavClick(e, 'economia')}
              className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              Economia
            </a>
            <a
              href="#regra"
              onClick={(e) => handleNavClick(e, 'regra')}
              className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              Regra 50/30/20
            </a>
            {canManagePermissions && (
              <a
                href="#permissoes"
                onClick={(e) => handleNavClick(e, 'permissoes')}
                className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
              >
                Permissões
              </a>
            )}
            <div className="pt-2 mt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                  setMobileMenuOpen(false);
                }}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
              >
                {isDark ? (
                  <>
                    <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    <span>Modo claro</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4" aria-hidden="true" />
                    <span>Modo escuro</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sair da conta</span>
              </button>
            </div>
          </nav>
        )}
      </header>

      <div id="resumo" className="scroll-mt-16" aria-hidden="true" />

      {/* Mobile compact balance bar */}
      <div className="md:hidden sticky top-16 z-30 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120]">
        <div className="mx-auto flex h-10 max-w-6xl items-center justify-between gap-3 px-4 text-xs">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="text-slate-500 dark:text-slate-400">Despesas:</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {hydrated ? formatBRL(metrics.totalExpenses) : 'R$ 0,00'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="text-slate-500 dark:text-slate-400">
              {metrics.isNegative ? 'Falta:' : 'Sobra:'}
            </span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                metrics.isNegative
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {hydrated
                ? formatBRL(metrics.isNegative ? metrics.deficit : metrics.remaining)
                : 'R$ 0,00'}
            </span>
          </div>
        </div>
      </div>

      {/* Desktop Sticky Financial Scoreboard (Placar Financeiro Fixo) */}
      <section
        aria-label="Placar financeiro mensal"
        className={`md:sticky md:top-16 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md transition-colors duration-300 ${
          resumoHighlighted
            ? 'ring-2 ring-inset ring-emerald-500/50 bg-emerald-50/50 dark:bg-emerald-950/25'
            : ''
        }`}
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-4 gap-x-6 lg:divide-x lg:divide-slate-200 dark:lg:divide-slate-800">
            {/* Metric 1: Salário líquido */}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Wallet className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                <span className="truncate">Salário líquido mensal</span>
              </div>
              <p className="mt-1 font-mono text-lg sm:text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                {hydrated ? formatBRL(metrics.salary) : 'R$ 0,00'}
              </p>
            </div>

            {/* Metric 2: Total de despesas */}
            <div className="min-w-0 lg:pl-6">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <TrendingDown className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                <span className="truncate">Total de despesas</span>
              </div>
              <div className="mt-1 flex items-baseline gap-2 min-w-0">
                <p className="font-mono text-lg sm:text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                  {hydrated ? formatBRL(metrics.totalExpenses) : 'R$ 0,00'}
                </p>
                {hydrated && metrics.salary > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {metrics.expenseRatio.toFixed(0)}%
                  </span>
                )}
              </div>
            </div>

            {/* Metric 3: Quanto sobra no mês */}
            <div className="min-w-0 lg:pl-6">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Quanto sobra no mês</span>
              </div>
              <p
                className={`mt-1 font-mono text-lg sm:text-xl font-semibold tabular-nums truncate ${
                  metrics.remaining > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {hydrated ? formatBRL(metrics.remaining) : 'R$ 0,00'}
              </p>
            </div>

            {/* Metric 4: Quanto falta / negativo */}
            <div className="min-w-0 lg:pl-6">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                {metrics.isNegative ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {metrics.isNegative ? 'Falta (negativo)' : 'Situação / Falta'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-2 min-w-0">
                <p
                  className={`font-mono text-lg sm:text-xl font-semibold tabular-nums truncate ${
                    metrics.isNegative
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {hydrated ? (metrics.isNegative ? `− ${formatBRL(metrics.deficit)}` : 'R$ 0,00') : 'R$ 0,00'}
                </p>
                {hydrated && (
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      metrics.isNegative
                        ? 'text-rose-600 dark:text-rose-400'
                        : metrics.salary > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {metrics.isNegative ? 'Déficit' : metrics.salary > 0 ? 'Positivo' : 'Aguardando'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Intro / Title block — calm, functional, zero fluff */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              Controle financeiro mensal
            </h1>
            <p className="mt-1.5 text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
              Conectado como{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {currentUser.displayName || currentUser.email}
              </span>{' '}
              · Perfil:{' '}
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {permissions ? ROLE_LABELS[permissions.role] : 'Operador / Editor'}
              </span>
              {!canEditBudget ? ' (modo somente leitura)' : ''}.
            </p>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
            {hydrated ? formatSavedTime(state.updatedAt) : 'Carregando dados salvos...'}
          </p>
        </div>

        {/* Negative Balance Global Alert */}
        {hydrated && metrics.isNegative && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/35 p-4 text-rose-900 dark:text-rose-200"
          >
            <AlertTriangle
              className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400"
              aria-hidden="true"
            />
            <p className="text-sm leading-relaxed">
              <strong className="font-semibold">Atenção: despesas acima da renda.</strong> Suas
              despesas ultrapassam o salário líquido em{' '}
              <span className="font-mono font-semibold tabular-nums">
                {formatBRL(metrics.deficit)}
              </span>
              . Revise os lançamentos para equilibrar o orçamento mensal.
            </p>
          </motion.div>
        )}

        {/* Row 1: Renda Mensal + Meta de Economia */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Card 1: Campo de Renda */}
          <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  1. Renda mensal
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Informe seu salário líquido mensal em reais (R$).
                </p>
              </div>
              {state.salary && canEditBudget && (
                <button
                  type="button"
                  onClick={() => handleSalaryChange('')}
                  className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Limpar
                </button>
              )}
            </div>

            <div className="mt-5">
              <label
                htmlFor="salary-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Salário líquido mensal
              </label>
              <div className="relative mt-1.5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-medium text-slate-400 dark:text-slate-500"
                >
                  R$
                </span>
                <input
                  id="salary-input"
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  disabled={!canEditBudget}
                  value={state.salary}
                  onChange={(e) => handleSalaryChange(e.target.value)}
                  onBlur={handleSalaryBlur}
                  className="h-12 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-11 pr-4 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                />
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Aceita formatos como <span className="font-mono">3500</span>,{' '}
                <span className="font-mono">3500,50</span> ou{' '}
                <span className="font-mono">3.500,50</span>.
              </p>
            </div>

            {/* Subtle summary divider inside card (no nested box!) */}
            <div className="mt-auto pt-5">
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    Comprometido com despesas
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {metrics.salary > 0
                      ? `${((metrics.totalExpenses / metrics.salary) * 100).toFixed(1)}%`
                      : '0,0%'}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-transform duration-300 origin-left ${
                      metrics.isNegative
                        ? 'bg-rose-500'
                        : metrics.salary > 0 && metrics.totalExpenses / metrics.salary > 0.8
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{
                      transform: `scaleX(${
                        metrics.salary > 0
                          ? Math.min(metrics.totalExpenses / metrics.salary, 1)
                          : 0
                      })`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{metrics.filledExpenses.length} de 10 despesas preenchidas</span>
                  <span className="font-mono tabular-nums">
                    {metrics.isNegative
                      ? `Excede ${formatBRL(metrics.deficit)}`
                      : `Livre: ${formatBRL(metrics.remaining)}`}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Meta de Economia Mensal */}
          <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  2. Meta de economia mensal
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Compare quanto deseja guardar com o saldo que sobra no mês.
                </p>
              </div>
              {metrics.salary > 0 && canManageGoals && (
                <button
                  type="button"
                  onClick={handleApply20PercentGoal}
                  className="inline-flex h-8 items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  Usar 20% ({formatBRL(metrics.rule20)})
                </button>
              )}
            </div>

            <div className="mt-5">
              <label
                htmlFor="savings-goal-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Quanto desejo guardar por mês
              </label>
              <div className="relative mt-1.5">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-medium text-slate-400 dark:text-slate-500"
                >
                  R$
                </span>
                <input
                  id="savings-goal-input"
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  disabled={!canManageGoals}
                  value={state.savingsGoal}
                  onChange={(e) => handleSavingsGoalChange(e.target.value)}
                  onBlur={handleSavingsGoalBlur}
                  className="h-12 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-11 pr-4 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                />
              </div>
            </div>

            <div className="mt-auto pt-5">
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-600 dark:text-slate-400 text-xs">
                    Sobra no orçamento
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      metrics.isNegative
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {metrics.isNegative
                      ? `− ${formatBRL(metrics.deficit)}`
                      : formatBRL(metrics.remaining)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-600 dark:text-slate-400 text-xs">
                    Meta desejada
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatBRL(metrics.savingsGoal)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-600 dark:text-slate-400 text-xs">
                    Ainda pode gastar sem comprometer a meta
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      metrics.savingsGoal > 0 && !metrics.canAffordGoal
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {metrics.savingsGoal === 0
                      ? formatBRL(metrics.remaining)
                      : metrics.canAffordGoal
                      ? formatBRL(metrics.freeToSpendAfterGoal)
                      : 'R$ 0,00'}
                  </span>
                </div>

                {/* Goal feasibility status line */}
                {metrics.savingsGoal > 0 && (
                  <div
                    className={`mt-2 flex items-start gap-2 rounded-lg p-3 text-xs leading-relaxed ${
                      metrics.canAffordGoal
                        ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                    }`}
                  >
                    {metrics.canAffordGoal ? (
                      <>
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span>
                          Sua meta cabe no orçamento. Após guardar{' '}
                          <span className="font-mono font-semibold tabular-nums">
                            {formatBRL(metrics.savingsGoal)}
                          </span>
                          , ainda restam{' '}
                          <span className="font-mono font-semibold tabular-nums">
                            {formatBRL(metrics.freeToSpendAfterGoal)}
                          </span>{' '}
                          disponíveis no mês.
                        </span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                        <span>
                          Aviso: sua meta é maior que a sobra disponível. Faltam{' '}
                          <span className="font-mono font-semibold tabular-nums">
                            {formatBRL(metrics.goalShortfall)}
                          </span>{' '}
                          no mês para alcançar este valor.
                        </span>
                      </>
                    )}
                  </div>
                )}

                {metrics.savingsGoal === 0 && (
                  <p className="pt-1 text-xs text-slate-500 dark:text-slate-400">
                    Defina uma meta mensal para verificar se ela cabe no seu orçamento.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Row 2: Controle de Despesas (10 editable optional items) */}
        <section
          id="despesas"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 scroll-mt-44"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-6 py-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                3. Controle de despesas mensais
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Até 10 despesas opcionais. Edite o nome de cada categoria como preferir e deixe em
                branco o que não utilizar.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
              <span>{metrics.filledExpenses.length} de 10 preenchidas</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {formatBRL(metrics.totalExpenses)}
              </span>
            </div>
          </div>

          {/* Column headers (desktop) */}
          <div className="hidden sm:grid sm:grid-cols-[44px_minmax(0,1fr)_180px_84px_40px] items-center gap-3 border-b border-slate-100 dark:border-slate-800/80 px-6 py-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Nº</span>
            <span>Nome da despesa (editável)</span>
            <span className="text-right">Valor mensal (R$)</span>
            <span className="text-right">% renda</span>
            <span className="sr-only">Limpar</span>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {state.expenses.map((item, idx) => {
              const numericValue = parseCurrencyInput(item.value);
              const pct = metrics.salary > 0 ? (numericValue / metrics.salary) * 100 : 0;
              const isRenamed = item.name !== DEFAULT_EXPENSE_NAMES[idx];
              const numberLabel = String(item.id).padStart(2, '0');

              return (
                <li
                  key={item.id}
                  className="grid grid-cols-1 sm:grid-cols-[44px_minmax(0,1fr)_180px_84px_40px] items-center gap-2.5 sm:gap-3 px-4 sm:px-6 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
                >
                  {/* Number + Editable Name */}
                  <div className="hidden sm:flex items-center font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                    {numberLabel}
                  </div>

                  <div className="flex items-center gap-2 min-w-0">
                    <span className="sm:hidden font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500 w-6 shrink-0">
                      {numberLabel}
                    </span>
                    <div className="relative flex-1 min-w-0 flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Nome da despesa ${item.id}`}
                        disabled={!canEditBudget}
                        value={item.name}
                        onChange={(e) => handleExpenseNameChange(item.id, e.target.value)}
                        placeholder={`Despesa ${item.id}`}
                        className="h-10 w-full min-w-0 rounded-lg border border-transparent bg-transparent px-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 hover:border-slate-200 dark:hover:border-slate-700 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                      />
                      {isRenamed && canEditBudget && (
                        <button
                          type="button"
                          onClick={() => handleRestoreExpenseName(item.id)}
                          title={`Restaurar nome "${DEFAULT_EXPENSE_NAMES[idx]}"`}
                          aria-label={`Restaurar nome sugerido ${DEFAULT_EXPENSE_NAMES[idx]}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Value input + mobile percentage & clear */}
                  <div className="flex items-center gap-2 sm:contents pl-8 sm:pl-0">
                    <div className="relative flex-1 sm:flex-none">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400 dark:text-slate-500"
                      >
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Valor de ${item.name || `Despesa ${item.id}`}`}
                        placeholder="0,00"
                        disabled={!canEditBudget}
                        value={item.value}
                        onChange={(e) => handleExpenseValueChange(item.id, e.target.value)}
                        onBlur={() => handleExpenseValueBlur(item.id)}
                        className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-9 pr-3 text-right font-mono text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                      />
                    </div>

                    <div className="text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 w-14 sm:w-auto shrink-0">
                      {metrics.salary > 0 && numericValue > 0 ? `${pct.toFixed(1)}%` : '—'}
                    </div>

                    <div className="flex justify-end w-9 shrink-0">
                      {item.value && canEditBudget ? (
                        <button
                          type="button"
                          onClick={() => handleClearExpense(item.id)}
                          aria-label={`Limpar valor de ${item.name || `Despesa ${item.id}`}`}
                          title="Limpar valor"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="h-9 w-9" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Total footer row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 px-6 py-4 rounded-b-xl">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {metrics.filledExpenses.length === 0
                ? 'Nenhuma despesa preenchida ainda. Os campos não utilizados podem ficar em branco.'
                : `Soma automática de ${metrics.filledExpenses.length} despesa${
                    metrics.filledExpenses.length > 1 ? 's' : ''
                  } preenchida${metrics.filledExpenses.length > 1 ? 's' : ''}.`}
            </span>
            <div className="flex items-baseline gap-3">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Total de despesas
              </span>
              <span className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBRL(metrics.totalExpenses)}
              </span>
            </div>
          </div>
        </section>

        {/* Row 3: Calculadora de Economia (1 a 5 anos) */}
        <section
          id="economia"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 scroll-mt-44"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                4. Calculadora de economia
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Veja quanto você pode acumular guardando sua meta todos os meses, de 1 a 5 anos.
              </p>
            </div>

            {/* Interactive period segmented control */}
            <div
              role="group"
              aria-label="Selecionar período da projeção"
              className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1 shrink-0"
            >
              {PROJECTION_YEARS.map((year) => {
                const active = state.selectedYears === year;
                return (
                  <button
                    key={year}
                    type="button"
                    onClick={() => handleSelectYears(year)}
                    aria-pressed={active}
                    className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      active
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {year} {year === 1 ? 'ano' : 'anos'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left highlight column */}
            <div className="lg:col-span-5 space-y-5 lg:pr-6 lg:border-r lg:border-slate-100 dark:lg:border-slate-800">
              <div>
                <label
                  htmlFor="calc-monthly-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Valor mensal que desejo guardar
                </label>
                <div className="relative mt-1.5">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400 dark:text-slate-500"
                  >
                    R$
                  </span>
                  <input
                    id="calc-monthly-input"
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    disabled={!canManageGoals}
                    value={state.savingsGoal}
                    onChange={(e) => handleSavingsGoalChange(e.target.value)}
                    onBlur={handleSavingsGoalBlur}
                    className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-11 pr-4 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Sincronizado automaticamente com o campo Meta de economia mensal.
                </p>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <PiggyBank
                    className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    Projeção em {metrics.selectedProjection.years}{' '}
                    {metrics.selectedProjection.years === 1 ? 'ano' : 'anos'} (
                    {metrics.selectedProjection.months} meses)
                  </span>
                </div>
                <p className="mt-2 font-mono text-3xl sm:text-4xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatBRL(metrics.selectedProjection.total)}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Cálculo linear sem juros: {formatBRL(metrics.savingsGoal)} ×{' '}
                  {metrics.selectedProjection.months} meses.
                </p>
              </div>
            </div>

            {/* Right 12-60 months progression bars */}
            <div className="lg:col-span-7 space-y-3.5">
              {metrics.projections.map((p) => {
                const isSelected = p.years === state.selectedYears;
                const widthRatio = metrics.savingsGoal > 0 ? p.total / maxProjection : 0;
                return (
                  <button
                    key={p.years}
                    type="button"
                    onClick={() => handleSelectYears(p.years)}
                    className={`group w-full text-left rounded-lg px-3.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      isSelected
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/35'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <span
                        className={`text-sm font-medium ${
                          isSelected
                            ? 'text-emerald-800 dark:text-emerald-300'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {p.months} meses · {p.years} {p.years === 1 ? 'ano' : 'anos'}
                      </span>
                      <span
                        className={`font-mono text-sm sm:text-base font-semibold tabular-nums ${
                          isSelected
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {formatBRL(p.total)}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-transform duration-300 origin-left ${
                          isSelected
                            ? 'bg-emerald-600 dark:bg-emerald-500'
                            : 'bg-slate-300 dark:bg-slate-600 group-hover:bg-emerald-400/80 dark:group-hover:bg-emerald-500/70'
                        }`}
                        style={{ transform: `scaleX(${widthRatio})` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Row 4: Regra 50/30/20 */}
        <section
          id="regra"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 scroll-mt-44"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                5. Regra 50/30/20
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Divisão sugerida do seu salário líquido mensal ({formatBRL(metrics.salary)}).
              </p>
            </div>
          </div>

          {/* Visual 50/30/20 proportion bar */}
          <div
            className="mt-5 flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
            role="img"
            aria-label="Gráfico proporcional da regra 50/30/20: 50% necessidades, 30% desejos e 20% economias"
          >
            <div className="w-[50%] bg-blue-600 dark:bg-blue-500" title="50% Necessidades" />
            <div className="w-[30%] bg-amber-500 dark:bg-amber-400" title="30% Desejos" />
            <div className="w-[20%] bg-emerald-600 dark:bg-emerald-500" title="20% Economias" />
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6 md:divide-x md:divide-slate-100 dark:md:divide-slate-800">
            {/* 50% Necessidades */}
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-blue-700 dark:text-blue-400">
                  50% · Necessidades
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBRL(metrics.rule50)}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Moradia, água, energia, internet, alimentação, transporte e escola.
              </p>
              {metrics.salary > 0 && (
                <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  {metrics.totalExpenses <= metrics.rule50
                    ? `Suas despesas totais (${formatBRL(metrics.totalExpenses)}) estão dentro de 50%.`
                    : `Despesas totais superam 50% em ${formatBRL(
                        metrics.totalExpenses - metrics.rule50
                      )}.`}
                </p>
              )}
            </div>

            {/* 30% Desejos */}
            <div className="min-w-0 md:pl-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                  30% · Desejos
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBRL(metrics.rule30)}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Lazer, passeios, assinaturas, compras não essenciais e estilo de vida.
              </p>
              {metrics.salary > 0 && (
                <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  Teto somado (50% + 30%): {formatBRL(metrics.rule50 + metrics.rule30)}/mês.
                </p>
              )}
            </div>

            {/* 20% Economias */}
            <div className="min-w-0 md:pl-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                  20% · Economias
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBRL(metrics.rule20)}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Reserva de emergência, investimentos, metas de curto e longo prazo.
              </p>
              {metrics.salary > 0 && (
                <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  {metrics.savingsGoal === 0
                    ? `Meta atual ainda não definida.`
                    : metrics.savingsGoal >= metrics.rule20
                    ? `Sua meta (${formatBRL(metrics.savingsGoal)}) atingiu ou superou 20%.`
                    : `Sua meta está ${formatBRL(
                        metrics.rule20 - metrics.savingsGoal
                      )} abaixo de 20%.`}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Row 5: Compartilhamento (WhatsApp) e Gerenciamento de Dados */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                6. Compartilhar resumo e gerenciar dados
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-xl">
                Copie um resumo pronto para enviar pelo WhatsApp com salário, despesas, sobra
                mensal, meta de economia e projeção de 1 a 5 anos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {canExport && (
                <button
                  type="button"
                  onClick={handleCopyWhatsApp}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copiar resumo para WhatsApp
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowPreview((prev) => !prev)}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                {showPreview ? (
                  <>
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                    Ocultar prévia
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    Ver prévia
                  </>
                )}
              </button>

              {canEditBudget && (
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Limpar dados
                </button>
              )}
            </div>
          </div>

          {showPreview && (
            <div className="mt-5 border-t border-slate-100 dark:border-slate-800 pt-5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Prévia da mensagem para WhatsApp
                </span>
                {canExport && (
                  <button
                    type="button"
                    onClick={handleCopyWhatsApp}
                    className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Copiar texto
                  </button>
                )}
              </div>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-50 dark:bg-slate-950/70 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800">
                {whatsappSummary}
              </pre>
            </div>
          )}
        </section>

        {/* Row 6: Cadastro de Permissões de Acesso (Admin) ou Resumo de Permissões (Usuário) */}
        {canManagePermissions ? (
          <PermissionsPanel
            currentUserUid={currentUser.uid}
            currentUserEmail={currentUser.email || ''}
            onNotify={showToast}
          />
        ) : (
          <section
            id="permissoes"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 scroll-mt-44"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Seu perfil e permissões de acesso
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Conta autenticada: <span className="font-mono">{currentUser.email}</span> · Nível:{' '}
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {permissions ? ROLE_LABELS[permissions.role] : 'Operador / Editor'}
                  </span>
                </p>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {[
                  canEditBudget ? 'Editar orçamento' : 'Somente leitura no orçamento',
                  canManageGoals ? 'Alterar metas' : null,
                  canExport ? 'Exportar HTML e WhatsApp' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 pt-6 pb-10 mt-8">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 text-xs text-slate-500 dark:text-slate-400">
          <p>
            Meu Dinheiro 2.1 · Sincronizado na nuvem para {currentUser.email}.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {hasAnyData && canEditBudget && (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0"
              >
                Zerar orçamento
              </button>
            )}
            {canExport && (
              <a
                href="/meu_dinheiro_controle_financeiro_2_1.html"
                download="meu_dinheiro_controle_financeiro_2_1.html"
                onClick={() =>
                  showToast('success', 'Baixando meu_dinheiro_controle_financeiro_2_1.html')
                }
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                Baixar arquivo HTML único
              </a>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 font-medium text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Sair da conta
            </button>
          </div>
        </div>
      </footer>

      <ConfirmModal
        open={confirmOpen}
        title="Limpar todos os dados?"
        description="Esta ação apaga seu salário, a meta de economia e os valores lançados nas despesas salvos neste navegador. Os nomes sugeridos das 10 categorias serão restaurados."
        confirmLabel="Sim, limpar tudo"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmClearAll}
        onCancel={() => setConfirmOpen(false)}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
