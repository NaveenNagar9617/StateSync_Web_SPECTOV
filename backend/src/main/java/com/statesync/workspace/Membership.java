package com.statesync.workspace;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.UUID;

@Entity
@Table(name = "membership")
public class Membership {

    @EmbeddedId
    private MembershipId id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Role role;

    protected Membership() {}

    public Membership(UUID workspaceId, UUID userId, Role role) {
        this.id = new MembershipId(workspaceId, userId);
        this.role = role;
    }

    public MembershipId getId() {
        return id;
    }

    public UUID getWorkspaceId() {
        return id.getWorkspaceId();
    }

    public UUID getUserId() {
        return id.getUserId();
    }

    public Role getRole() {
        return role;
    }

    public void setRole(Role role) {
        this.role = role;
    }
}
