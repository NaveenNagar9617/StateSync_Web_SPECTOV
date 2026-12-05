package com.statesync.sync;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import tools.jackson.databind.JsonNode;

@Entity
@Table(name = "conflict")
public class Conflict {

    @Id
    private UUID id;

    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;

    @Column(name = "device_id", nullable = false)
    private UUID deviceId;

    @Column(name = "op_id", nullable = false)
    private UUID opId;

    @Column(nullable = false, length = 32)
    private String type;

    @Column(nullable = false, length = 255)
    private String path;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "mine", columnDefinition = "jsonb")
    private JsonNode mine;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "theirs", columnDefinition = "jsonb")
    private JsonNode theirs;

    @Column(name = "theirs_version", nullable = false)
    private long theirsVersion;

    @Column(name = "resolved_at")
    private Instant resolvedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Conflict() {}

    public Conflict(
            UUID id,
            UUID workspaceId,
            UUID deviceId,
            UUID opId,
            String type,
            String path,
            JsonNode mine,
            JsonNode theirs,
            long theirsVersion,
            Instant resolvedAt,
            Instant createdAt) {
        this.id = id;
        this.workspaceId = workspaceId;
        this.deviceId = deviceId;
        this.opId = opId;
        this.type = type;
        this.path = path;
        this.mine = mine;
        this.theirs = theirs;
        this.theirsVersion = theirsVersion;
        this.resolvedAt = resolvedAt;
        this.createdAt = createdAt;
    }

    public UUID getId() { return id; }
    public UUID getWorkspaceId() { return workspaceId; }
    public UUID getDeviceId() { return deviceId; }
    public UUID getOpId() { return opId; }
    public void setOpId(UUID opId) { this.opId = opId; }
    public String getType() { return type; }
    public void setType(String type) { this.type = type; }
    public String getPath() { return path; }
    public JsonNode getMine() { return mine; }
    public void setMine(JsonNode mine) { this.mine = mine; }
    public JsonNode getTheirs() { return theirs; }
    public void setTheirs(JsonNode theirs) { this.theirs = theirs; }
    public long getTheirsVersion() { return theirsVersion; }
    public void setTheirsVersion(long theirsVersion) { this.theirsVersion = theirsVersion; }
    public Instant getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(Instant resolvedAt) { this.resolvedAt = resolvedAt; }
    public Instant getCreatedAt() { return createdAt; }
}
