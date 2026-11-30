"use client";


import { LocalizedText , useLanguage } from '@/components/LanguageProvider';import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  ModuleId,
  PermissionLevel,
  PermissionSection,
  usePermissionsStore,
  MODULE_LABELS,
  MODULE_COLORS,
} from '@/hooks/use-permissions-store';
import { type UserRole, useAuthStore } from '@/hooks/use-auth-store';
import { Button } from '@/components/ui/button';
import { ShieldCheck, ChevronDown, ChevronRight, UserPlus, Trash2, Upload, X, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ProfileImageViewer } from '@/components/planner/ProfileImageViewer';

const MAX_PROFILE_IMAGE_SIZE = 10 * 1024 * 1024;
const PROFILE_IMAGE_EDGE = 256;

async function createProfileImageDataUrl(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Selecciona una imagen JPG, PNG o WebP.');
  }
  if (file.size > MAX_PROFILE_IMAGE_SIZE) {
    throw new Error('La imagen debe pesar menos de 10 MB.');
  }

  const bitmap = await createImageBitmap(file, {
    resizeWidth: PROFILE_IMAGE_EDGE,
    resizeQuality: 'high',
  });
  try {
    const scale = Math.min(
      1,
      PROFILE_IMAGE_EDGE / bitmap.width,
      PROFILE_IMAGE_EDGE / bitmap.height,
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo procesar la imagen.');
    context.drawImage(bitmap, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    bitmap.close();
  }
}

const LEVEL_LABELS: Record<PermissionLevel, string> = {
  none: 'Sin acceso',
  read: 'Solo lectura',
  write: 'Lectura y edición',
};

const LEVEL_CLASSES: Record<PermissionLevel, string> = {
  none: 'border-slate-200 bg-slate-50 text-slate-500',
  read: 'border-amber-200 bg-amber-50 text-amber-700',
  write: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

const DEFAULT_USER_FORM = {
  id: '',
  name: '',
  password: '',
  role: 'STANDARD' as UserRole,
  displayRole: '',
  avatarUrl: '',
};

export function PermisosModule() {
  return (
    <PermisosErrorBoundary>
      <PermisosModuleContent />
    </PermisosErrorBoundary>
  );
}

class PermisosErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Permisos module rendering failed', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-bold"><LocalizedText text={"No se pudo mostrar el módulo de permisos."} /></p>
          <p className="mt-1"><LocalizedText text={"Reintenta el módulo. Si el problema continúa, actualiza la página."} /></p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 border-red-300 bg-white"
            onClick={() => this.setState({ hasError: false })}
          >
            <LocalizedText text={"Reintentar módulo"} />
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}

function PermisosModuleContent() {
  const { translate } = useLanguage();
  const {
    isLoaded,
    syncError,
    resetToDefaults,
    allModules,
    permissionSections,
    getModuleLevel,
    setModulePermission,
    getPermissionLevel,
    setPermissionLevel,
    canSendMessages,
    setMessageSendPermission,
    renameUserAccess,
    removeUserAccess,
  } = usePermissionsStore();
  const { users, upsertUser, deleteUser } = useAuthStore();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(users[0]?.id ?? null);
  const [selectedModule, setSelectedModule] = useState<ModuleId>(allModules[0]);
  const [form, setForm] = useState({ ...DEFAULT_USER_FORM });
  const [userSearch, setUserSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [isSavingProfileImage, setIsSavingProfileImage] = useState(false);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const profileImageInputRef = useRef<HTMLInputElement>(null);

  const resetFormToDefault = () => {
    setForm({ ...DEFAULT_USER_FORM });
  };

  useEffect(() => {
    if (!users.length) {
      setSelectedUserId(null);
      resetFormToDefault();
      return;
    }

    if (selectedUserId !== null && !users.some((user) => user.id === selectedUserId)) {
      setSelectedUserId(users[0].id);
    }
  }, [selectedUserId, users]);

  const selectedUser = selectedUserId ? users.find((user) => user.id === selectedUserId) ?? null : null;
  const filteredUsers = users.filter((user) => {
    const query = userSearch.trim().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!query) return true;
    return [user.name, user.id, user.role, user.displayRole ?? '']
      .some((value) => value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(query));
  });

  useEffect(() => {
    if (selectedUser) {
      setForm({
        id: selectedUser.id,
        name: selectedUser.name,
        password: '',
        role: selectedUser.role,
        displayRole: selectedUser.displayRole ?? '',
        avatarUrl: selectedUser.avatarUrl ?? '',
      });
      return;
    }

    if (selectedUserId === null) {
      resetFormToDefault();
    }
  }, [selectedUser, selectedUserId]);

  if (!isLoaded) {
    return <div className="py-8 text-center text-sm font-bold text-slate-500"><LocalizedText text={"Cargando permisos..."} /></div>;
  }

  const sections = permissionSections[selectedModule] ?? [];

  const renderSections = (items: PermissionSection[], parentPath = '') => items.map((section) => {
    const path = parentPath ? `${parentPath}.${section.id}` : section.id;
    const effectiveUserId = selectedUserId ?? '';
    const level = effectiveUserId ? getPermissionLevel(effectiveUserId, selectedModule, path) : 'none';
    return (
      <div key={path} className="space-y-2">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 bg-white px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            {section.children?.length ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />}
            <span className="text-xs font-black uppercase tracking-wide text-slate-700">{section.label}</span>
          </div>
          <PermissionSelect
            value={level}
            onChange={(next) => {
              if (!selectedUserId) return;
              setPermissionLevel(selectedUserId, selectedModule, path, next);
            }}
          />
        </div>
        {section.children && (
          <div className="ml-6 space-y-2 border-l-2 border-slate-100 pl-3">
            {renderSections(section.children, path)}
          </div>
        )}
      </div>
    );
  });

  const handleSaveUser = async () => {
    if (isSavingUser) return;
    const nextId = form.id.trim();
    const nextName = form.name.trim();
    const nextPassword = form.password.trim();

    if (!nextId || !nextName || (!nextPassword && !selectedUser)) {
      setNotice('Completa usuario, nombre y la contraseña para una cuenta nueva');
      return;
    }

    setIsSavingUser(true);
    try {
      const previousId = selectedUser?.id;
      if (previousId && previousId !== nextId) {
        renameUserAccess(previousId, nextId);
      }

      await upsertUser({
        id: nextId,
        name: nextName,
        password: nextPassword,
        role: form.role,
        displayRole: form.displayRole.trim() || form.role,
        avatarUrl: form.avatarUrl || undefined,
        originalId: previousId,
      });

      setSelectedUserId(nextId);
      setNotice(previousId ? 'Usuario actualizado correctamente' : 'Usuario creado correctamente');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo guardar el usuario');
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleProfileImageChange = async (file: File | undefined) => {
    if (!file) return;
    setIsSavingProfileImage(true);
    setNotice('Procesando imagen...');
    try {
      const avatarUrl = await createProfileImageDataUrl(file);
      setForm((current) => ({ ...current, avatarUrl }));
      setNotice('Imagen cargada. Guarda los cambios para aplicarla.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo cargar la imagen.');
    } finally {
      setIsSavingProfileImage(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedUser) return;

    const confirmed = window.confirm(`¿Eliminar al usuario ${selectedUser.name}?`);
    if (!confirmed) return;

    try {
      removeUserAccess(selectedUser.id);
      await deleteUser(selectedUser.id);
      const nextUser = users.find((user) => user.id !== selectedUser.id);
      setSelectedUserId(nextUser?.id ?? null);
      setNotice('Usuario eliminado');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No se pudo eliminar el usuario');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-black uppercase tracking-tight text-slate-900">
              <LocalizedText text={"Permisos de Acceso"} />
            </h2>
            <p className="text-xs font-bold text-slate-400">
              <LocalizedText text={"Administra usuarios, módulos, secciones y niveles de edición"} />
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={resetToDefaults}
          className="font-bold text-[10px] uppercase tracking-widest"
        >
          <LocalizedText text={"Restaurar valores por defecto"} />
        </Button>
      </div>

      <div className="grid gap-6 2xl:grid-cols-[320px_240px_minmax(0,1fr)_320px]">
        <section className="space-y-4 2xl:contents">
          <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm 2xl:max-h-[min(70vh,640px)] 2xl:overflow-y-auto 2xl:overscroll-contain">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400"><LocalizedText text={"Usuarios"} /></p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-8 px-3 text-[10px] font-black uppercase"
              onClick={() => {
                setSelectedUserId(null);
                resetFormToDefault();
                setNotice(null);
              }}
            >
              <UserPlus className="mr-2 h-3.5 w-3.5" />
              <LocalizedText text={"Nuevo"} />
            </Button>
          </div>

          <label className="relative block">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={userSearch}
              onChange={(event) => setUserSearch(event.target.value)}
              aria-label={translate("Buscar usuarios")}
              placeholder={translate("Buscar usuario...")}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-semibold text-slate-800 outline-none placeholder:font-medium placeholder:text-slate-400 focus:border-primary"
            />
          </label>

          <div className="space-y-2">
            {filteredUsers.map((user) => (
              <div
                key={user.id}
                className={cn(
                  'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors',
                  selectedUserId === user.id ? 'border-primary/30 bg-primary/5' : 'border-slate-200 hover:bg-slate-50',
                )}
              >
                <ProfileImageViewer
                  imageUrl={user.avatarUrl}
                  name={user.name}
                  avatarClassName="mr-2 h-9 w-9"
                />
                <button
                  type="button"
                  onClick={() => setSelectedUserId(user.id)}
                  aria-pressed={selectedUserId === user.id}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-black uppercase tracking-wide text-slate-800">{user.name}</span>
                    <span className="block text-[9px] font-bold uppercase text-slate-500">{user.id}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[9px] font-black uppercase text-slate-600">
                    {user.role}
                  </span>
                </button>
              </div>
            ))}
            {filteredUsers.length === 0 && (
              <p className="rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center text-xs font-semibold text-slate-500">
                <LocalizedText text={"No se encontraron usuarios."} />
              </p>
            )}
          </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm 2xl:order-4 2xl:max-h-[min(70vh,640px)] 2xl:overflow-y-auto 2xl:overscroll-contain">
            <div className="mb-3 text-[10px] font-black uppercase tracking-widest text-slate-500"><LocalizedText text={"Usuario seleccionado"} /></div>
            <div className="space-y-3">
              <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                <LocalizedText text={"Usuario"} />
                <input
                  value={form.id}
                  onChange={(event) => setForm((current) => ({ ...current, id: event.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-primary"
                  placeholder={translate("usuario")}
                />
              </label>
              <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                <LocalizedText text={"Nombre"} />
                <input
                  value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-primary"
                  placeholder={translate("Nombre completo")}
                />
              </label>
              <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                <LocalizedText text={"Contraseña"} />
                <input
                  type="text"
                  value={form.password}
                  onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-primary"
                  placeholder={selectedUser ? 'Vacía = conservar actual' : 'Mínimo 7 caracteres'}
                />
              </label>
              <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                <LocalizedText text={"Rol"} />
                <select
                  value={form.role}
                  onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as UserRole }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-primary"
                >
                  <option value="ADMIN"><LocalizedText text={"ADMIN"} /></option>
                  <option value="STANDARD"><LocalizedText text={"STANDARD"} /></option>
                  <option value="INVENTORY"><LocalizedText text={"INVENTORY"} /></option>
                  <option value="PURCHASING"><LocalizedText text={"PURCHASING"} /></option>
                </select>
              </label>
              <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                <LocalizedText text={"Rol mostrado"} />
                <input
                  value={form.displayRole}
                  onChange={(event) => setForm((current) => ({ ...current, displayRole: event.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-primary"
                  placeholder={translate("Ej: GERENTE DE PRODUCCIÓN")}
                />
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <input
                  type="checkbox"
                  checked={selectedUser?.role === 'ADMIN' || Boolean(selectedUserId && canSendMessages(selectedUserId))}
                  disabled={!selectedUserId || selectedUser?.role === 'ADMIN'}
                  onChange={(event) => {
                    if (selectedUserId) setMessageSendPermission(selectedUserId, event.target.checked);
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                />
                <span>
                  <span className="block text-[10px] font-black uppercase tracking-widest text-slate-700">
                    <LocalizedText text={"Puede enviar notificaciones"} />
                  </span>
                  <span className="mt-1 block text-[10px] font-semibold text-slate-500">
                    {selectedUser?.role === 'ADMIN'
                      ? 'Los administradores ya tienen este permiso por su rol.'
                      : 'Permite enviar mensajes sin cambiar el rol del usuario.'}
                  </span>
                </span>
              </label>
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <ProfileImageViewer
                  imageUrl={form.avatarUrl || undefined}
                  name={form.name || 'Vista previa de foto'}
                  avatarClassName="h-14 w-14"
                  fallbackClassName="rounded-full"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-600"><LocalizedText text={"Foto de perfil"} /></p>
                  <p className="mt-1 text-[10px] text-slate-400"><LocalizedText text={"Imagen hasta 10 MB. Se ajusta para el perfil."} /></p>
                  <button
                    type="button"
                    disabled={isSavingProfileImage}
                    onClick={() => profileImageInputRef.current?.click()}
                    className={cn(
                    'mt-2 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-700',
                    isSavingProfileImage ? 'cursor-wait opacity-60' : 'cursor-pointer hover:bg-slate-200',
                  )}>
                    <Upload className="h-3.5 w-3.5" />
                    {isSavingProfileImage ? 'Procesando imagen...' : 'Cargar imagen'}
                  </button>
                  <input
                    ref={profileImageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={isSavingProfileImage}
                    onChange={(event) => {
                      void handleProfileImageChange(event.target.files?.[0]);
                      event.currentTarget.value = '';
                    }}
                  />
                </div>
                {form.avatarUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={translate("Quitar foto de perfil")}
                    onClick={() => {
                      setForm((current) => ({ ...current, avatarUrl: '' }));
                      setNotice('Foto quitada. Guarda los cambios para aplicarlo.');
                    }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button type="button" onClick={handleSaveUser} disabled={isSavingProfileImage || isSavingUser} className="flex-1 font-black uppercase text-[10px] tracking-widest">
                {isSavingUser ? 'Guardando...' : selectedUser ? 'Guardar cambios' : 'Crear usuario'}
              </Button>
              {selectedUser && (
                <Button type="button" variant="destructive" onClick={handleDeleteUser} className="font-black uppercase text-[10px] tracking-widest">
                  <Trash2 className="mr-2 h-3.5 w-3.5" />
                  <LocalizedText text={"Eliminar"} />
                </Button>
              )}
            </div>

            {notice && (
              <p role="status" className={cn(
                'mt-3 rounded-lg border px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em]',
                notice.includes('No se pudo') || notice.includes('No se pudieron') || notice.includes('debe pesar') || notice.includes('Selecciona') || notice.includes('contraseña') || notice.includes('Ya existe') || notice.includes('Tu sesión') || notice.includes('permisos de administrador')
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700',
              )}>
                {notice}
              </p>
            )}
            {syncError && (
              <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-red-700">
                <LocalizedText text={"No se pudieron sincronizar los permisos con la base de datos compartida."} />
              </p>
            )}
          </div>
        </section>

        <section aria-label={translate("Selección de módulos")} className="h-fit rounded-3xl border border-slate-200 bg-white p-4 shadow-sm 2xl:order-2 2xl:max-h-[min(70vh,640px)] 2xl:overflow-y-auto 2xl:overscroll-contain">
          <div className="mb-3">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-500"><LocalizedText text={"Módulos"} /></h3>
            <p className="mt-1 text-[10px] font-semibold text-slate-400"><LocalizedText text={"Selecciona un módulo para configurar sus secciones."} /></p>
          </div>
          <div className="space-y-2">
            {allModules.map((module) => {
              const level = selectedUserId ? getModuleLevel(selectedUserId, module) : 'none';
              return (
                <button
                  key={module}
                  type="button"
                  onClick={() => setSelectedModule(module)}
                  aria-pressed={selectedModule === module}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors',
                    selectedModule === module ? 'border-primary/30 bg-primary/5' : 'border-transparent hover:bg-slate-100',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', MODULE_COLORS[module])} />
                    <span className="truncate text-[11px] font-black uppercase tracking-wide text-slate-700">{MODULE_LABELS[module]}</span>
                  </span>
                  <span className={cn('shrink-0 rounded-full px-2 py-1 text-[9px] font-black uppercase', LEVEL_CLASSES[level])}>
                    {level === 'write' ? 'Editar' : level === 'read' ? 'Ver' : 'No'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="h-fit self-start rounded-3xl border border-slate-200 bg-white p-5 shadow-sm 2xl:order-3">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-black uppercase tracking-tight text-slate-900">{MODULE_LABELS[selectedModule]}</h3>
              <p className="text-xs font-bold text-slate-400">{selectedUser?.name ?? 'Nuevo usuario'} <LocalizedText text={"· configura el acceso por sección"} /></p>
            </div>
            <PermissionSelect
              value={selectedUserId ? getModuleLevel(selectedUserId, selectedModule) : 'none'}
              onChange={(next) => {
                if (!selectedUserId) return;
                setModulePermission(selectedUserId, selectedModule, next);
              }}
            />
          </div>
          {sections.length > 0 ? (
            <div className="space-y-2">{renderSections(sections)}</div>
          ) : (
            <div className="flex min-h-32 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-8 text-center">
              <p className="max-w-md text-xs font-semibold text-slate-500">
                <LocalizedText text={"Este módulo no tiene secciones configurables."} />
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function PermissionSelect({ value, onChange }: { value: PermissionLevel; onChange: (level: PermissionLevel) => void }) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value as PermissionLevel)}
      className={cn('h-9 rounded-lg border px-2 text-[10px] font-black uppercase outline-none', LEVEL_CLASSES[value])}
    >
      {(Object.keys(LEVEL_LABELS) as PermissionLevel[]).map((level) => <option key={level} value={level}>{LEVEL_LABELS[level]}</option>)}
    </select>
  );
}
