/**
 * Single source of truth for PackGuard roles, workflow steps, route guards,
 * and action permissions. Mirrors backend constants in:
 * - backend/app/auth/models.py (UserRole)
 * - backend/app/auth/deps.py (UPLOAD_ARTWORK_ROLES, RECHECK_ARTWORK_ROLES,
 *   EXPORT_CONSOLIDATED_CSV_ROLES, AUDIT_VIEW_ROLES)
 * - backend/app/workflow/constants.py (APPROVAL_SEQUENCE)
 */

export const ROLES = Object.freeze({
  DESIGN_LEAD: 'DESIGN_LEAD',
  BRAND_MANAGER: 'BRAND_MANAGER',
  REGULATORY: 'REGULATORY',
  QUALITY: 'QUALITY',
  PRINT_VENDOR: 'PRINT_VENDOR',
});

export const ALL_ROLES = Object.freeze([
  ROLES.DESIGN_LEAD,
  ROLES.BRAND_MANAGER,
  ROLES.REGULATORY,
  ROLES.QUALITY,
  ROLES.PRINT_VENDOR,
]);

export const INTERNAL_ROLES = Object.freeze([
  ROLES.DESIGN_LEAD,
  ROLES.BRAND_MANAGER,
  ROLES.REGULATORY,
  ROLES.QUALITY,
]);

export const AUDIT_VIEW_ROLES = Object.freeze([
  ROLES.REGULATORY,
  ROLES.QUALITY,
]);

export const WORKFLOW_STEPS = Object.freeze([
  { index: 1, role: ROLES.DESIGN_LEAD, label: 'Design Lead' },
  { index: 2, role: ROLES.BRAND_MANAGER, label: 'Brand Manager' },
  { index: 3, role: ROLES.REGULATORY, label: 'Regulatory' },
  { index: 4, role: ROLES.QUALITY, label: 'Quality' },
  { index: 5, role: ROLES.PRINT_VENDOR, label: 'Print Vendor' },
]);

// Option B: Reserve emerald/amber/rose/sky strictly for statuses.
// Role pills stay neutral/clinical with distinct colored identity dots.
const INTERNAL_ROLE_BADGE = 'bg-surface-muted/70 text-ink border-line';
const EXTERNAL_ROLE_BADGE =
  'bg-surface text-ink-secondary border-dashed border-line-strong';

export const ROLE_META = Object.freeze({
  [ROLES.DESIGN_LEAD]: {
    label: 'Design Lead',
    shortLabel: 'Design',
    stepIndex: 1,
    description: 'Uploads artwork revisions and approves Step 1.',
    badgeClass: INTERNAL_ROLE_BADGE,
    dotClass: 'bg-violet-600 dark:bg-violet-400',
  },
  [ROLES.BRAND_MANAGER]: {
    label: 'Brand Manager',
    shortLabel: 'Brand',
    stepIndex: 2,
    description: 'Reviews brand identity, claims, and approves Step 2.',
    badgeClass: INTERNAL_ROLE_BADGE,
    dotClass: 'bg-indigo-600 dark:bg-indigo-400',
  },
  [ROLES.REGULATORY]: {
    label: 'Regulatory',
    shortLabel: 'Regulatory',
    stepIndex: 3,
    description: 'Verifies statutory declarations, claims, and audit ledger.',
    badgeClass: INTERNAL_ROLE_BADGE,
    dotClass: 'bg-orange-600 dark:bg-orange-400',
  },
  [ROLES.QUALITY]: {
    label: 'Quality',
    shortLabel: 'Quality',
    stepIndex: 4,
    description: 'Validates ingredients, legibility, and audit integrity.',
    badgeClass: INTERNAL_ROLE_BADGE,
    dotClass: 'bg-teal-600 dark:bg-teal-400',
  },
  [ROLES.PRINT_VENDOR]: {
    label: 'Print Vendor',
    shortLabel: 'Vendor',
    stepIndex: 5,
    description: 'External printability sign-off (Step 5) and version report download.',
    badgeClass: EXTERNAL_ROLE_BADGE,
    dotClass: 'bg-zinc-500 dark:bg-zinc-400',
  },
});

export const ROUTE_KEYS = Object.freeze({
  QUEUE: 'QUEUE',
  ARTWORK_DETAIL: 'ARTWORK_DETAIL',
  AUDIT: 'AUDIT',
});

export const ROUTE_PERMISSIONS = Object.freeze({
  [ROUTE_KEYS.QUEUE]: {
    path: '/queue',
    label: 'Review Queue',
    allowedRoles: ALL_ROLES,
  },
  [ROUTE_KEYS.ARTWORK_DETAIL]: {
    path: '/artworks/:code',
    label: 'Artwork Inspector',
    allowedRoles: ALL_ROLES,
  },
  [ROUTE_KEYS.AUDIT]: {
    path: '/audit',
    label: 'Audit Trail',
    allowedRoles: AUDIT_VIEW_ROLES,
  },
});

export const ACTIONS = Object.freeze({
  UPLOAD_ARTWORK: 'UPLOAD_ARTWORK',
  RECHECK_ARTWORK: 'RECHECK_ARTWORK',
  EXPORT_CONSOLIDATED_CSV: 'EXPORT_CONSOLIDATED_CSV',
  EXPORT_VERSION_CSV: 'EXPORT_VERSION_CSV',
  VIEW_AUDIT: 'VIEW_AUDIT',
  VERIFY_AUDIT: 'VERIFY_AUDIT',
});

export const ACTION_PERMISSIONS = Object.freeze({
  [ACTIONS.UPLOAD_ARTWORK]: Object.freeze([ROLES.DESIGN_LEAD]),
  [ACTIONS.RECHECK_ARTWORK]: INTERNAL_ROLES,
  [ACTIONS.EXPORT_CONSOLIDATED_CSV]: INTERNAL_ROLES,
  [ACTIONS.EXPORT_VERSION_CSV]: ALL_ROLES,
  [ACTIONS.VIEW_AUDIT]: AUDIT_VIEW_ROLES,
  [ACTIONS.VERIFY_AUDIT]: AUDIT_VIEW_ROLES,
});

const ROUTE_ROLE_SETS = Object.freeze(
  Object.fromEntries(
    Object.entries(ROUTE_PERMISSIONS).map(([key, cfg]) => [key, new Set(cfg.allowedRoles)]),
  ),
);

const ACTION_ROLE_SETS = Object.freeze(
  Object.fromEntries(
    Object.entries(ACTION_PERMISSIONS).map(([key, roles]) => [key, new Set(roles)]),
  ),
);

export const NAV_ITEMS = Object.freeze([
  {
    key: ROUTE_KEYS.QUEUE,
    to: '/queue',
    end: true,
    label: 'Review Queue',
    description: 'Compliance queue & approvals',
  },
  {
    key: ROUTE_KEYS.AUDIT,
    to: '/audit',
    end: false,
    label: 'Audit Trail',
    description: 'SHA-256 ledger verification',
  },
]);

export function getRoleMeta(role) {
  return ROLE_META[role] || null;
}

export function getRoleLabel(role) {
  return ROLE_META[role]?.label || role || '—';
}

export function getRoleBadgeClass(role) {
  return (
    ROLE_META[role]?.badgeClass ||
    'bg-surface-muted text-ink-secondary border-line'
  );
}

export function getRoleDotClass(role) {
  return ROLE_META[role]?.dotClass || 'bg-ink-muted';
}

export function hasRole(role, allowedRoles) {
  if (!role || !allowedRoles) return false;
  if (allowedRoles instanceof Set) return allowedRoles.has(role);
  return allowedRoles.includes(role);
}

export function canAccessRoute(role, routeKey) {
  const allowed = ROUTE_ROLE_SETS[routeKey];
  return allowed ? allowed.has(role) : false;
}

export function canPerformAction(role, actionKey) {
  const allowed = ACTION_ROLE_SETS[actionKey];
  return allowed ? allowed.has(role) : false;
}

export function canUploadArtwork(role) {
  return canPerformAction(role, ACTIONS.UPLOAD_ARTWORK);
}

export function canRecheckArtwork(role) {
  return canPerformAction(role, ACTIONS.RECHECK_ARTWORK);
}

export function canExportConsolidatedCsv(role) {
  return canPerformAction(role, ACTIONS.EXPORT_CONSOLIDATED_CSV);
}

export function canExportVersionCsv(role) {
  return canPerformAction(role, ACTIONS.EXPORT_VERSION_CSV);
}

export function canViewAudit(role) {
  return canPerformAction(role, ACTIONS.VIEW_AUDIT);
}

export function canVerifyAudit(role) {
  return canPerformAction(role, ACTIONS.VERIFY_AUDIT);
}

export function getAllowedNavItems(role) {
  return NAV_ITEMS.filter((item) => canAccessRoute(role, item.key));
}

export function getAllowedRoleLabels(allowedRoles) {
  if (!allowedRoles || allowedRoles.length === 0) return [];
  return allowedRoles.map((role) => getRoleLabel(role));
}

export function getDefaultHomePath() {
  return ROUTE_PERMISSIONS[ROUTE_KEYS.QUEUE].path;
}
