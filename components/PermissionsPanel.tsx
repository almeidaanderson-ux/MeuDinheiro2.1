'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit3,
  Link2,
  Plus,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import ConfirmModal from './ConfirmModal';
import { copyTextToClipboard } from '@/lib/finance';
import {
  type AccessPermissionInput,
  type AccessPermissionRecord,
  type CommercialSettings,
  type UserProfileRecord,
  type UserRole,
  BOOTSTRAP_ADMIN_EMAIL,
  MAX_EMAIL_LEN,
  MAX_NAME_LEN,
  MAX_NOTES_LEN,
  MAX_URL_LEN,
  ROLE_LABELS,
  ROLE_PRESETS,
  createAccessPermission,
  deleteAccessPermission,
  getEnvCommercialDefaults,
  grantAdminAccess,
  isSafeHttpsUrl,
  listAccessPermissions,
  listAdminGrants,
  listRegisteredUsers,
  loadCommercialSettings,
  revokeAdminAccess,
  saveCommercialSettings,
  updateAccessPermission,
} from '@/lib/accessControl';

interface PermissionsPanelProps {
  currentUserUid: string;
  currentUserEmail: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const EMPTY_FORM: AccessPermissionInput = {
  email: '',
  fullName: '',
  role: 'editor',
  canEditBudget: true,
  canManageGoals: true,
  canExport: true,
  canManagePermissions: false,
  active: true,
  notes: '',
};

export default function PermissionsPanel({
  currentUserUid,
  currentUserEmail,
  onNotify,
}: PermissionsPanelProps) {
  const [records, setRecords] = useState<AccessPermissionRecord[]>([]);
  const [users, setUsers] = useState<UserProfileRecord[]>([]);
  const [adminUids, setAdminUids] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AccessPermissionInput>(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<AccessPermissionRecord | null>(null);
  const [kiwifySettings, setKiwifySettings] = useState<CommercialSettings>(() =>
    getEnvCommercialDefaults()
  );
  const [savingKiwify, setSavingKiwify] = useState(false);

  const [asyncError, setAsyncError] = useState<Error | null>(null);

  if (asyncError) {
    throw asyncError;
  }

  const refreshAll = useCallback(async () => {
    try {
      const [perms, registeredUsers, admins, commercial] = await Promise.all([
        listAccessPermissions(),
        listRegisteredUsers(),
        listAdminGrants(),
        loadCommercialSettings(),
      ]);
      setRecords(perms);
      setUsers(registeredUsers);
      setAdminUids(admins);
      setKiwifySettings(commercial);
    } catch (err) {
      setAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      listAccessPermissions(),
      listRegisteredUsers(),
      listAdminGrants(),
      loadCommercialSettings(),
    ])
      .then(([perms, registeredUsers, admins, commercial]) => {
        if (!active) return;
        setRecords(perms);
        setUsers(registeredUsers);
        setAdminUids(admins);
        setKiwifySettings(commercial);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setAsyncError(err instanceof Error ? err : new Error(String(err)));
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((item) => {
      if (roleFilter !== 'all' && item.role !== roleFilter) return false;
      if (!q) return true;
      return (
        item.email.toLowerCase().includes(q) ||
        item.fullName.toLowerCase().includes(q) ||
        ROLE_LABELS[item.role].toLowerCase().includes(q)
      );
    });
  }, [records, roleFilter, searchTerm]);

  const handleRoleChange = (role: UserRole) => {
    const preset = ROLE_PRESETS[role];
    setForm((prev) => ({
      ...prev,
      role,
      ...preset,
    }));
  };

  const resetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleEdit = (rec: AccessPermissionRecord) => {
    setEditingId(rec.id);
    setForm({
      email: rec.email,
      fullName: rec.fullName,
      role: rec.role,
      canEditBudget: rec.canEditBudget,
      canManageGoals: rec.canManageGoals,
      canExport: rec.canExport,
      canManagePermissions: rec.canManagePermissions,
      active: rec.active,
      notes: rec.notes,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = form.email.trim().toLowerCase();
    const cleanName = form.fullName.trim();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      onNotify('error', 'Informe um e-mail válido para cadastrar a permissão.');
      return;
    }
    if (!cleanName) {
      onNotify('error', 'Informe o nome completo do usuário.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateAccessPermission(editingId, form);
        onNotify('success', `Permissão de ${cleanName} atualizada com sucesso.`);
      } else {
        await createAccessPermission(currentUserUid, form);
        onNotify('success', `Permissão cadastrada para ${cleanEmail}.`);
      }
      resetForm();
      await refreshAll();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rec: AccessPermissionRecord) => {
    await updateAccessPermission(rec.id, {
      email: rec.email,
      fullName: rec.fullName,
      role: rec.role,
      canEditBudget: rec.canEditBudget,
      canManageGoals: rec.canManageGoals,
      canExport: rec.canExport,
      canManagePermissions: rec.canManagePermissions,
      active: !rec.active,
      notes: rec.notes,
    });
    onNotify(
      'success',
      !rec.active
        ? `Acesso reativado para ${rec.email}.`
        : `Acesso bloqueado para ${rec.email}.`
    );
    await refreshAll();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetEmail = deleteTarget.email;
    await deleteAccessPermission(deleteTarget.id);
    if (editingId === deleteTarget.id) resetForm();
    setDeleteTarget(null);
    onNotify('success', `Permissão de ${targetEmail} removida.`);
    await refreshAll();
  };

  const handleToggleAdminGrant = async (target: UserProfileRecord) => {
    const isBootstrap =
      target.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    if (isBootstrap) {
      onNotify('error', 'O administrador principal não pode ser removido.');
      return;
    }
    const alreadyAdmin = adminUids.includes(target.uid);
    if (alreadyAdmin) {
      await revokeAdminAccess(target.uid);
      onNotify('success', `Privilégio de administrador removido de ${target.displayName}.`);
    } else {
      await grantAdminAccess(currentUserUid, target.uid);
      onNotify('success', `${target.displayName} agora possui acesso de administrador.`);
    }
    await refreshAll();
  };

  const handleSaveKiwify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !isSafeHttpsUrl(kiwifySettings.kiwifyMensalUrl) ||
      !isSafeHttpsUrl(kiwifySettings.kiwifyVitalicioUrl)
    ) {
      onNotify('error', 'Informe links de checkout válidos começando com https://');
      return;
    }

    setSavingKiwify(true);
    try {
      await saveCommercialSettings(currentUserUid, kiwifySettings);
      onNotify('success', 'Links da Kiwify e política de acesso salvos.');
    } catch (err) {
      setAsyncError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSavingKiwify(false);
    }
  };

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/kiwify`
      : '/api/webhooks/kiwify';

  const handleCopyWebhook = async () => {
    const ok = await copyTextToClipboard(webhookUrl);
    if (ok) {
      onNotify('success', 'URL do Webhook Kiwify copiada.');
    }
  };

  return (
    <section
      id="permissoes"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 scroll-mt-44"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-6 py-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            7. Cadastro de permissões e integração Kiwify
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Vincule seus links de checkout da Kiwify, controle quem pode acessar o app e gerencie
            perfis (Administrador, Editor ou Visualizador).
          </p>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
          {records.length} registro{records.length === 1 ? '' : 's'} · Administrador: {currentUserEmail}
        </div>
      </div>

      {/* Kiwify Commercial Settings Strip */}
      <form
        onSubmit={handleSaveKiwify}
        className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/35 px-6 py-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Links de checkout Kiwify e liberação de vendas
            </h3>
          </div>
          <button
            type="button"
            onClick={handleCopyWebhook}
            className="inline-flex h-8 items-center gap-1.5 self-start rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Copiar URL do Webhook Kiwify
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="kiwify-mensal-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Link Kiwify · Plano Mensal (R$ 19,90/mês)
            </label>
            <input
              id="kiwify-mensal-url"
              type="url"
              maxLength={MAX_URL_LEN}
              placeholder="https://pay.kiwify.com.br/..."
              value={kiwifySettings.kiwifyMensalUrl}
              onChange={(e) =>
                setKiwifySettings((prev) => ({ ...prev, kiwifyMensalUrl: e.target.value }))
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="kiwify-vitalicio-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Link Kiwify · Licença Vitalícia (R$ 97,00)
            </label>
            <input
              id="kiwify-vitalicio-url"
              type="url"
              maxLength={MAX_URL_LEN}
              placeholder="https://pay.kiwify.com.br/..."
              value={kiwifySettings.kiwifyVitalicioUrl}
              onChange={(e) =>
                setKiwifySettings((prev) => ({ ...prev, kiwifyVitalicioUrl: e.target.value }))
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-start sm:items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={kiwifySettings.requireLicensedEmail}
              onChange={(e) =>
                setKiwifySettings((prev) => ({ ...prev, requireLicensedEmail: e.target.checked }))
              }
              className="mt-0.5 sm:mt-0 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>
              Exigir licença ativa no cadastro abaixo para liberar acesso ao aplicativo (bloqueia
              quem não comprou na Kiwify)
            </span>
          </label>

          <button
            type="submit"
            disabled={savingKiwify}
            className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-slate-900 dark:bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {savingKiwify ? 'Salvando...' : 'Salvar configurações da Kiwify'}
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Registration / Edit Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 min-w-0 p-4 sm:p-6 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Editar permissão cadastrada' : 'Nova permissão de acesso'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancelar edição
              </button>
            )}
          </div>

          <div>
            <label
              htmlFor="perm-fullname"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nome completo
            </label>
            <input
              id="perm-fullname"
              type="text"
              required
              maxLength={MAX_NAME_LEN}
              placeholder="Ex.: Maria Silva"
              value={form.fullName}
              onChange={(e) => setForm((prev) => ({ ...prev, fullName: e.target.value }))}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="perm-email"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              E-mail do usuário
            </label>
            <input
              id="perm-email"
              type="email"
              required
              maxLength={MAX_EMAIL_LEN}
              placeholder="usuario@exemplo.com"
              value={form.email}
              onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="perm-role"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Perfil de acesso
            </label>
            <select
              id="perm-role"
              value={form.role}
              onChange={(e) => handleRoleChange(e.target.value as UserRole)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="admin">Administrador (controle total)</option>
              <option value="editor">Operador / Editor (edita orçamento e metas)</option>
              <option value="viewer">Visualizador (somente leitura)</option>
            </select>
          </div>

          <fieldset className="space-y-2 pt-1">
            <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Permissões específicas
            </legend>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <span>Editar salário e 10 despesas</span>
              <input
                type="checkbox"
                checked={form.canEditBudget}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, canEditBudget: e.target.checked }))
                }
                className="h-4 w-4 accent-emerald-600 rounded"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <span>Alterar meta e calculadora de economia</span>
              <input
                type="checkbox"
                checked={form.canManageGoals}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, canManageGoals: e.target.checked }))
                }
                className="h-4 w-4 accent-emerald-600 rounded"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <span>Baixar HTML e copiar resumo WhatsApp</span>
              <input
                type="checkbox"
                checked={form.canExport}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, canExport: e.target.checked }))
                }
                className="h-4 w-4 accent-emerald-600 rounded"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <span>Visualizar painel de permissões</span>
              <input
                type="checkbox"
                checked={form.canManagePermissions}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, canManagePermissions: e.target.checked }))
                }
                className="h-4 w-4 accent-emerald-600 rounded"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <span>Acesso ativo no aplicativo</span>
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                className="h-4 w-4 accent-emerald-600 rounded"
              />
            </label>
          </fieldset>

          <div>
            <label
              htmlFor="perm-notes"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Observação (opcional)
            </label>
            <input
              id="perm-notes"
              type="text"
              maxLength={MAX_NOTES_LEN}
              placeholder="Ex.: Acesso financeiro familiar"
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {saving
              ? 'Salvando...'
              : editingId
              ? 'Salvar alterações'
              : 'Cadastrar permissão'}
          </button>
        </form>

        {/* Right: Permissions List + Registered Accounts */}
        <div className="lg:col-span-7 min-w-0 flex flex-col">
          {/* Filter bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-4 sm:px-6 py-4">
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Buscar por nome ou e-mail"
                placeholder="Buscar por nome ou e-mail..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
              />
            </div>

            <div
              role="group"
              aria-label="Filtrar por perfil"
              className="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 w-full sm:w-auto shrink-0"
            >
              {(['all', 'admin', 'editor', 'viewer'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`min-h-[32px] rounded-md px-2.5 text-xs font-medium text-center transition-colors whitespace-nowrap ${
                    roleFilter === r
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {r === 'all' ? 'Todos' : ROLE_LABELS[r].split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          {/* Permissions rows */}
          <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800/80">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((row) => (
                  <div
                    key={row}
                    className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse"
                  />
                ))}
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  {records.length === 0
                    ? 'Nenhuma permissão extra cadastrada ainda'
                    : 'Nenhum registro corresponde à busca'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {records.length === 0
                    ? 'Use o formulário ao lado para cadastrar usuários e controlar o nível de acesso.'
                    : 'Ajuste os termos de pesquisa ou o filtro de perfil.'}
                </p>
              </div>
            ) : (
              filteredRecords.map((rec) => {
                const enabledCapabilities = [
                  rec.canEditBudget ? 'Orçamento' : null,
                  rec.canManageGoals ? 'Metas' : null,
                  rec.canExport ? 'Exportação' : null,
                  rec.canManagePermissions ? 'Permissões' : null,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div
                    key={rec.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {rec.fullName}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {ROLE_LABELS[rec.role]}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
                            rec.active
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {rec.active ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Ativo
                            </>
                          ) : (
                            <>
                              <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                              Bloqueado
                            </>
                          )}
                        </span>
                      </div>

                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                        {rec.email}
                      </p>

                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {enabledCapabilities || 'Somente leitura'}
                        {rec.notes ? ` — ${rec.notes}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(rec)}
                        title={rec.active ? 'Bloquear acesso' : 'Reativar acesso'}
                        aria-label={
                          rec.active
                            ? `Bloquear acesso de ${rec.fullName}`
                            : `Reativar acesso de ${rec.fullName}`
                        }
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        {rec.active ? (
                          <>
                            <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                            Bloquear
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Ativar
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleEdit(rec)}
                        title="Editar permissão"
                        aria-label={`Editar permissão de ${rec.fullName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(rec)}
                        title="Excluir permissão"
                        aria-label={`Excluir permissão de ${rec.fullName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Authenticated Accounts Admin Grant Section */}
          {users.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/35 px-4 sm:px-6 py-4">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Contas que já acessaram o aplicativo ({users.length})
              </h3>
              <ul className="mt-3 divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {users.map((u) => {
                  const isBootstrap =
                    u.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
                  const hasAdmin = isBootstrap || adminUids.includes(u.uid);

                  return (
                    <li
                      key={u.uid}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0 break-all">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {u.displayName}
                        </span>
                        <span aria-hidden="true" className="mx-1.5 text-slate-400">
                          ·
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {u.email}
                        </span>
                      </div>

                      <div className="shrink-0">
                        {isBootstrap ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                            Admin principal
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleAdminGrant(u)}
                            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              hasAdmin
                                ? 'border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                            }`}
                          >
                            {hasAdmin ? (
                              <>
                                <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                                Remover Admin
                              </>
                            ) : (
                              <>
                                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                                Tornar Admin
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Excluir permissão de acesso?"
        description={
          deleteTarget
            ? `Tem certeza que deseja remover o cadastro de permissão de ${deleteTarget.fullName} (${deleteTarget.email})?`
            : ''
        }
        confirmLabel="Sim, excluir"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
