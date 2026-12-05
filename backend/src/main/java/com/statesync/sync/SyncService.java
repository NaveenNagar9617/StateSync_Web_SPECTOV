package com.statesync.sync;

import com.statesync.auth.Device;
import com.statesync.auth.DeviceRepository;
import com.statesync.common.JsonHelper;
import com.statesync.sync.OpLog.OpStatus;
import com.statesync.sync.OpLog.OpType;
import com.statesync.sync.SyncDtos.FieldChange;
import com.statesync.sync.SyncDtos.SyncOpRequest;
import com.statesync.sync.SyncDtos.SyncOpResult;
import com.statesync.sync.SyncDtos.SyncRequest;
import com.statesync.sync.SyncDtos.SyncResponse;
import com.statesync.sync.SyncValidation.WidgetPathParts;
import com.statesync.workspace.Membership;
import com.statesync.workspace.Workspace;
import com.statesync.workspace.WorkspaceAccessService;
import com.statesync.workspace.WorkspaceRepository;
import java.time.Instant;
import java.util.ArrayList;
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
public class SyncService {

    private final WorkspaceAccessService accessService;
    private final WorkspaceRepository workspaceRepository;
    private final DeviceRepository deviceRepository;
    private final FieldStateRepository fieldStateRepository;
    private final OpLogRepository opLogRepository;
    private final ConflictRepository conflictRepository;
    private final JsonHelper jsonHelper;
    private final ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider;

    public SyncService(
            WorkspaceAccessService accessService,
            WorkspaceRepository workspaceRepository,
            DeviceRepository deviceRepository,
            FieldStateRepository fieldStateRepository,
            OpLogRepository opLogRepository,
            ConflictRepository conflictRepository,
            JsonHelper jsonHelper,
            ObjectProvider<SyncRealtimeNotifier> realtimeNotifierProvider) {
        this.accessService = accessService;
        this.workspaceRepository = workspaceRepository;
        this.deviceRepository = deviceRepository;
        this.fieldStateRepository = fieldStateRepository;
        this.opLogRepository = opLogRepository;
        this.conflictRepository = conflictRepository;
        this.jsonHelper = jsonHelper;
        this.realtimeNotifierProvider = realtimeNotifierProvider;
    }

    @Transactional
    public SyncResponse sync(UUID workspaceId, UUID userId, SyncRequest request) {
        // Rule 5: Single transaction with workspace row locked (SELECT ... FOR UPDATE)
        Workspace workspace = accessService.lockWorkspace(workspaceId);
        // Rule 4: Verify membership & device ownership
        Membership membership = accessService.requireMember(workspaceId, userId);
        Device device = accessService.requireOwnedDevice(request.deviceId(), userId);

        device.setLastSeenAt(Instant.now());
        deviceRepository.save(device);

        long initialSeq = workspace.getLastSeq();
        List<SyncOpResult> results = new ArrayList<>();
        List<SyncOpRequest> ops = request.ops() != null ? request.ops() : List.of();

        for (SyncOpRequest op : ops) {
            SyncOpResult result = processOp(workspace, membership, device.getId(), userId, op);
            results.add(result);
        }

        workspaceRepository.saveAndFlush(workspace);

        long committedSeq = workspace.getLastSeq();
        List<FieldChange> changes = fieldStateRepository
                .findByIdWorkspaceIdAndUpdatedSeqGreaterThanOrderByUpdatedSeqAsc(workspaceId, request.sinceSeq())
                .stream()
                .map(f -> new FieldChange(f.getPath(), f.getValue(), f.getVersion(), f.getUpdatedSeq()))
                .toList();

        // Rule 6: WebSocket notices sent ONLY after transaction commits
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

        return new SyncResponse(results, changes, committedSeq, membership.getRole());
    }

    private SyncOpResult processOp(
            Workspace workspace,
            Membership membership,
            UUID deviceId,
            UUID userId,
            SyncOpRequest op) {
        // Rule 3: Idempotent ops — return stored result if opId already logged
        Optional<OpLog> existingLog = opLogRepository.findById(op.opId());
        if (existingLog.isPresent()) {
            OpLog log = existingLog.get();
            if (!log.getWorkspaceId().equals(workspace.getId()) || !log.getUserId().equals(userId)) {
                return new SyncOpResult(op.opId(), OpStatus.REJECTED, null, "opId belongs to another workspace or user");
            }
            return new SyncOpResult(log.getOpId(), log.getStatus(), log.getNewVersion(), log.getReason());
        }

        if (!membership.getRole().canEdit()) {
            return recordLog(workspace.getId(), null, userId, deviceId, op, OpStatus.REJECTED, null,
                    "Role " + membership.getRole() + " cannot modify workspace");
        }

        Optional<String> validationError = SyncValidation.validateOp(op.type(), op.path(), op.value());
        if (validationError.isPresent()) {
            return recordLog(workspace.getId(), null, userId, deviceId, op, OpStatus.REJECTED, null,
                    validationError.get());
        }

        if (op.type() == OpType.DELETE) {
            return processDelete(workspace, deviceId, userId, op);
        }
        return processSet(workspace, deviceId, userId, op);
    }

    private SyncOpResult processDelete(Workspace workspace, UUID deviceId, UUID userId, SyncOpRequest op) {
        UUID workspaceId = workspace.getId();
        UUID widgetId = SyncValidation.extractDeleteWidgetId(op.path()).orElseThrow();
        String existsPath = "widgets/" + widgetId + "/_exists";
        Optional<FieldState> existsOpt = fieldStateRepository.findById(new FieldStateId(workspaceId, existsPath));

        if (existsOpt.isEmpty() || !existsOpt.get().getValue().asBoolean(false)) {
            int ver = existsOpt.map(FieldState::getVersion).orElse(0);
            return recordLog(workspaceId, null, userId, deviceId, op, OpStatus.APPLIED, ver,
                    "Already deleted (no change)");
        }

        List<FieldState> widgetFields = fieldStateRepository.findByIdWorkspaceIdAndIdPathStartingWith(
                workspaceId, "widgets/" + widgetId + "/");
        long maxWidgetSeq = 0L;
        boolean modifiedByAnotherDevice = false;
        for (FieldState field : widgetFields) {
            if (field.getUpdatedSeq() > maxWidgetSeq) {
                maxWidgetSeq = field.getUpdatedSeq();
            }
            if (field.getUpdatedSeq() > op.baseSeq() && !deviceId.equals(field.getUpdatedByDevice())) {
                modifiedByAnotherDevice = true;
            }
        }

        if (modifiedByAnotherDevice) {
            Map<String, Object> snapshot = new LinkedHashMap<>();
            for (FieldState field : widgetFields) {
                String prop = field.getPath().substring(("widgets/" + widgetId + "/").length());
                snapshot.put(prop, field.getValue());
            }
            snapshot.put("maxSeq", maxWidgetSeq);
            JsonNode theirsNode = jsonHelper.mapper().valueToTree(snapshot);
            JsonNode mineNode = jsonHelper.mapper().valueToTree(Map.of("deleted", true));

            upsertOpenConflict(
                    workspaceId,
                    deviceId,
                    op.opId(),
                    "DELETE_ON_EDITED",
                    op.path(),
                    mineNode,
                    theirsNode,
                    maxWidgetSeq);

            return recordLog(workspaceId, null, userId, deviceId, op, OpStatus.CONFLICT, null,
                    "Widget was modified by another device after seq " + op.baseSeq());
        }

        long nextSeq = workspace.getLastSeq() + 1;
        workspace.setLastSeq(nextSeq);
        FieldState existsField = existsOpt.get();
        int newVersion = existsField.getVersion() + 1;
        existsField.setValue(jsonHelper.mapper().valueToTree(false));
        existsField.setVersion(newVersion);
        existsField.setUpdatedSeq(nextSeq);
        existsField.setUpdatedByDevice(deviceId);
        fieldStateRepository.saveAndFlush(existsField);

        demotePublishedToDraft(workspace, deviceId);

        return recordLog(workspaceId, nextSeq, userId, deviceId, op, OpStatus.APPLIED, newVersion, null);
    }

    private SyncOpResult processSet(Workspace workspace, UUID deviceId, UUID userId, SyncOpRequest op) {
        UUID workspaceId = workspace.getId();
        Optional<WidgetPathParts> widgetParts = SyncValidation.parseWidgetFieldPath(op.path());
        if (widgetParts.isPresent() && !"_exists".equals(widgetParts.get().field())) {
            UUID widgetId = widgetParts.get().widgetId();
            String existsPath = "widgets/" + widgetId + "/_exists";
            Optional<FieldState> existsOpt = fieldStateRepository.findById(new FieldStateId(workspaceId, existsPath));
            if (existsOpt.isEmpty()) {
                return recordLog(workspaceId, null, userId, deviceId, op, OpStatus.REJECTED, null,
                        "Widget does not exist");
            }
            FieldState existsField = existsOpt.get();
            if (!existsField.getValue().asBoolean(false)) {
                JsonNode theirsNode = jsonHelper.mapper().valueToTree(Map.of("deleted", true));
                upsertOpenConflict(
                        workspaceId,
                        deviceId,
                        op.opId(),
                        "EDIT_ON_DELETED",
                        op.path(),
                        op.value(),
                        theirsNode,
                        existsField.getVersion());
                return recordLog(workspaceId, null, userId, deviceId, op, OpStatus.CONFLICT, null,
                        "Widget was deleted on another device");
            }
        }

        Optional<FieldState> currentOpt = fieldStateRepository.findById(new FieldStateId(workspaceId, op.path()));
        int currentVersion = currentOpt.map(FieldState::getVersion).orElse(0);
        JsonNode currentValue = currentOpt.map(FieldState::getValue).orElse(null);

        if (currentValue != null && jsonHelper.valuesEqual(currentValue, op.value())) {
            return recordLog(workspaceId, null, userId, deviceId, op, OpStatus.APPLIED, currentVersion,
                    "Same value (no change)");
        }

        boolean isOrderLww = op.path().endsWith("/order");
        if (op.baseVersion() == currentVersion || isOrderLww) {
            long nextSeq = workspace.getLastSeq() + 1;
            workspace.setLastSeq(nextSeq);
            int newVersion = currentVersion + 1;
            FieldState updated = currentOpt
                    .map(existing -> {
                        existing.setValue(op.value());
                        existing.setVersion(newVersion);
                        existing.setUpdatedSeq(nextSeq);
                        existing.setUpdatedByDevice(deviceId);
                        return existing;
                    })
                    .orElseGet(() -> new FieldState(workspaceId, op.path(), op.value(), newVersion, nextSeq, deviceId));
            fieldStateRepository.saveAndFlush(updated);

            demotePublishedToDraft(workspace, deviceId);

            return recordLog(workspaceId, nextSeq, userId, deviceId, op, OpStatus.APPLIED, newVersion, null);
        }

        upsertOpenConflict(
                workspaceId,
                deviceId,
                op.opId(),
                "VALUE",
                op.path(),
                op.value(),
                currentValue,
                currentVersion);

        return recordLog(workspaceId, null, userId, deviceId, op, OpStatus.CONFLICT, null,
                "Version conflict: expected " + currentVersion + ", received " + op.baseVersion());
    }

    public void demotePublishedToDraft(Workspace workspace, UUID deviceId) {
        Optional<FieldState> statusOpt = fieldStateRepository.findById(
                new FieldStateId(workspace.getId(), "dashboard/status"));
        if (statusOpt.isPresent() && "PUBLISHED".equals(statusOpt.get().getValue().asString(""))) {
            FieldState statusField = statusOpt.get();
            long nextSeq = workspace.getLastSeq() + 1;
            workspace.setLastSeq(nextSeq);
            statusField.setValue(jsonHelper.mapper().valueToTree("DRAFT"));
            statusField.setVersion(statusField.getVersion() + 1);
            statusField.setUpdatedSeq(nextSeq);
            statusField.setUpdatedByDevice(deviceId);
            fieldStateRepository.saveAndFlush(statusField);
        }
    }

    private void upsertOpenConflict(
            UUID workspaceId,
            UUID deviceId,
            UUID opId,
            String type,
            String path,
            JsonNode mine,
            JsonNode theirs,
            long theirsVersion) {
        Optional<Conflict> existingOpt = conflictRepository
                .findByWorkspaceIdAndDeviceIdAndPathAndResolvedAtIsNull(workspaceId, deviceId, path);
        if (existingOpt.isPresent()) {
            Conflict existing = existingOpt.get();
            existing.setOpId(opId);
            existing.setType(type);
            existing.setMine(mine);
            existing.setTheirs(theirs);
            existing.setTheirsVersion(theirsVersion);
            conflictRepository.saveAndFlush(existing);
            return;
        }
        Conflict created = new Conflict(
                UUID.randomUUID(),
                workspaceId,
                deviceId,
                opId,
                type,
                path,
                mine,
                theirs,
                theirsVersion,
                null,
                Instant.now());
        conflictRepository.saveAndFlush(created);
    }

    private SyncOpResult recordLog(
            UUID workspaceId,
            Long seq,
            UUID userId,
            UUID deviceId,
            SyncOpRequest op,
            OpStatus status,
            Integer newVersion,
            String reason) {
        OpLog log = new OpLog(
                op.opId(),
                workspaceId,
                seq,
                userId,
                deviceId,
                op.type(),
                op.path(),
                op.value(),
                op.baseVersion(),
                op.baseSeq(),
                status,
                newVersion,
                reason,
                Instant.now());
        opLogRepository.saveAndFlush(log);
        return new SyncOpResult(op.opId(), status, newVersion, reason);
    }
}
