package com.statesync.sync;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import tools.jackson.databind.JsonNode;

@Entity
@Table(name = "field_state")
public class FieldState {

    @EmbeddedId
    private FieldStateId id;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "value", nullable = false, columnDefinition = "jsonb")
    private JsonNode value;

    @Column(nullable = false)
    private int version;

    @Column(name = "updated_seq", nullable = false)
    private long updatedSeq;

    @Column(name = "updated_by_device")
    private UUID updatedByDevice;

    protected FieldState() {}

    public FieldState(UUID workspaceId, String path, JsonNode value, int version, long updatedSeq, UUID updatedByDevice) {
        this.id = new FieldStateId(workspaceId, path);
        this.value = value;
        this.version = version;
        this.updatedSeq = updatedSeq;
        this.updatedByDevice = updatedByDevice;
    }

    public FieldStateId getId() {
        return id;
    }

    public UUID getWorkspaceId() {
        return id.getWorkspaceId();
    }

    public String getPath() {
        return id.getPath();
    }

    public JsonNode getValue() {
        return value;
    }

    public void setValue(JsonNode value) {
        this.value = value;
    }

    public int getVersion() {
        return version;
    }

    public void setVersion(int version) {
        this.version = version;
    }

    public long getUpdatedSeq() {
        return updatedSeq;
    }

    public void setUpdatedSeq(long updatedSeq) {
        this.updatedSeq = updatedSeq;
    }

    public UUID getUpdatedByDevice() {
        return updatedByDevice;
    }

    public void setUpdatedByDevice(UUID updatedByDevice) {
        this.updatedByDevice = updatedByDevice;
    }
}
