package com.statesync.workspace;

import com.statesync.common.JsonHelper;
import com.statesync.sync.FieldState;
import com.statesync.sync.FieldStateRepository;
import com.statesync.workspace.WorkspaceDtos.CreateWorkspaceRequest;
import com.statesync.workspace.WorkspaceDtos.FieldSnapshot;
import com.statesync.workspace.WorkspaceDtos.WorkspaceDetail;
import com.statesync.workspace.WorkspaceDtos.WorkspaceSummary;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WorkspaceService {

    private final WorkspaceRepository workspaceRepository;
    private final MembershipRepository membershipRepository;
    private final FieldStateRepository fieldStateRepository;
    private final WorkspaceAccessService accessService;
    private final JsonHelper jsonHelper;

    public WorkspaceService(
            WorkspaceRepository workspaceRepository,
            MembershipRepository membershipRepository,
            FieldStateRepository fieldStateRepository,
            WorkspaceAccessService accessService,
            JsonHelper jsonHelper) {
        this.workspaceRepository = workspaceRepository;
        this.membershipRepository = membershipRepository;
        this.fieldStateRepository = fieldStateRepository;
        this.accessService = accessService;
        this.jsonHelper = jsonHelper;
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
