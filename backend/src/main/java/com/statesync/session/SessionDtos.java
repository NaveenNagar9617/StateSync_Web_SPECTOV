package com.statesync.session;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

public final class SessionDtos {

    private SessionDtos() {}

    public record PutSessionRequest(
            @Min(0) long clientRev,
            @NotNull JsonNode state
    ) {}

    public record DeviceSessionView(
            UUID deviceId,
            String deviceName,
            Instant lastSeenAt,
            int pendingCount,
            long clientRev,
            Instant updatedAt,
            JsonNode state
    ) {}
}
