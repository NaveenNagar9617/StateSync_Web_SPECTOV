package com.statesync.auth;

import java.time.Instant;
import java.util.UUID;

public final class AuthDtos {

    private AuthDtos() {}

    public record RegisterRequest(
            @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Email String email,
            @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(min = 6, max = 128) String password,
            String deviceName,
            UUID deviceId
    ) {}

    public record LoginRequest(
            @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Email String email,
            @jakarta.validation.constraints.NotBlank String password,
            String deviceName,
            UUID deviceId
    ) {}

    public record UserSummary(UUID id, String email) {}

    public record DeviceSummary(UUID id, String name, Instant lastSeenAt, int pendingCount) {
        public static DeviceSummary from(Device d) {
            return new DeviceSummary(d.getId(), d.getName(), d.getLastSeenAt(), d.getPendingCount());
        }
    }

    public record AuthResponse(String accessToken, UserSummary user, DeviceSummary device) {}

    public record CreateDeviceRequest(
            @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max = 120) String name,
            UUID deviceId
    ) {}

    public record HeartbeatRequest(
            @jakarta.validation.constraints.Min(0) int pendingCount
    ) {}
}
