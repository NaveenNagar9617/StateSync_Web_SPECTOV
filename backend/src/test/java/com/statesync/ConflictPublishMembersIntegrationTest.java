package com.statesync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
class ConflictPublishMembersIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private record Actor(String token, String email, UUID userId, UUID deviceId) {}

    private Actor register(String prefix, String device) throws Exception {
        String email = prefix + "-" + UUID.randomUUID() + "@example.com";
        String res = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"secret123","deviceName":"%s"}
                                """.formatted(email, device)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode json = objectMapper.readTree(res);
        return new Actor(
                json.get("accessToken").asString(),
                email,
                UUID.fromString(json.get("user").get("id").asString()),
                UUID.fromString(json.get("device").get("id").asString()));
    }

    private UUID createSecondDevice(Actor actor, String name) throws Exception {
        String res = mockMvc.perform(post("/api/devices")
                        .header("Authorization", "Bearer " + actor.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"%s"}
                                """.formatted(name)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return UUID.fromString(objectMapper.readTree(res).get("id").asString());
    }

    @Test
    void conflictResolutionHandlesStale409AndEditVsDeleteBothWays() throws Exception {
        Actor owner = register("conf", "Laptop");
        UUID tabletId = createSecondDevice(owner, "Tablet");

        String wsRes = mockMvc.perform(post("/api/workspaces")
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Initial"}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID wsId = UUID.fromString(objectMapper.readTree(wsRes).get("id").asString());

        // Laptop sets title v2
        mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":1,
                                  "ops":[{"opId":"%s","type":"SET","path":"dashboard/title","value":"Laptop V2","baseVersion":1,"baseSeq":1}]
                                }
                                """.formatted(owner.deviceId(), UUID.randomUUID())))
                .andExpect(status().isOk());

        // Tablet triggers title conflict
        mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":1,
                                  "ops":[{"opId":"%s","type":"SET","path":"dashboard/title","value":"Tablet Mine","baseVersion":1,"baseSeq":1}]
                                }
                                """.formatted(tabletId, UUID.randomUUID())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("CONFLICT"));

        String listJson = mockMvc.perform(get("/api/workspaces/{id}/conflicts", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .param("deviceId", tabletId.toString()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode conflict = objectMapper.readTree(listJson).get(0);
        String conflictId = conflict.get("id").asString();
        assertThat(conflict.get("theirsVersion").asLong()).isEqualTo(2L);

        // Laptop changes title again to v3 before Tablet resolves
        mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":2,
                                  "ops":[{"opId":"%s","type":"SET","path":"dashboard/title","value":"Laptop V3","baseVersion":2,"baseSeq":2}]
                                }
                                """.formatted(owner.deviceId(), UUID.randomUUID())))
                .andExpect(status().isOk());

        // Resolve with stale theirsVersion=2 -> 409 returning currentVersion=3
        mockMvc.perform(post("/api/conflicts/{cid}/resolve", conflictId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"choice":"CUSTOM","value":"Merged V4","theirsVersion":2}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.details.currentVersion").value(3))
                .andExpect(jsonPath("$.details.currentValue").value("Laptop V3"));

        // Retry with refreshed theirsVersion=3 -> succeeds
        mockMvc.perform(post("/api/conflicts/{cid}/resolve", conflictId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"choice":"CUSTOM","value":"Merged V4","theirsVersion":3}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conflict.resolvedAt").isNotEmpty());

        // Edit-vs-delete Order 1: create widget, delete on Laptop, edit on Tablet, resolve "Keep widget" (MINE)
        UUID w1 = UUID.randomUUID();
        String createW1 = mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":4,
                                  "ops":[
                                    {"opId":"%s","type":"SET","path":"widgets/%s/_exists","value":true,"baseVersion":0,"baseSeq":4},
                                    {"opId":"%s","type":"SET","path":"widgets/%s/title","value":"KPI 1","baseVersion":0,"baseSeq":4}
                                  ]
                                }
                                """.formatted(owner.deviceId(), UUID.randomUUID(), w1, UUID.randomUUID(), w1)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long seqAfterCreate = objectMapper.readTree(createW1).get("latestSeq").asLong();

        mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":%d,
                                  "ops":[{"opId":"%s","type":"DELETE","path":"widgets/%s","value":null,"baseVersion":1,"baseSeq":%d}]
                                }
                                """.formatted(owner.deviceId(), seqAfterCreate, UUID.randomUUID(), w1, seqAfterCreate)))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":%d,
                                  "ops":[{"opId":"%s","type":"SET","path":"widgets/%s/title","value":"Restored Title","baseVersion":1,"baseSeq":%d}]
                                }
                                """.formatted(tabletId, seqAfterCreate, UUID.randomUUID(), w1, seqAfterCreate)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status").value("CONFLICT"));

        String edDelList = mockMvc.perform(get("/api/workspaces/{id}/conflicts", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .param("deviceId", tabletId.toString()))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode edDel = objectMapper.readTree(edDelList).get(0);
        mockMvc.perform(post("/api/conflicts/{cid}/resolve", edDel.get("id").asString())
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"choice":"MINE","theirsVersion":%d}
                                """.formatted(edDel.get("theirsVersion").asLong())))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/workspaces/{id}", wsId)
                        .header("Authorization", "Bearer " + owner.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fields[?(@.path=='widgets/" + w1 + "/_exists')].value").value(true))
                .andExpect(jsonPath("$.fields[?(@.path=='widgets/" + w1 + "/title')].value").value("Restored Title"));
    }

    @Test
    void publishGuardsAndMemberRoleRevocationAndLastOwnerProtectionWork() throws Exception {
        Actor owner = register("pubown", "Laptop");
        Actor editor = register("pubed", "Tablet");

        String wsRes = mockMvc.perform(post("/api/workspaces")
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Publish Workspace"}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID wsId = UUID.fromString(objectMapper.readTree(wsRes).get("id").asString());

        // Add editor
        mockMvc.perform(put("/api/workspaces/{id}/members", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","role":"EDITOR"}
                                """.formatted(editor.email())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        // Cannot remove or downgrade last owner
        mockMvc.perform(put("/api/workspaces/{id}/members", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","role":"EDITOR"}
                                """.formatted(owner.email())))
                .andExpect(status().isConflict());
        mockMvc.perform(delete("/api/workspaces/{id}/members/{uid}", wsId, owner.userId())
                        .header("Authorization", "Bearer " + owner.token()))
                .andExpect(status().isConflict());

        // Editor cannot manage members or publish
        mockMvc.perform(get("/api/workspaces/{id}/members", wsId)
                        .header("Authorization", "Bearer " + editor.token()))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/workspaces/{id}/publish", wsId)
                        .header("Authorization", "Bearer " + editor.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"lastSeq":1}
                                """))
                .andExpect(status().isForbidden());

        // Stale lastSeq -> 409
        mockMvc.perform(post("/api/workspaces/{id}/publish", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"lastSeq":0}
                                """))
                .andExpect(status().isConflict());

        // Valid publish -> PUBLISHED (seq=2)
        mockMvc.perform(post("/api/workspaces/{id}/publish", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"lastSeq":1,"deviceId":"%s"}
                                """.formatted(owner.deviceId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PUBLISHED"))
                .andExpect(jsonPath("$.lastSeq").value(2));

        // Applied edit reverts PUBLISHED -> DRAFT
        String editAfterPub = mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + editor.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":2,
                                  "ops":[{"opId":"%s","type":"SET","path":"dashboard/title","value":"Edited After Pub","baseVersion":1,"baseSeq":2}]
                                }
                                """.formatted(editor.deviceId(), UUID.randomUUID())))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(objectMapper.readTree(editAfterPub).get("changes").toString()).contains("DRAFT");

        // Owner revokes editor to VIEWER -> editor's next op is REJECTED
        mockMvc.perform(put("/api/workspaces/{id}/members", wsId)
                        .header("Authorization", "Bearer " + owner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","role":"VIEWER"}
                                """.formatted(editor.email())))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/workspaces/{id}/sync", wsId)
                        .header("Authorization", "Bearer " + editor.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "deviceId":"%s","sinceSeq":2,
                                  "ops":[{"opId":"%s","type":"SET","path":"dashboard/title","value":"Should Reject","baseVersion":2,"baseSeq":4}]
                                }
                                """.formatted(editor.deviceId(), UUID.randomUUID())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("VIEWER"))
                .andExpect(jsonPath("$.results[0].status").value("REJECTED"));
    }
}
