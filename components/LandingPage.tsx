'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  Menu,
  Moon,
  PiggyBank,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import heroDeskImg from '@/src/assets/images/hero_finance_planning_1798430210104.jpg';
import familyBudgetImg from '@/src/assets/images/lifestyle_family_budget_1798430209658.jpg';
import {
  type CommercialSettings,
  getEnvCommercialDefaults,
  loadCommercialSettings,
} from '@/lib/accessControl';
import {
  PROJECTION_YEARS,
  calculateFinanceMetrics,
  createEmptyFinanceState,
  formatBRL,
  type FinanceState,
} from '@/lib/finance';
import {
  getServerThemeSnapshot,
  getThemeSnapshot,
  subscribeTheme,
  toggleAppTheme,
} from '@/lib/theme';

interface PlanOption {
  id: 'mensal' | 'vitalicio';
  name: string;
  tagline: string;
  priceLabel: string;
  billingNote: string;
  recommended?: boolean;
  ctaLabel: string;
  features: string[];
}

const PLANS: PlanOption[] = [
  {
    id: 'mensal',
    name: 'Plano Mensal',
    tagline: 'Para organizar seu orçamento na nuvem mês a mês, sem fidelidade.',
    priceLabel: 'R$ 19,90',
    billingNote: 'por mês · cancele quando quiser',
    ctaLabel: 'Assinar na Kiwify',
    features: [
      'Placar financeiro fixo com cálculo em tempo real',
      '10 categorias editáveis e meta mensal com alertas de déficit',
      'Calculadora de economia de 1 a 5 anos e regra 50/30/20',
      'Resumo pronto para WhatsApp e salvamento seguro na nuvem',
    ],
  },
  {
    id: 'vitalicio',
    name: 'Licença Vitalícia Completa',
    tagline: 'Pagamento único com acesso definitivo na web, arquivo HTML offline e permissões.',
    priceLabel: 'R$ 97,00',
    billingNote: 'pagamento único · sem mensalidade',
    recommended: true,
    ctaLabel: 'Garantir acesso na Kiwify',
    features: [
      'Tudo do Plano Mensal liberado sem cobranças recorrentes',
      'Download do arquivo HTML único para abrir em qualquer dispositivo',
      'Uso ilimitado offline no computador ou celular, mesmo sem internet',
      'Painel de permissões (Administrador, Editor e Visualizador) e atualizações 2.x',
    ],
  },
];

interface SimulatorPreset {
  id: string;
  label: string;
  salary: string;
  goal: string;
  expenses: [string, string, string, string];
}

const SIMULATOR_PRESETS: SimulatorPreset[] = [
  {
    id: 'familia',
    label: 'Casal com filhos',
    salary: '6800',
    goal: '1100',
    expenses: ['1850', '1250', '780', '890'],
  },
  {
    id: 'autonomo',
    label: 'Profissional autônomo',
    salary: '5200',
    goal: '950',
    expenses: ['1400', '920', '640', '410'],
  },
  {
    id: 'enxuto',
    label: 'Orçamento enxuto',
    salary: '3200',
    goal: '500',
    expenses: ['980', '690', '340', '220'],
  },
];

const FAQ_ITEMS = [
  {
    id: 'faq-install',
    question: 'Preciso instalar algum programa ou planilha pesada?',
    answer:
      'Não. O Meu Dinheiro 2.1 funciona direto no navegador do computador ou celular. Na Licença Vitalícia Completa você também pode baixar o arquivo HTML único para abrir localmente com um clique, mesmo sem conexão com a internet.',
  },
  {
    id: 'faq-single-payment',
    question: 'O pagamento único dá acesso definitivo sem mensalidades?',
    answer:
      'Sim. Ao escolher a Licença Vitalícia Completa você paga uma única vez e mantém o acesso ao aplicativo web, ao painel de permissões e ao arquivo HTML offline sem cobranças recorrentes.',
  },
  {
    id: 'faq-privacy',
    question: 'Meus valores de salário e despesas ficam privados?',
    answer:
      'Sim. Na versão web os lançamentos são protegidos por autenticação individual e regras de acesso por usuário. No arquivo HTML offline tudo fica salvo exclusivamente no armazenamento local do seu próprio navegador.',
  },
  {
    id: 'faq-rbac',
    question: 'Como funciona o cadastro de permissões para família ou equipe?',
    answer:
      'O administrador define por e-mail quem pode atuar como Administrador, Operador/Editor (lança renda, despesas e metas) ou Visualizador (acompanha apenas o placar e a regra 50/30/20), podendo ativar ou suspender o acesso a qualquer momento.',
  },
  {
    id: 'faq-guarantee',
    question: 'Existe garantia caso o aplicativo não atenda à minha rotina?',
    answer:
      'Sim. A compra é processada pela Kiwify e conta com 7 dias de garantia incondicional. Se dentro desse prazo você perceber que o modelo não se adapta ao seu controle mensal, basta solicitar o reembolso integral direto pela Kiwify.',
  },
];

const TESTIMONIALS = [
  {
    name: 'Camila Ferreira Duarte',
    role: 'Coordenadora Administrativa · Campinas, SP',
    quote:
      'Antes eu anotava contas fixas no bloco de notas e só descobria que o mês ia fechar no vermelho depois do vencimento do cartão. Hoje lanço as dez categorias em cinco minutos e vejo na hora se a meta de reserva ainda cabe no salário.',
  },
  {
    name: 'Rafael Nogueira Costa',
    role: 'Técnico em Automação · Joinville, SC',
    quote:
      'O que me convenceu foi o arquivo único em HTML junto com o acesso web. Uso no computador do trabalho mesmo offline e, no fim do dia, envio o resumo pronto pelo WhatsApp para alinhar os gastos da casa com minha esposa.',
  },
  {
    name: 'Patrícia Mendes Oliveira',
    role: 'Consultora Financeira · Belo Horizonte, MG',
    quote:
      'A regra 50/30/20 calculada automaticamente sobre o salário líquido e a projeção de 1 a 5 anos simplificam conversas que antes travavam em planilhas cheias de fórmulas quebradas.',
  },
];

export default function LandingPage() {
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const isDark = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  // Image resilience states (Zero-Broken-Image policy)
  const [heroImgError, setHeroImgError] = useState(false);
  const [familyImgError, setFamilyImgError] = useState(false);

  // Interactive mini-simulator state
  const [activePreset, setActivePreset] = useState<string>('familia');
  const [simSalary, setSimSalary] = useState<string>('6800');
  const [simGoal, setSimGoal] = useState<string>('1100');
  const [simExpenses, setSimExpenses] = useState<[string, string, string, string]>([
    '1850',
    '1250',
    '780',
    '890',
  ]);
  const [simYears, setSimYears] = useState<number>(3);

  // FAQ accordion & mobile nav menu
  const [openFaqId, setOpenFaqId] = useState<string>('faq-install');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Kiwify commercial checkout settings
  const [commercial, setCommercial] = useState<CommercialSettings>(() =>
    getEnvCommercialDefaults()
  );
  const [pendingPlanNotice, setPendingPlanNotice] = useState<PlanOption | null>(null);

  useEffect(() => {
    let active = true;
    loadCommercialSettings()
      .then((settings) => {
        if (!active) return;
        setCommercial(settings);
      })
      .catch(() => {
        // Ignore and keep fallback defaults
      });
    return () => {
      active = false;
    };
  }, []);

  const simFinanceState: FinanceState = useMemo(() => {
    const base = createEmptyFinanceState();
    base.salary = simSalary;
    base.savingsGoal = simGoal;
    base.selectedYears = simYears;
    base.expenses[0].value = simExpenses[0]; // Moradia
    base.expenses[4].value = simExpenses[1]; // Alimentação
    base.expenses[5].value = simExpenses[2]; // Transporte
    base.expenses[8].value = simExpenses[3]; // Escola Filhos
    return base;
  }, [simSalary, simGoal, simExpenses, simYears]);

  const simMetrics = useMemo(() => calculateFinanceMetrics(simFinanceState), [simFinanceState]);

  const handleToggleTheme = useCallback(() => {
    toggleAppTheme();
  }, []);

  const handleScrollTo = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
      e.preventDefault();
      setMobileMenuOpen(false);
      if (sectionId === 'topo') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    []
  );

  const applyPreset = (preset: SimulatorPreset) => {
    setActivePreset(preset.id);
    setSimSalary(preset.salary);
    setSimGoal(preset.goal);
    setSimExpenses([...preset.expenses]);
  };

  const handleSimExpenseChange = (index: 0 | 1 | 2 | 3, val: string) => {
    setActivePreset('custom');
    setSimExpenses((prev) => {
      const next: [string, string, string, string] = [...prev];
      next[index] = val;
      return next;
    });
  };

  const getKiwifyUrlForPlan = (planId: PlanOption['id']): string => {
    return planId === 'mensal' ? commercial.kiwifyMensalUrl : commercial.kiwifyVitalicioUrl;
  };

  return (
    <div
      id="topo"
      className="min-h-screen overflow-x-clip flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 transition-colors duration-200"
    >
      {/* Top Bar Contract: exactly 3 zones separated cleanly */}
      <header className="relative md:sticky md:top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] shadow-xs dark:shadow-slate-950/50">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 sm:gap-8 px-3.5 sm:px-6 lg:px-8">
          {/* Zone 1: Brand wordmark */}
          <a
            href="#topo"
            onClick={(e) => handleScrollTo(e, 'topo')}
            className="inline-flex items-center whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <span className="sm:hidden">
              <BrandLogo size="sm" />
            </span>
            <span className="hidden sm:inline-flex">
              <BrandLogo />
            </span>
          </a>

          {/* Zone 2: 4 single-line nav links */}
          <nav
            aria-label="Navegação da página inicial"
            className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            <a
              href="#simulador"
              onClick={(e) => handleScrollTo(e, 'simulador')}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Simulador
            </a>
            <a
              href="#recursos"
              onClick={(e) => handleScrollTo(e, 'recursos')}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Recursos
            </a>
            <a
              href="#planos"
              onClick={(e) => handleScrollTo(e, 'planos')}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Planos
            </a>
            <a
              href="#duvidas"
              onClick={(e) => handleScrollTo(e, 'duvidas')}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Dúvidas
            </a>
          </nav>

          {/* Zone 3: Primary action + Mobile Menu toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/app"
              className="inline-flex h-9 sm:h-10 items-center justify-center gap-1.5 sm:gap-2 rounded-lg bg-emerald-600 px-3 sm:px-4 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <span className="sm:hidden">Entrar</span>
              <span className="hidden sm:inline">Acessar aplicativo</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
              aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu de navegação'}
              className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <nav
            id="landing-mobile-menu"
            aria-label="Menu de navegação móvel"
            className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-4 py-3 space-y-1"
          >
            <a
              href="#simulador"
              onClick={(e) => handleScrollTo(e, 'simulador')}
              className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              Simulador
            </a>
            <a
              href="#recursos"
              onClick={(e) => handleScrollTo(e, 'recursos')}
              className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              Recursos
            </a>
            <a
              href="#planos"
              onClick={(e) => handleScrollTo(e, 'planos')}
              className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              Planos
            </a>
            <a
              href="#duvidas"
              onClick={(e) => handleScrollTo(e, 'duvidas')}
              className="flex min-h-[42px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              Dúvidas
            </a>
            <div className="pt-2 mt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  handleToggleTheme();
                  setMobileMenuOpen(false);
                }}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
              >
                {hydrated && isDark ? (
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
              <Link
                href="/app"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <span>Acessar aplicativo</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* 1. HERO SECTION */}
        <section className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-14 lg:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              {/* Left Proposition Column */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6 flex flex-col justify-between min-w-0"
              >
                <div>
                  <p className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-400">
                    Controle financeiro mensal · Web na nuvem e HTML offline
                  </p>

                  <h1 className="mt-4 text-[clamp(2.15rem,4vw,3.35rem)] font-bold tracking-tight leading-[1.08] text-slate-900 dark:text-slate-100 text-balance">
                    Saiba quanto sobra do seu salário no instante em que lança cada conta.
                  </h1>

                  <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                    O Meu Dinheiro 2.1 substitui planilhas travadas por um placar financeiro fixo
                    com 10 despesas editáveis, verificação automática de meta mensal, projeção de
                    economia em até 60 meses e divisão pela regra 50/30/20.
                  </p>

                  <div className="mt-7 flex flex-wrap items-center gap-4">
                    <a
                      href="#planos"
                      onClick={(e) => handleScrollTo(e, 'planos')}
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    >
                      <span>Garantir meu acesso</span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </a>

                    <Link
                      href="/app"
                      className="inline-flex min-h-[46px] items-center justify-center gap-1.5 px-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
                    >
                      Já tenho conta · Entrar no app
                    </Link>
                  </div>
                </div>

                {/* Quiet metadata & theme toggle below hero CTA */}
                <div className="mt-8 pt-6 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span>Liberação imediata · Garantia incondicional de 7 dias · Moeda em R$</span>
                  <button
                    type="button"
                    onClick={handleToggleTheme}
                    aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    {hydrated && isDark ? (
                      <>
                        <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                        <span>Modo claro</span>
                      </>
                    ) : (
                      <>
                        <Moon className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                        <span>Modo escuro</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>

              {/* Right Focal Visual Column */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6 min-w-0"
              >
                <div className="relative h-64 sm:h-80 lg:h-full min-h-[320px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                  {!heroImgError ? (
                    <Image
                      src={heroDeskImg}
                      alt="Notebook exibindo gráficos financeiros claros do aplicativo Meu Dinheiro 2.1 em mesa de madeira sob luz natural"
                      fill
                      priority
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgError(true)}
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-emerald-50 dark:from-slate-900 dark:to-emerald-950/40 p-8 text-center">
                      <Wallet className="h-10 w-10 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Meu Dinheiro 2.1
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Painel de orçamento mensal em tempo real
                      </p>
                    </div>
                  )}
                </div>
              </motion.div>
            </div>

            {/* Full-width 4-column value strip below hero split */}
            <div className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x lg:divide-slate-200 dark:lg:divide-slate-800">
              <div className="lg:pr-6">
                <p className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Tempo real
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Placar financeiro fixo
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Salário líquido, total de despesas, sobra líquida e alerta de déficit atualizados a
                  cada dígito.
                </p>
              </div>
              <div className="lg:px-6">
                <p className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  10 categorias
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Despesas 100% editáveis
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Moradia, água, energia, internet, escola, cartão e o que mais você precisar editar.
                </p>
              </div>
              <div className="lg:px-6">
                <p className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  12 a 60 meses
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Projeção de 1 a 5 anos
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Compare quanto sua meta mensal acumula em 1, 2, 3, 4 e 5 anos automaticamente.
                </p>
              </div>
              <div className="lg:pl-6">
                <p className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Web + HTML único
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Nuvem e arquivo offline
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Acesse de qualquer dispositivo com login seguro ou baixe o HTML para rodar sem
                  internet.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. INTERACTIVE LIVE SIMULATOR (#simulador) */}
        <section id="simulador" className="py-14 sm:py-16 scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Demonstração interativa
                </p>
                <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                  Experimente o motor de cálculo antes de assinar
                </h2>
                <p className="mt-2 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
                  Escolha um cenário de exemplo ou digite seus próprios valores abaixo para ver o
                  placar mensal, a meta e a regra 50/30/20 reagirem instantaneamente.
                </p>
              </div>

              {/* Interactive scenario switcher */}
              <div
                role="group"
                aria-label="Cenários de demonstração"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-1 shrink-0"
              >
                {SIMULATOR_PRESETS.map((preset) => {
                  const active = activePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              {/* Live Mini Scoreboard */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-6 py-5 lg:divide-x lg:divide-slate-200 dark:lg:divide-slate-800">
                <div className="min-w-0">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Salário líquido
                  </span>
                  <p className="mt-1 font-mono text-lg sm:text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                    {formatBRL(simMetrics.salary)}
                  </p>
                </div>
                <div className="min-w-0 lg:pl-6">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Total de despesas
                  </span>
                  <p className="mt-1 font-mono text-lg sm:text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                    {formatBRL(simMetrics.totalExpenses)}
                  </p>
                </div>
                <div className="min-w-0 lg:pl-6">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {simMetrics.isNegative ? 'Falta no mês (déficit)' : 'Sobra no mês'}
                  </span>
                  <p
                    className={`mt-1 font-mono text-lg sm:text-xl font-semibold tabular-nums truncate ${
                      simMetrics.isNegative
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {simMetrics.isNegative
                      ? `− ${formatBRL(simMetrics.deficit)}`
                      : formatBRL(simMetrics.remaining)}
                  </p>
                </div>
                <div className="min-w-0 lg:pl-6">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Reserva em {simYears} {simYears === 1 ? 'ano' : 'anos'}
                  </span>
                  <p className="mt-1 font-mono text-lg sm:text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 truncate">
                    {formatBRL(simMetrics.selectedProjection.total)}
                  </p>
                </div>
              </div>

              {/* Simulator interactive inputs + summary breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                {/* Inputs column */}
                <div className="lg:col-span-7 p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="sim-salary"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Salário líquido mensal (R$)
                      </label>
                      <input
                        id="sim-salary"
                        type="text"
                        inputMode="decimal"
                        value={simSalary}
                        onChange={(e) => {
                          setActivePreset('custom');
                          setSimSalary(e.target.value);
                        }}
                        className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sim-goal"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Meta de economia mensal (R$)
                      </label>
                      <input
                        id="sim-goal"
                        type="text"
                        inputMode="decimal"
                        value={simGoal}
                        onChange={(e) => {
                          setActivePreset('custom');
                          setSimGoal(e.target.value);
                        }}
                        className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Amostra de despesas mensais (no app completo são 10 categorias editáveis)
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        { label: 'Moradia', idx: 0 as const },
                        { label: 'Alimentação', idx: 1 as const },
                        { label: 'Transporte', idx: 2 as const },
                        { label: 'Escola / Outras', idx: 3 as const },
                      ].map((item) => (
                        <div key={item.label}>
                          <label
                            htmlFor={`sim-exp-${item.idx}`}
                            className="block text-xs text-slate-500 dark:text-slate-400 truncate"
                          >
                            {item.label}
                          </label>
                          <input
                            id={`sim-exp-${item.idx}`}
                            type="text"
                            inputMode="decimal"
                            value={simExpenses[item.idx]}
                            onChange={(e) => handleSimExpenseChange(item.idx, e.target.value)}
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-right font-mono text-xs font-medium tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live Result & Horizon column */}
                <div className="lg:col-span-5 p-6 flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    <div>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Diagnóstico da meta mensal
                      </span>
                      <p
                        className={`mt-1 text-sm font-medium leading-relaxed ${
                          simMetrics.savingsGoal === 0
                            ? 'text-slate-600 dark:text-slate-300'
                            : simMetrics.canAffordGoal
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {simMetrics.savingsGoal === 0
                          ? 'Informe um valor de meta para testar a folga no orçamento.'
                          : simMetrics.canAffordGoal
                          ? `Sua meta cabe no orçamento. Ainda restam ${formatBRL(
                              simMetrics.freeToSpendAfterGoal
                            )} livres no mês.`
                          : `Aviso: sua meta ultrapassa o saldo disponível em ${formatBRL(
                              simMetrics.goalShortfall
                            )}.`}
                      </p>
                    </div>

                    <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          Regra 50/30/20 sugerida
                        </span>
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          Base: {formatBRL(simMetrics.salary)}
                        </span>
                      </div>
                      <dl className="grid grid-cols-3 gap-3 text-xs">
                        <div>
                          <dt className="text-blue-700 dark:text-blue-400 font-medium">50% Essencial</dt>
                          <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatBRL(simMetrics.rule50)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-amber-700 dark:text-amber-400 font-medium">30% Desejos</dt>
                          <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatBRL(simMetrics.rule30)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-emerald-700 dark:text-emerald-400 font-medium">20% Reserva</dt>
                          <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatBRL(simMetrics.rule20)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
                      {PROJECTION_YEARS.map((y) => (
                        <button
                          key={y}
                          type="button"
                          onClick={() => setSimYears(y)}
                          className={`min-h-[30px] rounded px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            simYears === y
                              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {y} {y === 1 ? 'ano' : 'anos'}
                        </button>
                      ))}
                    </div>
                    <a
                      href="#planos"
                      onClick={(e) => handleScrollTo(e, 'planos')}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
                    >
                      Liberar todas as 10 categorias →
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. CORE CAPABILITIES ASYMMETRIC BENTO (#recursos) */}
        <section
          id="recursos"
          className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 py-14 sm:py-16 scroll-mt-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Arquitetura do aplicativo
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                Tudo o que você precisa para fechar o mês no azul, sem telas confusas
              </h2>
            </div>

            <div className="mt-9 grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* 01 - Wide */}
              <article className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 p-6 sm:p-7 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      01. Placar financeiro sempre visível no topo
                    </h3>
                    <TrendingUp className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Enquanto você altera despesas ou testa cenários, o cabeçalho fixo exibe em tempo
                    real seu salário líquido, o total comprometido, quanto sobra no mês e o déficit
                    exato caso as contas ultrapassem a renda.
                  </p>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Atualização instantânea por dígito · Barra compacta dedicada no celular
                </p>
              </article>

              {/* 02 - Narrow */}
              <article className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 p-6 sm:p-7 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      02. 10 despesas editáveis
                    </h3>
                    <Wallet className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Já vem com sugestões práticas (Moradia, Água, Energia, Internet, Alimentação,
                    Transporte, Cartão, Escola Filhos), mas você renomeia ou deixa em branco o que
                    não usar.
                  </p>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Percentual automático sobre a renda por item
                </p>
              </article>

              {/* 03 - Narrow */}
              <article className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 p-6 sm:p-7 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      03. Meta mensal e regra 50/30/20
                    </h3>
                    <PiggyBank className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Informe quanto deseja poupar por mês. O sistema compara com a sobra disponível,
                    avisa imediatamente se exceder o orçamento e calcula o limite 50/30/20 sobre
                    seu salário.
                  </p>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Atalho de 1 clique para aplicar 20% do salário
                </p>
              </article>

              {/* 04 - Wide */}
              <article className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 p-6 sm:p-7 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      04. Calculadora de 1 a 5 anos, WhatsApp, HTML offline e permissões
                    </h3>
                    <Download className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Visualize a soma acumulada em 12, 24, 36, 48 e 60 meses, copie um resumo pronto
                    para enviar pelo WhatsApp, baixe a versão HTML autônoma para usar offline e
                    gerencie usuários com papéis de Administrador, Editor ou Visualizador.
                  </p>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Salvamento automático no navegador e sincronização segura por conta
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 4. REAL OUTCOMES & TESTIMONIALS (#resultados) */}
        <section id="resultados" className="py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              {/* Lifestyle Photo */}
              <div className="lg:col-span-5 min-w-0">
                <div className="relative h-72 sm:h-80 lg:h-full min-h-[340px] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                  {!familyImgError ? (
                    <Image
                      src={familyBudgetImg}
                      alt="Casal revisando o orçamento mensal doméstico em notebook sobre mesa de madeira"
                      fill
                      sizes="(max-width: 1024px) 100vw, 42vw"
                      referrerPolicy="no-referrer"
                      onError={() => setFamilyImgError(true)}
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-emerald-50 dark:from-slate-900 dark:to-emerald-950/40 p-8 text-center">
                      <Users className="h-10 w-10 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Decisões financeiras alinhadas em casa
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Attributable Testimonials */}
              <div className="lg:col-span-7 flex flex-col justify-between gap-6">
                <div>
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Uso na prática
                  </p>
                  <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                    Clareza mensal para quem decide o orçamento em família ou no próprio negócio
                  </h2>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
                  {TESTIMONIALS.map((item) => (
                    <blockquote key={item.name} className="py-5 first:pt-5 last:pb-5">
                      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                        &ldquo;{item.quote}&rdquo;
                      </p>
                      <footer className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </span>{' '}
                        · {item.role}
                      </footer>
                    </blockquote>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. PRICING & ACCESS SALE (#planos) */}
        <section
          id="planos"
          className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 py-14 sm:py-16 scroll-mt-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Planos e licenças de acesso
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                Escolha como deseja acessar o Meu Dinheiro 2.1
              </h2>
              <p className="mt-2 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
                Checkout seguro processado pela Kiwify via PIX, cartão de crédito ou boleto, com
                garantia incondicional de 7 dias e liberação imediata para o seu e-mail.
              </p>
            </div>

            <div className="mt-9 grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 items-stretch">
              {PLANS.map((plan) => {
                const kiwifyUrl = getKiwifyUrlForPlan(plan.id);
                const btnClasses = `inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  plan.recommended
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                    : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`;

                return (
                  <div
                    key={plan.id}
                    className={`flex min-w-0 flex-col justify-between rounded-xl border p-6 sm:p-7 ${
                      plan.recommended
                        ? 'border-emerald-600 dark:border-emerald-500 bg-slate-50/70 dark:bg-slate-900 ring-1 ring-emerald-600/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                          {plan.name}
                        </h3>
                        {plan.recommended && (
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                            Mais escolhido
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {plan.tagline}
                      </p>

                      <div className="mt-5 pb-5 border-b border-slate-200 dark:border-slate-800">
                        <p className="font-mono text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                          {plan.priceLabel}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {plan.billingNote}
                        </p>
                      </div>

                      <ul className="mt-5 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5 min-w-0">
                            <Check
                              className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span className="min-w-0 leading-snug break-words">{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-7 pt-4">
                      {kiwifyUrl ? (
                        <a
                          href={kiwifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={btnClasses}
                        >
                          <span>{plan.ctaLabel}</span>
                          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingPlanNotice(plan)}
                          className={btnClasses}
                        >
                          <span>{plan.ctaLabel}</span>
                          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. FAQ ACCORDION (#duvidas) */}
        <section id="duvidas" className="py-14 sm:py-16 scroll-mt-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div>
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Perguntas frequentes
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Dúvidas antes de garantir o acesso
              </h2>
            </div>

            <div className="mt-8 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`${item.id}-panel`}
                      onClick={() => setOpenFaqId((prev) => (prev === item.id ? '' : item.id))}
                      className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors"
                    >
                      <span>{item.question}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div
                        id={`${item.id}-panel`}
                        className="pb-5 text-sm leading-relaxed text-slate-600 dark:text-slate-400"
                      >
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom compact conversion strip */}
            <div className="mt-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Pronto para assumir o controle do seu orçamento mensal?
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  Garanta sua licença agora ou entre diretamente com sua conta cadastrada.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <a
                  href="#planos"
                  onClick={(e) => handleScrollTo(e, 'planos')}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Escolher meu plano
                </a>
                <Link
                  href="/app"
                  className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Entrar no app
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] py-8 pb-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <BrandLogo size="sm" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Controle financeiro mensal · Cálculos em tempo real · Web e HTML offline
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-600 dark:text-slate-400">
            <a
              href="#simulador"
              onClick={(e) => handleScrollTo(e, 'simulador')}
              className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
            >
              Simulador
            </a>
            <a
              href="#recursos"
              onClick={(e) => handleScrollTo(e, 'recursos')}
              className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
            >
              Recursos
            </a>
            <a
              href="#planos"
              onClick={(e) => handleScrollTo(e, 'planos')}
              className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
            >
              Planos
            </a>
            <Link
              href="/app"
              className="text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
            >
              Acessar aplicativo
            </Link>
            <button
              type="button"
              onClick={handleToggleTheme}
              className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
            >
              {hydrated && isDark ? 'Modo claro' : 'Modo escuro'}
            </button>
          </div>
        </div>
      </footer>

      {/* Kiwify Checkout Setup Notice Modal (shown when checkout link is not yet configured) */}
      {pendingPlanNotice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="kiwify-notice-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingPlanNotice(null);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Integração Kiwify · {pendingPlanNotice.name}
                </p>
                <h2
                  id="kiwify-notice-title"
                  className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  Link de checkout ainda não vinculado
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPendingPlanNotice(null)}
                aria-label="Fechar aviso"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Para direcionar este botão ao pagamento na Kiwify ({pendingPlanNotice.priceLabel}),
              entre no painel administrativo do aplicativo e cole o link oficial{' '}
              <span className="font-mono text-slate-900 dark:text-slate-100">
                https://pay.kiwify.com.br/...
              </span>{' '}
              em <strong>Cadastro de permissões e integração Kiwify</strong>.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingPlanNotice(null)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Fechar
              </button>
              <Link
                href="/app#permissoes"
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
              >
                <span>Configurar link no painel Admin</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
