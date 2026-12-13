"use client";

import { useState, useEffect, useCallback, useRef } from 'react';

export type PlanningSection =
  | 'gantt'
  | 'daily'
  | 'plan-semana'
  | 'seguimiento-prodt'
  | 'preparation'
  | 'requirement'
  | 'speeds'
  | 'calculator';

export type ManagementSection =
  | 'produccion-diaria'
  | 'control-semanal'
  | 'resumen-semanal'
  | 'resumen-mensual'
  | 'cumplimiento';

export interface PlanningPermissions {
  [userId: string]: {
    read: PlanningSection[];
    write: PlanningSection[];
  };
}

export interface ManagementPermissions {
  [userId: string]: ManagementSection[];
}

const DEFAULT_PLANNING_PERMISSIONS: PlanningPermissions = {
  mds: { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'jaime.r': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: ['gantt', 'daily', 'preparation', 'requirement'] },
  demon: { read: ['gantt', 'daily', 'preparation', 'requirement'], write: ['gantt', 'daily', 'preparation', 'requirement'] },
  demon2: { read: ['gantt', 'daily', 'preparation', 'requirement'], write: ['gantt', 'daily', 'preparation', 'requirement'] },
  'maria.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'alex.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'anto.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'prodtj.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'prodtg.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'procj.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'proc1.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'proc2.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'procs1.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'procs2.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'finan.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'cald.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'prodt.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'proc.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'g.tec.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'enf.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'etq.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'prodts.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'prodt1.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'prodt2.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'logg.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'mtto.mds': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
  'MDS': { read: ['gantt', 'daily', 'preparation', 'requirement'], write: [] },
};

const DEFAULT_MANAGEMENT_PERMISSIONS: ManagementPermissions = {
  demon: ['produccion-diaria', 'control-semanal', 'resumen-semanal', 'resumen-mensual', 'cumplimiento'],
  'jaime.r': ['produccion-diaria', 'control-semanal', 'resumen-semanal', 'resumen-mensual', 'cumplimiento'],
  'alex.mds': ['produccion-diaria', 'resumen-semanal', 'resumen-mensual', 'cumplimiento'],
  'maria.mds': ['produccion-diaria', 'resumen-semanal', 'resumen-mensual', 'cumplimiento'],
  'g.tec.mds': ['produccion-diaria', 'control-semanal', 'resumen-semanal', 'cumplimiento'],
  'enf.mds': ['produccion-diaria', 'resumen-semanal'],
  'etq.mds': ['produccion-diaria', 'resumen-semanal'],
  'procj.mds': ['resumen-semanal'],
  'cal.mds': ['resumen-semanal'],
  'prodtj.mds': [],
  'prodtg.mds': [],
  'logg.mds': ['resumen-mensual'],
  'finan.mds': ['resumen-mensual'],
  'anto.mds': ['resumen-mensual'],
};

const STORAGE_KEY = 'planner_module_permissions';
const PLANNING_STORAGE_KEY = 'planner_planning_permissions';
const MANAGEMENT_STORAGE_KEY = 'planner_management_permissions';
const READONLY_STORAGE_KEY = 'planner_readonly_modules';
const SECTION_STORAGE_KEY = 'planner_section_permissions';
const MESSAGE_SENDER_STORAGE_KEY = 'planner_message_sender_permissions';

export type ModuleId =
  | 'planning'
  | 'management'
  | 'jarabes'
  | 'raw-materials'
  | 'recipes'
  | 'planta'
  | 'produccion'
  | 'planta-admin'
  | 'procesos'
  | 'calidad'
  | 'mtto'
  | 'insumos'
  | 'logistica'
  | 'ventas'
  | 'purchasing'
  | 'ordenes-sap'
  | 'seguimiento';

export interface UserPermissions {
  [userId: string]: ModuleId[];
}

export interface UserPermissionsData {
  modules: UserPermissions;
  planning: PlanningPermissions;
}

export const MODULE_LABELS: Record<ModuleId, string> = {
  planning: 'Planificación',
  management: 'Gestión',
  jarabes: 'Jarabes',
  'raw-materials': 'Materia Prima',
  recipes: 'Recetas',
  planta: 'Planta',
  produccion: 'Producción',
  'planta-admin': 'Planta (Admin)',
  procesos: 'Procesos',
  calidad: 'Calidad',
  mtto: 'MTTO',
  insumos: 'Reportes',
  logistica: 'Logística',
  ventas: 'Ventas',
  purchasing: 'Compras',
  'ordenes-sap': 'Órdenes SAP',
  seguimiento: 'Seguimiento',
};

export const MODULE_COLORS: Record<ModuleId, string> = {
  planning: 'bg-emerald-500',
  management: 'bg-[#A67B5B]',
  jarabes: 'bg-blue-500',
  'raw-materials': 'bg-amber-600',
  recipes: 'bg-emerald-600',
  planta: 'bg-slate-800',
  produccion: 'bg-orange-700',
  'planta-admin': 'bg-slate-900',
  procesos: 'bg-teal-600',
  calidad: 'bg-rose-600',
  mtto: 'bg-slate-600',
  insumos: 'bg-cyan-600',
  logistica: 'bg-orange-600',
  ventas: 'bg-indigo-600',
  purchasing: 'bg-blue-600',
  'ordenes-sap': 'bg-sky-600',
  seguimiento: 'bg-purple-600',
};

export const ALL_MODULES = [
  'planning',
  'management',
  'jarabes',
  'raw-materials',
  'recipes',
  'planta',
  'produccion',
  'planta-admin',
  'procesos',
  'calidad',
  'mtto',
  'insumos',
  'logistica',
  'ventas',
  'purchasing',
  'ordenes-sap',
  'seguimiento',
] as const satisfies readonly ModuleId[];

export type PermissionLevel = 'none' | 'read' | 'write';

export interface PermissionSection {
  id: string;
  label: string;
  children?: PermissionSection[];
}

export type SectionPermissions = Record<string, Record<string, PermissionLevel>>;

export interface SharedPermissionsState {
  modules: UserPermissions;
  planning: PlanningPermissions;
  management: ManagementPermissions;
  readOnlyModules: UserPermissions;
  sections: SectionPermissions;
  messageSenders: Record<string, boolean>;
}

type PermissionMapName = keyof SharedPermissionsState;
type PermissionUpdates = Partial<Record<PermissionMapName, Record<string, unknown | null>>>;

const PERMISSION_MAP_NAMES: PermissionMapName[] = [
  'modules',
  'planning',
  'management',
  'readOnlyModules',
  'sections',
  'messageSenders',
];

function getPermissionUpdates(previous: SharedPermissionsState, next: SharedPermissionsState): PermissionUpdates {
  const updates: PermissionUpdates = {};

  PERMISSION_MAP_NAMES.forEach((name) => {
    const previousMap = previous[name] as Record<string, unknown>;
    const nextMap = next[name] as Record<string, unknown>;
    const categoryUpdates: Record<string, unknown | null> = {};
    const userIds = new Set([...Object.keys(previousMap), ...Object.keys(nextMap)]);

    userIds.forEach((userId) => {
      if (JSON.stringify(previousMap[userId]) === JSON.stringify(nextMap[userId])) return;
      categoryUpdates[userId] = userId in nextMap ? nextMap[userId] : null;
    });

    if (Object.keys(categoryUpdates).length > 0) updates[name] = categoryUpdates;
  });

  return updates;
}

function applyPermissionUpdates(state: SharedPermissionsState, updates: PermissionUpdates): SharedPermissionsState {
  const next = { ...state };
  PERMISSION_MAP_NAMES.forEach((name) => {
    const categoryUpdates = updates[name];
    if (!categoryUpdates) return;
    const category = { ...(state[name] as Record<string, unknown>) };
    Object.entries(categoryUpdates).forEach(([userId, value]) => {
      if (value === null) delete category[userId];
      else category[userId] = value;
    });
    (next as Record<PermissionMapName, unknown>)[name] = category;
  });
  return next;
}

async function loadSharedPermissions(): Promise<SharedPermissionsState | null> {
  try {
    const response = await fetch('/api/data?section=permissions', { cache: 'no-store' });
    if (!response.ok) return null;
    const payload = await response.json();
    const permissions = payload?.permissions;
    if (!permissions || typeof permissions !== 'object') return null;
    return {
      ...permissions,
      messageSenders: permissions.messageSenders ?? {},
    } as SharedPermissionsState;
  } catch {
    return null;
  }
}

async function saveSharedPermissions(permissions: SharedPermissionsState): Promise<void> {
  const response = await fetch('/api/data', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ planner: { permissions } }),
  });
  if (!response.ok) throw new Error(`Permissions API error: ${response.status}`);
}

async function saveSharedPermissionUpdates(updates: PermissionUpdates): Promise<void> {
  const response = await fetch('/api/data', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ permissionUpdates: updates }),
  });
  if (!response.ok) throw new Error(`Permissions API error: ${response.status}`);
}

const DEFAULT_PLANTA_WORK_ORDER_EDIT_USERS = new Set([
  'alex.mds',
  'prodt.mds',
  'enf.mds',
  'etq.mds',
  'prodts.mds',
  'prodt1.mds',
  'prodt2.mds',
  'prodt3.mds',
  'prodt4.mds',
]);

export const PERMISSION_SECTIONS: Record<ModuleId, PermissionSection[]> = {
  planning: [
    { id: 'gantt', label: 'Programación' },
    { id: 'daily', label: 'Plan día a día' },
    { id: 'plan-semana', label: 'Plan Semana' },
    { id: 'seguimiento-prodt', label: 'Seguimiento Prodt' },
    { id: 'preparation', label: 'Preparación' },
    { id: 'requirement', label: 'Requerimiento' },
    { id: 'speeds', label: 'Velocidades' },
    { id: 'calculator', label: 'Calculadora' },
  ],
  management: [
    { id: 'production', label: 'Producción Diaria' },
    { id: 'control', label: 'Control Producción' },
    { id: 'weekly-summary', label: 'Resumen semanal' },
    { id: 'monthly-summary', label: 'Resumen mensual' },
    { id: 'compliance', label: 'Cumplimiento' },
    { id: 'projection-report', label: 'Informe', children: [
      { id: 'proyeccion', label: 'Proyección' },
      { id: 'informe-proyeccion', label: 'Informe de proyección' },
      { id: 'mensual', label: 'Mensual' },
      { id: 'global-planta', label: 'Global de Planta', children: [
        { id: 'semanal', label: 'Semanal' },
        { id: 'mensual', label: 'Mensual' },
      ] },
    ] },
  ],
  jarabes: [
    { id: 'simple', label: 'Jarabe Simple', children: [
      { id: 'disolucion', label: 'Seguimiento de Disolución', children: [
        { id: 'estandar', label: 'Estándar' },
        { id: 'promedio', label: 'Promedio' },
        { id: 'resumen', label: 'Resumen', children: [
          { id: 'semanal', label: 'Semanal', children: [
            { id: 'r-estandar-sem', label: 'R estandar sem' },
            { id: 'r-promedio-sem', label: 'R promedio sem' },
          ] },
          { id: 'mensual', label: 'Mensual', children: [
            { id: 'r-estandar-mes', label: 'R estandar mes' },
            { id: 'r-promedio-mes', label: 'R promedio mes' },
          ] },
        ] },
        { id: 'ubb-semana', label: 'UBB Semana' },
      ] },
      { id: 'seguimiento-simple', label: 'Seguimiento de Jarabe Simple' },
    ] },
    { id: 'terminado', label: 'Jarabe Terminado' },
    { id: 'lineas', label: 'Jarabe en Líneas' },
  ],
  'raw-materials': [
    { id: 'daily-main', label: 'Diario', children: [
      { id: 'daily-inventory', label: 'Inventario' },
      { id: 'daily-ubb', label: 'Consumo de UBB' },
      { id: 'daily-summary', label: 'Resumen' },
    ] },
    { id: 'weekly-main', label: 'Semanal', children: [
      { id: 'initial', label: 'Inventario Inicial' },
      { id: 'initial-tanks', label: 'UBB Inicial' },
      { id: 'reception', label: 'Recepción' },
      { id: 'final', label: 'Inventario Final' },
      { id: 'final-tanks', label: 'UBB Final' },
      { id: 'daily', label: 'Registro Producción (UBB)' },
      { id: 'summary', label: 'Resumen Comparativo' },
    ] },
  ],
  recipes: [
    { id: 'recipes-editor', label: 'Recetas de Materia Prima' },
    { id: 'packaging-recipes-editor', label: 'Recetas de Empaque' },
  ],
  planta: [
    { id: 'line-stops', label: 'Paradas de Líneas', children: [
      { id: 'operational-reports', label: 'Informes Operacionales' },
      { id: 'work-orders', label: 'Órdenes de trabajo', children: [
        { id: 'edit-pending', label: 'Editar órdenes pendientes' },
      ] },
    ] },
    { id: 'production', label: 'Producción', children: [
      { id: 'planned', label: 'Planificadas' },
      { id: 'produced', label: 'Producidas' },
      { id: 'by-shift', label: 'Por turno' },
    ] },
    { id: 'daily-report', label: 'Reporte', children: [
      { id: 'daily', label: 'Diario' },
      { id: 'by-shift', label: 'Por Turno' },
      { id: 'summary', label: 'Resumen' },
    ] },
    { id: 'weekly-summary', label: 'Resumen Semanal', children: [
      { id: 'summary', label: 'Resumen' },
      { id: 'pt', label: 'PT', children: [
        { id: 'day', label: 'T Diurno' },
        { id: 'night', label: 'T Nocturno' },
      ] },
    ] },
    { id: 'monthly-summary', label: 'Resumen Mensual' },
    { id: 'cycles', label: 'Ciclos' },
  ],
  produccion: [
    { id: 'inventarios', label: 'Inventarios', children: [
      { id: 'diarios', label: 'Diarios' },
      { id: 'semanal', label: 'Semanal' },
      { id: 'mensual', label: 'Mensual', children: [
        { id: 'empaque', label: 'Empaque' },
        { id: 'materia-prima', label: 'Materia Prima' },
        { id: 'insumos', label: 'Insumos' },
      ] },
    ] },
    { id: 'recepciones', label: 'Recepciones', children: [
      { id: 'diarias', label: 'Diarias' },
      { id: 'resumen-semanal', label: 'Resumen semanal' },
    ] },
    { id: 'consumo-materiales', label: 'Consumo de materiales', children: [
      { id: 'mensual', label: 'Mensual' },
      { id: 'semanal', label: 'Semanal' },
    ] },
    { id: 'mermas-desperdicios', label: 'Mermas y desperdicios', children: [
      { id: 'mermas', label: 'Mermas', children: [
        { id: 'resumen-semanal-mermas', label: 'Resumen semanal' },
        { id: 'resumen-mensual-mermas', label: 'Resumen mensual' },
      ] },
      { id: 'desperdicios', label: 'Desperdicios', children: [
        { id: 'resumen-semanal-desperdicios', label: 'Resumen semanal' },
        { id: 'resumen-mensual-desperdicios', label: 'Resumen mensual' },
      ] },
    ] },
    { id: 'rechazos-devoluciones', label: 'Rechazos y devoluciones', children: [
      { id: 'rechazos', label: 'Rechazos' },
      { id: 'devoluciones', label: 'Devoluciones' },
      { id: 'resumen-mensual', label: 'Resumen mensual' },
    ] },
    { id: 'productos-no-conformes', label: 'Productos no conformes', children: [
      { id: 'diarios', label: 'Diarios' },
      { id: 'semanal', label: 'Semanal' },
      { id: 'mensual', label: 'Mensual' },
    ] },
  ],
  'planta-admin': [{ id: 'administration', label: 'Administración de planta' }],
  procesos: [
    { id: 'ptab', label: 'PTAB', children: [
      { id: 'agua', label: 'Agua' },
      { id: 'insumos', label: 'Insumos' },
      { id: 'r-semanal', label: 'R Semanal', children: [
        { id: 's-agua', label: 'S Agua' },
        { id: 's-insumos', label: 'S Insumos' },
      ] },
      { id: 'r-mensual', label: 'R mensual', children: [
        { id: 'm-agua', label: 'M Agua' },
        { id: 'm-insumos', label: 'M Insumos' },
      ] },
    ] },
    { id: 'miteco', label: 'MITECO' },
    { id: 'sala-jarabe', label: 'Sala de jarabe', children: [
      { id: 'preparacion', label: 'Preparación' },
      { id: 'consumo-lineas', label: 'Consumo en líneas' },
      { id: 'consumo-litros', label: 'Consumo litros' },
      { id: 'consumo-ubb', label: 'Consumo UBB' },
      { id: 'resumen', label: 'Resumen' },
    ] },
    { id: 'rechazos-desperdicios', label: 'Rechazos y desperdicios', children: [
      { id: 'rechazos', label: 'Rechazos' },
      { id: 'desperdicios', label: 'Desperdicios' },
      { id: 'devolucion', label: 'Devolución' },
    ] },
    { id: 'inv-materia-prima', label: 'Inv Materia prima', children: [
      { id: 'diario', label: 'Diario', children: [
        { id: 'diurno', label: 'Diurno' },
        { id: 'nocturno', label: 'Nocturno' },
        { id: 'resumen', label: 'Resumen' },
      ] },
      { id: 'semanal', label: 'Semanal' },
      { id: 'mensual', label: 'Mensual' },
    ] },
  ],
  calidad: [
    { id: 'seguimiento-tanques', label: 'Seguimiento en tanques' },
    { id: 'seguimiento-lineas', label: 'Seguimiento en Lineas' },
  ],
  mtto: [{ id: 'co2', label: 'CO2', children: [
    { id: 'daily', label: 'Consumo diario' },
    { id: 'weekly', label: 'Resumen semanal' },
    { id: 'monthly', label: 'Resumen mensual' },
  ] }],
  insumos: [
    { id: 'co2', label: 'CO2', children: [
      { id: 'diario', label: 'Diario' },
      { id: 'resumen-tablas', label: 'Resumen Tablas', children: [
        { id: 'semanal', label: 'Semanal' },
        { id: 'mensual', label: 'Mensual' },
      ] },
      { id: 'consumo-teorico', label: 'Consumo teórico', children: [
        { id: 'diario', label: 'Diario', children: [
          { id: 'por-linea', label: 'Por línea' },
          { id: 'por-sku', label: 'Por SKU' },
        ] },
        { id: 'semanal', label: 'Semana', children: [
          { id: 'por-linea', label: 'Por línea' },
          { id: 'por-sku', label: 'Por SKU' },
        ] },
        { id: 'mensual', label: 'Mensual', children: [
          { id: 'por-linea', label: 'Por línea' },
          { id: 'por-sku', label: 'Por SKU' },
        ] },
      ] },
      { id: 'resumen-mensual', label: 'Resumen mensual', children: [
        { id: 'r-semanal', label: 'Semanal' },
        { id: 'r-mensual', label: 'Mensual' },
      ] },
    ] },
    { id: 'agua', label: 'Agua', children: [
      { id: 'diario', label: 'Diario' },
      { id: 'resumen-tablas', label: 'Resumen Tablas', children: [
        { id: 'semanal', label: 'Semanal' },
        { id: 'mensual', label: 'Mensual' },
      ] },
      { id: 'resumen-mensual', label: 'Resumen mensual', children: [
        { id: 'r-semanal', label: 'Semanal' },
        { id: 'r-mensual', label: 'Mensual' },
      ] },
    ] },
    { id: 'ordenes', label: 'Órdenes', children: [
      { id: 'resumen-por-sabor', label: 'Resumen por sabor' },
      { id: 'resumen-por-lineas', label: 'Resumen por líneas' },
      { id: 'sabor-por-linea', label: 'Sabor por línea' },
      { id: 'rendimiento-azucar', label: 'Pérdida de azúcar por jarabe en línea' },
    ] },
    { id: 'rendimiento-azucar', label: 'Rendimiento de azúcar', children: [
      { id: 'semanal', label: 'Semanal', children: [
        { id: 'estandar', label: 'R estándar sem' },
        { id: 'promedio', label: 'R promedio sem' },
      ] },
      { id: 'mensual', label: 'Mensual', children: [
        { id: 'estandar', label: 'R estándar mes' },
        { id: 'promedio', label: 'R promedio mes' },
      ] },
    ] },
    { id: 'producto-no-conforme', label: 'Producto no conforme', children: [
      { id: 'diario', label: 'Diario' },
      { id: 'semanal', label: 'Semanal' },
      { id: 'mensual', label: 'Mensual' },
      { id: 'por-lineas', label: 'Por líneas' },
      { id: 'por-no-conformidad', label: 'Por no conformidad' },
    ] },
    { id: 'mermas-botella-envasada', label: 'Mermas de botella envasada', children: [
      { id: 'semanal', label: 'Resumen semanal' },
      { id: 'mensual', label: 'Resumen mensual' },
      { id: 'por-lineas', label: 'Por líneas' },
      { id: 'por-presentacion-sabor', label: 'Por presentación y sabor' },
    ] },
    { id: 'mermas-materiales-lineas', label: 'Mermas de materiales en líneas', children: [
      { id: 'semanal', label: 'Resumen semanal' },
      { id: 'mensual', label: 'Resumen mensual' },
      { id: 'por-lineas', label: 'Por líneas', children: [
        { id: 'preformas', label: 'Preformas' },
        { id: 'termo', label: 'Termos' },
      ] },
      { id: 'por-material', label: 'Por material' },
    ] },
    { id: 'analisis-ventas', label: 'Análisis de ventas', children: [
      { id: 'dia', label: 'Día' },
      { id: 'promedio', label: 'Promedio de ventas' },
      { id: 'semana', label: 'Semana' },
      { id: 'mes', label: 'Mes' },
    ] },
    { id: 'consumo-materiales', label: 'Consumo de materiales', children: [
      { id: 'adhesivo', label: 'Adhesivo' },
      { id: 'plasticos', label: 'Plásticos', children: [
        { id: '43', label: '43' },
        { id: '48', label: '48' },
        { id: '55', label: '55' },
        { id: 'film', label: 'Film' },
      ] },
    ] },
  ],
  logistica: [
    { id: 'finished-product', label: 'Stock de Producto Terminado' },
    { id: 'monthly-inventory', label: 'Inventario mensual', children: [
      { id: 'prodt', label: 'Prodt' },
      { id: 'matp', label: 'Matp' },
      { id: 'emp', label: 'Emp' },
    ] },
  ],
  ventas: [
    { id: 'forecast', label: 'Pronóstico de ventas' },
    { id: 'analysis', label: 'Análisis' },
  ],
  purchasing: [
    { id: 'mds', label: 'MDS', children: [
      { id: 'ventas', label: 'Proyección de Ventas', children: [
        { id: 'planificacion', label: 'Planificación' },
        { id: 'requerimientos', label: 'Requerimientos' },
      ] },
      { id: 'inventario', label: 'Inventario Disponible', children: [
        { id: 'producto-terminado', label: 'Producto terminado' },
        { id: 'mat-logistica', label: 'Mat. Logística' },
        { id: 'mat-planta', label: 'Mat. Planta' },
        { id: 'disponible', label: 'Disponible' },
      ] },
      { id: 'resumen', label: 'Resumen', children: [
        { id: 'plan-produccion', label: 'Planificación de Producción' },
        { id: 'requisicion', label: 'Requisición de Materiales' },
      ] },
    ] },
    { id: 'aw', label: 'AW', children: [
      { id: 'ventas', label: 'Proyección de Ventas', children: [
        { id: 'planificacion', label: 'Planificación' },
        { id: 'requerimientos', label: 'Requerimientos' },
      ] },
      { id: 'inventario', label: 'Inventario Disponible', children: [
        { id: 'producto-terminado', label: 'Producto terminado' },
        { id: 'mat-logistica', label: 'Mat. Logística' },
        { id: 'mat-planta', label: 'Mat. Planta' },
        { id: 'disponible', label: 'Disponible' },
      ] },
      { id: 'resumen', label: 'Resumen', children: [
        { id: 'plan-produccion', label: 'Planificación de Producción' },
        { id: 'requisicion', label: 'Requisición de Materiales' },
      ] },
    ] },
    { id: 'global', label: 'Global' },
    { id: 'semestral', label: 'Pronóstico semestral', children: [
      { id: 'plan-produccion', label: 'Planificación de Producción' },
      { id: 'requisicion', label: 'Requisición de Materiales' },
    ] },
  ],
  'ordenes-sap': [
    { id: 'carga-prod', label: 'CARGA PRODT' },
    { id: 'creador-ordenes', label: 'CREADOR DE ORDENES' },
    { id: 'seguimiento-ordenes', label: 'SEGUIMIENTO ORDENES' },
    { id: 'dia-a-dia', label: 'DÍA A DÍA' },
    { id: 'prodt-semanal', label: 'PRODT SEMANAL' },
    { id: 'resumen-mensual', label: 'RESUMEN MENSUAL' },
  ],
  seguimiento: [
    { id: 'enfardadora', label: 'Enfardadora', children: [
      { id: 'stops', label: 'Control de Paradas' },
      { id: 'efficiency', label: 'Eficiencia' },
      { id: 'capacities', label: 'Capacidades Fijas' },
    ] },
    { id: 'etiquetadora', label: 'Etiquetadora', children: [
      { id: 'stops', label: 'Control de Paradas' },
      { id: 'efficiency', label: 'Eficiencia' },
      { id: 'capacities', label: 'Capacidades Fijas' },
    ] },
  ],
};

const PROCESSES_ALL_SECTIONS = [
  'ptab',
  'ptab.agua',
  'ptab.insumos',
  'ptab.r-semanal',
  'ptab.r-semanal.s-agua',
  'ptab.r-semanal.s-insumos',
  'ptab.r-mensual',
  'ptab.r-mensual.m-agua',
  'ptab.r-mensual.m-insumos',
  'miteco',
  'sala-jarabe',
  'sala-jarabe.preparacion',
  'sala-jarabe.consumo-lineas',
  'sala-jarabe.consumo-litros',
  'sala-jarabe.consumo-ubb',
  'sala-jarabe.resumen',
  'rechazos-desperdicios',
  'rechazos-desperdicios.rechazos',
  'rechazos-desperdicios.desperdicios',
  'rechazos-desperdicios.devolucion',
  'inv-materia-prima',
  'inv-materia-prima.diario',
  'inv-materia-prima.diario.diurno',
  'inv-materia-prima.diario.nocturno',
  'inv-materia-prima.diario.resumen',
  'inv-materia-prima.semanal',
  'inv-materia-prima.mensual',
] as const;
const PROCESSES_REPORT_SECTIONS = [
  'ptab',
  'ptab.r-semanal',
  'ptab.r-semanal.s-agua',
  'ptab.r-semanal.s-insumos',
  'ptab.r-mensual',
  'ptab.r-mensual.m-agua',
  'ptab.r-mensual.m-insumos',
] as const;
const DEFAULT_PROCESSES_SECTIONS: Record<string, readonly string[]> = {
  demon: PROCESSES_ALL_SECTIONS,
  'jaime.r': PROCESSES_ALL_SECTIONS,
  'maria.mds': PROCESSES_ALL_SECTIONS,
  'alex.mds': PROCESSES_ALL_SECTIONS,
  'procj.mds': PROCESSES_ALL_SECTIONS.filter((section) => section !== 'miteco'),
  'proc.mds': PROCESSES_ALL_SECTIONS.filter((section) => section.startsWith('sala-jarabe') || section.startsWith('rechazos-desperdicios') || section.startsWith('inv-materia-prima')),
  'procs1.mds': PROCESSES_ALL_SECTIONS.filter((section) => section.startsWith('sala-jarabe') || section.startsWith('rechazos-desperdicios') || section.startsWith('inv-materia-prima')),
  'proc2.mds': PROCESSES_ALL_SECTIONS.filter((section) => section.startsWith('sala-jarabe') || section.startsWith('rechazos-desperdicios') || section.startsWith('inv-materia-prima')),
  'proc1.mds': ['ptab', 'ptab.agua', 'ptab.insumos'],
  'procs2.mds': PROCESSES_REPORT_SECTIONS,
  'prodtg.mds': PROCESSES_REPORT_SECTIONS,
};

const DEFAULT_PERMISSIONS: UserPermissions = {
  mds: ['planning', 'planta', 'logistica', 'ventas'],
  'jaime.r': ['planning', 'management', 'jarabes', 'raw-materials', 'planta', 'produccion', 'logistica', 'ventas', 'purchasing', 'seguimiento', 'procesos', 'ordenes-sap'],
  demon: ['planning', 'management', 'jarabes', 'raw-materials', 'recipes', 'planta', 'produccion', 'procesos', 'calidad', 'mtto', 'insumos', 'logistica', 'ventas', 'purchasing', 'ordenes-sap', 'seguimiento'],
  demon2: ['planning', 'ordenes-sap'],
  'maria.mds': ['jarabes', 'raw-materials', 'planta', 'planta-admin', 'planning', 'management', 'produccion', 'ordenes-sap', 'procesos', 'logistica'],
  'alex.mds': ['jarabes', 'raw-materials', 'planta', 'planta-admin', 'planning', 'management', 'procesos', 'logistica'],
  'anto.mds': ['purchasing', 'logistica', 'ventas', 'planning', 'management'],
  'prodtj.mds': ['planning', 'planta', 'logistica'],
  'prodtg.mds': ['planning', 'planta', 'management', 'logistica', 'procesos'],
  'prodts.mds': ['planning', 'planta', 'produccion'],
  'procj.mds': ['planning', 'procesos', 'management'],
  'cald.mds': ['planning', 'calidad'],
  'prodt.mds': ['planning', 'planta', 'produccion'],
  'prodt1.mds': ['planning', 'planta', 'produccion'],
  'prodt2.mds': ['planning', 'planta', 'produccion'],
  'proc.mds': ['planning', 'procesos'],
  'proc1.mds': ['planning', 'procesos'],
  'proc2.mds': ['planning', 'procesos'],
  'procs1.mds': ['planning', 'procesos'],
  'procs2.mds': ['planning', 'procesos'],
  'g.tec.mds': ['planning', 'seguimiento', 'management', 'logistica'],
  'enf.mds': ['planning', 'seguimiento', 'management', 'planta'],
  'etq.mds': ['planning', 'seguimiento', 'management', 'planta'],
  'logg.mds': ['planning', 'management'],
  'finan.mds': ['planning', 'management', 'purchasing'],
  'mtto.mds': ['planning', 'mtto'],
  'cal.mds': ['planning', 'management'],
};

const DEFAULT_READONLY_MODULES: UserPermissions = {
  mds: ['planning'],
  'maria.mds': ['planning'],
  'alex.mds': ['planning'],
  'anto.mds': ['planning'],
  'prodtj.mds': ['planning'],
  'prodts.mds': ['planning'],
  'procj.mds': ['planning'],
  'cald.mds': ['planning', 'calidad'],
  'prodt.mds': ['planning'],
  'prodt1.mds': ['planning'],
  'prodt2.mds': ['planning'],
  'proc.mds': ['planning'],
  'proc1.mds': ['planning'],
  'proc2.mds': ['planning'],
  'procs1.mds': ['planning'],
  'procs2.mds': ['planning'],
  'g.tec.mds': ['planning', 'seguimiento'],
  'enf.mds': ['planning'],
  'etq.mds': ['planning'],
  'logg.mds': ['planning'],
  'finan.mds': ['planning'],
  'mtto.mds': ['planning', 'mtto'],
  'cal.mds': ['planning'],
  'prodtg.mds': ['planning'],
  'MDS': ['planning', 'management', 'jarabes', 'raw-materials', 'recipes', 'planta', 'logistica', 'ventas', 'purchasing', 'ordenes-sap', 'seguimiento'],
};

export function usePermissionsStore() {
  const [permissions, setPermissions] = useState<UserPermissions>({});
  const [planningPermissions, setPlanningPermissions] = useState<PlanningPermissions>({});
  const [managementPermissions, setManagementPermissions] = useState<ManagementPermissions>({});
  const [readOnlyModules, setReadOnlyModules] = useState<UserPermissions>({});
  const [sectionPermissions, setSectionPermissions] = useState<SectionPermissions>({});
  const [messageSenders, setMessageSenders] = useState<Record<string, boolean>>({});
  const [isLoaded, setIsLoaded] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const currentStateRef = useRef<SharedPermissionsState | null>(null);
  const persistedStateRef = useRef<SharedPermissionsState | null>(null);
  const permissionSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const remoteReadyRef = useRef(false);

  const queuePermissionUpdates = (updates: PermissionUpdates) => {
    const save = permissionSaveQueueRef.current.catch(() => undefined).then(async () => {
      await saveSharedPermissionUpdates(updates);
      const persisted = persistedStateRef.current;
      if (persisted) persistedStateRef.current = applyPermissionUpdates(persisted, updates);
      setSyncError(false);
    });
    permissionSaveQueueRef.current = save;
    return save;
  };

  useEffect(() => {
    const savedModules = localStorage.getItem(STORAGE_KEY);
    const savedPlanning = localStorage.getItem(PLANNING_STORAGE_KEY);
    const savedManagement = localStorage.getItem(MANAGEMENT_STORAGE_KEY);
    const savedReadOnly = localStorage.getItem(READONLY_STORAGE_KEY);
    const savedSections = localStorage.getItem(SECTION_STORAGE_KEY);
    const savedMessageSenders = localStorage.getItem(MESSAGE_SENDER_STORAGE_KEY);

    let modules: UserPermissions = {};
    let planning: PlanningPermissions = {};
    let management: ManagementPermissions = {};
    let readOnly: UserPermissions = {};
    let sections: SectionPermissions = {};
    let messageSenderPermissions: Record<string, boolean> = {};

    if (savedModules) {
      try {
        modules = JSON.parse(savedModules) as UserPermissions;
      } catch {
        modules = { ...DEFAULT_PERMISSIONS };
      }
    } else {
      modules = { ...DEFAULT_PERMISSIONS };
    }

    if (savedPlanning) {
      try {
        planning = JSON.parse(savedPlanning) as PlanningPermissions;
      } catch {
        planning = { ...DEFAULT_PLANNING_PERMISSIONS };
      }
    } else {
      planning = { ...DEFAULT_PLANNING_PERMISSIONS };
    }

    if (savedManagement) {
      try {
        management = JSON.parse(savedManagement) as ManagementPermissions;
      } catch {
        management = { ...DEFAULT_MANAGEMENT_PERMISSIONS };
      }
    } else {
      management = { ...DEFAULT_MANAGEMENT_PERMISSIONS };
    }

    if (savedReadOnly) {
      try {
        readOnly = JSON.parse(savedReadOnly) as UserPermissions;
      } catch {
        readOnly = { ...DEFAULT_READONLY_MODULES };
      }
    } else {
      readOnly = { ...DEFAULT_READONLY_MODULES };
    }

    if (savedSections) {
      try {
        sections = JSON.parse(savedSections) as SectionPermissions;
      } catch {
        sections = {};
      }
    }

    if (savedMessageSenders) {
      try {
        messageSenderPermissions = JSON.parse(savedMessageSenders) as Record<string, boolean>;
      } catch {
        messageSenderPermissions = {};
      }
    }

    const localState: SharedPermissionsState = {
      modules,
      planning,
      management,
      readOnlyModules: readOnly,
      sections,
      messageSenders: messageSenderPermissions,
    };

    const applyState = (next: SharedPermissionsState) => {
      setPermissions(next.modules);
      setPlanningPermissions(next.planning);
      setManagementPermissions(next.management);
      setReadOnlyModules(next.readOnlyModules);
      setSectionPermissions(next.sections);
      setMessageSenders(next.messageSenders ?? {});
      currentStateRef.current = next;
      persistedStateRef.current = next;
    };

    const hydrateFromApi = async () => {
      const remote = await loadSharedPermissions();
      if (remote) {
        applyState(remote);
      } else {
        applyState(localState);
        try {
          await saveSharedPermissions(localState);
          setSyncError(false);
        } catch {
          setSyncError(true);
        }
      }
      remoteReadyRef.current = true;
      setIsLoaded(true);
    };

    void hydrateFromApi();
  }, []);

  useEffect(() => {
    if (!isLoaded || !remoteReadyRef.current) return;
    const next: SharedPermissionsState = {
      modules: permissions,
      planning: planningPermissions,
      management: managementPermissions,
      readOnlyModules,
      sections: sectionPermissions,
      messageSenders,
    };
    currentStateRef.current = next;
    const persisted = persistedStateRef.current;
    if (!persisted) return;
    const updates = getPermissionUpdates(persisted, next);
    if (Object.keys(updates).length === 0) return;
    const timer = window.setTimeout(() => {
      void queuePermissionUpdates(updates).catch(() => setSyncError(true));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [isLoaded, permissions, planningPermissions, managementPermissions, readOnlyModules, sectionPermissions, messageSenders]);

  useEffect(() => {
    if (!isLoaded) return;
    const refresh = async () => {
      let current = currentStateRef.current;
      let persisted = persistedStateRef.current;
      if (current && persisted && JSON.stringify(current) !== JSON.stringify(persisted)) {
        const updates = getPermissionUpdates(persisted, current);
        try {
          await queuePermissionUpdates(updates);
        } catch {
          setSyncError(true);
          return;
        }
        current = currentStateRef.current;
        persisted = persistedStateRef.current;
      }
      const remote = await loadSharedPermissions();
      if (!remote) return;
      const latest = currentStateRef.current;
      const latestPersisted = persistedStateRef.current;
      if (latest && latestPersisted && JSON.stringify(latest) !== JSON.stringify(latestPersisted)) return;
      if (JSON.stringify(current) === JSON.stringify(remote)) return;
      setPermissions(remote.modules);
      setPlanningPermissions(remote.planning);
      setManagementPermissions(remote.management);
      setReadOnlyModules(remote.readOnlyModules);
      setSectionPermissions(remote.sections);
      setMessageSenders(remote.messageSenders);
      currentStateRef.current = remote;
      persistedStateRef.current = remote;
      setSyncError(false);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(remote.modules));
      localStorage.setItem(PLANNING_STORAGE_KEY, JSON.stringify(remote.planning));
      localStorage.setItem(MANAGEMENT_STORAGE_KEY, JSON.stringify(remote.management));
      localStorage.setItem(READONLY_STORAGE_KEY, JSON.stringify(remote.readOnlyModules));
      localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(remote.sections));
      localStorage.setItem(MESSAGE_SENDER_STORAGE_KEY, JSON.stringify(remote.messageSenders));
    };
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => window.clearInterval(timer);
  }, [isLoaded]);

  const savePermissions = (next: UserPermissions) => {
    setPermissions(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  const savePlanningPermissions = (next: PlanningPermissions) => {
    setPlanningPermissions(next);
    localStorage.setItem(PLANNING_STORAGE_KEY, JSON.stringify(next));
  };

  const saveManagementPermissions = (next: ManagementPermissions) => {
    setManagementPermissions(next);
    localStorage.setItem(MANAGEMENT_STORAGE_KEY, JSON.stringify(next));
  };

  const saveReadOnlyModules = (next: UserPermissions) => {
    setReadOnlyModules(next);
    localStorage.setItem(READONLY_STORAGE_KEY, JSON.stringify(next));
  };

  const saveSectionPermissions = (next: SectionPermissions) => {
    setSectionPermissions(next);
    localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(next));
  };

  const saveMessageSenders = (next: Record<string, boolean>) => {
    setMessageSenders(next);
    localStorage.setItem(MESSAGE_SENDER_STORAGE_KEY, JSON.stringify(next));
  };

  const getModuleLevel = useCallback((userId: string, module: ModuleId): PermissionLevel => {
    const moduleList = permissions[userId] ?? DEFAULT_PERMISSIONS[userId] ?? [];
    if (!moduleList.includes(module)) return 'none';
    const readOnlyList = readOnlyModules[userId] ?? DEFAULT_READONLY_MODULES[userId] ?? [];
    return readOnlyList.includes(module) ? 'read' : 'write';
  }, [permissions, readOnlyModules]);

  const setModulePermission = (userId: string, module: ModuleId, level: PermissionLevel) => {
    const current = permissions[userId] ?? DEFAULT_PERMISSIONS[userId] ?? [];
    const nextModules = level === 'none'
      ? current.filter((item) => item !== module)
      : Array.from(new Set([...current, module]));
    const nextReadOnly = level === 'read'
      ? Array.from(new Set([...(readOnlyModules[userId] ?? DEFAULT_READONLY_MODULES[userId] ?? []), module]))
      : (readOnlyModules[userId] ?? DEFAULT_READONLY_MODULES[userId] ?? []).filter((item) => item !== module);
    savePermissions({ ...permissions, [userId]: nextModules });
    saveReadOnlyModules({ ...readOnlyModules, [userId]: nextReadOnly });
  };

  const toggleModuleForUser = (userId: string, module: ModuleId) => {
    setModulePermission(userId, module, getModuleLevel(userId, module) === 'none' ? 'write' : 'none');
  };

  const togglePlanningPermission = (userId: string, section: PlanningSection, type: 'read' | 'write') => {
    const current = planningPermissions[userId] ?? DEFAULT_PLANNING_PERMISSIONS[userId] ?? { read: [], write: [] };
    const currentList = current[type] || [];
    const next = currentList.includes(section)
      ? currentList.filter((s) => s !== section)
      : [...currentList, section];
    savePlanningPermissions({ ...planningPermissions, [userId]: { ...current, [type]: next } });
  };

  const hasAccess = useCallback((userId: string, module: ModuleId): boolean => {
    return getModuleLevel(userId, module) !== 'none';
  }, [getModuleLevel]);

  const hasPlantaAdminAccess = useCallback((userId: string): boolean => {
    return getModuleLevel(userId, 'planta-admin') !== 'none';
  }, [getModuleLevel]);

  const hasPlantaWriteAccess = useCallback((userId: string): boolean => {
    return getModuleLevel(userId, 'planta') === 'write';
  }, [getModuleLevel]);

  const hasPlanningReadAccess = useCallback((userId: string, section: PlanningSection): boolean => {
    const current = planningPermissions[userId] ?? DEFAULT_PLANNING_PERMISSIONS[userId] ?? { read: [], write: [] };
    return current.read.includes(section);
  }, [planningPermissions]);

  const hasPlanningWriteAccess = useCallback((userId: string, section: PlanningSection): boolean => {
    const current = planningPermissions[userId] ?? DEFAULT_PLANNING_PERMISSIONS[userId] ?? { read: [], write: [] };
    return current.write.includes(section);
  }, [planningPermissions]);

  const hasManagementAccess = useCallback((userId: string, section: ManagementSection): boolean => {
    const saved = managementPermissions[userId] ?? [];
    const defaults = DEFAULT_MANAGEMENT_PERMISSIONS[userId] ?? [];
    const merged = Array.from(new Set([...defaults, ...saved]));
    if (merged.length === 0) return true;
    return merged.includes(section);
  }, [managementPermissions]);

  const hasReadOnlyModule = useCallback((userId: string, module: ModuleId): boolean => {
    return getModuleLevel(userId, module) === 'read';
  }, [getModuleLevel]);

  const getPermissionLevel = useCallback((userId: string, module: ModuleId, section?: string): PermissionLevel => {
    const moduleLevel = getModuleLevel(userId, module);
    if (moduleLevel === 'none') return 'none';

    if (
      module === 'mtto'
      && moduleLevel === 'read'
      && section
      && ['co2.weekly', 'co2.monthly'].includes(section)
    ) {
      return 'read';
    }

    const configured = sectionPermissions[userId] ?? {};
    if (section) {
      const segments = section.split('.');
      let effectiveLevel = moduleLevel;
      let hasExplicitLevel = false;
      for (let end = 1; end <= segments.length; end += 1) {
        const key = `${module}.${segments.slice(0, end).join('.')}`;
        if (!(key in configured)) continue;
        hasExplicitLevel = true;
        const configuredLevel = configured[key];
        if (configuredLevel === 'none') return 'none';
        if (configuredLevel === 'read') effectiveLevel = 'read';
      }
      if (module === 'planta' && section === 'line-stops.work-orders.edit-pending') {
        const explicitLevel = configured[`planta.${section}`];
        if (explicitLevel === 'write') return effectiveLevel === 'read' ? 'read' : 'write';
        if (explicitLevel === 'read') return 'read';
        if (explicitLevel === 'none') return 'none';
        return DEFAULT_PLANTA_WORK_ORDER_EDIT_USERS.has(userId) ? effectiveLevel : 'none';
      }
      if (
        module === 'procesos'
        && !hasExplicitLevel
        && DEFAULT_PROCESSES_SECTIONS[userId]
        && !DEFAULT_PROCESSES_SECTIONS[userId].includes(section)
      ) {
        return 'none';
      }
      if (hasExplicitLevel) return effectiveLevel;
    }

    if (module === 'planning' && section && ['gantt', 'daily', 'preparation', 'requirement'].includes(section.split('.').at(-1) ?? '')) {
      const planningSection = section.split('.').at(-1) as PlanningSection;
      const current = planningPermissions[userId] ?? DEFAULT_PLANNING_PERMISSIONS[userId];
      if (current?.write.includes(planningSection)) return 'write';
      if (current?.read.includes(planningSection)) return 'read';
      return 'none';
    }

    if (module === 'management' && section) {
      const managementSectionMap: Record<string, ManagementSection> = {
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
      const managementSection = managementSectionMap[section.split('.').at(-1) ?? ''];
      const allowed = managementPermissions[userId] ?? DEFAULT_MANAGEMENT_PERMISSIONS[userId];
      if (managementSection && allowed && allowed.length > 0 && !allowed.includes(managementSection)) return 'none';
    }

    return moduleLevel;
  }, [getModuleLevel, managementPermissions, permissions, planningPermissions, readOnlyModules, sectionPermissions]);

  const setPermissionLevel = (userId: string, module: ModuleId, section: string, level: PermissionLevel) => {
    const current = sectionPermissions[userId] ?? {};
    saveSectionPermissions({
      ...sectionPermissions,
      [userId]: { ...current, [`${module}.${section}`]: level },
    });
  };

  const canSendMessages = useCallback((userId: string): boolean => (
    messageSenders[userId] === true
  ), [messageSenders]);

  const setMessageSendPermission = (userId: string, enabled: boolean) => {
    if (!userId) return;
    saveMessageSenders({ ...messageSenders, [userId]: enabled });
  };

  const renameUserAccess = (oldId: string, newId: string) => {
    if (!oldId || !newId || oldId === newId) return;

    const nextPermissions = { ...permissions };
    const oldPermissions = nextPermissions[oldId];
    if (oldPermissions) {
      nextPermissions[newId] = oldPermissions;
      delete nextPermissions[oldId];
    }
    savePermissions(nextPermissions);

    const nextPlanning = { ...planningPermissions };
    const oldPlanning = nextPlanning[oldId];
    if (oldPlanning) {
      nextPlanning[newId] = oldPlanning;
      delete nextPlanning[oldId];
    }
    savePlanningPermissions(nextPlanning);

    const nextManagement = { ...managementPermissions };
    const oldManagement = nextManagement[oldId];
    if (oldManagement) {
      nextManagement[newId] = oldManagement;
      delete nextManagement[oldId];
    }
    saveManagementPermissions(nextManagement);

    const nextReadOnly = { ...readOnlyModules };
    const oldReadOnly = nextReadOnly[oldId];
    if (oldReadOnly) {
      nextReadOnly[newId] = oldReadOnly;
      delete nextReadOnly[oldId];
    }
    saveReadOnlyModules(nextReadOnly);

    const nextSections = { ...sectionPermissions };
    const oldSections = nextSections[oldId];
    if (oldSections) {
      nextSections[newId] = oldSections;
      delete nextSections[oldId];
    }
    saveSectionPermissions(nextSections);

    const nextMessageSenders = { ...messageSenders };
    if (oldId in nextMessageSenders) {
      nextMessageSenders[newId] = nextMessageSenders[oldId];
      delete nextMessageSenders[oldId];
    }
    saveMessageSenders(nextMessageSenders);
  };

  const removeUserAccess = (userId: string) => {
    if (!userId) return;

    const nextPermissions = { ...permissions };
    delete nextPermissions[userId];
    savePermissions(nextPermissions);

    const nextPlanning = { ...planningPermissions };
    delete nextPlanning[userId];
    savePlanningPermissions(nextPlanning);

    const nextManagement = { ...managementPermissions };
    delete nextManagement[userId];
    saveManagementPermissions(nextManagement);

    const nextReadOnly = { ...readOnlyModules };
    delete nextReadOnly[userId];
    saveReadOnlyModules(nextReadOnly);

    const nextSections = { ...sectionPermissions };
    delete nextSections[userId];
    saveSectionPermissions(nextSections);

    const nextMessageSenders = { ...messageSenders };
    delete nextMessageSenders[userId];
    saveMessageSenders(nextMessageSenders);
  };

  const resetToDefaults = () => {
    savePermissions({ ...DEFAULT_PERMISSIONS });
    savePlanningPermissions({ ...DEFAULT_PLANNING_PERMISSIONS });
    saveManagementPermissions({ ...DEFAULT_MANAGEMENT_PERMISSIONS });
    saveReadOnlyModules({ ...DEFAULT_READONLY_MODULES });
    saveSectionPermissions({});
    saveMessageSenders({});
  };

  return {
    permissions,
    planningPermissions,
    managementPermissions,
    readOnlyModules,
    sectionPermissions,
    canSendMessages,
    setMessageSendPermission,
    isLoaded,
    syncError,
    toggleModuleForUser,
    togglePlanningPermission,
    hasAccess,
    hasPlantaAdminAccess,
    hasPlantaWriteAccess,
    hasPlanningReadAccess,
    hasPlanningWriteAccess,
    hasManagementAccess,
    hasReadOnlyModule,
    getModuleLevel,
    setModulePermission,
    getPermissionLevel,
    setPermissionLevel,
    renameUserAccess,
    removeUserAccess,
    resetToDefaults,
    allModules: ALL_MODULES,
    permissionSections: PERMISSION_SECTIONS,
  };
}
