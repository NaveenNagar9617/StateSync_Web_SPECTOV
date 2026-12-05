package com.statesync.realtime;

import com.statesync.sync.SyncRealtimeNotifier;
import com.statesync.workspace.Membership;
import com.statesync.workspace.MembershipRepository;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.ObjectMapper;

@Component
public class StateSyncWebSocketHandler extends TextWebSocketHandler implements SyncRealtimeNotifier {

    public static final String ATTR_USER_ID = "userId";

    private final Map<UUID, Set<WebSocketSession>> sessionsByUser = new ConcurrentHashMap<>();
    private final MembershipRepository membershipRepository;
    private final ObjectMapper objectMapper;

    public StateSyncWebSocketHandler(MembershipRepository membershipRepository, ObjectMapper objectMapper) {
        this.membershipRepository = membershipRepository;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        Object rawUserId = session.getAttributes().get(ATTR_USER_ID);
        if (rawUserId instanceof UUID userId) {
            sessionsByUser.computeIfAbsent(userId, k -> ConcurrentHashMap.newKeySet()).add(session);
        } else {
            try {
                session.close(CloseStatus.NOT_ACCEPTABLE);
            } catch (IOException ignored) {
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        removeSession(session);
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        removeSession(session);
    }

    @Override
    public void notifyWorkspaceChanged(UUID workspaceId, long latestSeq) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "changed");
        payload.put("workspaceId", workspaceId.toString());
        payload.put("latestSeq", latestSeq);
        broadcastToWorkspaceMembers(workspaceId, payload);
    }

    @Override
    public void notifySessionChanged(UUID workspaceId, UUID deviceId) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "session_changed");
        payload.put("workspaceId", workspaceId.toString());
        payload.put("deviceId", deviceId.toString());
        broadcastToWorkspaceMembers(workspaceId, payload);
    }

    @Override
    public void notifyMembershipChanged(UUID workspaceId) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "membership_changed");
        payload.put("workspaceId", workspaceId.toString());
        broadcastToWorkspaceMembers(workspaceId, payload);
    }

    private void broadcastToWorkspaceMembers(UUID workspaceId, Map<String, Object> payload) {
        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (Exception ex) {
            return;
        }

        List<Membership> members = membershipRepository.findByIdWorkspaceId(workspaceId);
        TextMessage message = new TextMessage(json);
        for (Membership m : members) {
            Set<WebSocketSession> userSessions = sessionsByUser.get(m.getUserId());
            if (userSessions == null) continue;
            for (WebSocketSession session : userSessions) {
                if (!session.isOpen()) {
                    userSessions.remove(session);
                    continue;
                }
                synchronized (session) {
                    try {
                        session.sendMessage(message);
                    } catch (IOException ex) {
                        userSessions.remove(session);
                    }
                }
            }
        }
    }

    private void removeSession(WebSocketSession session) {
        Object rawUserId = session.getAttributes().get(ATTR_USER_ID);
        if (rawUserId instanceof UUID userId) {
            Set<WebSocketSession> set = sessionsByUser.get(userId);
            if (set != null) {
                set.remove(session);
                if (set.isEmpty()) {
                    sessionsByUser.remove(userId, set);
                }
            }
        }
    }
}
