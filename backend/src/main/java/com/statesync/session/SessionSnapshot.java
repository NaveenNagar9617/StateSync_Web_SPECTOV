package com.statesync.session;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import tools.jackson.databind.JsonNode;

@Entity
@Table(name = "session_snapshot")
public class SessionSnapshot {

    @EmbeddedId
    private SessionSnapshotId id;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "state", nullable = false, columnDefinition = "jsonb")
    private JsonNode state;

    @Column(name = "client_rev", nullable = false)
    private long clientRev;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected SessionSnapshot() {}

    public SessionSnapshot(UUID workspaceId, UUID deviceId, JsonNode state, long clientRev, Instant updatedAt) {
        this.id = new SessionSnapshotId(workspaceId, deviceId);
        this.state = state;
        this.clientRev = clientRev;
        this.updatedAt = updatedAt;
    }

    public SessionSnapshotId getId() { return id; }
    public UUID getWorkspaceId() { return id.getWorkspaceId(); }
    public UUID getDeviceId() { return id.getDeviceId(); }
    public JsonNode getState() { return state; }
    public void setState(JsonNode state) { this.state = state; }
    public long getClientRev() { return clientRev; }
    public void setClientRev(long clientRev) { this.clientRev = clientRev; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
