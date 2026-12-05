package com.statesync.sync;

import com.statesync.auth.AppUser;
import com.statesync.auth.AppUserRepository;
import com.statesync.auth.Device;
import com.statesync.auth.DeviceRepository;
import com.statesync.auth.JwtService;
import com.statesync.sync.OpLog.OpStatus;
import com.statesync.sync.OpLog.OpType;
import com.statesync.workspace.WorkspaceAccessService;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/workspaces")
public class HistoryController {

    public record HistoryItem(
            UUID opId,
            Long seq,
            UUID userId,
            String userEmail,
            UUID deviceId,
            String deviceName,
            OpType type,
            String path,
            JsonNode value,
            Integer baseVersion,
            Long baseSeq,
            OpStatus status,
            Integer newVersion,
            String reason,
            Instant createdAt
    ) {}

    public record HistoryPageResponse(
            List<HistoryItem> items,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) {}

    private final WorkspaceAccessService accessService;
    private final OpLogRepository opLogRepository;
    private final AppUserRepository userRepository;
    private final DeviceRepository deviceRepository;

    public HistoryController(
            WorkspaceAccessService accessService,
            OpLogRepository opLogRepository,
            AppUserRepository userRepository,
            DeviceRepository deviceRepository) {
        this.accessService = accessService;
        this.opLogRepository = opLogRepository;
        this.userRepository = userRepository;
        this.deviceRepository = deviceRepository;
    }

    @GetMapping("/{id}/history")
    @Transactional(readOnly = true)
    public HistoryPageResponse getHistory(
            Authentication authentication,
            @PathVariable UUID id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        UUID userId = JwtService.requireUserId(authentication);
        accessService.requireMember(id, userId);

        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));
        Page<OpLog> result = opLogRepository.findByWorkspaceIdOrderByCreatedAtDesc(
                id, PageRequest.of(safePage, safeSize));

        List<UUID> userIds = result.getContent().stream().map(OpLog::getUserId).distinct().toList();
        List<UUID> deviceIds = result.getContent().stream().map(OpLog::getDeviceId).distinct().toList();
        Map<UUID, String> emailByUser = userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(AppUser::getId, AppUser::getEmail));
        Map<UUID, String> nameByDevice = deviceRepository.findAllById(deviceIds).stream()
                .collect(Collectors.toMap(Device::getId, Device::getName));

        List<HistoryItem> items = result.getContent().stream()
                .map(op -> new HistoryItem(
                        op.getOpId(),
                        op.getSeq(),
                        op.getUserId(),
                        emailByUser.getOrDefault(op.getUserId(), "unknown"),
                        op.getDeviceId(),
                        nameByDevice.getOrDefault(op.getDeviceId(), "unknown"),
                        op.getType(),
                        op.getPath(),
                        op.getValue(),
                        op.getBaseVersion(),
                        op.getBaseSeq(),
                        op.getStatus(),
                        op.getNewVersion(),
                        op.getReason(),
                        op.getCreatedAt()))
                .toList();

        return new HistoryPageResponse(
                items,
                result.getNumber(),
                result.getSize(),
                result.getTotalElements(),
                result.getTotalPages());
    }
}
