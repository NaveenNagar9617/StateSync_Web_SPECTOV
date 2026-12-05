package com.statesync.sync;

import com.statesync.sync.OpLog.OpStatus;
import com.statesync.sync.OpLog.OpType;
import com.statesync.workspace.Role;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

public final class SyncDtos {

    private SyncDtos() {}

    public record SyncOpRequest(
            @NotNull UUID opId,
            @NotNull OpType type,
            @NotBlank String path,
            JsonNode value,
            @Min(0) int baseVersion,
            @Min(0) long baseSeq
    ) {}

    public record SyncRequest(
            @NotNull UUID deviceId,
            @Min(0) long sinceSeq,
            List<@Valid SyncOpRequest> ops
    ) {}

    public record SyncOpResult(
            UUID opId,
            OpStatus status,
            Integer newVersion,
            String reason
    ) {}

    public record FieldChange(
            String path,
            JsonNode value,
            int version,
            long seq
    ) {}

    public record SyncResponse(
            List<SyncOpResult> results,
            List<FieldChange> changes,
            long latestSeq,
            Role role
    ) {}
}
