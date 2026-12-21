// Shared by React.lazy and navigation intent handlers; imports fetch code only.
export const loadLoginPage = () =>
  import('../pages/LoginPage').then((module) => ({ default: module.LoginPage }));

export const loadQueuePage = () =>
  import('../pages/QueuePage').then((module) => ({ default: module.QueuePage }));

export const loadArtworkDetailPage = () =>
  import('../pages/ArtworkDetailPage').then((module) => ({ default: module.ArtworkDetailPage }));

export const loadAuditTrailPage = () =>
  import('../pages/AuditTrailPage').then((module) => ({ default: module.AuditTrailPage }));

export function preloadWorkspaceEntry(isAuthenticated) {
  const load = isAuthenticated ? loadQueuePage : loadLoginPage;
  // A speculative download failure must not interrupt the current page.
  void load().catch(() => {});
}
