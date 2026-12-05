package com.statesync.workspace;

import com.statesync.common.ApiException;
import com.statesync.common.JsonHelper;
import com.statesync.sync.ConflictRepository;
import com.statesync.sync.FieldState;
import com.statesync.sync.FieldStateId;
import com.statesync.sync.FieldStateRepository;
import com.statesync.sync.OpLog;
import com.statesync.sync.OpLog.OpStatus;
import com.statesync.sync.OpLog.OpType;
import com.statesync.sync.OpLogRepository;
import com.statesync.sync.SyncRealtimeNotifier;
import com.statesync.workspace.WorkspaceDtos.CreateWorkspaceRequest;
import com.statesync.workspace.WorkspaceDtos.FieldSnapshot;
import com.statesync.workspace.WorkspaceDtos.PublishRequest;
import com.statesync.workspace.WorkspaceDtos.WorkspaceDetail;
import com.statesync.workspace.WorkspaceDtos.WorkspaceSummary;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class WorkspaceService {

    private final WorkspaceRepository workspaceRepository;
    private final MembershipRepository membershipRepository;
    private final FieldStateRepository fieldStateRepository;
    private final ConflictRepository conflictRepository;
    private final OpLogRepository opLogRepository;
    private final WorkspaceAccessService accessService;
    private final JsonHelper jsonHelper;
    private final ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider;

    public WorkspaceService(
            WorkspaceRepository workspaceRepository,
            MembershipRepository membershipRepository,
            FieldStateRepository fieldStateRepository,
            ConflictRepository conflictRepository,
            OpLogRepository opLogRepository,
            WorkspaceAccessService accessService,
            JsonHelper jsonHelper,
            ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider) {
        this.workspaceRepository = workspaceRepository;
        this.membershipRepository = membershipRepository;
        this.fieldStateRepository = fieldStateRepository;
        this.conflictRepository = conflictRepository;
        this.opLogRepository = opLogRepository;
        this.accessService = accessService;
        this.jsonHelper = jsonHelper;
        this.realtimeNotifierProvider = realtimeNotifierProvider;
    }

    @Transactional(readOnly = true)
    public List<WorkspaceSummary> listWorkspaces(UUID userId) {
        List<Membership> memberships = membershipRepository.findByIdUserId(userId);
        Map<UUID, Role> roleByWorkspace = memberships.stream()
                .collect(Collectors.toMap(Membership::getWorkspaceId, Membership::getRole));
        List<Workspace> workspaces = workspaceRepository.findAllById(roleByWorkspace.keySet());
        return workspaces.stream()
                .sorted(Comparator.comparing(Workspace::getCreatedAt).reversed())
                .map(ws -> toSummary(ws, roleByWorkspace.get(ws.getId())))
                .toList();
    }

    @Transactional
    public WorkspaceSummary createWorkspace(UUID userId, CreateWorkspaceRequest req) {
        String cleanName = req.name().trim();
        UUID wsId = UUID.randomUUID();
        Instant now = Instant.now();
        Workspace ws = new Workspace(wsId, cleanName, 1L, now);
        workspaceRepository.save(ws);

        membershipRepository.save(new Membership(wsId, userId, Role.OWNER));

        var mapper = jsonHelper.mapper();
        fieldStateRepository.save(new FieldState(
                wsId, "dashboard/title", mapper.valueToTree(cleanName), 1, 1L, null));
        fieldStateRepository.save(new FieldState(
                wsId, "dashboard/status", mapper.valueToTree("DRAFT"), 1, 1L, null));

        return new WorkspaceSummary(wsId, cleanName, Role.OWNER, 1L, "DRAFT", cleanName, now);
    }

    @Transactional(readOnly = true)
    public WorkspaceDetail getWorkspace(UUID workspaceId, UUID userId) {
        Membership membership = accessService.requireMember(workspaceId, userId);
        Workspace ws = workspaceRepository.findById(workspaceId).orElseThrow();
        List<FieldState> allFields = fieldStateRepository.findByIdWorkspaceId(workspaceId);
        String status = allFields.stream()
                .filter(f -> "dashboard/status".equals(f.getPath()))
                .map(f -> f.getValue().asString("DRAFT"))
                .findFirst()
                .orElse("DRAFT");
        String title = allFields.stream()
                .filter(f -> "dashboard/title".equals(f.getPath()))
                .map(f -> f.getValue().asString(ws.getName()))
                .findFirst()
                .orElse(ws.getName());
        List<FieldSnapshot> snapshots = allFields.stream()
                .sorted(Comparator.comparingLong(FieldState::getUpdatedSeq).thenComparing(FieldState::getPath))
                .map(f -> new FieldSnapshot(f.getPath(), f.getValue(), f.getVersion(), f.getUpdatedSeq()))
                .toList();
        return new WorkspaceDetail(
                ws.getId(),
                ws.getName(),
                membership.getRole(),
                ws.getLastSeq(),
                status,
                title,
                ws.getCreatedAt(),
                snapshots);
    }

    @Transactional
    public WorkspaceSummary publish(UUID workspaceId, UUID userId, PublishRequest req) {
        Workspace ws = accessService.lockWorkspace(workspaceId);
        accessService.requireRole(workspaceId, userId, Role.OWNER);

        UUID deviceId = null;
        if (req.deviceId() != null) {
            deviceId = accessService.requireOwnedDevice(req.deviceId(), userId).getId();
        }

        if (ws.getLastSeq() != req.lastSeq()) {
            throw ApiException.conflict(
                    "Workspace has newer changes (current lastSeq=" + ws.getLastSeq() + "); sync before publishing",
                    Map.of("currentLastSeq", ws.getLastSeq()));
        }

        long openConflicts = conflictRepository.countByWorkspaceIdAndResolvedAtIsNull(workspaceId);
        if (openConflicts > 0) {
            throw ApiException.conflict(
                    "Cannot publish while " + openConflicts + " open conflict(s) exist",
                    Map.of("openConflicts", openConflicts));
        }

        long nextSeq = ws.getLastSeq() + 1;
        ws.setLastSeq(nextSeq);
        workspaceRepository.saveAndFlush(ws);

        var publishedVal = jsonHelper.mapper().valueToTree("PUBLISHED");
        Optional<FieldState> statusOpt = fieldStateRepository.findById(
                new FieldStateId(workspaceId, "dashboard/status"));
        int prevVersion = statusOpt.map(FieldState::getVersion).orElse(0);
        int newVersion = prevVersion + 1;
        FieldState statusField = statusOpt
                .map(existing -> {
                    existing.setValue(publishedVal);
                    existing.setVersion(newVersion);
                    existing.setUpdatedSeq(nextSeq);
                    existing.setUpdatedByDevice(null);
                    return existing;
                })
                .orElseGet(() -> new FieldState(workspaceId, "dashboard/status", publishedVal, newVersion, nextSeq, null));
        fieldStateRepository.saveAndFlush(statusField);

        if (deviceId != null) {
            opLogRepository.saveAndFlush(new OpLog(
                    UUID.randomUUID(),
                    workspaceId,
                    nextSeq,
                    userId,
                    deviceId,
                    OpType.SET,
                    "dashboard/status",
                    publishedVal,
                    prevVersion,
                    req.lastSeq(),
                    OpStatus.APPLIED,
                    newVersion,
                    "Published dashboard",
                    Instant.now()));
        }

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            SyncRealtimeNotifier notifier = realtimeNotifierProvider.getIfAvailable();
            if (notifier != null) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        notifier.notifyWorkspaceChanged(workspaceId, nextSeq);
                    }
                });
            }
        }

        return toSummary(ws, Role.OWNER);
    }

    private WorkspaceSummary toSummary(Workspace ws, Role role) {
        String status = fieldStateRepository.findByIdWorkspaceIdAndIdPath(ws.getId(), "dashboard/status")
                .map(f -> f.getValue().asString("DRAFT"))
                .orElse("DRAFT");
        String title = fieldStateRepository.findByIdWorkspaceIdAndIdPath(ws.getId(), "dashboard/title")
                .map(f -> f.getValue().asString(ws.getName()))
                .orElse(ws.getName());
        return new WorkspaceSummary(ws.getId(), ws.getName(), role, ws.getLastSeq(), status, title, ws.getCreatedAt());
    }
}
