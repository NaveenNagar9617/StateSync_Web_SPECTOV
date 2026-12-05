package com.statesync.common;

import com.statesync.auth.AppUser;
import com.statesync.auth.AppUserRepository;
import com.statesync.auth.Device;
import com.statesync.auth.DeviceRepository;
import com.statesync.sync.FieldState;
import com.statesync.sync.FieldStateRepository;
import com.statesync.sync.OpLog;
import com.statesync.sync.OpLog.OpStatus;
import com.statesync.sync.OpLog.OpType;
import com.statesync.sync.OpLogRepository;
import com.statesync.workspace.Membership;
import com.statesync.workspace.MembershipRepository;
import com.statesync.workspace.Role;
import com.statesync.workspace.Workspace;
import com.statesync.workspace.WorkspaceRepository;
import java.time.Instant;
import java.util.UUID;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("local")
public class LocalSeedDataRunner implements ApplicationRunner {

    private final AppUserRepository userRepository;
    private final DeviceRepository deviceRepository;
    private final WorkspaceRepository workspaceRepository;
    private final MembershipRepository membershipRepository;
    private final FieldStateRepository fieldStateRepository;
    private final OpLogRepository opLogRepository;
    private final PasswordEncoder passwordEncoder;
    private final JsonHelper jsonHelper;

    public LocalSeedDataRunner(
            AppUserRepository userRepository,
            DeviceRepository deviceRepository,
            WorkspaceRepository workspaceRepository,
            MembershipRepository membershipRepository,
            FieldStateRepository fieldStateRepository,
            OpLogRepository opLogRepository,
            PasswordEncoder passwordEncoder,
            JsonHelper jsonHelper) {
        this.userRepository = userRepository;
        this.deviceRepository = deviceRepository;
        this.workspaceRepository = workspaceRepository;
        this.membershipRepository = membershipRepository;
        this.fieldStateRepository = fieldStateRepository;
        this.opLogRepository = opLogRepository;
        this.passwordEncoder = passwordEncoder;
        this.jsonHelper = jsonHelper;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (userRepository.existsByEmailIgnoreCase("owner@statesync.dev")) {
            return;
        }

        Instant now = Instant.now();
        String encodedPw = passwordEncoder.encode("password123");

        AppUser owner = userRepository.save(new AppUser(UUID.randomUUID(), "owner@statesync.dev", encodedPw, now));
        AppUser editor = userRepository.save(new AppUser(UUID.randomUUID(), "editor@statesync.dev", encodedPw, now));
        AppUser viewer = userRepository.save(new AppUser(UUID.randomUUID(), "viewer@statesync.dev", encodedPw, now));

        Device ownerLaptop = deviceRepository.save(new Device(UUID.randomUUID(), owner.getId(), "Owner Laptop", now, 0));
        deviceRepository.save(new Device(UUID.randomUUID(), editor.getId(), "Editor Tablet", now, 0));
        deviceRepository.save(new Device(UUID.randomUUID(), viewer.getId(), "Viewer iPad", now, 0));

        UUID wsId = UUID.randomUUID();
        Workspace ws = workspaceRepository.save(new Workspace(wsId, "Executive Revenue Overview", 16L, now));
        membershipRepository.save(new Membership(ws.getId(), owner.getId(), Role.OWNER));
        membershipRepository.save(new Membership(ws.getId(), editor.getId(), Role.EDITOR));
        membershipRepository.save(new Membership(ws.getId(), viewer.getId(), Role.VIEWER));

        var mapper = jsonHelper.mapper();
        saveField(wsId, "dashboard/title", mapper.valueToTree("Executive Revenue Overview"), 1, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "dashboard/status", mapper.valueToTree("DRAFT"), 2, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "dashboard/dataSource", mapper.valueToTree("sales"), 3, ownerLaptop.getId(), owner.getId(), now);

        UUID w1 = UUID.randomUUID();
        saveField(wsId, "widgets/" + w1 + "/_exists", mapper.valueToTree(true), 4, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w1 + "/type", mapper.valueToTree("kpi"), 5, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w1 + "/title", mapper.valueToTree("Total Pipeline Revenue"), 6, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w1 + "/metric", mapper.valueToTree("revenue"), 7, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w1 + "/groupBy", mapper.valueToTree("region"), 8, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w1 + "/color", mapper.valueToTree("#6366f1"), 9, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w1 + "/order", mapper.valueToTree(1000), 10, ownerLaptop.getId(), owner.getId(), now);

        UUID w2 = UUID.randomUUID();
        saveField(wsId, "widgets/" + w2 + "/_exists", mapper.valueToTree(true), 11, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w2 + "/type", mapper.valueToTree("bar"), 12, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w2 + "/title", mapper.valueToTree("Revenue by Region"), 13, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w2 + "/metric", mapper.valueToTree("revenue"), 14, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w2 + "/groupBy", mapper.valueToTree("region"), 15, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w2 + "/color", mapper.valueToTree("#10b981"), 16, ownerLaptop.getId(), owner.getId(), now);
        saveField(wsId, "widgets/" + w2 + "/order", mapper.valueToTree(2000), 16, ownerLaptop.getId(), owner.getId(), now);
    }

    private void saveField(
            UUID wsId,
            String path,
            tools.jackson.databind.JsonNode value,
            long seq,
            UUID deviceId,
            UUID userId,
            Instant now) {
        fieldStateRepository.save(new FieldState(wsId, path, value, 1, seq, deviceId));
        if (!"dashboard/status".equals(path)) {
            opLogRepository.save(new OpLog(
                    UUID.randomUUID(),
                    wsId,
                    seq,
                    userId,
                    deviceId,
                    OpType.SET,
                    path,
                    value,
                    0,
                    seq - 1,
                    OpStatus.APPLIED,
                    1,
                    "Seeded demo workspace",
                    now.plusMillis(seq)));
        }
    }
}
