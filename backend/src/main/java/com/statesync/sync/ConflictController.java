package com.statesync.sync;

import com.statesync.auth.JwtService;
import com.statesync.sync.ConflictService.ConflictView;
import com.statesync.sync.ConflictService.ResolveConflictRequest;
import com.statesync.sync.ConflictService.ResolveConflictResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class ConflictController {

    private final ConflictService conflictService;

    public ConflictController(ConflictService conflictService) {
        this.conflictService = conflictService;
    }

    @GetMapping("/workspaces/{id}/conflicts")
    public List<ConflictView> listConflicts(
            Authentication authentication,
            @PathVariable UUID id,
            @RequestParam(required = false) UUID deviceId) {
        UUID userId = JwtService.requireUserId(authentication);
        return conflictService.listOpenConflicts(id, userId, deviceId);
    }

    @PostMapping("/conflicts/{id}/resolve")
    public ResolveConflictResponse resolveConflict(
            Authentication authentication,
            @PathVariable UUID id,
            @Valid @RequestBody ResolveConflictRequest request) {
        UUID userId = JwtService.requireUserId(authentication);
        return conflictService.resolveConflict(id, userId, request);
    }
}
