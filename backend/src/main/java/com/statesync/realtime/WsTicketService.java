package com.statesync.realtime;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;

@Service
public class WsTicketService {

    private static final long TICKET_TTL_SECONDS = 30L;
    private final SecureRandom secureRandom = new SecureRandom();
    private final Map<String, TicketEntry> tickets = new ConcurrentHashMap<>();

    public record TicketEntry(UUID userId, Instant expiresAt) {}

    public String issueTicket(UUID userId) {
        purgeExpired();
        byte[] bytes = new byte[24];
        secureRandom.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        tickets.put(token, new TicketEntry(userId, Instant.now().plusSeconds(TICKET_TTL_SECONDS)));
        return token;
    }

    public Optional<UUID> consumeTicket(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        TicketEntry entry = tickets.remove(token);
        if (entry == null || Instant.now().isAfter(entry.expiresAt())) {
            return Optional.empty();
        }
        return Optional.of(entry.userId());
    }

    private void purgeExpired() {
        Instant now = Instant.now();
        tickets.entrySet().removeIf(e -> now.isAfter(e.getValue().expiresAt()));
    }
}
