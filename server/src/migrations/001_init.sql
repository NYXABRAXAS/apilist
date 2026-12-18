-- StratoNext API Tracking Portal: initial schema

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(80)  NOT NULL UNIQUE,
  full_name     VARCHAR(150) NOT NULL,
  email         VARCHAR(200),
  role          VARCHAR(20)  NOT NULL CHECK (role IN ('ADMIN','PROJECT_MANAGER','DEVELOPER','VIEWER')),
  owner_name    VARCHAR(150),            -- name as it appears in the Excel owner columns (for Developer "assigned" checks)
  password_hash TEXT         NOT NULL,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS apis (
  id                     SERIAL PRIMARY KEY,
  api_no                 INTEGER      NOT NULL UNIQUE,   -- the "#" column of the Excel / Google Sheet (unique API ID)
  api_name               VARCHAR(300) NOT NULL,
  category               VARCHAR(150),
  phase                  VARCHAR(50),
  developer              VARCHAR(150),                   -- "Api's" column (Developer / Owner)
  status                 VARCHAR(60),
  deadline_date          DATE,
  complete_date          DATE,
  remarks                TEXT,
  mobile_owner           VARCHAR(150),
  mobile_status          VARCHAR(60),
  mobile_start_date      DATE,
  mobile_complete_date   DATE,
  web_owner              VARCHAR(150),
  web_status             VARCHAR(60),
  web_start_date         DATE,
  web_complete_date      DATE,
  deployment_owner       VARCHAR(150),
  deployment_status      VARCHAR(60),
  deployment_date        DATE,
  version                INTEGER      NOT NULL DEFAULT 1,  -- optimistic locking for concurrent editors
  is_deleted             BOOLEAN      NOT NULL DEFAULT FALSE,
  sheet_snapshot         JSONB,                            -- last values seen in / written to Google Sheet (3-way merge base)
  sheet_dirty            BOOLEAN      NOT NULL DEFAULT FALSE, -- portal change not yet pushed to Google Sheet
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  created_by             VARCHAR(150),
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_by             VARCHAR(150)
);
CREATE UNIQUE INDEX IF NOT EXISTS apis_name_category_uq
  ON apis (LOWER(TRIM(api_name)), LOWER(TRIM(COALESCE(category,'')))) WHERE is_deleted = FALSE;

CREATE TABLE IF NOT EXISTS activity_logs (
  id          BIGSERIAL PRIMARY KEY,
  api_id      INTEGER REFERENCES apis(id) ON DELETE SET NULL,
  api_no      INTEGER,
  api_name    VARCHAR(300),
  action      VARCHAR(30)  NOT NULL,   -- CREATE / UPDATE / DELETE / RESTORE
  field       VARCHAR(60),
  field_label VARCHAR(100),
  old_value   TEXT,
  new_value   TEXT,
  source      VARCHAR(30)  NOT NULL DEFAULT 'PORTAL', -- PORTAL / EXCEL_IMPORT / GOOGLE_SHEET / SYSTEM
  batch_id    VARCHAR(60),
  remarks     TEXT,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name   VARCHAR(150),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS activity_logs_api_idx ON activity_logs (api_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_logs_created_idx ON activity_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS import_history (
  id             SERIAL PRIMARY KEY,
  file_name      VARCHAR(300),
  source         VARCHAR(30) NOT NULL DEFAULT 'EXCEL', -- EXCEL / GOOGLE_SHEET / SEED
  total_rows     INTEGER NOT NULL DEFAULT 0,
  added          INTEGER NOT NULL DEFAULT 0,
  updated        INTEGER NOT NULL DEFAULT 0,
  unchanged      INTEGER NOT NULL DEFAULT 0,
  skipped        INTEGER NOT NULL DEFAULT 0,
  errors         INTEGER NOT NULL DEFAULT 0,
  status         VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
  details        JSONB,
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name      VARCHAR(150),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS export_history (
  id          SERIAL PRIMARY KEY,
  file_name   VARCHAR(300),
  export_type VARCHAR(30) NOT NULL DEFAULT 'API_LIST', -- API_LIST / MIS_REPORT / ERROR_REPORT / BACKUP
  record_count INTEGER NOT NULL DEFAULT 0,
  filters     JSONB,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name   VARCHAR(150),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS import_sessions (
  token       VARCHAR(60) PRIMARY KEY,
  file_name   VARCHAR(300),
  preview     JSONB NOT NULL,
  user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_log (
  id          BIGSERIAL PRIMARY KEY,
  direction   VARCHAR(10) NOT NULL,   -- PULL / PUSH
  trigger     VARCHAR(20) NOT NULL,   -- AUTO / MANUAL / WEBHOOK / EDIT
  status      VARCHAR(20) NOT NULL,   -- SUCCESS / FAILED / SKIPPED
  added       INTEGER NOT NULL DEFAULT 0,
  updated     INTEGER NOT NULL DEFAULT 0,
  pushed      INTEGER NOT NULL DEFAULT 0,
  message     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settings (
  key         VARCHAR(80) PRIMARY KEY,
  value       TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS master_values (
  id          SERIAL PRIMARY KEY,
  kind        VARCHAR(30) NOT NULL,  -- STATUS
  value       VARCHAR(100) NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (kind, value)
);

INSERT INTO master_values (kind, value, sort_order) VALUES
  ('STATUS','Pending',1), ('STATUS','In Progress',2), ('STATUS','Completed',3), ('STATUS','Blocked',4),
  ('STATUS','Already Exist',5), ('STATUS','Not Required',6), ('STATUS','Not Available In Document',7)
ON CONFLICT DO NOTHING;
