package com.statesync.sync;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ConflictRepository extends JpaRepository<Conflict, UUID> {
    Optional<Conflict> findByWorkspaceIdAndDeviceIdAndPathAndResolvedAtIsNull(
            UUID workspaceId, UUID deviceId, String path);
    List<Conflict> findByWorkspaceIdAndResolvedAtIsNullOrderByCreatedAtAsc(UUID workspaceId);
    List<Conflict> findByWorkspaceIdAndDeviceIdAndResolvedAtIsNullOrderByCreatedAtAsc(UUID workspaceId, UUID deviceId);
    long countByWorkspaceIdAndResolvedAtIsNull(UUID workspaceId);
}
