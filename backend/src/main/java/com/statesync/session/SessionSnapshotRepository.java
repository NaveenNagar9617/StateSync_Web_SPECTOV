package com.statesync.session;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SessionSnapshotRepository extends JpaRepository<SessionSnapshot, SessionSnapshotId> {
    Optional<SessionSnapshot> findByIdWorkspaceIdAndIdDeviceId(UUID workspaceId, UUID deviceId);
    List<SessionSnapshot> findByIdWorkspaceIdAndIdDeviceIdIn(UUID workspaceId, List<UUID> deviceIds);
}
