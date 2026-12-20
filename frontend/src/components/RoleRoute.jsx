import { useAuth } from '../context/AuthContext';
import { ROUTE_PERMISSIONS, canAccessRoute } from '../lib/permissions';
import { AccessDeniedState } from './AccessDeniedState';

export function RoleRoute({ routeKey, children }) {
  const { user } = useAuth();
  const routeConfig = ROUTE_PERMISSIONS[routeKey];

  if (!user || !routeConfig || !canAccessRoute(user.role, routeKey)) {
    return (
      <AccessDeniedState
        resourceLabel={routeConfig?.label || 'this page'}
        allowedRoles={routeConfig?.allowedRoles || []}
      />
    );
  }

  return children;
}
