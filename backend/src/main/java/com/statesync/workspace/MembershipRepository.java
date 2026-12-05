package com.statesync.workspace;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MembershipRepository extends JpaRepository<Membership, MembershipId> {
    Optional<Membership> findByIdWorkspaceIdAndIdUserId(UUID workspaceId, UUID userId);
    List<Membership> findByIdUserId(UUID userId);
    List<Membership> findByIdWorkspaceId(UUID workspaceId);
    long countByIdWorkspaceIdAndRole(UUID workspaceId, Role role);
    void deleteByIdWorkspaceIdAndIdUserId(UUID workspaceId, UUID userId);
}
