package com.statesync.auth;

import com.statesync.auth.AuthDtos.CreateDeviceRequest;
import com.statesync.auth.AuthDtos.DeviceSummary;
import com.statesync.auth.AuthDtos.HeartbeatRequest;
import com.statesync.common.ApiException;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/devices")
public class DeviceController {

    private final DeviceRepository deviceRepository;
    private final AuthService authService;

    public DeviceController(DeviceRepository deviceRepository, AuthService authService) {
        this.deviceRepository = deviceRepository;
        this.authService = authService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public DeviceSummary createDevice(
            Authentication authentication,
            @Valid @RequestBody CreateDeviceRequest request) {
        UUID userId = JwtService.requireUserId(authentication);
        if (request.deviceId() != null) {
            Device existing = deviceRepository.findById(request.deviceId()).orElse(null);
            if (existing != null && !existing.getUserId().equals(userId)) {
                throw ApiException.forbidden("Device belongs to another user");
            }
        }
        Device device = authService.createOrReuseDevice(userId, request.name(), request.deviceId());
        return DeviceSummary.from(device);
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<DeviceSummary> listMyDevices(Authentication authentication) {
        UUID userId = JwtService.requireUserId(authentication);
        return deviceRepository.findByUserIdOrderByLastSeenAtDesc(userId)
                .stream()
                .map(DeviceSummary::from)
                .toList();
    }

    @PostMapping("/{id}/heartbeat")
    @Transactional
    public DeviceSummary heartbeat(
            Authentication authentication,
            @PathVariable UUID id,
            @Valid @RequestBody HeartbeatRequest request) {
        UUID userId = JwtService.requireUserId(authentication);
        Device device = deviceRepository.findById(id)
                .orElseThrow(() -> ApiException.notFound("Device not found"));
        if (!device.getUserId().equals(userId)) {
            throw ApiException.forbidden("Device belongs to another user");
        }
        device.setLastSeenAt(Instant.now());
        device.setPendingCount(request.pendingCount());
        deviceRepository.save(device);
        return DeviceSummary.from(device);
    }
}
