import 'server-only';

import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readDb, writeDb } from '@/lib/db-writer';

const SESSION_COOKIE = 'datapro_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;
const PASSWORD_HASH_PREFIX = 'scrypt';
const PASSWORD_HASH_BYTES = 64;
const PASSWORD_SALT_BYTES = 16;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;

export interface AuthenticatedUser {
  id: string;
  name: string;
  role: string;
  displayRole?: string;
  avatarUrl?: string;
}

interface SessionPayload {
  userId: string;
  expiresAt: number;
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getSessionSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('AUTH_SESSION_SECRET must contain at least 32 bytes');
  }
  return secret;
}

function safeEqual(left: string, right: string): boolean {
  const leftHash = createHash('sha256').update(left).digest();
  const rightHash = createHash('sha256').update(right).digest();
  return timingSafeEqual(leftHash, rightHash) && left.length === right.length;
}

function hashPassword(password: string): string {
  const salt = randomBytes(PASSWORD_SALT_BYTES);
  const hash = scryptSync(password, salt, PASSWORD_HASH_BYTES);
  return `${PASSWORD_HASH_PREFIX}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

function verifyPassword(password: string, storedPassword: string): { valid: boolean; needsHash: boolean } {
  if (!storedPassword.startsWith(`${PASSWORD_HASH_PREFIX}$`)) {
    return { valid: safeEqual(password, storedPassword), needsHash: true };
  }

  const [, encodedSalt, encodedHash, extra] = storedPassword.split('$');
  if (!encodedSalt || !encodedHash || extra !== undefined) return { valid: false, needsHash: false };
  try {
    const salt = Buffer.from(encodedSalt, 'base64url');
    const expectedHash = Buffer.from(encodedHash, 'base64url');
    if (salt.length !== PASSWORD_SALT_BYTES || expectedHash.length !== PASSWORD_HASH_BYTES) {
      return { valid: false, needsHash: false };
    }
    const actualHash = scryptSync(password, salt, PASSWORD_HASH_BYTES);
    return { valid: timingSafeEqual(actualHash, expectedHash), needsHash: false };
  } catch {
    return { valid: false, needsHash: false };
  }
}

function signature(payload: string): string {
  return createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
}

function createSessionToken(userId: string): string {
  const payload: SessionPayload = {
    userId,
    expiresAt: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encodedPayload}.${signature(encodedPayload)}`;
}

function readSessionToken(request: Request): SessionPayload | null {
  const cookieHeader = request.headers.get('cookie') ?? '';
  const token = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  if (!token) return null;

  const [encodedPayload, providedSignature, extra] = token.split('.');
  if (!encodedPayload || !providedSignature || extra !== undefined) return null;
  let expectedSignature: string;
  try {
    expectedSignature = signature(encodedPayload);
  } catch {
    return null;
  }
  if (!safeEqual(providedSignature, expectedSignature)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as SessionPayload;
    if (
      typeof payload.userId !== 'string' ||
      typeof payload.expiresAt !== 'number' ||
      payload.expiresAt <= Date.now()
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

function getStoredUsers(db: ReturnType<typeof readDb>): Record<string, unknown>[] {
  const users = Array.isArray(db.planner?.users)
    ? db.planner.users
    : Array.isArray(db.users)
      ? db.users
      : [];
  return users.filter((user: unknown): user is Record<string, unknown> =>
    !!user && typeof user === 'object' && !Array.isArray(user)
  );
}

function publicUser(user: Record<string, unknown>): AuthenticatedUser {
  return {
    id: String(user.id),
    name: String(user.name),
    role: String(user.role ?? 'STANDARD'),
    displayRole: typeof user.displayRole === 'string' ? user.displayRole : undefined,
    avatarUrl: typeof user.avatarUrl === 'string' ? user.avatarUrl : undefined,
  };
}

export async function authenticateCredentials(
  id: string,
  password: string,
  request: Request,
): Promise<{ user: AuthenticatedUser; cookie: string } | null> {
  const now = Date.now();
  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const attemptKey = `${address}:${id.toLowerCase()}`;
  const attempts = loginAttempts.get(attemptKey);
  if (attempts && attempts.resetAt > now && attempts.count >= LOGIN_MAX_ATTEMPTS) {
    throw new Error('LOGIN_RATE_LIMITED');
  }
  if (attempts && attempts.resetAt <= now) loginAttempts.delete(attemptKey);

  const db = readDb();
  const user = getStoredUsers(db).find((candidate) => candidate.id === id);
  const storedPassword = typeof user?.password === 'string' ? user.password : '';
  const verified = verifyPassword(password, storedPassword);
  if (!user || !storedPassword || !verified.valid) {
    const current = loginAttempts.get(attemptKey);
    loginAttempts.set(attemptKey, {
      count: current?.resetAt && current.resetAt > now ? current.count + 1 : 1,
      resetAt: current?.resetAt && current.resetAt > now ? current.resetAt : now + LOGIN_WINDOW_MS,
    });
    return null;
  }

  loginAttempts.delete(attemptKey);
  if (getStoredUsers(db).some((entry) =>
    typeof entry.password === 'string' && !entry.password.startsWith(`${PASSWORD_HASH_PREFIX}$`)
  )) {
    await writeDb((current) => {
      const users = getStoredUsers(current);
      const updatedUsers = users.map((entry) => {
        if (typeof entry.password !== 'string' || entry.password.startsWith(`${PASSWORD_HASH_PREFIX}$`)) {
          return entry;
        }
        if (entry.id === id && entry.password !== storedPassword) {
          throw new Error('LOGIN_CREDENTIAL_CHANGED');
        }
        return { ...entry, password: hashPassword(entry.password) };
      });
      if (Array.isArray(current.planner?.users)) {
        current.planner.users = updatedUsers;
      } else {
        current.users = updatedUsers;
      }
      return current;
    });
  }

  const token = createSessionToken(id);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return {
    user: publicUser(user),
    cookie: `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`,
  };
}

export async function getAuthenticatedUser(request: Request): Promise<AuthenticatedUser | null> {
  const session = readSessionToken(request);
  if (!session) return null;
  const user = getStoredUsers(readDb()).find((candidate) => candidate.id === session.userId);
  if (!user || typeof user.role !== 'string') return null;
  return publicUser(user);
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

export async function requireAuthenticated(request: Request): Promise<
  { user: AuthenticatedUser; response?: never } | { user?: never; response: Response }
> {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return { response: Response.json({ error: 'Authentication required' }, { status: 401 }) };
    }
    return { user };
  } catch (error) {
    console.error('[AUTH] Session validation failed', error);
    return { response: Response.json({ error: 'Authentication is not configured' }, { status: 503 }) };
  }
}

export async function requireAdmin(request: Request): Promise<
  { user: AuthenticatedUser; response?: never } | { user?: never; response: Response }
> {
  const auth = await requireAuthenticated(request);
  if (auth.response) return auth;
  if (auth.user.role !== 'ADMIN') {
    return { response: Response.json({ error: 'Administrator access required' }, { status: 403 }) };
  }
  return auth;
}

export async function requireMessageSender(request: Request): Promise<
  { user: AuthenticatedUser; response?: never } | { user?: never; response: Response }
> {
  const auth = await requireAuthenticated(request);
  if (auth.response) return auth;
  if (auth.user.role === 'ADMIN') return auth;

  const canSendMessages = readDb().planner?.permissions?.messageSenders?.[auth.user.id] === true;
  if (!canSendMessages) {
    return { response: Response.json({ error: 'Message sending permission required' }, { status: 403 }) };
  }
  return auth;
}

const DEFAULT_READ_MODULES: Record<string, readonly string[]> = {
  'prodts.mds': ['planning', 'planta', 'produccion'],
};

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

function samePlannerValue(incoming: unknown, current: unknown): boolean {
  const isEmpty = (value: unknown) =>
    value == null ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);
  if (isEmpty(incoming) && isEmpty(current)) return true;
  return stableStringify(incoming) === stableStringify(current);
}

export async function authorizeModuleWrite(
  request: Request,
  module: string,
  section?: string,
): Promise<Response | null> {
  const auth = await requireAuthenticated(request);
  if (auth.response) return auth.response;
  if (auth.user.role === 'ADMIN') return null;

  const permissions = readDb().planner?.permissions ?? {};
  const modules = permissions.modules?.[auth.user.id];
  if (!Array.isArray(modules) || !modules.includes(module)) {
    return Response.json({ error: `Write permission denied: module "${module}" is not enabled for this account.` }, { status: 403 });
  }
  const readOnlyModules = permissions.readOnlyModules?.[auth.user.id];
  if (Array.isArray(readOnlyModules) && readOnlyModules.includes(module)) {
    return Response.json({ error: `Write permission denied: module "${module}" is read-only for this account.` }, { status: 403 });
  }

  const planningSection = section && module === 'planning'
    ? permissions.planning?.[auth.user.id]
    : undefined;
  if (section && module === 'planning') {
    const sectionLevel = permissions.sections?.[auth.user.id]?.[`planning.${section}`];
    if (sectionLevel === 'none' || sectionLevel === 'read') {
      return Response.json({ error: `Write permission denied: section "planning.${section}" is read-only for this account.` }, { status: 403 });
    }
    if (
      sectionLevel !== 'write' &&
      LEGACY_PLANNING_SECTIONS.has(section) &&
      (!Array.isArray(planningSection?.write) || !planningSection.write.includes(section))
    ) {
      return Response.json({ error: `Write permission denied: no write access to "planning.${section}".` }, { status: 403 });
    }
  }

  if (section) {
    const configuredSections = permissions.sections?.[auth.user.id] ?? {};
    const segments = section.split('.');
    for (let end = 1; end <= segments.length; end += 1) {
      const key = `${module}.${segments.slice(0, end).join('.')}`;
      const level = configuredSections[key];
      if (level === 'none' || level === 'read') {
        return Response.json({ error: `Write permission denied: section "${key}" is read-only for this account.` }, { status: 403 });
      }
    }
    if (
      module === 'planta' &&
      section === 'line-stops.work-orders.edit-pending' &&
      configuredSections['planta.line-stops.work-orders.edit-pending'] !== 'write' &&
      !['alex.mds', 'prodt.mds', 'enf.mds', 'etq.mds', 'prodts.mds', 'prodt1.mds', 'prodt2.mds', 'prodt3.mds', 'prodt4.mds'].includes(auth.user.id)
    ) {
      return Response.json({ error: 'Write permission denied: no access to edit pending work orders.' }, { status: 403 });
    }
  }

  if (module === 'management' && section) {
    const managementSectionMap: Record<string, string> = {
      'projection-report': 'cumplimiento',
      proyeccion: 'cumplimiento',
      'informe-proyeccion': 'cumplimiento',
      mensual: 'cumplimiento',
      'global-planta': 'cumplimiento',
      semanal: 'cumplimiento',
    };
    const managementSection = managementSectionMap[section.split('.').at(-1) ?? ''];
    const allowed = permissions.management?.[auth.user.id];
    const configuredSections = permissions.sections?.[auth.user.id] ?? {};
    const segments = section.split('.');
    const hasExplicitWrite = segments.some((_, index) =>
      configuredSections[`management.${segments.slice(0, index + 1).join('.')}`] === 'write',
    );
    if (
      managementSection &&
      Array.isArray(allowed) &&
      allowed.length > 0 &&
      !allowed.includes(managementSection) &&
      !hasExplicitWrite
    ) {
      return Response.json({ error: 'Write permission denied' }, { status: 403 });
    }
  }

  return null;
}

export async function authorizeModuleRead(
  request: Request,
  module: string,
  section?: string,
): Promise<Response | null> {
  const auth = await requireAuthenticated(request);
  if (auth.response) return auth.response;
  if (auth.user.role === 'ADMIN') return null;

  const permissions = readDb().planner?.permissions ?? {};
  const modules = permissions.modules?.[auth.user.id] ?? DEFAULT_READ_MODULES[auth.user.id];
  if (!Array.isArray(modules) || !modules.includes(module)) {
    return Response.json({ error: 'Read permission denied' }, { status: 403 });
  }

  if (module === 'management' && section) {
    const sectionMap: Record<string, string> = {
      production: 'produccion-diaria',
      control: 'control-semanal',
      'weekly-summary': 'resumen-semanal',
      'monthly-summary': 'resumen-mensual',
      compliance: 'cumplimiento',
      'projection-report': 'cumplimiento',
      proyeccion: 'cumplimiento',
      'informe-proyeccion': 'cumplimiento',
      mensual: 'cumplimiento',
      'global-planta': 'cumplimiento',
      semanal: 'cumplimiento',
    };
    const managementSection = sectionMap[section.split('.').at(-1) ?? ''];
    const allowed = permissions.management?.[auth.user.id];
    const configuredSections = permissions.sections?.[auth.user.id] ?? {};
    const segments = section.split('.');
    const hasExplicitSectionGrant = segments.some((_, index) => {
      const level = configuredSections[`management.${segments.slice(0, index + 1).join('.')}`];
      return level === 'read' || level === 'write';
    });
    if (
      managementSection &&
      Array.isArray(allowed) &&
      allowed.length > 0 &&
      !allowed.includes(managementSection) &&
      !hasExplicitSectionGrant
    ) {
      return Response.json({ error: 'Read permission denied' }, { status: 403 });
    }
  }

  if (module === 'planning' && section) {
    const planning = permissions.planning?.[auth.user.id];
    const sectionLevel = permissions.sections?.[auth.user.id]?.[`planning.${section}`];
    if (sectionLevel === 'none') {
      return Response.json({ error: 'Read permission denied' }, { status: 403 });
    }
    const hasExplicitSectionAccess = sectionLevel === 'read' || sectionLevel === 'write';
    const canRead = hasExplicitSectionAccess ||
      (Array.isArray(planning?.read) && planning.read.includes(section));
    const canWrite = hasExplicitSectionAccess ||
      (Array.isArray(planning?.write) && planning.write.includes(section));
    if (LEGACY_PLANNING_SECTIONS.has(section) && !canRead && !canWrite) {
      return Response.json({ error: 'Read permission denied' }, { status: 403 });
    }
  }
  if (section) {
    const configuredSections = permissions.sections?.[auth.user.id] ?? {};
    const segments = section.split('.');
    for (let end = 1; end <= segments.length; end += 1) {
      const key = `${module}.${segments.slice(0, end).join('.')}`;
      if (configuredSections[key] === 'none') {
        return Response.json({ error: 'Read permission denied' }, { status: 403 });
      }
    }
  }
  return null;
}

export async function authorizeDataWrite(request: Request, body: unknown): Promise<Response | null> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ error: 'Invalid data payload' }, { status: 400 });
  }
  const payload = body as Record<string, any>;
  if (payload.permissionUpdates !== undefined) {
    const auth = await requireAdmin(request);
    return auth.response ?? null;
  }

  const incomingPlanner = payload.planner && typeof payload.planner === 'object'
    ? payload.planner as Record<string, any>
    : payload.planner === undefined
      ? payload
      : null;
  if (!incomingPlanner) return Response.json({ error: 'Invalid planner payload' }, { status: 400 });
  const currentPlanner = readDb().planner ?? {};
  const adminOnlyWrite =
    incomingPlanner.users !== undefined ||
    incomingPlanner.deletedUserIds !== undefined ||
    incomingPlanner.permissions !== undefined;
  if (incomingPlanner.users !== undefined || incomingPlanner.deletedUserIds !== undefined) {
    return Response.json({ error: 'Manage user accounts through the authenticated accounts endpoint' }, { status: 400 });
  }
  if (adminOnlyWrite) {
    const auth = await requireAdmin(request);
    if (auth.response) return auth.response;
  }

  const checks: Array<[string, string?]> = [];
  if (payload.ordenesSap !== undefined) checks.push(['ordenes-sap']);
  if (incomingPlanner.config && typeof incomingPlanner.config === 'object') {
    const currentConfig = currentPlanner.config ?? {};
    if (
      incomingPlanner.config.lineSpeeds !== undefined &&
      JSON.stringify(incomingPlanner.config.lineSpeeds) !== JSON.stringify(currentConfig.lineSpeeds)
    ) {
      checks.push(['planning', 'speeds']);
    }
    if (
      incomingPlanner.config.lineSpeedHistory !== undefined &&
      !samePlannerValue(incomingPlanner.config.lineSpeedHistory, currentConfig.lineSpeedHistory ?? {})
    ) {
      checks.push(['planning', 'speeds']);
    }
  }
  if (
    incomingPlanner.customRecipes !== undefined &&
    !samePlannerValue(incomingPlanner.customRecipes, currentPlanner.customRecipes)
  ) checks.push(['recipes', 'recipes-editor']);
  if (
    incomingPlanner.customPackagingRecipes !== undefined &&
    !samePlannerValue(incomingPlanner.customPackagingRecipes, currentPlanner.customPackagingRecipes)
  ) checks.push(['recipes', 'packaging-recipes-editor']);
  if (
    incomingPlanner.productionInventory !== undefined &&
    !samePlannerValue(incomingPlanner.productionInventory, currentPlanner.productionInventory)
  ) checks.push(['produccion']);

  const weekFields: Record<string, [string, string?]> = {
    tasks: ['planning', 'gantt'],
    realProduction: ['planta', 'production.produced'],
    rawMaterialStock: ['raw-materials', 'daily-main.daily-inventory'],
    manualUBB: ['raw-materials', 'daily-main.daily-ubb'],
    initialUBBTanks: ['raw-materials', 'weekly-main.initial-tanks'],
    finalUBBTanks: ['raw-materials', 'weekly-main.final-tanks'],
    initialUBBTanksDaily: ['raw-materials', 'daily-main.daily-ubb'],
    finalUBBTanksDaily: ['raw-materials', 'daily-main.daily-ubb'],
    salesProjection: ['ventas', 'forecast'],
    finishedProductInventory: ['logistica', 'finished-product'],
    productionPlan: ['planning', 'gantt'],
    logisticsInventory: ['logistica', 'monthly-inventory'],
    plantInventory: ['planta', 'production'],
    salesProjectionAW: ['purchasing', 'aw.ventas.planificacion'],
    finishedProductInventoryAW: ['purchasing', 'aw.inventario.producto-terminado'],
    productionPlanAW: ['purchasing', 'aw.resumen.plan-produccion'],
    logisticsInventoryAW: ['purchasing', 'aw.inventario.mat-logistica'],
    plantInventoryAW: ['purchasing', 'aw.inventario.mat-planta'],
    deletedTaskIds: ['planning', 'gantt'],
  };
  const weeks = incomingPlanner.weeks;
  if (weeks && typeof weeks === 'object' && !Array.isArray(weeks)) {
    for (const [weekKey, weekData] of Object.entries(weeks)) {
      if (!weekData || typeof weekData !== 'object' || Array.isArray(weekData)) continue;
      const currentWeek = currentPlanner.weeks?.[weekKey] ?? {};
      for (const [field, value] of Object.entries(weekData as Record<string, unknown>)) {
        const check = weekFields[field];
        if (check) {
          if (!samePlannerValue(value, currentWeek[field])) checks.push(check);
        } else {
          return Response.json({ error: `Unsupported write field: ${field}` }, { status: 403 });
        }
      }
    }
  }
  for (const field of Object.keys(incomingPlanner)) {
    const check = weekFields[field];
    if (check) checks.push(check);
  }

  const uniqueChecks = Array.from(new Map(checks.map((check) => [`${check[0]}:${check[1] ?? ''}`, check])).values());
  if (uniqueChecks.length === 0) {
    if (adminOnlyWrite) return null;
    const auth = await requireAuthenticated(request);
    if (auth.response) return auth.response;
    return Response.json({ ok: true, unchanged: true });
  }
  for (const [module, section] of uniqueChecks) {
    const denied = await authorizeModuleWrite(request, module, section);
    if (denied) return denied;
  }
  return null;
}

const COLLECTION_PERMISSION_MAP: Record<string, [string, string?]> = {
    jarabes: ['jarabes'],
    'mtto-co2-consumption': ['mtto', 'co2.daily'],
    'mtto-nitrogen-consumption': ['mtto'],
    'management-production-projection': ['management', 'projection-report.proyeccion'],
    'procesos-rechazos-desperdicios': ['procesos', 'rechazos-desperdicios'],
    'procesos-inventario-materia-prima': ['procesos', 'inv-materia-prima.diario'],
    'sala-jarabe-glup': ['procesos', 'sala-jarabe.preparacion'],
    'sala-jarabe-justy': ['procesos', 'sala-jarabe.preparacion'],
    'sala-jarabe-consumo-lineas': ['procesos', 'sala-jarabe.consumo-lineas'],
    'ptab-agua': ['procesos', 'ptab.agua'],
    'ptab-insumos': ['procesos', 'ptab.insumos'],
    'insumos-agua': ['procesos', 'ptab.insumos'],
    'calidad-seguimiento-tanques': ['calidad', 'seguimiento-tanques'],
    'planta-informes-operacionales': ['planta', 'line-stops.operational-reports'],
    'planta-ordenes-trabajo': ['planta', 'line-stops.work-orders'],
    'planta-ciclos-dias': ['planta', 'line-stops.operational-reports'],
    'planta-produccion-producidas': ['planta', 'production.produced'],
    'planta-pnc': ['planta', 'production'],
    'planta-hrs-pagadas': ['planta', 'daily-report'],
    'planta-hrs-pagadas-dt': ['planta', 'daily-report.by-shift'],
    'planta-hrs-programadas': ['planta', 'daily-report'],
    'planta-hrs-programadas-dt': ['planta', 'daily-report.by-shift'],
    'planta-velocidades-bpm': ['planta', 'production'],
    'seguimiento-enfardadora': ['seguimiento', 'enfardadora'],
    'seguimiento-etiquetadora': ['seguimiento', 'etiquetadora'],
    'seguimiento-ordenes': ['ordenes-sap', 'seguimiento-ordenes'],
    'seguimiento-ordenes-auto': ['ordenes-sap', 'seguimiento-ordenes'],
    'sap-mermas-por-crear': ['ordenes-sap', 'mermas-por-crear'],
    'planning-production-forecast': ['planning', 'seguimiento-prodt'],
    'ventas-pronostico-mensual': ['ventas', 'forecast'],
    'ventas-inventario-diario': ['ventas', 'analysis'],
    'logistica-inventario-mensual': ['logistica', 'monthly-inventory'],
};

const COLLECTION_READ_FALLBACKS: Record<string, [string, string?][]> = {
  'seguimiento-ordenes': [
    ['insumos', 'ordenes'],
  ],
  'seguimiento-ordenes-auto': [
    ['insumos', 'ordenes'],
  ],
  'management-production-projection': [
    ['management', 'projection-report.informe-proyeccion'],
    ['management', 'projection-report.mensual'],
    ['management', 'projection-report.global-planta.semanal'],
    ['management', 'projection-report.global-planta.mensual'],
  ],
  jarabes: [
    ['insumos', 'rendimiento-azucar'], ['insumos', 'ordenes'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'mtto-co2-consumption': [
    ['mtto', 'co2.weekly'], ['mtto', 'co2.monthly'], ['insumos', 'co2'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'sala-jarabe-glup': [
    ['insumos', 'ordenes'], ['insumos', 'rendimiento-azucar'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'sala-jarabe-justy': [
    ['insumos', 'ordenes'], ['insumos', 'rendimiento-azucar'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'sala-jarabe-consumo-lineas': [
    ['insumos', 'ordenes'], ['insumos', 'rendimiento-azucar'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'ptab-agua': [
    ['insumos', 'agua'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'ptab-insumos': [
    ['insumos', 'agua'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'insumos-agua': [
    ['insumos', 'agua'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'planta-pnc': [
    ['insumos', 'producto-no-conforme'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'planta-informes-operacionales': [
    ['management', 'production'], ['management', 'control'],
    ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'planta-ordenes-trabajo': [
    ['management', 'production'], ['management', 'control'],
    ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'planta-produccion-producidas': [
    ['management', 'production'], ['management', 'weekly-summary'],
    ['management', 'monthly-summary'], ['management', 'compliance'],
  ],
  'planta-hrs-pagadas': [
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'planta-hrs-pagadas-dt': [
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'planta-hrs-programadas': [
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'planta-hrs-programadas-dt': [
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'planta-velocidades-bpm': [
    ['management', 'production'], ['management', 'weekly-summary'],
    ['management', 'monthly-summary'], ['management', 'compliance'],
  ],
  'mtto-nitrogen-consumption': [
    ['management', 'production'], ['management', 'weekly-summary'],
    ['management', 'monthly-summary'], ['management', 'compliance'],
  ],
  'procesos-rechazos-desperdicios': [
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'procesos-inventario-materia-prima': [
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  'ventas-pronostico-mensual': [
    ['planning', 'seguimiento-prodt'],
    ['purchasing', 'mds.ventas'], ['purchasing', 'aw.ventas'],
  ],
  'ventas-inventario-diario': [
    ['insumos', 'analisis-ventas'],
  ],
  'logistica-inventario-mensual': [
    ['planning', 'seguimiento-prodt'],
    ['ventas', 'analysis'], ['insumos', 'analisis-ventas'],
    ['purchasing', 'mds.inventario'], ['purchasing', 'aw.inventario'],
  ],
};

const LEGACY_PLANNING_SECTIONS = new Set(['gantt', 'daily', 'preparation', 'requirement']);

const DATA_READ_FALLBACKS: Record<string, [string, string?][]> = {
  ordenesSap: [
    ['procesos', 'ptab.agua'],
    ['insumos', 'ordenes'], ['insumos', 'rendimiento-azucar'], ['insumos', 'co2'], ['insumos', 'agua'],
    ['management', 'production'], ['management', 'control'],
    ['management', 'weekly-summary'], ['management', 'monthly-summary'], ['management', 'compliance'],
    ['planta', 'production'],
    ['ventas', 'analysis'], ['ventas', 'forecast'],
    ['planning', 'seguimiento-prodt'], ['insumos', 'analisis-ventas'],
  ],
  productionInventory: [
    ['purchasing', 'mds.inventario'], ['purchasing', 'aw.inventario'],
  ],
  productionInventoryPeriod: [
    ['purchasing', 'mds.inventario'], ['purchasing', 'aw.inventario'],
    ['insumos', 'consumo-materiales'],
  ],
  productionReceptions: [
    ['purchasing', 'mds.inventario'], ['purchasing', 'aw.inventario'],
    ['insumos', 'consumo-materiales'],
  ],
  productionWaste: [
    ['insumos', 'mermas-botella-envasada'], ['insumos', 'mermas-materiales-lineas'],
    ['ordenes-sap', 'mermas-por-crear'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
  productionNonConforming: [
    ['insumos', 'producto-no-conforme'],
    ['management', 'production'], ['management', 'weekly-summary'], ['management', 'monthly-summary'],
  ],
};

export async function authorizeDataRead(request: Request, section: string): Promise<Response | null> {
  const primaryModule = section === 'ordenesSap'
    ? 'ordenes-sap'
    : section === 'productionInventory' ||
        section === 'productionInventoryPeriod' ||
        section === 'productionReceptions' ||
        section === 'productionWaste' ||
        section === 'productionNonConforming'
      ? 'produccion'
      : null;
  if (!primaryModule) return Response.json({ error: 'Read permission denied for data section' }, { status: 403 });

  const denied = await authorizeModuleRead(request, primaryModule);
  if (!denied) return null;
  if (denied.status !== 403) return denied;

  for (const [module, subsection] of DATA_READ_FALLBACKS[section] ?? []) {
    const dependencyDenied = await authorizeModuleRead(request, module, subsection);
    if (!dependencyDenied) return null;
    if (dependencyDenied.status !== 403) return dependencyDenied;
  }
  return denied;
}

export async function authorizeCollectionRead(request: Request, namespace: string): Promise<Response | null> {
  const permission = COLLECTION_PERMISSION_MAP[namespace];
  if (!permission) return Response.json({ error: 'Read permission denied for collection' }, { status: 403 });
  const denied = await authorizeModuleRead(request, permission[0], permission[1]);
  if (!denied) return null;
  if (denied.status !== 403) return denied;

  for (const [module, section] of COLLECTION_READ_FALLBACKS[namespace] ?? []) {
    const reportDenied = await authorizeModuleRead(request, module, section);
    if (!reportDenied) return null;
    if (reportDenied.status !== 403) return reportDenied;
  }
  return denied;
}

export async function authorizeCollectionWrite(
  request: Request,
  namespace: string,
): Promise<Response | null> {
  const permission = COLLECTION_PERMISSION_MAP[namespace];
  if (!permission) return Response.json({ error: 'Write permission denied for collection' }, { status: 403 });
  if (namespace === 'sap-mermas-por-crear') {
    const auth = await requireAuthenticated(request);
    if (auth.response) return auth.response;
    const canEditStock = ['maria.mds', 'alex.mds', 'demon', 'demon2'].includes(auth.user.id);
    if (!canEditStock) {
      return Response.json({ error: 'No tienes permiso para modificar Stock o fechas.' }, { status: 403 });
    }
    return null;
  }
  if (namespace === 'planta-ordenes-trabajo') {
    return authorizeModuleWrite(request, 'planta', 'line-stops.work-orders.edit-pending');
  }
  return authorizeModuleWrite(request, permission[0], permission[1]);
}

export function publicUserList(users: unknown): AuthenticatedUser[] {
  if (!Array.isArray(users)) return [];
  return users
    .filter((user): user is Record<string, unknown> =>
      !!user && typeof user === 'object' && !Array.isArray(user) &&
      typeof user.id === 'string' && typeof user.name === 'string'
    )
    .map(publicUser);
}

export function hashUserPassword(password: string): string {
  return hashPassword(password);
}
