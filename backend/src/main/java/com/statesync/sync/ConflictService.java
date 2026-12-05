package com.statesync.sync;

import com.statesync.auth.Device;
import com.statesync.common.ApiException;
import com.statesync.common.JsonHelper;
import com.statesync.sync.OpLog.OpStatus;
import com.statesync.sync.OpLog.OpType;
import com.statesync.sync.SyncValidation.WidgetPathParts;
import com.statesync.workspace.Membership;
import com.statesync.workspace.Workspace;
import com.statesync.workspace.WorkspaceAccessService;
import com.statesync.workspace.WorkspaceRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.JsonNode;

@Service
public class ConflictService {

    public enum ResolveChoice { MINE, THEIRS, CUSTOM }

    public record ConflictView(
            UUID id,
            UUID workspaceId,
            UUID deviceId,
            UUID opId,
            String type,
            String path,
            JsonNode mine,
            JsonNode theirs,
            long theirsVersion,
            Instant resolvedAt
    ) {
        public static ConflictView from(Conflict c) {
            return new ConflictView(
                    c.getId(),
                    c.getWorkspaceId(),
                    c.getDeviceId(),
                    c.getOpId(),
                    c.getType(),
                    c.getPath(),
                    c.getMine(),
                    c.getTheirs(),
                    c.getTheirsVersion(),
                    c.getResolvedAt());
        }
    }

    public record ResolveConflictRequest(
            @NotNull ResolveChoice choice,
            JsonNode value,
            @Min(0) long theirsVersion
    ) {}

    public record ResolveConflictResponse(
            ConflictView conflict,
            long latestSeq
    ) {}

    private final ConflictRepository conflictRepository;
    private final FieldStateRepository fieldStateRepository;
    private final OpLogRepository opLogRepository;
    private final WorkspaceRepository workspaceRepository;
    private final WorkspaceAccessService accessService;
    private final SyncService syncService;
    private final JsonHelper jsonHelper;
    private final ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider;

    public ConflictService(
            ConflictRepository conflictRepository,
            FieldStateRepository fieldStateRepository,
            OpLogRepository opLogRepository,
            WorkspaceRepository workspaceRepository,
            WorkspaceAccessService accessService,
            SyncService syncService,
            JsonHelper jsonHelper,
            ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider) {
        this.conflictRepository = conflictRepository;
        this.fieldStateRepository = fieldStateRepository;
        this.opLogRepository = opLogRepository;
        this.workspaceRepository = workspaceRepository;
        this.accessService = accessService;
        this.syncService = syncService;
        this.jsonHelper = jsonHelper;
        this.realtimeNotifierProvider = realtimeNotifierProvider;
    }

    @Transactional(readOnly = true)
    public List<ConflictView> listOpenConflicts(UUID workspaceId, UUID userId, UUID deviceId) {
        accessService.requireMember(workspaceId, userId);
        if (deviceId != null) {
            accessService.requireOwnedDevice(deviceId, userId);
            return conflictRepository
                    .findByWorkspaceIdAndDeviceIdAndResolvedAtIsNullOrderByCreatedAtAsc(workspaceId, deviceId)
                    .stream()
                    .map(ConflictView::from)
                    .toList();
        }
        return conflictRepository
                .findByWorkspaceIdAndResolvedAtIsNullOrderByCreatedAtAsc(workspaceId)
                .stream()
                .map(ConflictView::from)
                .toList();
    }

    @Transactional(noRollbackFor = ApiException.class)
    public ResolveConflictResponse resolveConflict(
            UUID conflictId,
            UUID userId,
            @Valid ResolveConflictRequest req) {
        Conflict conflict = conflictRepository.findById(conflictId)
                .orElseThrow(() -> ApiException.notFound("Conflict not found"));

        UUID workspaceId = conflict.getWorkspaceId();
        Workspace workspace = accessService.lockWorkspace(workspaceId);
        Membership membership = accessService.requireMember(workspaceId, userId);
        Device device = accessService.requireOwnedDevice(conflict.getDeviceId(), userId);

        if (conflict.getResolvedAt() != null) {
            throw ApiException.conflict("Conflict is already resolved");
        }

        if (req.choice() != ResolveChoice.THEIRS && !membership.getRole().canEdit()) {
            throw ApiException.forbidden("Role " + membership.getRole() + " cannot apply edits");
        }

        long initialSeq = workspace.getLastSeq();
        Instant now = Instant.now();

        switch (conflict.getType()) {
            case "VALUE" -> resolveValueConflict(workspace, conflict, userId, device.getId(), req, now);
            case "EDIT_ON_DELETED" -> resolveEditOnDeleted(workspace, conflict, userId, device.getId(), req, now);
            case "DELETE_ON_EDITED" -> resolveDeleteOnEdited(workspace, conflict, userId, device.getId(), req, now);
            default -> throw ApiException.badRequest("Unknown conflict type: " + conflict.getType());
        }

        conflict.setResolvedAt(now);
        conflictRepository.saveAndFlush(conflict);
        workspaceRepository.saveAndFlush(workspace);

        long committedSeq = workspace.getLastSeq();
        if (committedSeq > initialSeq && TransactionSynchronizationManager.isSynchronizationActive()) {
            SyncRealtimeNotifier notifier = realtimeNotifierProvider.getIfAvailable();
            if (notifier != null) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        notifier.notifyWorkspaceChanged(workspaceId, committedSeq);
                    }
                });
            }
        }

        return new ResolveConflictResponse(ConflictView.from(conflict), committedSeq);
    }

    private void resolveValueConflict(
            Workspace workspace,
            Conflict conflict,
            UUID userId,
            UUID deviceId,
            ResolveConflictRequest req,
            Instant now) {
        UUID workspaceId = workspace.getId();
        Optional<FieldState> fieldOpt = fieldStateRepository.findById(new FieldStateId(workspaceId, conflict.getPath()));
        long currentVersion = fieldOpt.map(FieldState::getVersion).orElse(0);
        JsonNode currentValue = fieldOpt.map(FieldState::getValue).orElse(null);

        if (currentVersion != req.theirsVersion()) {
            conflict.setTheirs(currentValue);
            conflict.setTheirsVersion(currentVersion);
            conflictRepository.saveAndFlush(conflict);
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("currentValue", currentValue);
            details.put("currentVersion", currentVersion);
            throw ApiException.conflict("Field changed on server since conflict was loaded", details);
        }

        if (req.choice() == ResolveChoice.THEIRS) {
            return;
        }

        JsonNode chosen = req.choice() == ResolveChoice.MINE ? conflict.getMine() : req.value();
        Optional<String> validationErr = SyncValidation.validateOp(OpType.SET, conflict.getPath(), chosen);
        if (validationErr.isPresent()) {
            throw ApiException.badRequest(validationErr.get());
        }

        long nextSeq = workspace.getLastSeq() + 1;
        workspace.setLastSeq(nextSeq);
        int newVersion = (int) currentVersion + 1;

        FieldState updated = fieldOpt
                .map(existing -> {
                    existing.setValue(chosen);
                    existing.setVersion(newVersion);
                    existing.setUpdatedSeq(nextSeq);
                    existing.setUpdatedByDevice(deviceId);
                    return existing;
                })
                .orElseGet(() -> new FieldState(workspaceId, conflict.getPath(), chosen, newVersion, nextSeq, deviceId));
        fieldStateRepository.saveAndFlush(updated);
        syncService.demotePublishedToDraft(workspace, deviceId);

        opLogRepository.saveAndFlush(new OpLog(
                UUID.randomUUID(),
                workspaceId,
                nextSeq,
                userId,
                deviceId,
                OpType.SET,
                conflict.getPath(),
                chosen,
                (int) currentVersion,
                nextSeq - 1,
                OpStatus.APPLIED,
                newVersion,
                "Resolved conflict (" + req.choice() + ")",
                now));
    }

    private void resolveEditOnDeleted(
            Workspace workspace,
            Conflict conflict,
            UUID userId,
            UUID deviceId,
            ResolveConflictRequest req,
            Instant now) {
        UUID workspaceId = workspace.getId();
        WidgetPathParts parts = SyncValidation.parseWidgetFieldPath(conflict.getPath())
                .orElseThrow(() -> ApiException.badRequest("Invalid widget path in conflict"));
        String existsPath = "widgets/" + parts.widgetId() + "/_exists";
        Optional<FieldState> existsOpt = fieldStateRepository.findById(new FieldStateId(workspaceId, existsPath));
        long currentExistsVersion = existsOpt.map(FieldState::getVersion).orElse(0);
        boolean currentlyExists = existsOpt.map(f -> f.getValue().asBoolean(false)).orElse(false);

        if (currentExistsVersion != req.theirsVersion()) {
            JsonNode newTheirs = currentlyExists
                    ? fieldStateRepository.findById(new FieldStateId(workspaceId, conflict.getPath()))
                            .map(FieldState::getValue)
                            .orElse(null)
                    : jsonHelper.mapper().valueToTree(Map.of("deleted", true));
            conflict.setTheirs(newTheirs);
            conflict.setTheirsVersion(currentExistsVersion);
            conflictRepository.saveAndFlush(conflict);
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("currentValue", newTheirs);
            details.put("currentVersion", currentExistsVersion);
            throw ApiException.conflict("Widget state changed since conflict was loaded", details);
        }

        if (req.choice() == ResolveChoice.THEIRS) {
            return;
        }

        JsonNode chosen = req.choice() == ResolveChoice.MINE ? conflict.getMine() : req.value();
        Optional<String> validationErr = SyncValidation.validateOp(OpType.SET, conflict.getPath(), chosen);
        if (validationErr.isPresent()) {
            throw ApiException.badRequest(validationErr.get());
        }

        // Restore widget _exists = true
        long restoreSeq = workspace.getLastSeq() + 1;
        workspace.setLastSeq(restoreSeq);
        int newExistsVersion = (int) currentExistsVersion + 1;
        FieldState existsField = existsOpt
                .map(existing -> {
                    existing.setValue(jsonHelper.mapper().valueToTree(true));
                    existing.setVersion(newExistsVersion);
                    existing.setUpdatedSeq(restoreSeq);
                    existing.setUpdatedByDevice(deviceId);
                    return existing;
                })
                .orElseGet(() -> new FieldState(
                        workspaceId,
                        existsPath,
                        jsonHelper.mapper().valueToTree(true),
                        newExistsVersion,
                        restoreSeq,
                        deviceId));
        fieldStateRepository.saveAndFlush(existsField);

        // Apply the edited field value
        Optional<FieldState> targetOpt = fieldStateRepository.findById(new FieldStateId(workspaceId, conflict.getPath()));
        int prevTargetVer = targetOpt.map(FieldState::getVersion).orElse(0);
        int newTargetVer = prevTargetVer + 1;
        long applySeq = workspace.getLastSeq() + 1;
        workspace.setLastSeq(applySeq);
        FieldState targetField = targetOpt
                .map(existing -> {
                    existing.setValue(chosen);
                    existing.setVersion(newTargetVer);
                    existing.setUpdatedSeq(applySeq);
                    existing.setUpdatedByDevice(deviceId);
                    return existing;
                })
                .orElseGet(() -> new FieldState(workspaceId, conflict.getPath(), chosen, newTargetVer, applySeq, deviceId));
        fieldStateRepository.saveAndFlush(targetField);

        syncService.demotePublishedToDraft(workspace, deviceId);

        opLogRepository.saveAndFlush(new OpLog(
                UUID.randomUUID(),
                workspaceId,
                applySeq,
                userId,
                deviceId,
                OpType.SET,
                conflict.getPath(),
                chosen,
                prevTargetVer,
                applySeq - 1,
                OpStatus.APPLIED,
                newTargetVer,
                "Resolved edit-vs-delete conflict (Keep widget)",
                now));
    }

    private void resolveDeleteOnEdited(
            Workspace workspace,
            Conflict conflict,
            UUID userId,
            UUID deviceId,
            ResolveConflictRequest req,
            Instant now) {
        UUID workspaceId = workspace.getId();
        UUID widgetId = SyncValidation.extractDeleteWidgetId(conflict.getPath())
                .orElseThrow(() -> ApiException.badRequest("Invalid widget delete path"));
        List<FieldState> widgetFields = fieldStateRepository.findByIdWorkspaceIdAndIdPathStartingWith(
                workspaceId, "widgets/" + widgetId + "/");
        long maxSeq = widgetFields.stream().mapToLong(FieldState::getUpdatedSeq).max().orElse(0L);

        if (maxSeq != req.theirsVersion()) {
            Map<String, Object> snapshot = new LinkedHashMap<>();
            for (FieldState field : widgetFields) {
                String prop = field.getPath().substring(("widgets/" + widgetId + "/").length());
                snapshot.put(prop, field.getValue());
            }
            snapshot.put("maxSeq", maxSeq);
            JsonNode newTheirs = jsonHelper.mapper().valueToTree(snapshot);
            conflict.setTheirs(newTheirs);
            conflict.setTheirsVersion(maxSeq);
            conflictRepository.saveAndFlush(conflict);
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("currentValue", newTheirs);
            details.put("currentVersion", maxSeq);
            throw ApiException.conflict("Widget was updated again since conflict was loaded", details);
        }

        if (req.choice() == ResolveChoice.THEIRS) {
            return;
        }

        if (req.choice() == ResolveChoice.CUSTOM) {
            throw ApiException.badRequest("CUSTOM is not valid for delete-vs-edit conflicts; choose MINE (Delete) or THEIRS (Keep widget)");
        }

        String existsPath = "widgets/" + widgetId + "/_exists";
        Optional<FieldState> existsOpt = fieldStateRepository.findById(new FieldStateId(workspaceId, existsPath));
        if (existsOpt.isPresent() && existsOpt.get().getValue().asBoolean(false)) {
            long nextSeq = workspace.getLastSeq() + 1;
            workspace.setLastSeq(nextSeq);
            FieldState existsField = existsOpt.get();
            int newVersion = existsField.getVersion() + 1;
            existsField.setValue(jsonHelper.mapper().valueToTree(false));
            existsField.setVersion(newVersion);
            existsField.setUpdatedSeq(nextSeq);
            existsField.setUpdatedByDevice(deviceId);
            fieldStateRepository.saveAndFlush(existsField);

            syncService.demotePublishedToDraft(workspace, deviceId);

            opLogRepository.saveAndFlush(new OpLog(
                    UUID.randomUUID(),
                    workspaceId,
                    nextSeq,
                    userId,
                    deviceId,
                    OpType.DELETE,
                    conflict.getPath(),
                    null,
                    newVersion - 1,
                    nextSeq - 1,
                    OpStatus.APPLIED,
                    newVersion,
                    "Resolved delete-vs-edit conflict (Delete widget)",
                    now));
        }
    }
}
