package com.statesync.realtime;

import java.net.URI;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.util.MultiValueMap;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final StateSyncWebSocketHandler handler;
    private final WsTicketService ticketService;

    public WebSocketConfig(StateSyncWebSocketHandler handler, WsTicketService ticketService) {
        this.handler = handler;
        this.ticketService = ticketService;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws")
                .addInterceptors(new TicketHandshakeInterceptor(ticketService))
                .setAllowedOriginPatterns("*");
    }

    private static class TicketHandshakeInterceptor implements HandshakeInterceptor {

        private final WsTicketService ticketService;

        TicketHandshakeInterceptor(WsTicketService ticketService) {
            this.ticketService = ticketService;
        }

        @Override
        public boolean beforeHandshake(
                ServerHttpRequest request,
                ServerHttpResponse response,
                WebSocketHandler wsHandler,
                Map<String, Object> attributes) {
            URI uri = request.getURI();
            MultiValueMap<String, String> params = UriComponentsBuilder.fromUri(uri).build().getQueryParams();
            String ticket = params.getFirst("ticket");
            Optional<UUID> userId = ticketService.consumeTicket(ticket);
            if (userId.isEmpty()) {
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            attributes.put(StateSyncWebSocketHandler.ATTR_USER_ID, userId.get());
            return true;
        }

        @Override
        public void afterHandshake(
                ServerHttpRequest request,
                ServerHttpResponse response,
                WebSocketHandler wsHandler,
                Exception exception) {}
    }
}
