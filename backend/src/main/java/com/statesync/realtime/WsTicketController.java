package com.statesync.realtime;

import com.statesync.auth.JwtService;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class WsTicketController {

    private final WsTicketService ticketService;

    public WsTicketController(WsTicketService ticketService) {
        this.ticketService = ticketService;
    }

    @PostMapping("/ws-ticket")
    public Map<String, Object> createTicket(Authentication authentication) {
        UUID userId = JwtService.requireUserId(authentication);
        String ticket = ticketService.issueTicket(userId);
        return Map.of("ticket", ticket, "expiresInSeconds", 30);
    }
}
