import path from "node:path";
import { JAMMU_LOCALITIES } from "./seed-data";
import type {
  Incident,
  Locality,
  LocalityStatus,
  LocalityWithIncident,
  LocalizedSpot,
} from "./types";

interface SqliteStatement {
  run: (...params: unknown[]) => unknown;
  get: (...params: unknown[]) => unknown;
  all: (...params: unknown[]) => unknown[];
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
}

// Load node:sqlite dynamically so Next.js bundler doesn't choke on the node: scheme
const { DatabaseSync } = eval("require")("node:sqlite") as {
  DatabaseSync: new (path: string) => SqliteDatabase;
};

const DB_PATH = process.env.VERCEL
  ? "/tmp/battigayi.db"
  : path.join(process.cwd(), "battigayi.db");

declare global {
  // eslint-disable-next-line no-var
  var __battigayiDb: SqliteDatabase | undefined;
  // eslint-disable-next-line no-var
  var __battigayiDbVersion: number | undefined;
}

const CURRENT_SCHEMA_VERSION = 5;

function initializeDatabase(db: SqliteDatabase) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS localities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subdivision TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      official_email TEXT NOT NULL,
      current_status TEXT NOT NULL DEFAULT 'NORMAL'
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      locality_id TEXT NOT NULL,
      status TEXT NOT NULL,
      report_count INTEGER NOT NULL DEFAULT 0,
      restore_count INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL,
      escalated_at TEXT,
      action_token TEXT,
      official_reason TEXT,
      etr_time TEXT,
      resolved_at TEXT,
      FOREIGN KEY (locality_id) REFERENCES localities(id)
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      locality_id TEXT NOT NULL,
      incident_id TEXT,
      type TEXT NOT NULL,
      device_hash TEXT NOT NULL,
      lat REAL,
      lng REAL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (locality_id) REFERENCES localities(id),
      FOREIGN KEY (incident_id) REFERENCES incidents(id)
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_incidents_locality_status
      ON incidents(locality_id, status);
    CREATE INDEX IF NOT EXISTS idx_incidents_token
      ON incidents(action_token);
    CREATE INDEX IF NOT EXISTS idx_reports_locality_type_time
      ON reports(locality_id, type, created_at);
  `);

  // Safe migration for existing battigayi.db without lat/lng on reports
  const reportCols = db
    .prepare("PRAGMA table_info(reports)")
    .all() as unknown as { name: string }[];
  if (!reportCols.some((c) => c.name === "lat")) {
    db.exec("ALTER TABLE reports ADD COLUMN lat REAL;");
  }
  if (!reportCols.some((c) => c.name === "lng")) {
    db.exec("ALTER TABLE reports ADD COLUMN lng REAL;");
  }

  const insertLoc = db.prepare(`
    INSERT OR IGNORE INTO localities (id, name, subdivision, lat, lng, official_email, current_status)
    VALUES (?, ?, ?, ?, ?, ?, 'NORMAL')
  `);
  for (const loc of JAMMU_LOCALITIES) {
    insertLoc.run(
      loc.id,
      loc.name,
      loc.subdivision,
      loc.lat,
      loc.lng,
      loc.official_email
    );
  }

  // Seed realistic initial demo incidents only once per database file
  const seededRow = db
    .prepare("SELECT value FROM app_meta WHERE key = 'initial_demo_seeded'")
    .get() as { value: string } | undefined;

  if (!seededRow) {
    const incCountRow = db
      .prepare("SELECT COUNT(*) as count FROM incidents")
      .get() as { count: number };
    if (incCountRow.count === 0) {
      seedDemoData(db);
    }
    db.prepare(
      "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initial_demo_seeded', '1')"
    ).run();
  }
}

export function seedDemoData(dbInstance?: SqliteDatabase) {
  const db = dbInstance ?? getDb();
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60 * 1000).toISOString();
  const minsAhead = (m: number) => new Date(now + m * 60 * 1000).toISOString();

  // 1. Gandhi Nagar: Active OUTAGE (42 mins in -> 18 mins left to official email!)
  const gnIncId = "demo-inc-gandhi-nagar";
  db.prepare(
    `INSERT OR REPLACE INTO incidents (id, locality_id, status, report_count, restore_count, started_at)
     VALUES (?, 'gandhi-nagar', 'OUTAGE', 6, 0, ?)`
  ).run(gnIncId, minsAgo(42));
  db.prepare("UPDATE localities SET current_status = 'OUTAGE' WHERE id = 'gandhi-nagar'").run();
  const gnSpots = [
    [32.6989, 74.8554],
    [32.6961, 74.8588],
    [32.6995, 74.8579],
    [32.6952, 74.8549],
    [32.6978, 74.8565],
  ];
  gnSpots.forEach(([lat, lng], idx) => {
    db.prepare(
      `INSERT OR REPLACE INTO reports (id, locality_id, incident_id, type, device_hash, lat, lng, created_at)
       VALUES (?, 'gandhi-nagar', ?, 'OUTAGE', ?, ?, ?, ?)`
    ).run(`demo-rep-gn-${idx}`, gnIncId, `seed-gn-${idx}`, lat, lng, minsAgo(42 - idx * 2));
  });

  // 2. Trikuta Nagar: ESCALATED (74 mins in, escalated 14 mins ago)
  const tnIncId = "demo-inc-trikuta-nagar";
  db.prepare(
    `INSERT OR REPLACE INTO incidents (id, locality_id, status, report_count, restore_count, started_at, escalated_at, action_token)
     VALUES (?, 'trikuta-nagar', 'ESCALATED', 9, 0, ?, ?, 'demo-token-trikuta')`
  ).run(tnIncId, minsAgo(74), minsAgo(14));
  db.prepare("UPDATE localities SET current_status = 'ESCALATED' WHERE id = 'trikuta-nagar'").run();
  db.prepare(
    `INSERT OR REPLACE INTO reports (id, locality_id, incident_id, type, device_hash, lat, lng, created_at)
     VALUES ('demo-rep-tn-0', 'trikuta-nagar', ?, 'OUTAGE', 'seed-tn-0', 32.6894, 74.8762, ?)`
  ).run(tnIncId, minsAgo(74));

  // 3. Channi Himmat: SHUTDOWN (Scheduled maintenance with ETR)
  db.prepare(
    `INSERT OR REPLACE INTO incidents (id, locality_id, status, report_count, restore_count, started_at, action_token, official_reason, etr_time)
     VALUES ('demo-inc-channi', 'channi-himmat', 'SHUTDOWN', 3, 0, ?, 'demo-token-channi', '33kV Line Maintenance', ?)`
  ).run(minsAgo(35), minsAhead(145));
  db.prepare("UPDATE localities SET current_status = 'SHUTDOWN' WHERE id = 'channi-himmat'").run();

  // 4. Janipur: DISPATCHED
  db.prepare(
    `INSERT OR REPLACE INTO incidents (id, locality_id, status, report_count, restore_count, started_at, escalated_at, action_token, official_reason)
     VALUES ('demo-inc-janipur', 'janipur', 'DISPATCHED', 5, 0, ?, ?, 'demo-token-janipur', 'Feeder fault detected — repair crew on the way')`
  ).run(minsAgo(68), minsAgo(8));
  db.prepare("UPDATE localities SET current_status = 'DISPATCHED' WHERE id = 'janipur'").run();

  // 5. Bakshi Nagar: Localized 150m GPS fault (2/5 reports, 15 mins in -> 45 mins to email)
  db.prepare(
    `INSERT OR REPLACE INTO reports (id, locality_id, incident_id, type, device_hash, lat, lng, created_at)
     VALUES ('demo-rep-bn-0', 'bakshi-nagar', NULL, 'OUTAGE', 'seed-bn-0', 32.7396, 74.8504, ?)`
  ).run(minsAgo(15));
  db.prepare(
    `INSERT OR REPLACE INTO reports (id, locality_id, incident_id, type, device_hash, lat, lng, created_at)
     VALUES ('demo-rep-bn-1', 'bakshi-nagar', NULL, 'OUTAGE', 'seed-bn-1', 32.7388, 74.8492, ?)`
  ).run(minsAgo(9));
}

export function getDb(): SqliteDatabase {
  if (!global.__battigayiDb) {
    global.__battigayiDb = new DatabaseSync(DB_PATH);
  }
  if (global.__battigayiDbVersion !== CURRENT_SCHEMA_VERSION) {
    initializeDatabase(global.__battigayiDb);
    global.__battigayiDbVersion = CURRENT_SCHEMA_VERSION;
  }
  return global.__battigayiDb;
}

export function getAllLocalitiesWithIncidents(): LocalityWithIncident[] {
  const db = getDb();
  const localities = db
    .prepare("SELECT * FROM localities ORDER BY name ASC")
    .all() as unknown as Locality[];

  const activeIncidents = db
    .prepare(
      `SELECT * FROM incidents
       WHERE resolved_at IS NULL AND status != 'NORMAL'
       ORDER BY started_at DESC`
    )
    .all() as unknown as Incident[];

  const ninetyMinsAgo = new Date(Date.now() - 90 * 60 * 1000).toISOString();
  const recentOutageReports = db
    .prepare(
      `SELECT id, locality_id, lat, lng, created_at
       FROM reports
       WHERE type = 'OUTAGE' AND created_at >= ?
       ORDER BY created_at ASC`
    )
    .all(ninetyMinsAgo) as unknown as {
    id: string;
    locality_id: string;
    lat: number | null;
    lng: number | null;
    created_at: string;
  }[];

  const recentCounts = db
    .prepare(
      `SELECT locality_id, type, COUNT(DISTINCT device_hash) as cnt, MIN(created_at) as first_at
       FROM reports
       WHERE created_at >= ?
       GROUP BY locality_id, type`
    )
    .all(ninetyMinsAgo) as unknown as {
    locality_id: string;
    type: string;
    cnt: number;
    first_at: string | null;
  }[];

  const incidentByLocality = new Map<string, Incident>();
  for (const inc of activeIncidents) {
    if (!incidentByLocality.has(inc.locality_id)) {
      incidentByLocality.set(inc.locality_id, inc);
    }
  }

  const outageMap = new Map<string, number>();
  const restoreMap = new Map<string, number>();
  const firstOutageMap = new Map<string, string>();
  for (const row of recentCounts) {
    if (row.type === "OUTAGE") {
      outageMap.set(row.locality_id, row.cnt);
      if (row.first_at) firstOutageMap.set(row.locality_id, row.first_at);
    }
    if (row.type === "RESTORED") restoreMap.set(row.locality_id, row.cnt);
  }

  const spotsByLocality = new Map<string, LocalizedSpot[]>();
  for (const r of recentOutageReports) {
    if (r.lat !== null && r.lng !== null) {
      const list = spotsByLocality.get(r.locality_id) ?? [];
      list.push({
        id: r.id,
        locality_id: r.locality_id,
        lat: r.lat,
        lng: r.lng,
        created_at: r.created_at,
      });
      spotsByLocality.set(r.locality_id, list);
    }
  }

  const historyRows = db
    .prepare(
      `SELECT locality_id,
              COUNT(*) as total_incidents,
              SUM(
                MAX(0, (julianday(COALESCE(resolved_at, CURRENT_TIMESTAMP)) - julianday(started_at)) * 1440)
              ) as total_mins
       FROM incidents
       GROUP BY locality_id`
    )
    .all() as unknown as {
    locality_id: string;
    total_incidents: number;
    total_mins: number | null;
  }[];

  const historyMap = new Map<
    string,
    { total_incidents: number; total_downtime_minutes: number }
  >();
  for (const row of historyRows) {
    historyMap.set(row.locality_id, {
      total_incidents: row.total_incidents,
      total_downtime_minutes: Math.round(row.total_mins ?? 0),
    });
  }

  return localities.map((loc) => {
    const hist = historyMap.get(loc.id);
    return {
      ...loc,
      active_incident: incidentByLocality.get(loc.id) ?? null,
      recent_outage_reports: outageMap.get(loc.id) ?? 0,
      recent_restore_reports: restoreMap.get(loc.id) ?? 0,
      first_outage_report_at: firstOutageMap.get(loc.id) ?? null,
      localized_spots: spotsByLocality.get(loc.id) ?? [],
      total_incidents: hist?.total_incidents ?? 0,
      total_downtime_minutes: hist?.total_downtime_minutes ?? 0,
    };
  });
}

export function getActiveIncidentForLocality(
  localityId: string
): Incident | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM incidents
       WHERE locality_id = ? AND resolved_at IS NULL AND status != 'NORMAL'
       ORDER BY started_at DESC
       LIMIT 1`
    )
    .get(localityId) as unknown as Incident | undefined;
  return row ?? null;
}

export function setLocalityStatus(localityId: string, status: LocalityStatus) {
  const db = getDb();
  db.prepare("UPDATE localities SET current_status = ? WHERE id = ?").run(
    status,
    localityId
  );
}

export function resetAllData() {
  const db = getDb();
  db.exec(`
    DELETE FROM reports;
    DELETE FROM incidents;
    UPDATE localities SET current_status = 'NORMAL';
  `);
}
