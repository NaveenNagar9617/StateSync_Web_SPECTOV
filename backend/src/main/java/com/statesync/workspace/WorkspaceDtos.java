package com.statesync.workspace;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

public final class WorkspaceDtos {

    private WorkspaceDtos() {}

    public record CreateWorkspaceRequest(
            @NotBlank @Size(max = 160) String name
    ) {}

    public record PublishRequest(
            @Min(0) long lastSeq,
            UUID deviceId
    ) {}

    public record WorkspaceSummary(
            UUID id,
            String name,
            Role role,
            long lastSeq,
            String status,
            String title,
            Instant createdAt
    ) {}

    public record FieldSnapshot(
            String path,
            JsonNode value,
            int version,
            long seq
    ) {}

    public record WorkspaceDetail(
            UUID id,
            String name,
            Role role,
            long lastSeq,
            String status,
            String title,
            Instant createdAt,
            List<FieldSnapshot> fields
    ) {}
}
