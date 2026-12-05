package com.statesync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
class AuthAndWorkspaceIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void registerLoginDevicesWorkspacesAndPermissionsWork() throws Exception {
        // 1. Register user A with deviceName
        String regBody = """
                {"email":"alice-%s@example.com","password":"secret123","deviceName":"Laptop A"}
                """.formatted(UUID.randomUUID());
        String regRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(regBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.device.name").value("Laptop A"))
                .andReturn().getResponse().getContentAsString();
        JsonNode alice = objectMapper.readTree(regRes);
        String aliceToken = alice.get("accessToken").asString();
        String aliceDeviceId = alice.get("device").get("id").asString();
        String aliceEmail = alice.get("user").get("email").asString();

        // 2. Login again keeping same deviceId
        String loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"secret123","deviceId":"%s"}
                                """.formatted(aliceEmail, aliceDeviceId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.device.id").value(aliceDeviceId))
                .andReturn().getResponse().getContentAsString();
        assertThat(objectMapper.readTree(loginRes).get("accessToken").asString()).isNotBlank();

        // 3. Heartbeat updates pendingCount
        mockMvc.perform(post("/api/devices/{id}/heartbeat", aliceDeviceId)
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"pendingCount":3}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pendingCount").value(3));

        // 4. Unauthenticated request returns 401
        mockMvc.perform(get("/api/workspaces"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));

        // 5. Create workspace
        String wsRes = mockMvc.perform(post("/api/workspaces")
                        .header("Authorization", "Bearer " + aliceToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Q4 Executive KPIs"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("OWNER"))
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.lastSeq").value(1))
                .andReturn().getResponse().getContentAsString();
        String wsId = objectMapper.readTree(wsRes).get("id").asString();

        // 6. Get workspace details includes initial fields
        mockMvc.perform(get("/api/workspaces/{id}", wsId)
                        .header("Authorization", "Bearer " + aliceToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Q4 Executive KPIs"))
                .andExpect(jsonPath("$.fields.length()").value(2));

        // 7. Register user B -> 403 on Alice's workspace & 403 on Alice's device heartbeat
        String bobRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"bob-%s@example.com","password":"secret123","deviceName":"Tablet B"}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String bobToken = objectMapper.readTree(bobRes).get("accessToken").asString();

        mockMvc.perform(get("/api/workspaces/{id}", wsId)
                        .header("Authorization", "Bearer " + bobToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));

        mockMvc.perform(post("/api/devices/{id}/heartbeat", aliceDeviceId)
                        .header("Authorization", "Bearer " + bobToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"pendingCount":1}
                                """))
                .andExpect(status().isForbidden());
    }
}
