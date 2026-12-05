package com.statesync.workspace;

import com.statesync.auth.JwtService;
import com.statesync.workspace.WorkspaceDtos.CreateWorkspaceRequest;
import com.statesync.workspace.WorkspaceDtos.PublishRequest;
import com.statesync.workspace.WorkspaceDtos.WorkspaceDetail;
import com.statesync.workspace.WorkspaceDtos.WorkspaceSummary;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/workspaces")
public class WorkspaceController {

    private final WorkspaceService workspaceService;

    public WorkspaceController(WorkspaceService workspaceService) {
        this.workspaceService = workspaceService;
    }

    @GetMapping
    public List<WorkspaceSummary> list(Authentication authentication) {
        UUID userId = JwtService.requireUserId(authentication);
        return workspaceService.listWorkspaces(userId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public WorkspaceSummary create(
            Authentication authentication,
            @Valid @RequestBody CreateWorkspaceRequest request) {
        UUID userId = JwtService.requireUserId(authentication);
        return workspaceService.createWorkspace(userId, request);
    }

    @GetMapping("/{id}")
    public WorkspaceDetail get(
            Authentication authentication,
            @PathVariable UUID id) {
        UUID userId = JwtService.requireUserId(authentication);
        return workspaceService.getWorkspace(id, userId);
    }

    @PostMapping("/{id}/publish")
    public WorkspaceSummary publish(
            Authentication authentication,
            @PathVariable UUID id,
            @Valid @RequestBody PublishRequest request) {
        UUID userId = JwtService.requireUserId(authentication);
        return workspaceService.publish(id, userId, request);
    }
}
