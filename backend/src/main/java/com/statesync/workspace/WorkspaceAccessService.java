package com.statesync.workspace;

import com.statesync.auth.Device;
import com.statesync.auth.DeviceRepository;
import com.statesync.common.ApiException;
import java.util.Arrays;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
public class WorkspaceAccessService {

    private final WorkspaceRepository workspaceRepository;
    private final MembershipRepository membershipRepository;
    private final DeviceRepository deviceRepository;

    public WorkspaceAccessService(
            WorkspaceRepository workspaceRepository,
            MembershipRepository membershipRepository,
            DeviceRepository deviceRepository) {
        this.workspaceRepository = workspaceRepository;
        this.membershipRepository = membershipRepository;
        this.deviceRepository = deviceRepository;
    }

    public Membership requireMember(UUID workspaceId, UUID userId) {
        if (!workspaceRepository.existsById(workspaceId)) {
            throw ApiException.notFound("Workspace not found");
        }
        return membershipRepository.findByIdWorkspaceIdAndIdUserId(workspaceId, userId)
                .orElseThrow(() -> ApiException.forbidden("You are not a member of this workspace"));
    }

    public Membership requireRole(UUID workspaceId, UUID userId, Role... allowedRoles) {
        Membership membership = requireMember(workspaceId, userId);
        boolean allowed = Arrays.asList(allowedRoles).contains(membership.getRole());
        if (!allowed) {
            throw ApiException.forbidden("Insufficient workspace role: " + membership.getRole());
        }
        return membership;
    }

    public Device requireOwnedDevice(UUID deviceId, UUID userId) {
        Device device = deviceRepository.findById(deviceId)
                .orElseThrow(() -> ApiException.notFound("Device not found"));
        if (!device.getUserId().equals(userId)) {
            throw ApiException.forbidden("Device is not owned by the authenticated user");
        }
        return device;
    }

    public Workspace lockWorkspace(UUID workspaceId) {
        return workspaceRepository.findByIdForUpdate(workspaceId)
                .orElseThrow(() -> ApiException.notFound("Workspace not found"));
    }
}
