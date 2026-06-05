export interface ApprovalWorkflow {
  id: string;
  tenant_id: string;
  content_type_id: string;
  name: string;
  steps: WorkflowStep[];
  is_active: boolean;
  created_at: string;
}

export interface WorkflowStep {
  name: string;
  assignee_role: string;
  order: number;
}

export interface ApprovalRequest {
  id: string;
  tenant_id: string;
  entry_id: string;
  workflow_id: string;
  current_step: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  requested_by: string;
  created_at: string;
  updated_at: string;
}

export interface ApprovalStepResult {
  id: string;
  request_id: string;
  step_order: number;
  assignee_id?: string;
  status: 'pending' | 'approved' | 'rejected' | 'skipped';
  comment?: string;
  decided_at?: string;
  created_at: string;
}

export interface PublishSchedule {
  id: string;
  tenant_id: string;
  entry_id: string;
  action: 'publish' | 'archive' | 'unpublish';
  scheduled_at: string;
  executed_at?: string;
  status: 'pending' | 'executed' | 'failed' | 'cancelled';
  error_message?: string;
  created_by: string;
  created_at: string;
}
