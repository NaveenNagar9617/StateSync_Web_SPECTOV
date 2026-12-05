package com.statesync.session;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

@Embeddable
public class SessionSnapshotId implements Serializable {

    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;

    @Column(name = "device_id", nullable = false)
    private UUID deviceId;

    protected SessionSnapshotId() {}

    public SessionSnapshotId(UUID workspaceId, UUID deviceId) {
        this.workspaceId = workspaceId;
        this.deviceId = deviceId;
    }

    public UUID getWorkspaceId() {
        return workspaceId;
    }

    public UUID getDeviceId() {
        return deviceId;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof SessionSnapshotId that)) return false;
        return Objects.equals(workspaceId, that.workspaceId) && Objects.equals(deviceId, that.deviceId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(workspaceId, deviceId);
    }
}
