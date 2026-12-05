package com.statesync.common;

import java.time.Instant;
import java.util.Map;

public record ApiError(
        int status,
        String error,
        String message,
        String path,
        Instant timestamp,
        Map<String, Object> details
) {
    public static ApiError of(int status, String error, String message, String path) {
        return new ApiError(status, error, message, path, Instant.now(), null);
    }

    public static ApiError of(int status, String error, String message, String path, Map<String, Object> details) {
        return new ApiError(status, error, message, path, Instant.now(), details);
    }
}
