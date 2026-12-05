package com.statesync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.statesync.workspace.Membership;
import com.statesync.workspace.MembershipRepository;
import com.statesync.workspace.Role;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class SessionIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private MembershipRepository membershipRepository;

    @Test
    void sessionCaptureIgnoresOlderClientRevAndEnforcesOwnership() throws Exception {
        String aliceRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"sess-alice-%s@example.com","password":"secret123","deviceName":"Laptop A"}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode alice = objectMapper.readTree(aliceRes);
        String aliceToken = alice.get("accessToken").asString();
        String laptopId = alice.get("device").get("id").asString();

        String tabletRes = mockMvc.perform(post("/api/devices")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Tablet B"}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String tabletId = objectMapper.readTree(tabletRes).get("id").asString();

        String bobRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"sess-bob-%s@example.com","password":"secret123","deviceName":"Bob Phone"}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode bob = objectMapper.readTree(bobRes);
        String bobToken = bob.get("accessToken").asString();
        UUID bobUserId = UUID.fromString(bob.get("user").get("id").asString());

        String wsRes = mockMvc.perform(post("/api/workspaces")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Session Workspace"}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID wsId = UUID.fromString(objectMapper.readTree(wsRes).get("id").asString());
        membershipRepository.save(new Membership(wsId, bobUserId, Role.EDITOR));

        // Save clientRev=2 on Laptop A
        mockMvc.perform(put("/api/workspaces/{id}/sessions/{devId}", wsId, laptopId)
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "clientRev": 2,
                                  "state": {
                                    "route": "/workspaces/%s",
                                    "step": 3,
                                    "selectedWidgetId": "w-1",
                                    "openPanel": null,
                                    "drafts": {"w-1": {"values": {"title": "Half Typed"}, "baseVersions": {"title": 1}}},
                                    "pendingAction": {"type": "PUBLISH", "checked": ["verify_title"]}
                                  }
                                }
                                """.formatted(wsId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.clientRev").value(2))
                .andExpect(jsonPath("$.state.step").value(3));

        // Older clientRev=1 must be ignored
        String olderRes = mockMvc.perform(put("/api/workspaces/{id}/sessions/{devId}", wsId, laptopId)
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "clientRev": 1,
                                  "state": {"route": "/workspaces/%s", "step": 1}
                                }
                                """.formatted(wsId)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode kept = objectMapper.readTree(olderRes);
        assertThat(kept.get("clientRev").asLong()).isEqualTo(2L);
        assertThat(kept.get("state").get("step").asInt()).isEqualTo(3);

        // Bob cannot overwrite Alice's device session -> 403
        mockMvc.perform(put("/api/workspaces/{id}/sessions/{devId}", wsId, laptopId)
                        .header("Authorization", "Bearer " + bobToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"clientRev": 5, "state": {"step": 1}}
                                """))
                .andExpect(status().isForbidden());

        // Alice sees both her devices (Laptop A and Tablet B), not Bob's device
        String listRes = mockMvc.perform(get("/api/workspaces/{id}/sessions", wsId)
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode list = objectMapper.readTree(listRes);
        assertThat(list.size()).isEqualTo(2);
        assertThat(list.toString()).contains(laptopId, tabletId);
        assertThat(list.toString()).doesNotContain("Bob Phone");
    }
}
