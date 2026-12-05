package com.statesync.sync;

import com.statesync.auth.JwtService;
import com.statesync.sync.SyncDtos.SyncRequest;
import com.statesync.sync.SyncDtos.SyncResponse;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/workspaces")
public class SyncController {

    private final SyncService syncService;

    public SyncController(SyncService syncService) {
        this.syncService = syncService;
    }

    @PostMapping("/{id}/sync")
    public SyncResponse sync(
            Authentication authentication,
            @PathVariable UUID id,
            @Valid @RequestBody SyncRequest request) {
        UUID userId = JwtService.requireUserId(authentication);
        return syncService.sync(id, userId, request);
    }
}
