export type Role = 'ADMIN' | 'PROJECT_MANAGER' | 'DEVELOPER' | 'VIEWER';

export interface User {
  id: number;
  username: string;
  full_name: string;
  email?: string | null;
  role: Role;
  owner_name?: string | null;
  must_change_password?: boolean;
  editable_fields: string[];
}

export interface Api {
  id: number;
  api_no: number;
  api_name: string;
  category: string | null;
  phase: string | null;
  developer: string | null;
  status: string | null;
  deadline_date: string | null;
  complete_date: string | null;
  remarks: string | null;
  mobile_owner: string | null;
  mobile_status: string | null;
  mobile_start_date: string | null;
  mobile_complete_date: string | null;
  web_owner: string | null;
  web_status: string | null;
  web_start_date: string | null;
  web_complete_date: string | null;
  deployment_owner: string | null;
  deployment_status: string | null;
  deployment_date: string | null;
  version: number;
  sheet_dirty: boolean;
  updated_at: string;
  updated_by: string | null;
  created_at: string;
  created_by: string | null;
  can_edit: boolean;
}

export interface ActivityLog {
  id: number;
  api_id: number | null;
  api_no: number | null;
  api_name: string | null;
  action: string;
  field: string | null;
  field_label: string | null;
  old_value: string | null;
  new_value: string | null;
  source: string;
  batch_id: string | null;
  remarks: string | null;
  user_name: string | null;
  created_at: string;
}

export interface GroupProgress {
  name: string;
  total: number;
  completed: number;
  inProgress: number;
  pending: number;
  blocked: number;
  other: number;
  overdue: number;
  mobileCompleted: number;
  mobilePending: number;
  webCompleted: number;
  webPending: number;
  deployCompleted: number;
  deployPending: number;
  completionPct: number;
}

export interface StreamCounts { completed: number; inProgress: number; pending: number; blocked: number; notRequired: number; other: number }

export interface Dashboard {
  today: string;
  cards: Record<string, number>;
  statusOverview: { status: string; count: number }[];
  phaseProgress: GroupProgress[];
  categoryProgress: GroupProgress[];
  developerProgress: GroupProgress[];
  integration: { mobile: StreamCounts; web: StreamCounts };
  deployment: StreamCounts;
  deploymentBreakdown: { status: string; count: number }[];
  overdueList: { id: number; api_no: number; api_name: string; developer: string; deadline_date: string; status: string }[];
  lastSyncAt: string | null;
  projectName: string;
}

export interface OwnerLoad {
  name: string;
  api: { total: number; completed: number; open: number };
  mobile: { total: number; completed: number; open: number };
  web: { total: number; completed: number; open: number };
  deployment: { total: number; completed: number; open: number };
  overdue: number;
}

export interface Mis extends Dashboard {
  generatedAt: string;
  kpis: { overallCompletionPct: number; mobileCompletionPct: number; webCompletionPct: number; deploymentCompletionPct: number; applicableApis: number };
  ownerWorkload: OwnerLoad[];
  upcomingDeadlines: { id: number; api_no: number; api_name: string; developer: string; deadline_date: string; status: string }[];
  blockedItems: (Partial<Api> & { id: number })[];
  remarksItems: (Partial<Api> & { id: number })[];
  readyToDeploy: (Partial<Api> & { id: number })[];
  recentActivity: ActivityLog[];
}

export interface Meta {
  columns: { key: string; header: string; label: string; type: string }[];
  statuses: string[];
  standardStatuses: string[];
  categories: string[];
  phases: string[];
  developers: string[];
  owners: string[];
  editableFields: string[];
}
