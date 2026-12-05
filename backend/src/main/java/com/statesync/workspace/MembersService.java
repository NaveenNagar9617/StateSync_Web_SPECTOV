package com.statesync.workspace;

import com.statesync.auth.AppUser;
import com.statesync.auth.AppUserRepository;
import com.statesync.common.ApiException;
import com.statesync.sync.SyncRealtimeNotifier;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class MembersService {

    public record MemberView(UUID userId, String email, Role role) {}

    public record UpdateMemberRequest(
            @NotBlank @Email String email,
            String role,
            Boolean remove
    ) {}

    private final WorkspaceAccessService accessService;
    private final MembershipRepository membershipRepository;
    private final AppUserRepository userRepository;
    private final ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider;

    public MembersService(
            WorkspaceAccessService accessService,
            MembershipRepository membershipRepository,
            AppUserRepository userRepository,
            ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider) {
        this.accessService = accessService;
        this.membershipRepository = membershipRepository;
        this.userRepository = userRepository;
        this.realtimeNotifierProvider = realtimeNotifierProvider;
    }

    @Transactional(readOnly = true)
    public List<MemberView> listMembers(UUID workspaceId, UUID callerId) {
        accessService.requireRole(workspaceId, callerId, Role.OWNER);
        return loadMemberViews(workspaceId);
    }

    @Transactional
    public List<MemberView> updateMember(UUID workspaceId, UUID callerId, UpdateMemberRequest req) {
        accessService.lockWorkspace(workspaceId);
        accessService.requireRole(workspaceId, callerId, Role.OWNER);

        String email = req.email().trim().toLowerCase(Locale.ROOT);
        AppUser targetUser = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> ApiException.notFound("No user found with email: " + email));

        boolean isRemoval = Boolean.TRUE.equals(req.remove())
                || req.role() == null
                || "REMOVE".equalsIgnoreCase(req.role())
                || "NONE".equalsIgnoreCase(req.role());

        Membership existing = membershipRepository
                .findByIdWorkspaceIdAndIdUserId(workspaceId, targetUser.getId())
                .orElse(null);

        if (isRemoval) {
            if (existing != null) {
                ensureNotLastOwner(workspaceId, existing);
                membershipRepository.delete(existing);
            }
        } else {
            Role nextRole;
            try {
                nextRole = Role.valueOf(req.role().trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException ex) {
                throw ApiException.badRequest("Invalid role: " + req.role());
            }

            if (existing != null) {
                if (existing.getRole() == Role.OWNER && nextRole != Role.OWNER) {
                    ensureNotLastOwner(workspaceId, existing);
                }
                existing.setRole(nextRole);
                membershipRepository.save(existing);
            } else {
                membershipRepository.save(new Membership(workspaceId, targetUser.getId(), nextRole));
            }
        }

        notifyMembershipAfterCommit(workspaceId);
        return loadMemberViews(workspaceId);
    }

    @Transactional
    public List<MemberView> removeMember(UUID workspaceId, UUID callerId, UUID targetUserId) {
        accessService.lockWorkspace(workspaceId);
        accessService.requireRole(workspaceId, callerId, Role.OWNER);

        Membership existing = membershipRepository
                .findByIdWorkspaceIdAndIdUserId(workspaceId, targetUserId)
                .orElseThrow(() -> ApiException.notFound("Member not found in workspace"));

        ensureNotLastOwner(workspaceId, existing);
        membershipRepository.delete(existing);
        notifyMembershipAfterCommit(workspaceId);
        return loadMemberViews(workspaceId);
    }

    private void ensureNotLastOwner(UUID workspaceId, Membership existing) {
        if (existing.getRole() == Role.OWNER) {
            long ownerCount = membershipRepository.countByIdWorkspaceIdAndRole(workspaceId, Role.OWNER);
            if (ownerCount <= 1) {
                throw ApiException.conflict("The last owner of a workspace cannot be removed or downgraded");
            }
        }
    }

    private void notifyMembershipAfterCommit(UUID workspaceId) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            SyncRealtimeNotifier notifier = realtimeNotifierProvider.getIfAvailable();
            if (notifier != null) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        notifier.notifyMembershipChanged(workspaceId);
                    }
                });
            }
        }
    }

    private List<MemberView> loadMemberViews(UUID workspaceId) {
        List<Membership> memberships = membershipRepository.findByIdWorkspaceId(workspaceId);
        List<UUID> userIds = memberships.stream().map(Membership::getUserId).toList();
        Map<UUID, String> emailById = userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(AppUser::getId, AppUser::getEmail));
        return memberships.stream()
                .map(m -> new MemberView(m.getUserId(), emailById.getOrDefault(m.getUserId(), ""), m.getRole()))
                .sorted(Comparator.comparing(MemberView::role).thenComparing(MemberView::email))
                .toList();
    }
}
