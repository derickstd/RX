export const APP_ROLES = [
  { key: 'admin', label: 'Administrator' },
  { key: 'manager', label: 'Manager' },
  { key: 'owner', label: 'Property owner' },
  { key: 'agent', label: 'Agent' },
  { key: 'broker', label: 'Broker' },
  { key: 'caretaker', label: 'Caretaker' },
  { key: 'tenant', label: 'Tenant' },
  { key: 'provider', label: 'Service provider' },
  { key: 'truck_owner', label: 'Truck owner' },
  { key: 'event_host', label: 'Event host' },
] as const

export type AppRole = typeof APP_ROLES[number]['key']

export const APP_FEATURES = [
  { key: 'post_listing', label: 'Post property listings', description: 'Create and publish property listings.' },
  { key: 'property_management', label: 'Manage property', description: 'Properties, tenants, rent, repairs, and payroll.' },
  { key: 'tenant_portal', label: 'Tenant portal', description: 'Tenancy, rent history, and tenant self-service.' },
  { key: 'broker_portal', label: 'Broker portal', description: 'Broker applications and broker tools.' },
  { key: 'publish_service', label: 'Publish services', description: 'Create truck, event, and other service listings.' },
  { key: 'wallet', label: 'Wallet and transfers', description: 'Buy, transfer, and cash out credits.' },
  { key: 'insights', label: 'Insights and reports', description: 'View business performance dashboards.' },
  { key: 'staff_access', label: 'Manage business staff', description: 'Invite staff and grant workspace sections.' },
] as const

export type AppFeature = typeof APP_FEATURES[number]['key']

const defaultFeatures: Record<Exclude<AppRole, 'admin' | 'manager'>, AppFeature[]> = {
  owner: ['post_listing', 'property_management', 'wallet', 'insights', 'staff_access'],
  agent: ['post_listing', 'property_management', 'wallet'],
  broker: ['post_listing', 'broker_portal', 'wallet'],
  caretaker: ['property_management', 'wallet'],
  tenant: ['tenant_portal', 'wallet'],
  provider: ['publish_service', 'wallet'],
  truck_owner: ['publish_service', 'wallet'],
  event_host: ['post_listing', 'publish_service', 'wallet'],
}

export function defaultRoleFeatures(role: string): string[] {
  if (role === 'admin' || role === 'manager') return APP_FEATURES.map(feature => feature.key)
  return defaultFeatures[role as keyof typeof defaultFeatures] ?? []
}
