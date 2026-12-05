package com.statesync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.statesync.workspace.Membership;
import com.statesync.workspace.MembershipRepository;
import com.statesync.workspace.Role;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class RealtimeWebSocketIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private MembershipRepository membershipRepository;

    private final HttpClient http = HttpClient.newHttpClient();

    private JsonNode postJson(String path, String token, String body) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body));
        if (token != null) {
            builder.header("Authorization", "Bearer " + token);
        }
        HttpResponse<String> resp = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        assertThat(resp.statusCode()).isBetween(200, 299);
        return objectMapper.readTree(resp.body());
    }

    @Test
    void wsTicketIsSingleUseAndBroadcastsOnlyToWorkspaceMembersAfterCommit() throws Exception {
        JsonNode ownerReg = postJson("/api/auth/register", null, """
                {"email":"ws-owner-%s@example.com","password":"secret123","deviceName":"Laptop"}
                """.formatted(UUID.randomUUID()));
        String ownerToken = ownerReg.get("accessToken").asString();
        String ownerDeviceId = ownerReg.get("device").get("id").asString();

        JsonNode memberReg = postJson("/api/auth/register", null, """
                {"email":"ws-member-%s@example.com","password":"secret123","deviceName":"Tablet"}
                """.formatted(UUID.randomUUID()));
        String memberToken = memberReg.get("accessToken").asString();
        UUID memberUserId = UUID.fromString(memberReg.get("user").get("id").asString());

        JsonNode outsiderReg = postJson("/api/auth/register", null, """
                {"email":"ws-outsider-%s@example.com","password":"secret123","deviceName":"Phone"}
                """.formatted(UUID.randomUUID()));
        String outsiderToken = outsiderReg.get("accessToken").asString();

        JsonNode wsCreated = postJson("/api/workspaces", ownerToken, """
                {"name":"Realtime Workspace"}
                """);
        UUID wsId = UUID.fromString(wsCreated.get("id").asString());
        membershipRepository.save(new Membership(wsId, memberUserId, Role.EDITOR));

        // Issue tickets
        String memberTicket = postJson("/api/ws-ticket", memberToken, "{}").get("ticket").asString();
        String outsiderTicket = postJson("/api/ws-ticket", outsiderToken, "{}").get("ticket").asString();

        BlockingQueue<String> memberMessages = new LinkedBlockingQueue<>();
        BlockingQueue<String> outsiderMessages = new LinkedBlockingQueue<>();

        WebSocket memberWs = http.newWebSocketBuilder()
                .buildAsync(URI.create("ws://localhost:" + port + "/ws?ticket=" + memberTicket), new WebSocket.Listener() {
                    @Override
                    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
                        memberMessages.add(data.toString());
                        webSocket.request(1);
                        return null;
                    }
                }).get(5, TimeUnit.SECONDS);

        // Ticket is single-use: reusing memberTicket must fail handshake
        assertThatThrownBy(() -> http.newWebSocketBuilder()
                .buildAsync(URI.create("ws://localhost:" + port + "/ws?ticket=" + memberTicket), new WebSocket.Listener() {})
                .get(5, TimeUnit.SECONDS))
                .isInstanceOf(Exception.class);

        WebSocket outsiderWs = http.newWebSocketBuilder()
                .buildAsync(URI.create("ws://localhost:" + port + "/ws?ticket=" + outsiderTicket), new WebSocket.Listener() {
                    @Override
                    public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
                        outsiderMessages.add(data.toString());
                        webSocket.request(1);
                        return null;
                    }
                }).get(5, TimeUnit.SECONDS);

        // Owner syncs an op -> member gets notice, outsider does not
        postJson("/api/workspaces/" + wsId + "/sync", ownerToken, """
                {
                  "deviceId": "%s",
                  "sinceSeq": 1,
                  "ops": [
                    {"opId":"%s","type":"SET","path":"dashboard/title","value":"Live Update","baseVersion":1,"baseSeq":1}
                  ]
                }
                """.formatted(ownerDeviceId, UUID.randomUUID()));

        String received = memberMessages.poll(5, TimeUnit.SECONDS);
        assertThat(received).isNotNull();
        JsonNode notice = objectMapper.readTree(received);
        assertThat(notice.get("type").asString()).isEqualTo("changed");
        assertThat(notice.get("workspaceId").asString()).isEqualTo(wsId.toString());
        assertThat(notice.get("latestSeq").asLong()).isEqualTo(2L);

        assertThat(outsiderMessages.poll(400, TimeUnit.MILLISECONDS)).isNull();

        memberWs.sendClose(WebSocket.NORMAL_CLOSURE, "done");
        outsiderWs.sendClose(WebSocket.NORMAL_CLOSURE, "done");
    }
}
