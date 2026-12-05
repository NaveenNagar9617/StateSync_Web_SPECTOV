package com.statesync.sync;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface FieldStateRepository extends JpaRepository<FieldState, FieldStateId> {
    Optional<FieldState> findByIdWorkspaceIdAndIdPath(UUID workspaceId, String path);
    List<FieldState> findByIdWorkspaceIdAndUpdatedSeqGreaterThanOrderByUpdatedSeqAsc(UUID workspaceId, long sinceSeq);
    List<FieldState> findByIdWorkspaceId(UUID workspaceId);
    List<FieldState> findByIdWorkspaceIdAndIdPathStartingWith(UUID workspaceId, String prefix);
}
