export interface User {
  id: number
  user_id: string
  name: string
  email?: string
  role: 'Admin' | 'Creative Lead' | 'Designer' | 'Account Service'
  active: boolean
  created_at: string
}

export interface ProjectRow {
  project_id: string
  project_name: string
  client_name: string
  description?: string
  status: 'Pending' | 'In Progress' | 'Completed' | 'Approved' | 'Rejected'
  start_date?: string
  completed_date?: string
  creative_lead_id?: string
  designer_id?: string
  projects_file?: string
  created_at: string
  updated_at?: string
  assets?: Array<{ status: string }>
}

export interface MappedProject {
  raw: ProjectRow
  title: string
  category: string
  client: string
  progress: number
  approved: string
  status: string
  badge: string
  notes: string
  clientApproved: boolean
  clientRejected?: boolean
}

export interface AssetRow {
  asset_id: string
  project_id: string
  asset_name: string
  file_name?: string
  file_type?: string
  file_size?: number
  current_version: number
  uploaded_by: string
  status: 'Pending' | 'Revision' | 'Approved' | 'Draft'
  created_at: string
  updated_at?: string
  projects?: {
    project_name: string
    client_name: string
  }
  users?: {
    name: string
  }
}

export interface MappedAsset {
  asset_id: string
  name: string
  project: string
  client: string
  date: string
  status: string
  badge: string
}

export interface CommentRow {
  comment_id: string
  project_id: string
  asset_id?: string | null
  comment_by: string
  comment: string
  created_at: string
  users?: {
    name: string
  }
  projects?: {
    project_name: string
    client_name: string
  }
}
