'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { motion } from 'motion/react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  Sun,
  Moon,
  User as UserIcon,
  AlertCircle,
  CheckCircle2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  ArrowLeft,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import { auth, googleProvider } from '@/lib/firebase';
import { MAX_EMAIL_LEN, MAX_NAME_LEN, sanitizeString } from '@/lib/accessControl';

type AuthMode = 'login' | 'register' | 'reset';

interface LoginScreenProps {
  isDark: boolean;
  onToggleTheme: () => void;
  unverifiedUser: User | null;
  onVerifiedRefresh: () => Promise<void>;
}

function mapAuthError(error: unknown): { message: string; needsConsoleEnable?: boolean } {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'E-mail ou senha incorretos. Verifique seus dados e tente novamente.' };
    case 'auth/invalid-email':
      return { message: 'Informe um endereço de e-mail válido.' };
    case 'auth/email-already-in-use':
      return { message: 'Já existe uma conta cadastrada com este e-mail. Tente fazer login.' };
    case 'auth/weak-password':
      return { message: 'A senha deve ter pelo menos 6 caracteres.' };
    case 'auth/too-many-requests':
      return { message: 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.' };
    case 'auth/popup-closed-by-user':
      return { message: 'A janela de login com o Google foi fechada antes da conclusão.' };
    case 'auth/popup-blocked':
      return { message: 'O navegador bloqueou a janela do Google. Permita pop-ups para continuar.' };
    case 'auth/operation-not-allowed':
      return {
        message:
          'O login por E-mail e Senha ainda não está ativado neste projeto Firebase. Ative o provedor "E-mail/senha" no Firebase Console (Authentication > Sign-in method) ou entre imediatamente usando sua conta Google.',
        needsConsoleEnable: true,
      };
    case 'auth/user-disabled':
      return { message: 'Esta conta foi desativada no sistema de autenticação.' };
    default:
      return {
        message:
          error instanceof Error && error.message
            ? error.message
            : 'Não foi possível concluir a autenticação. Tente novamente.',
      };
  }
}

export default function LoginScreen({
  isDark,
  onToggleTheme,
  unverifiedUser,
  onVerifiedRefresh,
}: LoginScreenProps) {
  const [mode, setMode] = useState<AuthMode>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('email')) return 'register';
    }
    return 'login';
  });
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      return sanitizeString(p.get('email') || '', MAX_EMAIL_LEN);
    }
    return '';
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [showConsoleHint, setShowConsoleHint] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg('');
    setInfoMsg('');
    setShowConsoleHint(false);
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setShowConsoleHint(false);
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setShowConsoleHint(false);

    const cleanEmail = sanitizeString(email, MAX_EMAIL_LEN);
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Informe um endereço de e-mail válido.');
      return;
    }

    if (mode === 'reset') {
      setSubmitting(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg(
          'Se este e-mail estiver cadastrado, enviamos um link para redefinir sua senha.'
        );
      } catch (err) {
        const mapped = mapAuthError(err);
        setErrorMsg(mapped.message);
        setShowConsoleHint(Boolean(mapped.needsConsoleEnable));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg('A senha deve ter no mínimo 6 caracteres.');
      return;
    }

    if (mode === 'register') {
      const cleanName = sanitizeString(fullName, MAX_NAME_LEN);
      if (cleanName.length < 2) {
        setErrorMsg('Informe seu nome completo para criar a conta.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('A confirmação da senha não confere.');
        return;
      }

      setSubmitting(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: cleanName });
        await sendEmailVerification(cred.user);
        setInfoMsg('Conta criada! Enviamos um e-mail de verificação para liberar o acesso.');
      } catch (err) {
        const mapped = mapAuthError(err);
        setErrorMsg(mapped.message);
        setShowConsoleHint(Boolean(mapped.needsConsoleEnable));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Login mode
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
      setShowConsoleHint(Boolean(mapped.needsConsoleEnable));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser) return;
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      await sendEmailVerification(unverifiedUser);
      setInfoMsg('E-mail de verificação reenviado. Verifique sua caixa de entrada e spam.');
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshVerification = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      await onVerifiedRefresh();
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOutUnverified = async () => {
    setErrorMsg('');
    setInfoMsg('');
    await signOut(auth);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 transition-colors duration-200">
      {/* Top Bar */}
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <BrandLogo />
            </Link>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Página inicial</span>
              <span className="sm:hidden">Início</span>
            </Link>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {isDark ? (
                <>
                  <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span className="hidden sm:inline">Modo claro</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  <span className="hidden sm:inline">Modo escuro</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Auth Area */}
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"
        >
          {/* Left Context Column */}
          <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Acesso autenticado · Controle financeiro</span>
              </div>
              <h1 className="mt-4 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                Controle financeiro com acesso e permissões por perfil
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Entre com seu e-mail e senha ou sua conta Google para acessar seu orçamento mensal,
                metas de economia e painel de permissões de acesso.
              </p>
            </div>

            <div className="mt-8 border-t border-slate-100 dark:border-slate-800 pt-6">
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Níveis de acesso disponíveis
              </h2>
              <dl className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-[128px_minmax(0,1fr)] gap-1 sm:gap-3 py-2.5 first:pt-0 last:pb-0">
                  <dt className="font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    Administrador
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Orçamento completo e cadastro de permissões
                  </dd>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[128px_minmax(0,1fr)] gap-1 sm:gap-3 py-2.5 first:pt-0 last:pb-0">
                  <dt className="font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    Operador / Editor
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Lançamento de renda, despesas e metas
                  </dd>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[128px_minmax(0,1fr)] gap-1 sm:gap-3 py-2.5 first:pt-0 last:pb-0">
                  <dt className="font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    Visualizador
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Consulta ao placar e regra 50/30/20
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Right Form Card */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 flex flex-col justify-center">
            {unverifiedUser ? (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                    Confirme seu e-mail para continuar
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Enviamos um link de confirmação para{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {unverifiedUser.email}
                    </span>
                    . Clique no link do e-mail e depois em &ldquo;Já confirmei meu e-mail&rdquo;.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 p-3.5 text-xs text-rose-900 dark:text-rose-200"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/35 p-3.5 text-xs text-emerald-900 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleRefreshVerification}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Já confirmei meu e-mail
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleResendVerification}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    Reenviar confirmação
                  </button>

                  <button
                    type="button"
                    onClick={handleSignOutUnverified}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sair
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Auth Mode Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {mode === 'login'
                        ? 'Entrar na conta'
                        : mode === 'register'
                        ? 'Criar nova conta'
                        : 'Recuperar senha'}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {mode === 'login'
                        ? 'Acesse com seu e-mail e senha ou conta Google.'
                        : mode === 'register'
                        ? 'Cadastre seu acesso com e-mail e senha.'
                        : 'Informe o e-mail para receber o link de redefinição.'}
                    </p>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Modo de autenticação"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'login'}
                      onClick={() => switchMode('login')}
                      className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        mode === 'login'
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Entrar
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'register'}
                      onClick={() => switchMode('register')}
                      className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        mode === 'register'
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Criar conta
                    </button>
                  </div>
                </div>

                {/* Error & Info Messages */}
                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 p-3.5 text-xs leading-relaxed text-rose-900 dark:text-rose-200 space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      <span>{errorMsg}</span>
                    </div>
                    {showConsoleHint && (
                      <p className="pl-6 text-rose-800/90 dark:text-rose-300/90">
                        Dica: você já pode clicar em <strong>Entrar com Google</strong> abaixo para
                        acessar agora mesmo sem precisar ativar provedores adicionais.
                      </p>
                    )}
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/35 p-3.5 text-xs leading-relaxed text-emerald-900 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {/* Form */}
                <form onSubmit={handleEmailAuth} className="mt-5 space-y-4">
                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="auth-fullname"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Nome completo
                      </label>
                      <div className="relative mt-1.5">
                        <UserIcon
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-fullname"
                          type="text"
                          required
                          maxLength={MAX_NAME_LEN}
                          placeholder="Seu nome"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      E-mail
                    </label>
                    <div className="relative mt-1.5">
                      <Mail
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-email"
                        type="email"
                        required
                        autoComplete="email"
                        maxLength={MAX_EMAIL_LEN}
                        placeholder="nome@exemplo.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>

                  {mode !== 'reset' && (
                    <div>
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="auth-password"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Senha
                        </label>
                        {mode === 'login' && (
                          <button
                            type="button"
                            onClick={() => switchMode('reset')}
                            className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            Esqueci minha senha
                          </button>
                        )}
                      </div>
                      <div className="relative mt-1.5">
                        <Lock
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete={
                            mode === 'register' ? 'new-password' : 'current-password'
                          }
                          placeholder="Mínimo de 6 caracteres"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-10 pr-11 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="auth-confirm-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Confirmar senha
                      </label>
                      <div className="relative mt-1.5">
                        <Lock
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-confirm-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          placeholder="Repita a senha"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="h-11 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex flex-1 min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    >
                      {submitting
                        ? 'Processando...'
                        : mode === 'login'
                        ? 'Entrar com e-mail e senha'
                        : mode === 'register'
                        ? 'Cadastrar conta'
                        : 'Enviar link de recuperação'}
                    </button>

                    {mode === 'reset' && (
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        Voltar ao login
                      </button>
                    )}
                  </div>
                </form>

                {mode !== 'reset' && (
                  <>
                    <div className="relative my-5 flex items-center">
                      <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                      <span className="px-3 text-xs text-slate-400 dark:text-slate-500">
                        ou acesse rapidamente
                      </span>
                      <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                    </div>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleGoogleSignIn}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    >
                      Entrar com Google
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </motion.div>
      </main>
    </div>
  );
}
