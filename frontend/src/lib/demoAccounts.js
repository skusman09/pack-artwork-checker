import { ROLES, getRoleDotClass, getRoleLabel } from './permissions';

/**
 * Feature flag for demo reviewer quick-login pills on LoginPage.
 * Enabled by default for evaluation deployments; set VITE_ENABLE_DEMO_LOGIN=false
 * to hide the block in locked-down production environments.
 */
export const DEMO_LOGIN_ENABLED =
  import.meta.env.VITE_ENABLE_DEMO_LOGIN !== 'false';

/**
 * Provided strictly via environment variable (never committed to git).
 * Matches backend SEED_DEFAULT_PASSWORD for one-click evaluator login.
 */
export const DEMO_LOGIN_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || '';

/**
 * Seeded evaluation accounts mirrored from backend/app/core/seed.py (SEED_USERS).
 * Role labels and dot tones are derived from permissions.js (single source of truth).
 */
const RAW_DEMO_ACCOUNTS = Object.freeze([
  {
    email: 'design1@packguard.test',
    role: ROLES.DESIGN_LEAD,
    qualifier: 'Uploader',
    capability: 'Upload · Step 1',
  },
  {
    email: 'design2@packguard.test',
    role: ROLES.DESIGN_LEAD,
    qualifier: 'Approver',
    capability: 'Step 1 Approve',
  },
  {
    email: 'brand@packguard.test',
    role: ROLES.BRAND_MANAGER,
    qualifier: null,
    capability: 'Step 2',
  },
  {
    email: 'regulatory@packguard.test',
    role: ROLES.REGULATORY,
    qualifier: null,
    capability: 'Step 3 · Audit',
  },
  {
    email: 'quality@packguard.test',
    role: ROLES.QUALITY,
    qualifier: null,
    capability: 'Step 4 · Audit',
  },
  {
    email: 'vendor@packguard.test',
    role: ROLES.PRINT_VENDOR,
    qualifier: null,
    capability: 'Step 5 · Print',
  },
]);

export const DEMO_ACCOUNTS = Object.freeze(
  RAW_DEMO_ACCOUNTS.map((account) => {
    const baseLabel = getRoleLabel(account.role);
    return Object.freeze({
      ...account,
      label: account.qualifier ? `${baseLabel} (${account.qualifier})` : baseLabel,
      dotClass: getRoleDotClass(account.role),
    });
  }),
);
