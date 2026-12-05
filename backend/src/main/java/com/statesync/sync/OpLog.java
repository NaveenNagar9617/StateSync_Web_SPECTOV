package com.statesync.sync;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import tools.jackson.databind.JsonNode;

@Entity
@Table(name = "op_log")
public class OpLog {

    public enum OpType { SET, DELETE }
    public enum OpStatus { APPLIED, CONFLICT, REJECTED }

    @Id
    @Column(name = "op_id")
    private UUID opId;

    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;

    @Column(name = "seq")
    private Long seq;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "device_id", nullable = false)
    private UUID deviceId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private OpType type;

    @Column(nullable = false, length = 255)
    private String path;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "value", columnDefinition = "jsonb")
    private JsonNode value;

    @Column(name = "base_version")
    private Integer baseVersion;

    @Column(name = "base_seq")
    private Long baseSeq;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private OpStatus status;

    @Column(name = "new_version")
    private Integer newVersion;

    @Column(columnDefinition = "text")
    private String reason;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected OpLog() {}

    public OpLog(
            UUID opId,
            UUID workspaceId,
            Long seq,
            UUID userId,
            UUID deviceId,
            OpType type,
            String path,
            JsonNode value,
            Integer baseVersion,
            Long baseSeq,
            OpStatus status,
            Integer newVersion,
            String reason,
            Instant createdAt) {
        this.opId = opId;
        this.workspaceId = workspaceId;
        this.seq = seq;
        this.userId = userId;
        this.deviceId = deviceId;
        this.type = type;
        this.path = path;
        this.value = value;
        this.baseVersion = baseVersion;
        this.baseSeq = baseSeq;
        this.status = status;
        this.newVersion = newVersion;
        this.reason = reason;
        this.createdAt = createdAt;
    }

    public UUID getOpId() { return opId; }
    public UUID getWorkspaceId() { return workspaceId; }
    public Long getSeq() { return seq; }
    public UUID getUserId() { return userId; }
    public UUID getDeviceId() { return deviceId; }
    public OpType getType() { return type; }
    public String getPath() { return path; }
    public JsonNode getValue() { return value; }
    public Integer getBaseVersion() { return baseVersion; }
    public Long getBaseSeq() { return baseSeq; }
    public OpStatus getStatus() { return status; }
    public Integer getNewVersion() { return newVersion; }
    public String getReason() { return reason; }
    public Instant getCreatedAt() { return createdAt; }
}
