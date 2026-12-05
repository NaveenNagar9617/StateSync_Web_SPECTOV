CREATE TABLE app_user (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE device (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    pending_count INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_device_user ON device(user_id);

CREATE TABLE workspace (
    id UUID PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    last_seq BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE membership (
    workspace_id UUID NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    role VARCHAR(16) NOT NULL CHECK (role IN ('OWNER', 'EDITOR', 'VIEWER')),
    PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX idx_membership_user ON membership(user_id);

CREATE TABLE field_state (
    workspace_id UUID NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
    path VARCHAR(255) NOT NULL,
    value JSONB NOT NULL,
    version INT NOT NULL DEFAULT 1,
    updated_seq BIGINT NOT NULL,
    updated_by_device UUID NULL,
    PRIMARY KEY (workspace_id, path)
);
CREATE INDEX idx_field_state_seq ON field_state(workspace_id, updated_seq);

CREATE TABLE op_log (
    op_id UUID PRIMARY KEY,
    workspace_id UUID NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
    seq BIGINT NULL,
    user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES device(id) ON DELETE CASCADE,
    type VARCHAR(16) NOT NULL CHECK (type IN ('SET', 'DELETE')),
    path VARCHAR(255) NOT NULL,
    value JSONB NULL,
    base_version INT NULL,
    base_seq BIGINT NULL,
    status VARCHAR(16) NOT NULL CHECK (status IN ('APPLIED', 'CONFLICT', 'REJECTED')),
    new_version INT NULL,
    reason TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_op_log_workspace_created ON op_log(workspace_id, created_at DESC);

CREATE TABLE conflict (
    id UUID PRIMARY KEY,
    workspace_id UUID NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES device(id) ON DELETE CASCADE,
    op_id UUID NOT NULL,
    type VARCHAR(32) NOT NULL,
    path VARCHAR(255) NOT NULL,
    mine JSONB NULL,
    theirs JSONB NULL,
    theirs_version BIGINT NOT NULL,
    resolved_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_open_conflict ON conflict(workspace_id, device_id, path) WHERE resolved_at IS NULL;
CREATE INDEX idx_conflict_workspace_device ON conflict(workspace_id, device_id) WHERE resolved_at IS NULL;

CREATE TABLE session_snapshot (
    workspace_id UUID NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES device(id) ON DELETE CASCADE,
    state JSONB NOT NULL,
    client_rev BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (workspace_id, device_id)
);
