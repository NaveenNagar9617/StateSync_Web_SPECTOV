package com.statesync.sync;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

@Embeddable
public class FieldStateId implements Serializable {

    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;

    @Column(name = "path", nullable = false, length = 255)
    private String path;

    protected FieldStateId() {}

    public FieldStateId(UUID workspaceId, String path) {
        this.workspaceId = workspaceId;
        this.path = path;
    }

    public UUID getWorkspaceId() {
        return workspaceId;
    }

    public String getPath() {
        return path;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof FieldStateId that)) return false;
        return Objects.equals(workspaceId, that.workspaceId) && Objects.equals(path, that.path);
    }

    @Override
    public int hashCode() {
        return Objects.hash(workspaceId, path);
    }
}
