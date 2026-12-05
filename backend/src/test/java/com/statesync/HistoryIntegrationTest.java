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
class HistoryIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void historyIsPaginatedAndEnrichedWithUserAndDeviceNames() throws Exception {
        String regRes = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"hist-%s@example.com","password":"secret123","deviceName":"History Laptop"}
                                """.formatted(UUID.randomUUID())))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode user = objectMapper.readTree(regRes);
        String token = user.get("accessToken").asString();
        String deviceId = user.get("device").get("id").asString();

        String wsRes = mockMvc.perform(post("/api/workspaces")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"History Board"}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String wsId = objectMapper.readTree(wsRes).get("id").asString();

        mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":1,
                                  "ops":[
                                    {"opId":"%s","type":"SET","path":"dashboard/title","value":"V2","baseVersion":1,"baseSeq":1},
                                    {"opId":"%s","type":"SET","path":"dashboard/dataSource","value":"sales","baseVersion":0,"baseSeq":1},
                                    {"opId":"%s","type":"SET","path":"dashboard/status","value":"PUBLISHED","baseVersion":1,"baseSeq":1}
                                  ]
                                }
                                """.formatted(deviceId, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID())))
                .andExpect(status().isOk());

        String page0 = mockMvc.perform(get("/api/workspaces/{id}/history", wsId)
                        .header("Authorization", "Bearer " + token)
                        .param("page", "0")
                        .param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.items[0].deviceName").value("History Laptop"))
                .andReturn().getResponse().getContentAsString();
        assertThat(page0).contains("hist-");

        mockMvc.perform(get("/api/workspaces/{id}/history", wsId)
                        .header("Authorization", "Bearer " + token)
                        .param("page", "1")
                        .param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1));
    }
}
