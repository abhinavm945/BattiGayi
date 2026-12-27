export type LocalityStatus =
  | "NORMAL"
  | "OUTAGE"
  | "ESCALATED"
  | "SHUTDOWN"
  | "DISPATCHED";

export type ReportType = "OUTAGE" | "RESTORED";

export type OfficialActionType =
  | "DISPATCHED"
  | "SHUTDOWN_ETR"
  | "RESTORED";

export interface Locality {
  id: string;
  name: string;
  subdivision: string;
  lat: number;
  lng: number;
  official_email: string;
  current_status: LocalityStatus;
}

export interface Incident {
  id: string;
  locality_id: string;
  status: LocalityStatus;
  report_count: number;
  restore_count: number;
  started_at: string;
  escalated_at: string | null;
  action_token: string | null;
  official_reason: string | null;
  etr_time: string | null;
  resolved_at: string | null;
}

export interface ReportRecord {
  id: string;
  locality_id: string;
  incident_id: string | null;
  type: ReportType;
  device_hash: string;
  created_at: string;
}

export interface LocalizedSpot {
  id: string;
  locality_id: string;
  lat: number;
  lng: number;
  created_at: string;
}

export interface LocalityWithIncident extends Locality {
  active_incident: Incident | null;
  recent_outage_reports: number;
  recent_restore_reports: number;
  first_outage_report_at: string | null;
  localized_spots: LocalizedSpot[];
  total_incidents: number;
  total_downtime_minutes: number;
}

export interface MapApiResponse {
  localities: LocalityWithIncident[];
  server_time: string;
  stats: {
    total: number;
    normal: number;
    outage: number;
    escalated: number;
    shutdown: number;
    dispatched: number;
  };
}
