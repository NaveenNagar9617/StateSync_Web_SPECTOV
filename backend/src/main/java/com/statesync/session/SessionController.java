package com.statesync.session;

import com.statesync.auth.JwtService;
import com.statesync.session.SessionDtos.DeviceSessionView;
import com.statesync.session.SessionDtos.PutSessionRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/workspaces")
public class SessionController {

    private final SessionService sessionService;

    public SessionController(SessionService sessionService) {
        this.sessionService = sessionService;
    }

    @GetMapping("/{id}/sessions")
    public List<DeviceSessionView> listSessions(
            Authentication authentication,
            @PathVariable UUID id) {
        UUID userId = JwtService.requireUserId(authentication);
        return sessionService.listSessions(id, userId);
    }

    @PutMapping("/{id}/sessions/{deviceId}")
    public DeviceSessionView putSession(
            Authentication authentication,
            @PathVariable UUID id,
            @PathVariable UUID deviceId,
            @Valid @RequestBody PutSessionRequest request) {
        UUID userId = JwtService.requireUserId(authentication);
        return sessionService.putSession(id, deviceId, userId, request);
    }
}
